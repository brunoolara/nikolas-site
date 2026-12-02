"use client";

// Os botões de pagar uma pessoa pelo Pix: a chave cadastrada e, depois de
// fechado, o "Pix copia e cola" já com o valor dela (lib/caixinha/pix).
// O mesmo código também sai em QR Code, para quem paga pelo painel no
// computador e lê com a câmera do app do banco no celular.

import { useState } from "react";
import { copiarTexto } from "@/lib/copiar";

export default function BotoesPix({
  rotulo,
  mostrar,
  chave,
  codigo,
  nova,
}: {
  rotulo: string;
  mostrar: string;
  /** O que vai para a área de transferência no "Copiar chave". */
  chave: string;
  /** Pix copia e cola com o valor; null na prévia ou sem nada a pagar. */
  codigo: string | null;
  /** "26/11" se a chave foi trocada há pouco: conferir antes de pagar. */
  nova: string | null;
}) {
  const [copiado, setCopiado] = useState<"chave" | "codigo" | null>(null);
  const [qr, setQr] = useState<string | null>(null);

  async function alternarQr() {
    if (qr || !codigo) return setQr(null);
    const QRCode = (await import("qrcode")).default;
    setQr(await QRCode.toString(codigo, { type: "svg", margin: 1, errorCorrectionLevel: "M" }));
  }

  async function copiar(qual: "chave" | "codigo", texto: string) {
    if (!(await copiarTexto(texto))) return;
    setCopiado(qual);
    setTimeout(() => setCopiado((c) => (c === qual ? null : c)), 4000);
  }

  return (
    <div>
      <p className="text-xs text-cafe">
        {rotulo} · <span className="break-all font-medium text-tinta">{mostrar}</span>
        {nova ? <span className="p-selo p-selo-ambar ml-1.5">chave nova desde {nova}</span> : null}
      </p>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={() => copiar("chave", chave)} className="p-btn p-btn-secundario p-btn-sm flex-1">
          {copiado === "chave" ? "Chave copiada ✓" : "Copiar chave"}
        </button>
        {codigo ? (
          <button type="button" onClick={() => copiar("codigo", codigo)} className="p-btn p-btn-primario p-btn-sm flex-1">
            {copiado === "codigo" ? "Copiado ✓" : "Pix com valor"}
          </button>
        ) : null}
      </div>
      {codigo ? (
        <button type="button" onClick={alternarQr} className="mt-1.5 text-xs text-cafe underline underline-offset-2">
          {qr ? "Esconder QR Code" : "Mostrar QR Code"}
        </button>
      ) : null}
      {qr ? (
        <div className="mt-2">
          {/* SVG gerado pela biblioteca qrcode a partir do código Pix. */}
          <div className="w-48 max-w-full bg-white p-2" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="mt-1.5 text-xs text-cafe">
            No app do banco, escolha pagar com QR Code e aponte a câmera. Confira o nome antes de pagar.
          </p>
        </div>
      ) : null}
      {copiado === "codigo" ? (
        <p className="mt-1.5 text-xs text-cafe" role="status">
          No app do banco, use Pix copia e cola e cole. Confira o nome antes de pagar.
        </p>
      ) : null}
    </div>
  );
}
