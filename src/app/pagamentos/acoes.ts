"use server";

// Os pagamentos da folha (ver lib/rh): só os sócios (e o master) leem os PDFs
// da Omni, publicam, anexam holerites, marcam como pago e excluem.

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { ehSocio, sessaoAtual } from "@/lib/acessos/sessao";
import { lerUsuarios } from "@/lib/acessos/usuarios";
import { lerEquipe } from "@/lib/caixinha/armazem";
import {
  apagarHolerites,
  atualizarPagamentos,
  gravarHolerite,
  juntarVinculos,
  lerPagamentos,
  lerVinculos,
} from "@/lib/rh/armazem";
import { cabecalhoExtrato, lerExtrato, lerRecibo, nomeBate, pareceExtrato, pareceRecibo } from "@/lib/rh/omni";
import { separarPaginas, textoDasPaginas } from "@/lib/rh/pdf";
import { ID_PAGAMENTO, type ItemPagamento, type Pagamento } from "@/lib/rh/tipos";

type Resposta = { ok: boolean; mensagem: string };

export type LinhaPrevia = {
  codigo: string;
  nomeOmni: string;
  liquido: number | null;
  /** A pessoa da equipe que o painel achou (pelo código já ligado, CPF ou nome). */
  pessoa: string | null;
};

export type Previa = {
  tipo: "extrato" | "recibo";
  /** Título sugerido, tirado do cabeçalho do PDF. */
  titulo: string;
  linhas: LinhaPrevia[];
};

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

async function socio(): Promise<string | null> {
  const s = await sessaoAtual();
  return s && ehSocio(s) ? s.nome : null;
}

type Lido =
  | { ok: false; mensagem: string }
  | { ok: true; bytes: Uint8Array; tipo: "extrato" | "recibo"; titulo: string; linhas: (LinhaPrevia & { cpf?: string; pagina?: number })[] };

/** Lê o PDF do formulário e já liga cada linha a alguém da equipe, quando dá. */
async function lerPdf(dados: FormData): Promise<Lido> {
  const arquivo = dados.get("pdf");
  if (!(arquivo instanceof File) || !arquivo.size) return { ok: false, mensagem: "Escolha o PDF da Omni." };
  if (arquivo.size > 4_000_000) return { ok: false, mensagem: "O PDF passa de 4 MB. Peça à Omni um arquivo menor." };
  const bytes = new Uint8Array(await arquivo.arrayBuffer());

  let paginas: string[];
  try {
    paginas = await textoDasPaginas(bytes);
  } catch (erro) {
    console.error("pagamentos: PDF ilegível", erro);
    return { ok: false, mensagem: "Não consegui abrir este PDF. Confira se é o arquivo que a Omni mandou." };
  }

  const [usuarios, equipe, vinculos] = await Promise.all([lerUsuarios(), lerEquipe(), lerVinculos()]);
  const ativos = equipe.filter((p) => p.ativo && !p.freelancer);
  const porCpf = new Map(usuarios.filter((u) => u.cpf && u.pessoa).map((u) => [u.cpf!, u.pessoa!]));
  const achar = (codigo: string, nome: string, cpf?: string): string | null => {
    if (cpf && porCpf.has(cpf)) return porCpf.get(cpf)!;
    if (vinculos[codigo] && equipe.some((p) => p.id === vinculos[codigo])) return vinculos[codigo];
    const pelo = ativos.filter((p) => nomeBate(p.nome, nome));
    return pelo.length === 1 ? pelo[0].id : null;
  };

  if (pareceExtrato(paginas)) {
    const linhas = lerExtrato(paginas);
    if (!linhas.length) return { ok: false, mensagem: "Não achei nenhum funcionário neste extrato." };
    const cab = cabecalhoExtrato(paginas);
    let titulo = "Pagamento";
    if (cab) {
      const mes = MESES[Number(cab.competencia.slice(5, 7)) - 1] ?? "";
      titulo = /13/.test(cab.calculo)
        ? /adiant/i.test(cab.calculo)
          ? "13º salário: 1ª parcela"
          : "13º salário: 2ª parcela"
        : /mensal/i.test(cab.calculo)
          ? `Salário de ${mes}`
          : `${cab.calculo} (${mes})`;
    }
    return {
      ok: true,
      bytes,
      tipo: "extrato",
      titulo,
      linhas: linhas.map((l) => ({ codigo: l.codigo, nomeOmni: l.nome, liquido: l.liquido, cpf: l.cpf, pessoa: achar(l.codigo, l.nome, l.cpf) })),
    };
  }
  if (pareceRecibo(paginas)) {
    const linhas = lerRecibo(paginas);
    if (!linhas.length) return { ok: false, mensagem: "Não achei nenhum recibo neste PDF." };
    const integral = paginas.some((p) => /13o\. Integral/.test(p));
    return {
      ok: true,
      bytes,
      tipo: "recibo",
      titulo: integral ? "13º salário: 2ª parcela" : "Pagamento",
      linhas: linhas.map((l) => ({ codigo: l.codigo, nomeOmni: l.nome, liquido: l.liquido, pagina: l.pagina, pessoa: achar(l.codigo, l.nome) })),
    };
  }
  return { ok: false, mensagem: "Este PDF não parece um extrato nem um recibo da Omni." };
}

