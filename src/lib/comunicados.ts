// Comunicados (pedido do Bruno em 16/12/2026): os gestores escrevem um aviso
// para todos ou para pessoas escolhidas; sai notificação no celular e, ao abrir
// o painel, a pessoa vê o comunicado numa folha que só fecha com "Estou ciente".
// Cada confirmação fica guardada com a hora: é o registro de quem leu.
//
// Um arquivo só na loja privada (comunicados/comunicados.json). A lista de
// quem deve ler é congelada no envio: quem entra na equipe depois não recebe
// os comunicados antigos.

import "server-only";
import { randomUUID } from "node:crypto";
import { cache } from "react";
import { get, put } from "@/lib/loja";
import { forte } from "@/lib/etag";

const PASTA = process.env.NODE_ENV === "production" ? "comunicados" : "comunicados-teste";
const ARQUIVO = `${PASTA}/comunicados.json`;

export type Destinatario = { usuario: string; nome: string };

export type Comunicado = {
  id: string;
  titulo: string;
  texto: string;
  /** "todos" ou pessoas escolhidas; os nomes valem para o registro. */
  alcance: "todos" | "escolhidos";
  para: Destinatario[];
  /** usuário → hora (ISO) em que tocou em "Estou ciente". */
  leituras: Record<string, string>;
  criadoEm: string;
  por: string;
  porNome: string;
};

export const TITULO_MAX = 80;
export const TEXTO_MAX = 2000;

async function ler(): Promise<{ valor: Comunicado[]; etag?: string }> {
  const res = await get(ARQUIVO, { access: "private", useCache: false });
  if (!res || res.statusCode !== 200 || !res.stream) return { valor: [] };
  return { valor: (await new Response(res.stream).json()) as Comunicado[], etag: forte(res.blob.etag) };
}

async function atualizar(mudar: (lista: Comunicado[]) => Comunicado[]): Promise<Comunicado[]> {
  for (let tentativa = 0; ; tentativa++) {
    const { valor, etag } = await ler();
    const nova = mudar(valor);
    try {
      await put(ARQUIVO, JSON.stringify(nova, null, 2), {
        access: "private",
        contentType: "application/json",
        ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }),
      });
      return nova;
    } catch (erro) {
      if (tentativa >= 4) throw erro;
      // outra gravação passou na frente: espera um pouco e lê de novo
      await new Promise((r) => setTimeout(r, 150 + Math.random() * 300 * (tentativa + 1)));
    }
  }
}

/** Todos, do mais novo para o mais velho. Uma leitura por página (o sino e a folha usam a mesma). */
export const lerComunicados = cache(async (): Promise<Comunicado[]> =>
  (await ler()).valor.sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)),
);

/** Os que a pessoa recebeu, do mais novo para o mais velho. */
export async function comunicadosDe(usuario: string): Promise<Comunicado[]> {
  return (await lerComunicados()).filter((c) => c.para.some((d) => d.usuario === usuario));
}

/** Os que a pessoa ainda não confirmou, do mais velho para o mais novo (a folha mostra nessa ordem). */
export async function pendentesDe(usuario: string): Promise<Comunicado[]> {
  return (await comunicadosDe(usuario)).filter((c) => !c.leituras[usuario]).reverse();
}

export async function criarComunicado(c: Omit<Comunicado, "id" | "leituras" | "criadoEm">): Promise<Comunicado> {
  const novo: Comunicado = { ...c, id: randomUUID(), leituras: {}, criadoEm: new Date().toISOString() };
  await atualizar((lista) => [...lista, novo]);
  return novo;
}

/** Guarda a confirmação; a primeira hora vale (tocar de novo não muda). */
export async function confirmarLeitura(id: string, usuario: string): Promise<boolean> {
  let achou = false;
  await atualizar((lista) =>
    lista.map((c) => {
      if (c.id !== id || !c.para.some((d) => d.usuario === usuario)) return c;
      achou = true;
      return c.leituras[usuario] ? c : { ...c, leituras: { ...c.leituras, [usuario]: new Date().toISOString() } };
    }),
  );
  return achou;
}

export async function excluirComunicado(id: string): Promise<void> {
  await atualizar((lista) => lista.filter((c) => c.id !== id));
}
