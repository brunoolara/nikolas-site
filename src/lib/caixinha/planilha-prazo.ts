// A planilha das contas a prazo da Takeat (Cadastros › Contas a prazo ›
// Baixar planilha), lida sem biblioteca: o .xlsx é um zip com XML dentro.
// Uma aba só, com um bloco por conta: a linha "Nome - (35) 99999-9999",
// as linhas de movimento (data, comanda, valor: negativo é consumo; positivo
// e sem comanda é quitação) ou "Sem consumo", e uma linha vazia.

import "server-only";
import { inflateRawSync } from "node:zlib";
import { arredondar } from "./tipos";

/** Uma conta da planilha e o que foi comprado nela (o valor vem positivo). */
export type ContaPlanilha = { nome: string; consumos: { data: string; comanda: number; valor: number }[] };

/** Os arquivos do zip que `quero` pede, já descompactados. */
function abrirZip(zip: Buffer, quero: (nome: string) => boolean): Map<string, string> {
  // o fim do diretório central fica nos últimos 64 KB
  let fim = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65_557); i--)
    if (zip.readUInt32LE(i) === 0x06054b50) {
      fim = i;
      break;
    }
  if (fim < 0) throw new Error("não é um arquivo .xlsx");
  const arquivos = new Map<string, string>();
  let p = zip.readUInt32LE(fim + 16);
  for (let n = zip.readUInt16LE(fim + 10); n > 0; n--) {
    if (zip.readUInt32LE(p) !== 0x02014b50) throw new Error("arquivo .xlsx quebrado");
    const metodo = zip.readUInt16LE(p + 10);
    const tamanho = zip.readUInt32LE(p + 20);
    const [lNome, lExtra, lComentario] = [zip.readUInt16LE(p + 28), zip.readUInt16LE(p + 30), zip.readUInt16LE(p + 32)];
    const local = zip.readUInt32LE(p + 42);
    const nome = zip.toString("utf8", p + 46, p + 46 + lNome);
    if (quero(nome)) {
      const inicio = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const dados = zip.subarray(inicio, inicio + tamanho);
      arquivos.set(nome, (metodo === 8 ? inflateRawSync(dados, { maxOutputLength: 20 << 20 }) : dados).toString("utf8"));
    }
    p += 46 + lNome + lExtra + lComentario;
  }
  return arquivos;
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const texto = (xml: string) =>
  xml.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
    e[0] !== "#" ? (ENTIDADES[e] ?? m) : String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))),
  );
/** O texto de um <si> ou <is>: os <t> juntos. */
const textoRico = (xml: string) => texto([...xml.matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]).join(""));

/** As linhas da aba: coluna ("A", "B"...) → texto da célula. */
function linhas(aba: string, compartilhados: string[]): Record<string, string>[] {
  return [...aba.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map((r) => {
    const celulas: Record<string, string> = {};
    for (const c of (r[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const coluna = /\br="([A-Z]+)/.exec(c[1])?.[1];
      if (!coluna) continue;
      const tipo = /\bt="([^"]*)"/.exec(c[1])?.[1];
      const dentro = c[2] ?? "";
      const v = /<v>([^<]*)<\/v>/.exec(dentro)?.[1];
      celulas[coluna] = (
        tipo === "s" ? (compartilhados[Number(v)] ?? "") : tipo === "inlineStr" ? textoRico(dentro) : texto(v ?? "")
      ).trim();
    }
    return celulas;
  });
}

const DATA_BR = /^(\d{2})\/(\d{2})\/(\d{4})$/;

/** As contas da planilha, com os consumos (linhas com comanda e valor negativo). */
export function lerPlanilhaPrazo(arquivo: Buffer): ContaPlanilha[] {
  const xml = abrirZip(arquivo, (n) => n === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const abas = [...xml.keys()].filter((n) => n.startsWith("xl/worksheets/")).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  if (!abas.length) throw new Error("a planilha não tem abas");
  const compartilhados = [...(xml.get("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textoRico(m[1]));

  const contas: ContaPlanilha[] = [];
  let atual: ContaPlanilha | null = null;
  for (const { A: a = "", B: b = "", C: c = "" } of linhas(xml.get(abas[0])!, compartilhados)) {
    const d = DATA_BR.exec(a);
    if (d) {
      const valor = Number(c);
      const comanda = Number(b);
      if (atual && valor < 0 && Number.isInteger(comanda) && comanda > 0)
        atual.consumos.push({ data: `${d[3]}-${d[2]}-${d[1]}`, comanda, valor: arredondar(-valor) });
      continue;
    }
    // o nome da conta vem sozinho na linha, com o telefone depois do último " - "
    if (!a || b || c || /^sem consumo$/i.test(a)) continue;
    const traco = a.lastIndexOf(" - ");
    atual = { nome: (traco > 0 ? a.slice(0, traco) : a).trim(), consumos: [] };
    contas.push(atual);
  }
  return contas;
}
