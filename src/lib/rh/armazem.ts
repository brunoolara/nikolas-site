// Onde os pagamentos da folha moram, na loja privada do site:
//
// - rh/pagamentos.json: a lista de pagamentos (salário, 13º…), com o líquido
//   de cada pessoa.
// - rh/vinculos.json: código do funcionário na Omni → pessoa da equipe, para
//   o próximo PDF já sair ligado (o recibo não traz CPF, só o código).
// - rh/holerites/ID/PESSOA.pdf: a página do recibo de cada pessoa.
//
// Toda gravação relê e regrava com ifMatch, como a Caixinha.

import "server-only";
import { del, get, put } from "@/lib/loja";
import { forte } from "@/lib/etag";
import type { Pagamento } from "./tipos";

// em desenvolvimento a loja é a mesma da Vercel: a pasta separada não mistura teste com o de verdade
const PASTA = process.env.NODE_ENV === "production" ? "rh" : "rh-teste";
const PAGAMENTOS = `${PASTA}/pagamentos.json`;
const VINCULOS = `${PASTA}/vinculos.json`;
const arquivoHolerite = (id: string, pessoa: string) => `${PASTA}/holerites/${id}/${pessoa}.pdf`;

async function ler<T>(caminho: string): Promise<{ valor: T | null; etag?: string }> {
  const res = await get(caminho, { access: "private", useCache: false });
  if (!res || res.statusCode !== 200 || !res.stream) return { valor: null };
  return { valor: (await new Response(res.stream).json()) as T, etag: forte(res.blob.etag) };
}

async function atualizar<T>(caminho: string, vazio: () => T, mudar: (atual: T) => T): Promise<T> {
  for (let tentativa = 0; ; tentativa++) {
    const { valor, etag } = await ler<T>(caminho);
    const novo = mudar(valor ?? vazio());
    try {
      await put(caminho, JSON.stringify(novo, null, 2), {
        access: "private",
        contentType: "application/json",
        ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }),
      });
      return novo;
    } catch (erro) {
      if (tentativa >= 3) throw erro;
    }
  }
}

export async function lerPagamentos(): Promise<Pagamento[]> {
  return (await ler<Pagamento[]>(PAGAMENTOS)).valor ?? [];
}

export function atualizarPagamentos(mudar: (lista: Pagamento[]) => Pagamento[]) {
  return atualizar<Pagamento[]>(PAGAMENTOS, () => [], mudar);
}

export async function lerVinculos(): Promise<Record<string, string>> {
  return (await ler<Record<string, string>>(VINCULOS)).valor ?? {};
}

export function juntarVinculos(novos: Record<string, string>) {
  return atualizar<Record<string, string>>(VINCULOS, () => ({}), (atual) => ({ ...atual, ...novos }));
}

export async function gravarHolerite(id: string, pessoa: string, pdf: Uint8Array): Promise<void> {
  await put(arquivoHolerite(id, pessoa), new Blob([pdf as BlobPart], { type: "application/pdf" }), {
    access: "private",
    contentType: "application/pdf",
    allowOverwrite: true,
  });
}

export async function lerHolerite(id: string, pessoa: string): Promise<Uint8Array | null> {
  const res = await get(arquivoHolerite(id, pessoa), { access: "private", useCache: false });
  if (!res || res.statusCode !== 200 || !res.stream) return null;
  return new Uint8Array(await new Response(res.stream).arrayBuffer());
}

export async function apagarHolerites(id: string, pessoas: string[]): Promise<void> {
  if (pessoas.length) await del(pessoas.map((p) => arquivoHolerite(id, p)));
}
