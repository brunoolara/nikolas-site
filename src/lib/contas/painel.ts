// Onde ficam as contas lançadas no painel (ver lib/contas/tipos.ts): um
// arquivo da loja (contas/painel.json), regravado com ifMatch, para duas
// pessoas gravando ao mesmo tempo não se apagarem.

import "server-only";
import { get, put } from "@/lib/loja";
import { forte } from "@/lib/etag";
import type { Painel } from "./tipos";

const PASTA = process.env.NODE_ENV === "production" ? "contas" : "contas-teste";
const ARQUIVO = `${PASTA}/painel.json`;

const vazio = (): Painel => ({ contas: [], codigos: {}, chaves: {}, fora: {} });

async function ler(): Promise<{ painel: Painel; etag?: string }> {
  const res = await get(ARQUIVO, { access: "private", useCache: false });
  if (!res || res.statusCode !== 200 || !res.stream) return { painel: vazio() };
  const dados = (await new Response(res.stream).json()) as Partial<Painel>;
  return { painel: { ...vazio(), ...dados }, etag: forte(res.blob.etag) };
}

export async function lerPainel(): Promise<Painel> {
  return (await ler()).painel;
}

/**
 * Lê, muda e grava. `mudar` devolve uma mensagem (string) para desistir sem
 * gravar. Se alguém gravou no meio, relê e tenta de novo.
 */
export async function alterarPainel(mudar: (p: Painel) => string | void): Promise<string | null> {
  for (let tentativa = 0; ; tentativa++) {
    const { painel, etag } = await ler();
    const erro = mudar(painel);
    if (typeof erro === "string") return erro;
    try {
      await put(ARQUIVO, JSON.stringify(painel), {
        access: "private",
        contentType: "application/json",
        ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }),
      });
      return null;
    } catch (e) {
      if (tentativa >= 3) throw e;
    }
  }
}

export const novoId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