export async function acaoAnalisar(dados: FormData): Promise<Resposta & { previa?: Previa }> {
  if (!(await socio())) return { ok: false, mensagem: "Só os sócios mexem nos pagamentos." };
  const lido = await lerPdf(dados);
  if (!lido.ok) return lido;
  return {
    ok: true,
    mensagem: "",
    previa: {
      tipo: lido.tipo,
      titulo: lido.titulo,
      linhas: lido.linhas.map(({ codigo, nomeOmni, liquido, pessoa }) => ({ codigo, nomeOmni, liquido, pessoa })),
    },
  };
}

/** Código da Omni → pessoa, como o sócio deixou na prévia ("" = fica de fora). */
function escolhas(dados: FormData): Record<string, string> {
  try {
    const bruto = JSON.parse(String(dados.get("pessoas") ?? "{}")) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(bruto).filter((e): e is [string, string] => typeof e[1] === "string"));
  } catch {
    return {};
  }
}

/** Guarda a página de cada pessoa do recibo. Devolve as pessoas que ganharam holerite. */
async function guardarHolerites(id: string, bytes: Uint8Array, paginas: { pessoa: string; pagina: number }[]) {
  const feitas: string[] = [];
  for (const { pessoa, pagina } of paginas) {
    await gravarHolerite(id, pessoa, await separarPaginas(bytes, [pagina]));
    feitas.push(pessoa);
  }
  return feitas;
}

export async function acaoPublicar(dados: FormData): Promise<Resposta> {
  const quem = await socio();
  if (!quem) return { ok: false, mensagem: "Só os sócios mexem nos pagamentos." };
  const titulo = String(dados.get("titulo") ?? "").trim().slice(0, 80);
  const data = String(dados.get("data") ?? "");
  const situacao = dados.get("situacao") === "pago" ? "pago" : "previsto";
  if (!titulo) return { ok: false, mensagem: "Dê um nome ao pagamento." };
  if (!DATA.test(data)) return { ok: false, mensagem: "Coloque a data do pagamento." };

  const lido = await lerPdf(dados);
  if (!lido.ok) return lido;
  const escolha = escolhas(dados);
  const equipe = new Set((await lerEquipe()).map((p) => p.id));

  const itens: ItemPagamento[] = [];
  const paginas: { pessoa: string; pagina: number }[] = [];
  const vinculos: Record<string, string> = {};
  for (const l of lido.linhas) {
    const pessoa = escolha[l.codigo] ?? "";
    if (!pessoa || !equipe.has(pessoa)) continue;
    if (l.liquido === null) return { ok: false, mensagem: `Não consegui ler o líquido de ${l.nomeOmni}. Confira o PDF.` };
    if (itens.some((i) => i.pessoa === pessoa)) return { ok: false, mensagem: "A mesma pessoa foi escolhida duas vezes." };
    itens.push({ pessoa, codigo: l.codigo, nomeOmni: l.nomeOmni, liquido: l.liquido });
    vinculos[l.codigo] = pessoa;
    if (l.pagina !== undefined) paginas.push({ pessoa, pagina: l.pagina });
  }
  if (!itens.length) return { ok: false, mensagem: "Ligue pelo menos um funcionário a alguém da equipe." };

  const id = `${data}-${randomBytes(3).toString("hex")}`;
  try {
    const comHolerite = new Set(await guardarHolerites(id, lido.bytes, paginas));
    const agora = new Date().toISOString();
    const novo: Pagamento = {
      id,
      titulo,
      data,
      situacao,
      itens: itens.map((i) => (comHolerite.has(i.pessoa) ? { ...i, holerite: true } : i)),
      criadoEm: agora,
      criadoPor: quem,
      ...(situacao === "pago" ? { pagoEm: agora, pagoPor: quem } : {}),
    };
    await atualizarPagamentos((lista) => [...lista, novo]);
    await juntarVinculos(vinculos);
  } catch (erro) {
    console.error("pagamentos: falha ao publicar", erro);
    return { ok: false, mensagem: "Não consegui gravar. Tente de novo em instantes." };
  }
  revalidatePath("/pagamentos", "layout");
  const fora = lido.linhas.length - itens.length;
  return {
    ok: true,
    mensagem: `${titulo} publicado para ${itens.length} ${itens.length === 1 ? "pessoa" : "pessoas"}${fora ? ` (${fora} ficaram de fora)` : ""}.`,
  };
}

