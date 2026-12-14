"use server";

// Pedir, aprovar ou recusar e marcar o Pix de um adiantamento (ver
// lib/caixinha/adiantamento.ts). Quem pede é o login ligado à equipe da
// Caixinha; quem decide e marca, qualquer gestor.

import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { sessaoAtual } from "@/lib/acessos/sessao";
import { ehGestor } from "@/lib/notificacoes/armazem";
import { atualizarAdiantamentos, atualizarDia, lerDia, lerEquipe } from "@/lib/caixinha/armazem";
import { idDoDebito, type Adiantamento } from "@/lib/caixinha/adiantamento";
import { arredondar, turnosAbertos, type Turno } from "@/lib/caixinha/tipos";
import { hoje, somarDias } from "@/lib/posts/tipos";
import { avisarDecisao, avisarPedido } from "@/lib/notificacoes/adiantamento";

type Resposta = { ok: boolean; mensagem: string };

const FALHA = "Não consegui gravar. Tente de novo em instantes.";

function revalidar() {
  revalidatePath("/adiantamentos");
  revalidatePath("/caixinha", "layout");
  revalidatePath("/minha-caixinha");
}

export async function acaoPedirAdiantamento(valor: number): Promise<Resposta> {
  const sessao = await sessaoAtual();
  if (!sessao?.pessoa) return { ok: false, mensagem: "Seu login não está ligado a ninguém da equipe. Fale com o Bruno." };
  if (!(Number.isFinite(valor) && valor > 0 && valor < 100_000)) return { ok: false, mensagem: "Coloque o valor do adiantamento." };
  const pessoa = (await lerEquipe()).find((p) => p.id === sessao.pessoa);
  if (!pessoa) return { ok: false, mensagem: "Não achei você na equipe da Caixinha. Fale com o Bruno." };
  const novo: Adiantamento = {
    id: randomUUID(),
    pessoa: pessoa.id,
    nome: pessoa.nome,
    usuario: sessao.usuario,
    valor: arredondar(valor),
    pedidoEm: new Date().toISOString(),
    situacao: "pedido",
  };
  try {
    await atualizarAdiantamentos((lista) => (lista.some((a) => a.id === novo.id) ? lista : [...lista, novo]));
  } catch (erro) {
    console.error("adiantamento: falha ao gravar o pedido", erro);
    return { ok: false, mensagem: FALHA };
  }
  after(() => avisarPedido(novo).catch((e) => console.error("adiantamento: aviso do pedido falhou", e)));
  revalidar();
  return { ok: true, mensagem: "Pedido enviado. Você recebe um aviso quando os gestores responderem." };
}

/** Muda um adiantamento que está em `de`; devolve o adiantamento mudado ou null se ele não estava mais lá. */
async function mudar(id: string, de: Adiantamento["situacao"], mudanca: Partial<Adiantamento>): Promise<Adiantamento | null> {
  let feito: Adiantamento | null = null;
  await atualizarAdiantamentos((lista) => {
    feito = null;
    return lista.map((a) => {
      if (a.id !== id || a.situacao !== de) return a;
      feito = { ...a, ...mudanca };
      return feito;
    });
  });
  return feito;
}

export async function acaoDecidirAdiantamento(id: string, aprovar: boolean): Promise<Resposta> {
  const sessao = await sessaoAtual();
  if (!sessao || !ehGestor(sessao)) return { ok: false, mensagem: "Só os gestores aprovam adiantamento." };
  let feito: Adiantamento | null;
  try {
    feito = await mudar(id, "pedido", {
      situacao: aprovar ? "aprovado" : "recusado",
      decididoPor: sessao.usuario,
      decididoPorNome: sessao.nome,
      decididoEm: new Date().toISOString(),
    });
  } catch (erro) {
    console.error("adiantamento: falha ao gravar a decisão", erro);
    return { ok: false, mensagem: FALHA };
  }
  if (!feito) return { ok: false, mensagem: "Outro gestor já respondeu este pedido." };
  const avisar = feito;
  after(() => avisarDecisao(avisar).catch((e) => console.error("adiantamento: aviso da decisão falhou", e)));
  revalidar();
  return {
    ok: true,
    mensagem: aprovar
      ? "Aprovado. Depois do Pix, marque aqui como pago."
      : "Recusado. A pessoa recebe o aviso.",
  };
}

/**
 * Põe o débito na caixinha: no primeiro dia a partir de hoje com turno
 * aberto, no jantar se ele estiver aberto. Não repete (id fixo por adiantamento).
 */
async function lancarNaCaixinha(a: Adiantamento): Promise<{ dia: string; turno: Turno } | null> {
  const consumoId = idDoDebito(a);
  const inicio = hoje();
  for (let i = 0; i < 14; i++) {
    const data = somarDias(inicio, i);
    if (!turnosAbertos(await lerDia(data)).length) continue;
    let turno: Turno | null = null;
    await atualizarDia(data, (dia) => {
      const abertos = turnosAbertos(dia);
      const ja = dia.consumos.find((c) => c.id === consumoId);
      turno = ja ? (ja.turno ?? "jantar") : abertos.includes("jantar") ? "jantar" : (abertos[0] ?? null);
      if (ja || !turno) return dia;
      return {
        ...dia,
        consumos: [
          ...dia.consumos,
          {
            id: consumoId,
            pessoa: a.pessoa,
            valor: a.valor,
            descricao: `Adiantamento por Pix (aprovado por ${a.decididoPorNome ?? "gestor"})`,
            criadoEm: new Date().toISOString(),
            turno,
          },
        ],
      };
    });
    const t = turno as Turno | null;
    if (t) return { dia: data, turno: t };
  }
  return null;
}

export async function acaoMarcarAdiantamento(id: string, pago: boolean): Promise<Resposta> {
  const sessao = await sessaoAtual();
  if (!sessao || !ehGestor(sessao)) return { ok: false, mensagem: "Só os gestores marcam o adiantamento." };
  const marcado = { marcadoPor: sessao.nome, marcadoEm: new Date().toISOString() };
  let feito: Adiantamento | null;
  try {
    feito = await mudar(id, "aprovado", { situacao: pago ? "pago" : "naoPago", ...marcado });
  } catch (erro) {
    console.error("adiantamento: falha ao marcar", erro);
    return { ok: false, mensagem: FALHA };
  }
  if (!feito) return { ok: false, mensagem: "Este adiantamento já foi marcado." };
  if (!pago) {
    revalidar();
    return { ok: true, mensagem: "Marcado como não pago." };
  }

  const pagoAgora: Adiantamento = feito;
  try {
    const onde = await lancarNaCaixinha(pagoAgora);
    if (!onde) throw new Error("nenhum dia com turno aberto nos próximos 14 dias");
    await mudar(id, "pago", onde);
  } catch (erro) {
    console.error("adiantamento: falha ao lançar na caixinha", erro);
    // volta para aprovado: sem o débito na caixinha, não pode ficar como pago
    await mudar(id, "pago", { situacao: "aprovado", marcadoPor: undefined, marcadoEm: undefined }).catch(() => {});
    return { ok: false, mensagem: "Não consegui lançar na caixinha. Tente de novo em instantes." };
  }
  revalidar();
  return { ok: true, mensagem: "Marcado como pago. O valor sai da caixinha no próximo pagamento." };
}
