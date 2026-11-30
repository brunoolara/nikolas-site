"use client";

// "Ler da foto": a câmera (ou a galeria) e o código de barras do boleto vira
// a linha digitável, como se tivesse sido colada. Tudo no próprio celular,
// nada é enviado. Usa o leitor do navegador quando ele existe (Chrome no
// Android) e, se não, o leitor do painel (lib/contas/barras.ts). Os dois só
// valem quando o dígito verificador fecha.

import { useRef, useState } from "react";
import { barrasValidas, lerBarras, linhaDoCodigoDeBarras } from "@/lib/contas/barras";

type Props = { aoLer: (linha: string) => void; aoErro: (mensagem: string) => void; desligado?: boolean };

type Detector = { detect: (imagem: ImageBitmap) => Promise<{ rawValue: string }[]> };
type ClasseDetector = {
  new (opcoes: { formats: string[] }): Detector;
  getSupportedFormats: () => Promise<string[]>;
};

const NAO_LEU =
  "Não consegui ler o código de barras nesta foto. Tire outra mais de perto, com a faixa inteira do código, ou digite os números.";

async function peloNavegador(imagem: ImageBitmap): Promise<string | null> {
  const Classe = (globalThis as { BarcodeDetector?: ClasseDetector }).BarcodeDetector;
  if (!Classe) return null;
  try {
    if (!(await Classe.getSupportedFormats()).includes("itf")) return null;
    const achados = await new Classe({ formats: ["itf"] }).detect(imagem);
    return achados.map((a) => a.rawValue.replace(/\D/g, "")).find(barrasValidas) ?? null;
  } catch {
    return null;
  }
}

/** A imagem em tons de cinza, com o lado maior de no máximo `lado` pixels. */
function cinza(imagem: ImageBitmap, lado: number) {
  const escala = Math.min(1, lado / Math.max(imagem.width, imagem.height));
  const largura = Math.round(imagem.width * escala);
  const altura = Math.round(imagem.height * escala);
  const tela = document.createElement("canvas");
  tela.width = largura;
  tela.height = altura;
  const ctx = tela.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(imagem, 0, 0, largura, altura);
  const { data } = ctx.getImageData(0, 0, largura, altura);
  const pixels = new Uint8Array(largura * altura);
  for (let i = 0, j = 0; i < pixels.length; i++, j += 4)
    pixels[i] = (data[j] * 299 + data[j + 1] * 587 + data[j + 2] * 114) / 1000;
  return { pixels, largura, altura };
}

async function lerFoto(arquivo: File): Promise<string | null> {
  const imagem = await createImageBitmap(arquivo);
  try {
    const nativo = await peloNavegador(imagem);
    if (nativo) return nativo;
    // primeiro reduzida (rápido); se não achar e a foto for maior, no tamanho cheio
    const lados = [2400, ...(Math.max(imagem.width, imagem.height) > 2400 ? [4000] : [])];
    for (const lado of lados) {
      // deixa a tela mostrar "Lendo…" antes da conta pesada
      await new Promise((r) => setTimeout(r, 30));
      const img = cinza(imagem, lado);
      const lido = img ? lerBarras(img.pixels, img.largura, img.altura) : null;
      if (lido) return lido;
    }
    return null;
  } finally {
    imagem.close();
  }
}

export default function LerDaFoto({ aoLer, aoErro, desligado }: Props) {
  const entrada = useRef<HTMLInputElement>(null);
  const [lendo, setLendo] = useState(false);

  async function escolheu(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    setLendo(true);
    try {
      const barras = await lerFoto(arquivo);
      const linha = barras ? linhaDoCodigoDeBarras(barras) : null;
      if (linha) aoLer(linha);
      else aoErro(NAO_LEU);
    } catch {
      aoErro("Não consegui abrir esta foto. Tente tirar outra.");
    } finally {
      setLendo(false);
    }
  }

  return (
    <>
      <input ref={entrada} type="file" accept="image/*" className="hidden" onChange={escolheu} />
      <button
        type="button"
        className="p-btn p-btn-secundario"
        onClick={() => entrada.current?.click()}
        disabled={desligado || lendo}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
          <circle cx="12" cy="13" r="3.5" />
        </svg>
        {lendo ? "Lendo…" : "Ler da foto"}
      </button>
    </>
  );
}