/** Anexa os holerites (o PDF de recibos) a um pagamento que já existe, pelo código da Omni. */
export async function acaoAnexarHolerites(id: string, dados: FormData): Promise<Resposta> {
  if (!(await socio())) return { ok: false, mensagem: "Só os sócios mexem nos pagamentos." };
  if (!ID_PAGAMENTO.test(id)) return { ok: false, mensagem: "Pagamento não encontrado." };
  const pagamento = (await lerPagamentos()).find((p) => p.id === id);
  if (!pagamento) return { ok: false, mensagem: "Pagamento não encontrado." };

  const lido = await lerPdf(dados);
  if (!lido.ok) return lido;
  if (lido.tipo !== "recibo") return { ok: false, mensagem: "Para os holerites, envie o PDF dos recibos (uma página por pessoa), não o extrato." };

  const paginas: { pessoa: string; pagina: number }[] = [];
  const diferentes: string[] = [];
  for (const item of pagamento.itens) {
    const r = lido.linhas.find((l) => l.codigo === item.codigo);
    if (!r || r.pagina === undefined) continue;
    paginas.push({ pessoa: item.pessoa, pagina: r.pagina });
    if (r.liquido !== null && Math.abs(r.liquido - item.liquido) > 0.009) diferentes.push(item.nomeOmni);
  }
  if (!paginas.length) return { ok: false, mensagem: "Nenhum recibo deste PDF é de quem está neste pagamento." };

  try {
    const feitas = new Set(await guardarHolerites(id, lido.bytes, paginas));
    await atualizarPagamentos((lista) =>
      lista.map((p) =>
        p.id === id ? { ...p, itens: p.itens.map((i) => (feitas.has(i.pessoa) ? { ...i, holerite: true as const } : i)) } : p,
      ),
    );
  } catch (erro) {
    console.error("pagamentos: falha ao anexar holerites", erro);
    return { ok: false, mensagem: "Não consegui gravar. Tente de novo em instantes." };
  }
  revalidatePath("/pagamentos", "layout");
  const faltam = pagamento.itens.length - paginas.length;
  return {
    ok: diferentes.length === 0,
    mensagem:
      `Holerites anexados: ${paginas.length} de ${pagamento.itens.length}.` +
      (faltam ? ` ${faltam} sem recibo neste PDF.` : "") +
      (diferentes.length ? ` Atenção: o líquido do recibo não bate com o pagamento de ${diferentes.join(", ")}.` : ""),
  };
}

export async function acaoMarcarPago(id: string, data: string): Promise<Resposta> {
  const quem = await socio();
  if (!quem) return { ok: false, mensagem: "Só os sócios mexem nos pagamentos." };
  if (!DATA.test(data)) return { ok: false, mensagem: "Coloque a data em que foi pago." };
  try {
    await atualizarPagamentos((lista) =>
      lista.map((p) =>
        p.id === id && p.situacao === "previsto"
          ? { ...p, situacao: "pago" as const, data, pagoEm: new Date().toISOString(), pagoPor: quem }
          : p,
      ),
    );
  } catch (erro) {
    console.error("pagamentos: falha ao marcar pago", erro);
    return { ok: false, mensagem: "Não consegui gravar. Tente de novo em instantes." };
  }
  revalidatePath("/pagamentos", "layout");
  return { ok: true, mensagem: "Marcado como pago. A equipe já vê o valor e o holerite." };
}

export async function acaoExcluirPagamento(id: string): Promise<Resposta> {
  if (!(await socio())) return { ok: false, mensagem: "Só os sócios mexem nos pagamentos." };
  let apagado: Pagamento | undefined;
  try {
    await atualizarPagamentos((lista) => {
      apagado = lista.find((p) => p.id === id);
      return lista.filter((p) => p.id !== id);
    });
    if (apagado) await apagarHolerites(id, apagado.itens.filter((i) => i.holerite).map((i) => i.pessoa));
  } catch (erro) {
    console.error("pagamentos: falha ao excluir", erro);
    return { ok: false, mensagem: "Não consegui excluir. Tente de novo em instantes." };
  }
  revalidatePath("/pagamentos", "layout");
  return { ok: true, mensagem: "Pagamento excluído." };
}
