"use server";

// Tudo que muda a Caixinha. Quem tem a área "caixinha" mexe; dia fechado não
// muda mais até ser reaberto. Os dias se fecham num pagamento (um dia só ou
// um período). Desde 15/11/2026 um dia ou turno esquecido pode ser fechado
// depois de dias mais novos (pago hoje o que ficou de ontem): o saldo
// negativo é descontado no pagamento que for feito primeiro. Reabrir segue
// em ordem de pagamento: só o último feito.
// Um turno também pode ser pago sozinho; aí só o outro turno segue aberto, e
// pagar o outro fecha o dia. Só o último pagamento feito pode ser reaberto.
//
// A tela do PC do restaurante (área "caixinha-turno") só chega às ações do
// fim do arquivo: marcar presença e pagar o turno de agora, com o dia e o
// turno conferidos aqui pelo relógio.

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { avisarFechamento, type Fechamento } from "@/lib/notificacoes/caixinha";
import { curto } from "@/lib/caixinha/periodo";
import { conferirChavePix, resumoChave } from "@/lib/caixinha/pix";
import { registrar } from "@/lib/registro";
import { sessaoAtual } from "@/lib/acessos/sessao";
import type { Resultado } from "@/lib/acessos/acoes";
import { DATA, hoje, rotuloData } from "@/lib/posts/tipos";
import {
  apagarPagamento,
  atualizarDia,
  atualizarEquipe,
  atualizarEstado,
  gravarEstado,
  gravarPagamento,
  gravarPixDe,
  gravarValorDiaria,
  lerAjustes,
  lerDia,
  lerEquipe,
  lerEstado,
  lerPagamento,
} from "@/lib/caixinha/armazem";
import { comandaAPrazo, corteDoTurno, cortesDoDia, taxasDoPeriodo, type TaxaTakeat } from "@/lib/caixinha/takeat";
import { lerPlanilhaPrazo, type ContaPlanilha } from "@/lib/caixinha/planilha-prazo";
import { porNoPc, responsaveis } from "@/lib/caixinha/responsaveis";
import { turnoDoPc } from "@/lib/caixinha/turno-pc";
import {
  arredondar,
  CONTA_FUNCIONARIO,
  contaTakeat,
  contasAQuitar,
  diasEntre,
  idPagamento,
  juntarAQuitar,
  juntarPartes,
  MAX_DIAS_PAGAMENTO,
  PAGAMENTO_ID,
  partesDoDia,
  pctPadrao,
  PRAZO_DESDE,
  reais,
  ROTULO_TURNO,
  somarPagamento,
  TURNOS,
  turnoDoConsumo,
  turnosAbertos,
  type Consumo,
  type Cortes,
  type Dia,
  type Estado,
  type ParteDia,
  type Pessoa,
  type Presenca,
  type Turno,
} from "@/lib/caixinha/tipos";

const FALHA = "Não consegui gravar. Tente de novo em instantes.";

/**
 * Avisa no celular quem recebe e quem acompanha o total (lib/notificacoes/caixinha).
 * Depois da resposta: o fechamento não espera, e falha no push não volta para quem fechou.
 */
function avisarDepois(f: Fechamento) {
  after(() => avisarFechamento(f).catch((erro) => console.error("caixinha: falha ao avisar no celular", erro)));
}

/**
 * "Não pago no dia": avisa o que cada um tem a receber dos turnos encerrados
 * e o total a pagar. Usa a taxa guardada no encerramento; sem ela (a Takeat
 * não respondeu e ninguém digitou) não há valor para avisar. O saldo negativo
 * de dias anteriores fica para o pagamento; o consumo do turno já sai.
 */
function avisarNaoPagoDepois(data: string, turnos: Turno[], por: string) {
  after(async () => {
    try {
      const [dia, equipe] = await Promise.all([lerDia(data), lerEquipe()]);
      const taxa: Record<Turno, number> = { almoco: 0, jantar: 0 };
      const cortes: Cortes = {};
      for (const t of turnos) {
        const guardada = dia.turnos[t].encerrado?.taxa;
        if (guardada == null) {
          console.error(`caixinha: ${t} de ${data} encerrado sem taxa, aviso não enviado`);
          return;
        }
        taxa[t] = guardada;
        cortes[t] = dia.turnos[t].encerrado?.corte ?? null;
      }
      const linhas = somarPagamento([partesDoDia(dia, taxa, equipe, turnos, cortes)], {});
      await avisarFechamento({
        id: `nao-pago-${data}-${turnos.join("-")}`,
        oQue: `${turnos.length === 1 ? ROTULO_TURNO[turnos[0]] : "Almoço e jantar"} de ${curto(data)}`,
        linhas,
        por,
        situacao: "a-pagar",
        ...(turnos.length === 1 ? { turno: turnos[0] } : {}),
      });
    } catch (erro) {
      console.error("caixinha: falha ao avisar o não pago no celular", erro);
    }
  });
}

const somaPartes = (partes: ParteDia[]) => arredondar(partes.reduce((s, p) => s + p.almoco + p.jantar, 0));

/** "Almoço de qua, 25/11" ou "Almoço e jantar de qua, 25/11": os turnos que tiveram taxa. */
function nomeDoDia(data: string, partes: ParteDia[]): string {
  const turnos = TURNOS.filter((t) => partes.some((p) => p[t] > 0));
  return `${turnos.length === 1 ? ROTULO_TURNO[turnos[0]] : "Almoço e jantar"} de ${curto(data)}`;
}

async function quem(): Promise<string | null> {
  const sessao = await sessaoAtual();
  return sessao?.areas.includes("caixinha") ? sessao.nome : null;
}

/** Quem está no PC do restaurante (ou alguém com a Caixinha inteira). */
async function quemNoPc(): Promise<string | null> {
  const sessao = await sessaoAtual();
  return sessao?.areas.includes("caixinha") || sessao?.areas.includes("caixinha-turno") ? sessao.nome : null;
}

const turnoValido = (t: string): t is Turno => (TURNOS as string[]).includes(t);

/** Muda um dia aberto. Com `turno`, recusa se aquele turno já foi pago. */
async function mexerNoDia(
  data: string,
  mudar: (dia: Dia) => Dia,
  turno?: Turno | ((dia: Dia) => Turno | undefined),
  autorizado: () => Promise<string | null> = quem,
): Promise<Resultado> {
  if (!(await autorizado())) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  if (!DATA.test(data)) return { ok: false, mensagem: "Dia inválido." };
  try {
    let fechado = false;
    let pago: Turno | null = null;
    await atualizarDia(data, (dia) => {
      if (dia.fechamento) {
        fechado = true;
        return dia;
      }
      const t = typeof turno === "function" ? turno(dia) : turno;
      if (t && dia.turnoPago?.turno === t) {
        pago = t;
        return dia;
      }
      return mudar(dia);
    });
    if (fechado) return { ok: false, mensagem: "Este dia já foi fechado. Reabra para mudar." };
    const turnoPago = pago as Turno | null;
    if (turnoPago)
      return { ok: false, mensagem: `O ${ROTULO_TURNO[turnoPago].toLowerCase()} já foi pago. Reabra para mudar.` };
    revalidatePath("/caixinha", "layout");
    revalidatePath("/caixinha-turno");
    return { ok: true, mensagem: "" };
  } catch (erro) {
    console.error("caixinha: falha ao gravar o dia", erro);
    return { ok: false, mensagem: FALHA };
  }
}

// ---------------------------------------------------------------- diária
// A diária é da casa e não entra na caixinha (Bruno, 07/12/2026): liga e
// desliga mesmo com o turno ou o dia da caixinha já pagos. Só a diária que o
// gestor já marcou como paga (aba Diárias) fica travada.

const DIARIA_PAGA = "A diária dessa pessoa neste turno já foi paga. Para mudar, desfaça o pagamento na aba Diárias.";
const DIARIA_PAGA_PC = "A diária dessa pessoa já foi paga. Para mudar, fale com o Bruno.";

type DeuDiaria = "ok" | "fora" | "paga";

const resultadoDiaria = (deu: DeuDiaria, paga: string): Resultado =>
  deu === "ok"
    ? { ok: true, mensagem: "" }
    : { ok: false, mensagem: deu === "paga" ? paga : "Marque a pessoa no turno antes." };

/** A presença nova; com `diaria` (freelancer padrão), já com a diária. */
const novaPresenca = (id: string, pct: number, diaria: number): Presenca => (diaria ? { id, pct, diaria } : { id, pct });

/** O valor da diária para quem é freelancer padrão; 0 para os outros. */
async function diariaPadraoDe(pessoa: string): Promise<number> {
  const p = (await lerEquipe()).find((x) => x.id === pessoa);
  return p?.freelancerPadrao ? (await lerAjustes()).diaria : 0;
}

/** Liga (com o valor) ou desliga (null) a diária de quem está no turno. A já ligada não muda de valor. */
function mudarDiaria(dia: Dia, turno: Turno, pessoa: string, valor: number | null): { dia: Dia; deu: DeuDiaria } {
  const lista = dia.turnos[turno].presencas;
  const atual = lista.find((p) => p.id === pessoa);
  if (!atual) return { dia, deu: "fora" };
  if (atual.diariaPaga) return { dia, deu: "paga" };
  if (valor ? atual.diaria : !atual.diaria) return { dia, deu: "ok" };
  const nova = lista.map((p) => {
    if (p.id !== pessoa) return p;
    const copia = { ...p };
    if (valor) copia.diaria = valor;
    else delete copia.diaria;
    return copia;
  });
  return { dia: { ...dia, turnos: { ...dia.turnos, [turno]: { ...dia.turnos[turno], presencas: nova } } }, deu: "ok" };
}

/** Marca, muda o % ou (com pct null) tira alguém do turno. */
export async function acaoPresenca(data: string, turno: string, pessoa: string, pct: number | null) {
  if (!turnoValido(turno)) return { ok: false, mensagem: "Turno inválido." };
  if (pct !== null && !(Number.isFinite(pct) && pct >= 1 && pct <= 100))
    return { ok: false, mensagem: "O % vai de 1 a 100." };
  const diaria = pct !== null ? await diariaPadraoDe(pessoa) : 0;
  let paga = false;
  const r = await mexerNoDia(data, (dia) => {
    const antes = dia.turnos[turno].presencas.find((p) => p.id === pessoa);
    // desmarcar tira a diária, menos a já paga
    if (pct === null && antes?.diariaPaga) {
      paga = true;
      return dia;
    }
    const lista = dia.turnos[turno].presencas.filter((p) => p.id !== pessoa);
    // mudar o % não mexe na diária
    if (pct !== null) lista.push(antes ? { ...antes, pct: Math.round(pct) } : novaPresenca(pessoa, Math.round(pct), diaria));
    return { ...dia, turnos: { ...dia.turnos, [turno]: { ...dia.turnos[turno], presencas: lista } } };
  }, turno);
  return r.ok && paga ? { ok: false, mensagem: DIARIA_PAGA } : r;
}

/** Liga ou desliga a diária de quem está marcado no turno (Caixinha dos gestores). */
export async function acaoDiaria(data: string, turno: string, pessoa: string, ligada: boolean): Promise<Resultado> {
  if (!(await quem())) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  if (!DATA.test(data) || !turnoValido(turno)) return { ok: false, mensagem: "Turno inválido." };
  const valor = ligada ? (await lerAjustes()).diaria : null;
  let deu = "ok" as DeuDiaria;
  try {
    await atualizarDia(data, (dia) => {
      const m = mudarDiaria(dia, turno, pessoa, valor);
      deu = m.deu;
      return m.dia;
    });
  } catch (erro) {
    console.error("caixinha: falha ao gravar a diária", erro);
    return { ok: false, mensagem: FALHA };
  }
  revalidatePath("/caixinha", "layout");
  revalidatePath("/caixinha-turno");
  return resultadoDiaria(deu, DIARIA_PAGA);
}

/** "AAAA-MM-DD:almoco": um turno de um dia, nas ações das diárias. */
const ITEM_DIARIA = /^(\d{4}-\d{2}-\d{2}):(almoco|jantar)$/;

/** Os turnos pedidos, por dia (null se algum veio errado). */
function turnosPorDia(itens: string[]): Map<string, Turno[]> | null {
  if (!itens.length || itens.length > 400) return null;
  const mapa = new Map<string, Turno[]>();
  for (const i of itens) {
    const m = ITEM_DIARIA.exec(i);
    if (!m) return null;
    mapa.set(m[1], [...(mapa.get(m[1]) ?? []), m[2] as Turno]);
  }
  return mapa;
}

/**
 * Passa por cada diária da pessoa nos turnos pedidos e troca as que `mudar`
 * aceitar (devolve a presença nova, ou null para deixar como está). Conta o
 * que mudou; a conta recomeça se a gravação for repetida.
 */
async function mexerNasDiarias(
  pessoa: string,
  itens: string[],
  mudar: (p: Presenca & { diaria: number }) => Presenca | null,
): Promise<{ quantas: number; total: number } | null> {
  const dias = turnosPorDia(itens);
  if (!dias) return null;
  let quantas = 0;
  let total = 0;
  for (const [data, turnos] of dias) {
    let n = 0;
    let v = 0;
    await atualizarDia(data, (dia) => {
      n = 0;
      v = 0;
      const novo: Dia = { ...dia, turnos: { ...dia.turnos } };
      for (const t of turnos)
        novo.turnos[t] = {
          ...dia.turnos[t],
          presencas: dia.turnos[t].presencas.map((p) => {
            const trocada = p.id === pessoa && p.diaria ? mudar({ ...p, diaria: p.diaria }) : null;
            if (!trocada) return p;
            n += 1;
            v += p.diaria ?? 0;
            return trocada;
          }),
        };
      return n ? novo : dia;
    });
    quantas += n;
    total += v;
  }
  return { quantas, total: arredondar(total) };
}

const qtasDiarias = (n: number) => (n === 1 ? "1 diária" : `${n} diárias`);

/**
 * "Paguei" na aba Diárias: marca como pagas as diárias da pessoa nos turnos
 * pedidos. Só as que ainda têm diária e não foram pagas; todas levam o mesmo
 * momento, que é o que o "Desfazer" usa para achar este pagamento.
 */
export async function acaoPagarDiarias(pessoa: string, itens: string[]): Promise<Resultado> {
  const por = await quem();
  if (!por) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  const em = new Date().toISOString();
  try {
    const r = await mexerNasDiarias(pessoa, itens, (p) => (p.diariaPaga ? null : { ...p, diariaPaga: { em, por } }));
    if (!r) return { ok: false, mensagem: "Pedido inválido." };
    revalidatePath("/caixinha", "layout");
    if (!r.quantas) return { ok: false, mensagem: "Essas diárias já estavam pagas ou foram tiradas. A tela foi atualizada." };
    return { ok: true, mensagem: `${qtasDiarias(r.quantas)} de ${reais(r.total)} ${r.quantas === 1 ? "marcada como paga" : "marcadas como pagas"}.` };
  } catch (erro) {
    console.error("caixinha: falha ao marcar as diárias como pagas", erro);
    revalidatePath("/caixinha", "layout");
    return { ok: false, mensagem: `${FALHA} Confira na tela o que ficou marcado.` };
  }
}

/** Desfaz um "Paguei": as diárias daquele momento voltam a ficar a pagar. */
export async function acaoDesfazerDiarias(pessoa: string, em: string, itens: string[]): Promise<Resultado> {
  if (!(await quem())) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  try {
    const r = await mexerNasDiarias(pessoa, itens, (p) => {
      if (p.diariaPaga?.em !== em) return null;
      const copia = { ...p };
      delete copia.diariaPaga;
      return copia;
    });
    if (!r) return { ok: false, mensagem: "Pedido inválido." };
    revalidatePath("/caixinha", "layout");
    if (!r.quantas) return { ok: false, mensagem: "Esse pagamento já tinha sido desfeito. A tela foi atualizada." };
    return { ok: true, mensagem: `Desfeito: ${qtasDiarias(r.quantas)} voltaram a ficar a pagar.` };
  } catch (erro) {
    console.error("caixinha: falha ao desfazer o pagamento das diárias", erro);
    revalidatePath("/caixinha", "layout");
    return { ok: false, mensagem: `${FALHA} Confira na tela o que ficou marcado.` };
  }
}

/** Põe no turno todos os ativos que ainda não estão, cada um com o % padrão dele. */
export async function acaoTodosPresentes(data: string, turno: string) {
  if (!turnoValido(turno)) return { ok: false, mensagem: "Turno inválido." };
  const equipe = (await lerEquipe()).filter((p) => p.ativo);
  const diaria = equipe.some((p) => p.freelancerPadrao) ? (await lerAjustes()).diaria : 0;
  return mexerNoDia(data, (dia) => {
    const atuais = dia.turnos[turno].presencas;
    const novos = equipe
      .filter((p) => !atuais.some((a) => a.id === p.id))
      .map((p) => novaPresenca(p.id, pctPadrao(p, data), p.freelancerPadrao ? diaria : 0));
    return {
      ...dia,
      turnos: { ...dia.turnos, [turno]: { ...dia.turnos[turno], presencas: [...atuais, ...novos] } },
    };
  }, turno);
}

/** Taxa do turno digitada à mão; null volta a usar a da Takeat. */
export async function acaoTaxaManual(data: string, turno: string, valor: number | null) {
  if (!turnoValido(turno)) return { ok: false, mensagem: "Turno inválido." };
  if (valor !== null && !(Number.isFinite(valor) && valor >= 0)) return { ok: false, mensagem: "Valor inválido." };
  return mexerNoDia(data, (dia) => ({
    ...dia,
    turnos: { ...dia.turnos, [turno]: { ...dia.turnos[turno], taxaManual: valor === null ? null : arredondar(valor) } },
  }), turno);
}

/** Valor adicional do turno (só na Caixinha dos gestores); null ou 0 tira. */
export async function acaoAdicional(data: string, turno: string, valor: number | null, delivery: boolean) {
  if (!turnoValido(turno)) return { ok: false, mensagem: "Turno inválido." };
  if (valor !== null && !(Number.isFinite(valor) && valor >= 0)) return { ok: false, mensagem: "Valor inválido." };
  return mexerNoDia(data, (dia) => {
    const novo = { ...dia.turnos[turno] };
    if (valor) novo.adicional = { valor: arredondar(valor), delivery: Boolean(delivery) };
    else delete novo.adicional;
    return { ...dia, turnos: { ...dia.turnos, [turno]: novo } };
  }, turno);
}

/**
 * Põe um freelancer no turno, com 100% e a diária ligada (dá para desligar).
 * Quem já trabalhou como freelancer volta com o mesmo cadastro (mesmo nome);
 * nome de alguém da equipe é recusado.
 */
export async function acaoFreelancer(data: string, turno: string, nome: string): Promise<Resultado> {
  if (!turnoValido(turno)) return { ok: false, mensagem: "Turno inválido." };
  if (!(await quem())) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  const limpo = nome.trim().replace(/\s+/g, " ");
  if (!limpo) return { ok: false, mensagem: "Coloque o nome do freelancer." };
  try {
    const mesmo = (p: Pessoa) => p.nome.toLowerCase() === limpo.toLowerCase();
    const atual = (await lerEquipe()).find(mesmo);
    if (atual && !atual.freelancer)
      return { ok: false, mensagem: `${atual.nome} é da equipe: marque na lista do turno.` };
    let id = atual?.id;
    if (!id) {
      const novo: Pessoa = { id: randomUUID(), nome: limpo, ativo: false, criadoEm: new Date().toISOString(), freelancer: true };
      // gravado ao mesmo tempo por outra tela: fica o que chegou primeiro
      const equipe = await atualizarEquipe((e) => (e.some(mesmo) ? e : [...e, novo]));
      id = equipe.find(mesmo)!.id;
    }
    const pessoa = id;
    const { diaria } = await lerAjustes();
    return mexerNoDia(data, (dia) => {
      const lista = dia.turnos[turno].presencas;
      if (lista.some((p) => p.id === pessoa)) return dia;
      const nova = [...lista, { id: pessoa, pct: 100, diaria }];
      return { ...dia, turnos: { ...dia.turnos, [turno]: { ...dia.turnos[turno], presencas: nova } } };
    }, turno);
  } catch (erro) {
    console.error("caixinha: falha ao gravar o freelancer", erro);
    return { ok: false, mensagem: FALHA };
  }
}

export async function acaoAdicionarConsumo(data: string, pessoa: string, valor: number, descricao: string, turno: string) {
  if (!turnoValido(turno)) return { ok: false, mensagem: "Escolha o turno do consumo." };
  if (!(Number.isFinite(valor) && valor > 0)) return { ok: false, mensagem: "Coloque o valor do consumo." };
  const equipe = await lerEquipe();
  if (!equipe.some((p) => p.id === pessoa)) return { ok: false, mensagem: "Escolha quem consumiu." };
  return mexerNoDia(data, (dia) => ({
    ...dia,
    consumos: [
      ...dia.consumos,
      {
        id: randomUUID(),
        pessoa,
        valor: arredondar(valor),
        descricao: descricao.trim(),
        criadoEm: new Date().toISOString(),
        turno,
      },
    ],
  }), turno);
}

export async function acaoRemoverConsumo(data: string, id: string) {
  return mexerNoDia(
    data,
    (dia) => ({ ...dia, consumos: dia.consumos.filter((c) => c.id !== id) }),
    (dia) => {
      const c = dia.consumos.find((x) => x.id === id);
      return c ? turnoDoConsumo(c) : undefined;
    },
  );
}

/**
 * A taxa de cada turno de cada dia, como vai no fechamento: a digitada, senão
 * a da Takeat; turno sem ninguém e sem taxa fica com zero. Só olha os turnos
 * que vão ser pagos (os outros ficam com zero). Devolve o motivo se algum dia
 * não puder fechar. `cortes`: a parte de cada taxa que entra no delivery.
 */
async function taxasParaFechar(
  dias: Dia[],
  turnosDe: (dia: Dia) => Turno[] = turnosAbertos,
): Promise<
  | { ok: true; taxas: Map<string, Record<Turno, number>>; cortes: Map<string, Cortes> }
  | { ok: false; mensagem: string }
> {
  const precisam = dias.filter((d) => turnosDe(d).some((t) => d.turnos[t].taxaManual === null)).map((d) => d.data);
  // no fechamento hoje e ontem são buscados de novo, sem a memória de alguns minutos
  const takeat = precisam.length ? await taxasDoPeriodo(precisam, true) : new Map<string, TaxaTakeat>();
  const taxas = new Map<string, Record<Turno, number>>();
  const cortes = new Map<string, Cortes>();
  for (const dia of dias) {
    const tk = takeat.get(dia.data);
    cortes.set(dia.data, cortesDoDia(dia, tk, turnosDe(dia)));
    const taxa: Record<Turno, number> = { almoco: 0, jantar: 0 };
    for (const t of turnosDe(dia)) {
      const manual = dia.turnos[t].taxaManual;
      const ninguem = !dia.turnos[t].presencas.some((p) => p.pct > 0);
      const quando = `${ROTULO_TURNO[t]} de ${rotuloData(dia.data)}`;
      if (manual !== null) taxa[t] = manual;
      else if (tk?.ok) taxa[t] = tk.taxa[t];
      // turno sem ninguém (domingo à noite, por exemplo) não precisa de taxa
      else if (ninguem) taxa[t] = 0;
      else
        return {
          ok: false,
          mensagem: `${quando}: sem a taxa da Takeat (${tk && !tk.ok ? tk.motivo : "sem resposta"}). Digite a taxa à mão nesse dia.`,
        };
      if (ninguem && (taxa[t] > 0 || dia.turnos[t].adicional))
        return { ok: false, mensagem: `${quando} teve taxa e ninguém marcado. Marque quem trabalhou antes de fechar.` };
    }
    taxas.set(dia.data, taxa);
  }
  return { ok: true, taxas, cortes };
}

/**
 * Fecha e paga os dias de `ini` a `fim`: congela a taxa e as partes de cada
 * dia, soma tudo num pagamento só e passa os saldos negativos adiante.
 */
export async function acaoFecharPeriodo(ini: string, fim: string): Promise<Resultado> {
  const nome = await quem();
  if (!nome) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  return fecharPeriodo(nome, ini, fim);
}

async function fecharPeriodo(nome: string, ini: string, fim: string): Promise<Resultado> {
  if (!DATA.test(ini) || !DATA.test(fim) || ini > fim) return { ok: false, mensagem: "Período inválido." };
  const datas = diasEntre(ini, fim);
  if (datas.length > MAX_DIAS_PAGAMENTO)
    return { ok: false, mensagem: `Um pagamento cobre no máximo ${MAX_DIAS_PAGAMENTO} dias.` };
  if (fim > hoje()) return { ok: false, mensagem: "O período não pode passar de hoje." };

  try {
    const [dias, estado, equipe] = await Promise.all([Promise.all(datas.map(lerDia)), lerEstado(), lerEquipe()]);
    const jaFechado = dias.find((d) => d.fechamento);
    if (jaFechado) return { ok: false, mensagem: `${rotuloData(jaFechado.data)} já está fechado.` };

    const r = await taxasParaFechar(dias);
    if (!r.ok) return r;

    const id = idPagamento(ini, fim);
    const em = new Date().toISOString();
    // dia com um turno já pago: entra só o outro turno
    const partes = dias.map((d) =>
      partesDoDia(d, r.taxas.get(d.data)!, equipe, turnosAbertos(d), r.cortes.get(d.data)),
    );
    const linhas = somarPagamento(partes, estado.saldos);
    const saldos = saldosDepois(estado, linhas);
    // o Prazo da equipe descontado agora fica esperando a baixa na Takeat
    const quitar = dias.flatMap((d) => contasAQuitar(d, turnosAbertos(d), id, equipe));

    await gravarPagamento({
      id,
      ini,
      fim,
      dias: datas,
      em,
      por: nome,
      linhas,
      saldosAntes: estado.saldos,
      fechadoAntes: estado.ultimoFechado,
    });
    let corrida = false;
    await Promise.all(
      dias.map((d, i) =>
        atualizarDia(d.data, (atual) => {
          if (atual.fechamento || atual.turnoPago?.pagamento !== d.turnoPago?.pagamento) {
            corrida = true;
            return atual;
          }
          const tp = atual.turnoPago;
          const taxa = { ...r.taxas.get(d.data)! };
          if (tp) taxa[tp.turno] = tp.taxa;
          return {
            ...atual,
            fechamento: { em, por: nome, taxa, partes: tp ? juntarPartes(tp.partes, partes[i]) : partes[i], pagamento: id },
          };
        }),
      ),
    );
    if (corrida) return { ok: false, mensagem: "Alguém fechou um destes dias agora há pouco. Confira antes de pagar." };
    await gravarEstado({
      ...estado,
      saldos,
      // fechar um dia antigo não volta o "último dia fechado" para trás
      ultimoFechado: estado.ultimoFechado && estado.ultimoFechado > fim ? estado.ultimoFechado : fim,
      pagamentos: [...(estado.pagamentos ?? []).filter((p) => p !== id), id],
      quitar: juntarAQuitar(estado.quitar, quitar),
    });
    // um dia só: se um turno já tinha sido pago, este fechamento completou o dia
    const tp = datas.length === 1 ? dias[0].turnoPago : undefined;
    // um dia só com um turno trabalhado e pago na hora: aviso do turno; o resto é acumulado
    const comGente = datas.length === 1 ? turnosAbertos(dias[0]).filter((t) => dias[0].turnos[t].presencas.some((p) => p.pct > 0)) : [];
    const turnoAvulso = comGente.length === 1 && !dias[0].turnos[comGente[0]].encerrado ? comGente[0] : undefined;
    avisarDepois({
      id,
      oQue: datas.length === 1 ? nomeDoDia(ini, partes[0]) : `De ${curto(ini)} a ${curto(fim)}`,
      linhas,
      por: nome,
      ...(turnoAvulso ? { turno: turnoAvulso } : {}),
      ...(tp ? { totalDoDia: somaPartes(juntarPartes(tp.partes, partes[0])) } : {}),
    });
    revalidatePath("/caixinha", "layout");
    revalidatePath("/caixinha-turno");
    return { ok: true, mensagem: datas.length === 1 ? "Dia fechado." : `${datas.length} dias fechados e pagos.` };
  } catch (erro) {
    console.error("caixinha: falha ao fechar", erro);
    return { ok: false, mensagem: FALHA };
  }
}

export async function acaoFecharDia(data: string): Promise<Resultado> {
  return acaoFecharPeriodo(data, data);
}

const saldosDepois = (estado: Estado, linhas: ReturnType<typeof somarPagamento>) => {
  const saldos = { ...estado.saldos };
  for (const l of linhas) {
    if (l.novoSaldo < 0) saldos[l.pessoa] = l.novoSaldo;
    else delete saldos[l.pessoa];
  }
  return saldos;
};

/**
 * Fecha e paga um turno sozinho: congela a taxa e as partes do turno e o
 * consumo lançado nele. Se o outro turno já foi pago, fecha o dia.
 */
export async function acaoFecharTurno(data: string, turno: string): Promise<Resultado> {
  const nome = await quem();
  if (!nome) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  return fecharTurno(nome, data, turno);
}

async function fecharTurno(nome: string, data: string, turno: string): Promise<Resultado> {
  if (!DATA.test(data)) return { ok: false, mensagem: "Dia inválido." };
  if (!turnoValido(turno)) return { ok: false, mensagem: "Turno inválido." };
  if (data > hoje()) return { ok: false, mensagem: "Não dá para pagar um dia que ainda não chegou." };

  try {
    const [lido, estado, equipe] = await Promise.all([lerDia(data), lerEstado(), lerEquipe()]);
    if (lido.fechamento) return { ok: false, mensagem: "Este dia já foi fechado." };
    if (lido.turnoPago?.turno === turno) return { ok: false, mensagem: `O ${ROTULO_TURNO[turno].toLowerCase()} já foi pago.` };
    // o outro turno já foi pago: este é o resto do dia
    if (lido.turnoPago) return fecharPeriodo(nome, data, data);

    const r = await taxasParaFechar([lido], () => [turno]);
    if (!r.ok) return r;
    const dia = lido;
    const taxa = r.taxas.get(data)!;
    const partes = partesDoDia(dia, taxa, equipe, [turno], r.cortes.get(data));
    const linhas = somarPagamento([partes], estado.saldos);
    const id = idPagamento(data, data, turno);
    const em = new Date().toISOString();

    await gravarPagamento({
      id,
      ini: data,
      fim: data,
      dias: [data],
      em,
      por: nome,
      linhas,
      saldosAntes: estado.saldos,
      fechadoAntes: estado.ultimoFechado,
      turno,
    });
    let corrida = false;
    await atualizarDia(data, (atual) => {
      if (atual.fechamento || atual.turnoPago) {
        corrida = true;
        return atual;
      }
      return {
        ...atual,
        turnoPago: { turno, em, por: nome, taxa: taxa[turno], partes, pagamento: id },
      };
    });
    if (corrida) {
      await apagarPagamento(id);
      return { ok: false, mensagem: "Alguém pagou este dia agora há pouco. Confira antes de pagar." };
    }
    await gravarEstado({
      ...estado,
      saldos: saldosDepois(estado, linhas),
      ultimoFechado: estado.ultimoFechado,
      pagamentos: [...(estado.pagamentos ?? []).filter((p) => p !== id), id],
      quitar: juntarAQuitar(estado.quitar, contasAQuitar(dia, [turno], id, equipe)),
    });
    avisarDepois({
      id,
      oQue: `${ROTULO_TURNO[turno]} de ${curto(data)}`,
      linhas,
      por: nome,
      // turno que tinha ficado sem pagar entra como acumulado
      ...(dia.turnos[turno].encerrado ? {} : { turno }),
    });
    revalidatePath("/caixinha", "layout");
    revalidatePath("/caixinha-turno");
    return { ok: true, mensagem: `${ROTULO_TURNO[turno]} fechado e pago.` };
  } catch (erro) {
    console.error("caixinha: falha ao fechar o turno", erro);
    return { ok: false, mensagem: FALHA };
  }
}

/** Reabre o último pagamento: todos os dias dele voltam a abrir e os saldos voltam ao que eram. */
export async function acaoReabrirPagamento(id: string): Promise<Resultado> {
  if (!(await quem())) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  if (!PAGAMENTO_ID.test(id)) return { ok: false, mensagem: "Pagamento inválido." };
  try {
    const [pag, estado] = await Promise.all([lerPagamento(id), lerEstado()]);
    if (!pag) return { ok: true, mensagem: "" };
    const ultimo = estado.pagamentos?.at(-1);
    if (ultimo ? ultimo !== id : estado.ultimoFechado !== pag.fim)
      return { ok: false, mensagem: "Só dá para reabrir o último pagamento. Reabra os pagamentos depois dele antes." };
    await Promise.all(
      pag.dias.map((d) =>
        atualizarDia(d, (atual) => {
          const copia = { ...atual };
          // pagamento de turno: só o turno volta a abrir; o turno pago antes continua pago
          if (pag.turno) {
            if (copia.turnoPago?.pagamento === id) delete copia.turnoPago;
          } else delete copia.fechamento;
          return copia;
        }),
      ),
    );
    await gravarEstado({
      ...estado,
      saldos: pag.saldosAntes,
      ultimoFechado: pag.turno ? estado.ultimoFechado : pag.fechadoAntes,
      pagamentos: (estado.pagamentos ?? []).filter((p) => p !== id),
      // o desconto foi desfeito: a conta ainda não quitada sai da lista (volta quando pagar de novo)
      quitar: (estado.quitar ?? []).filter((q) => q.quitada || q.pagamento !== id),
    });
    await apagarPagamento(id);
    revalidatePath("/caixinha", "layout");
    return {
      ok: true,
      mensagem: pag.turno
        ? `${ROTULO_TURNO[pag.turno]} reaberto.`
        : pag.dias.length === 1
          ? "Dia reaberto."
          : `${pag.dias.length} dias reabertos.`,
    };
  } catch (erro) {
    console.error("caixinha: falha ao reabrir", erro);
    return { ok: false, mensagem: FALHA };
  }
}

/**
 * "Quitei na Takeat": as contas a prazo (ids das comandas) foram quitadas lá.
 * Com `desfazer`, voltam a ficar para quitar.
 */
export async function acaoQuitei(comandas: number[], desfazer = false): Promise<Resultado> {
  const por = await quem();
  if (!por) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  if (!Array.isArray(comandas) || !comandas.length || !comandas.every((c) => Number.isInteger(c) && c > 0))
    return { ok: false, mensagem: "Pedido inválido." };
  try {
    const em = new Date().toISOString();
    let mudou = 0;
    await atualizarEstado((e) => ({
      ...e,
      quitar: (e.quitar ?? []).map((q) => {
        if (!comandas.includes(q.comanda) || Boolean(q.quitada) !== desfazer) return q;
        mudou += 1;
        if (!desfazer) return { ...q, quitada: { em, por } };
        const volta = { ...q };
        delete volta.quitada;
        return volta;
      }),
    }));
    revalidatePath("/caixinha", "layout");
    if (!mudou) return { ok: false, mensagem: "Essas contas já tinham mudado. A tela foi atualizada." };
    return { ok: true, mensagem: desfazer ? "Voltou para a lista de quitar." : "Marcado como quitado na Takeat." };
  } catch (erro) {
    console.error("caixinha: falha ao marcar a quitação", erro);
    return { ok: false, mensagem: FALHA };
  }
}

/** Reabre o dia, junto com os outros dias do mesmo pagamento. */
export async function acaoReabrirDia(data: string): Promise<Resultado> {
  if (!DATA.test(data)) return { ok: false, mensagem: "Dia inválido." };
  const dia = await lerDia(data);
  const id = dia.fechamento?.pagamento ?? dia.turnoPago?.pagamento;
  if (!id) return { ok: true, mensagem: "" };
  return acaoReabrirPagamento(id);
}

export async function acaoAdicionarPessoa(nome: string): Promise<Resultado> {
  if (!(await quem())) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  const limpo = nome.trim().replace(/\s+/g, " ");
  if (!limpo) return { ok: false, mensagem: "Coloque o nome." };
  try {
    let repetido = false;
    await atualizarEquipe((equipe) => {
      if (equipe.some((p) => p.nome.toLowerCase() === limpo.toLowerCase())) {
        repetido = true;
        return equipe;
      }
      return [...equipe, { id: randomUUID(), nome: limpo, ativo: true, criadoEm: new Date().toISOString() }];
    });
    if (repetido) return { ok: false, mensagem: "Já existe alguém com esse nome." };
    revalidatePath("/caixinha", "layout");
    return { ok: true, mensagem: `${limpo} entrou na equipe.` };
  } catch (erro) {
    console.error("caixinha: falha ao gravar a equipe", erro);
    return { ok: false, mensagem: FALHA };
  }
}

/**
 * Cadastra, troca ou (tipo null) tira a chave Pix de alguém da equipe, para
 * quem não tem login. Fica no registro do painel (tipo e final da chave).
 */
export async function acaoPixDaPessoa(id: string, tipo: string | null, chave: string): Promise<Resultado> {
  const sessao = await sessaoAtual();
  if (!sessao?.areas.includes("caixinha")) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  const r = tipo === null ? null : conferirChavePix(tipo, chave);
  if (r && !r.ok) return { ok: false, mensagem: r.erro };
  try {
    const pessoa = (await lerEquipe()).find((p) => p.id === id);
    if (!pessoa || !(await gravarPixDe(id, r ? r.pix : null, sessao.nome)))
      return { ok: false, mensagem: "Essa pessoa não está na equipe." };
    after(() =>
      registrar({
        tipo: "pix",
        usuario: sessao.usuario,
        nome: sessao.nome,
        onde: r ? `cadastrou a chave Pix de ${pessoa.nome} (${resumoChave(r.pix)})` : `tirou a chave Pix de ${pessoa.nome}`,
      }),
    );
    revalidatePath("/caixinha", "layout");
    revalidatePath("/perfil");
    return { ok: true, mensagem: r ? "Chave Pix salva." : "Chave Pix tirada." };
  } catch (erro) {
    console.error("caixinha: falha ao gravar a chave Pix", erro);
    return { ok: false, mensagem: FALHA };
  }
}

const pctValido = (v: number | null | undefined) => v == null || (Number.isInteger(v) && v >= 1 && v <= 100);

export async function acaoAlterarPessoa(
  id: string,
  mudanca: { nome?: string; ativo?: boolean; parte?: number | null; parteDomingo?: number | null; freelancerPadrao?: boolean },
): Promise<Resultado> {
  if (!(await quem())) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  const nome = mudanca.nome?.trim().replace(/\s+/g, " ");
  if (mudanca.nome !== undefined && !nome) return { ok: false, mensagem: "Coloque o nome." };
  if (!pctValido(mudanca.parte) || !pctValido(mudanca.parteDomingo))
    return { ok: false, mensagem: "O % vai de 1 a 100." };
  // null tira a regra (volta a 100%, ou ao % de todo dia no domingo)
  const comParte = <T extends { parte?: number; parteDomingo?: number }>(p: T): T => {
    const novo = { ...p };
    for (const k of ["parte", "parteDomingo"] as const) {
      const v = mudanca[k];
      if (v === undefined) continue;
      if (v === null) delete novo[k];
      else novo[k] = v;
    }
    return novo;
  };
  // freelancer padrão: ao ser marcada num turno, já entra com a diária
  const comFreela = (p: Pessoa): Pessoa => {
    if (mudanca.freelancerPadrao === undefined) return p;
    const novo = { ...p };
    if (mudanca.freelancerPadrao) novo.freelancerPadrao = true;
    else delete novo.freelancerPadrao;
    return novo;
  };
  try {
    await atualizarEquipe((equipe) =>
      equipe.map((p) =>
        p.id === id
          ? comFreela(
              comParte({ ...p, ...(nome ? { nome } : {}), ...(mudanca.ativo !== undefined ? { ativo: mudanca.ativo } : {}) }),
            )
          : p,
      ),
    );
    revalidatePath("/caixinha", "layout");
    return { ok: true, mensagem: "Salvo." };
  } catch (erro) {
    console.error("caixinha: falha ao gravar a equipe", erro);
    return { ok: false, mensagem: FALHA };
  }
}

/** Muda o valor da diária. Vale para as diárias ligadas daqui em diante; as já ligadas ficam como estão. */
export async function acaoValorDiaria(valor: number): Promise<Resultado> {
  if (!(await quem())) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  if (!(Number.isFinite(valor) && valor > 0 && valor <= 10000)) return { ok: false, mensagem: "Valor inválido." };
  try {
    await gravarValorDiaria(arredondar(valor));
    revalidatePath("/caixinha", "layout");
    return { ok: true, mensagem: "Valor da diária salvo. Vale para as diárias ligadas daqui em diante." };
  } catch (erro) {
    console.error("caixinha: falha ao gravar o valor da diária", erro);
    return { ok: false, mensagem: FALHA };
  }
}

// ---------------------------------------------------------------- planilha das contas a prazo

/** "Maria Fernanda" = "maria  fernanda" = "María Fernanda". */
const mesmoNome = (a: string, b: string) => {
  const limpo = (x: string) => x.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/\s+/g, " ").trim().toLowerCase();
  return limpo(a) === limpo(b);
};

/**
 * Lê a planilha das contas a prazo da Takeat (Cadastros › Contas a prazo ›
 * Baixar planilha) e lança o consumo das contas "Nome (Funcionário)" de quem
 * está na Equipe, com 10% de desconto no consumo (ver tipos.ts). Cada comanda
 * entra no dia dela; se esse dia já foi pago, no dia `ini` (o primeiro do
 * período na tela). Comanda já lida não entra de novo.
 */
export async function acaoLerPlanilhaPrazo(form: FormData): Promise<Resultado> {
  if (!(await quem())) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  const ini = String(form.get("ini") ?? "");
  const arquivo = form.get("planilha");
  if (!DATA.test(ini)) return { ok: false, mensagem: "Período inválido." };
  if (!(arquivo instanceof File) || !arquivo.size) return { ok: false, mensagem: "Escolha o arquivo da planilha." };
  if (arquivo.size > 2 << 20) return { ok: false, mensagem: "Arquivo grande demais para ser a planilha da Takeat." };
  let contas: ContaPlanilha[];
  try {
    contas = lerPlanilhaPrazo(Buffer.from(await arquivo.arrayBuffer()));
  } catch (erro) {
    console.error("caixinha: planilha a prazo ilegível", erro);
    return { ok: false, mensagem: "Não consegui ler esse arquivo. Envie a planilha baixada em Contas a prazo, na Takeat." };
  }
  const daEquipe = contas.filter((c) => CONTA_FUNCIONARIO.test(c.nome));
  if (!daEquipe.length)
    return { ok: false, mensagem: 'A planilha não tem nenhuma conta "(Funcionário)". É a planilha de Contas a prazo da Takeat?' };

  try {
    const [equipe, estado] = await Promise.all([lerEquipe(), lerEstado()]);
    const lidas = new Set([...(estado.prazoLidas ?? []), ...(estado.quitar ?? []).map((q) => q.comanda)]);
    const semNinguem: string[] = [];
    let repetidas = 0;
    // comanda nova → de quem é e quanto foi a prazo (duas linhas da mesma comanda somam)
    const novas = new Map<number, { pessoa: Pessoa; conta: string; data: string; valor: number }>();
    for (const conta of daEquipe) {
      const consumos = conta.consumos.filter((c) => c.data >= PRAZO_DESDE);
      const pessoa = equipe.find((p) => mesmoNome(p.nome, conta.nome.replace(CONTA_FUNCIONARIO, "")));
      if (!pessoa) {
        if (consumos.length) semNinguem.push(conta.nome);
        continue;
      }
      for (const c of consumos) {
        const ja = novas.get(c.comanda);
        if (ja) ja.valor = arredondar(ja.valor + c.valor);
        else if (lidas.has(c.comanda)) repetidas += 1;
        else novas.set(c.comanda, { pessoa, conta: conta.nome, data: c.data, valor: c.valor });
      }
    }

    // cada comanda na Takeat: o dia e o turno, os itens e as partes
    let lidasNaTakeat;
    try {
      lidasNaTakeat = await Promise.all([...novas.keys()].map((id) => comandaAPrazo(id, novas.get(id)!.valor)));
    } catch (erro) {
      console.error("caixinha: falha ao ler as comandas a prazo", erro);
      return { ok: false, mensagem: "A Takeat não respondeu agora. Nada foi lançado: tente de novo em instantes." };
    }
    const prontas = [...novas].map(([comanda, n], i) => {
      const t = lidasNaTakeat[i];
      return {
        ...n,
        comanda,
        data: t?.data ?? n.data,
        turno: t?.turno ?? ("jantar" as Turno),
        em: t?.em ?? new Date().toISOString(),
        itens: t?.itens ?? [],
        partes: t?.partes ?? { consumo: n.valor, entrega: 0 },
      };
    });

    // o dia da comanda, se ainda tem turno aberto; senão o primeiro dia do período
    const dias = new Map((await Promise.all([...new Set([ini, ...prontas.map((p) => p.data)])].map(lerDia))).map((d) => [d.data, d]));
    const livre = (d: Dia, t: Turno) => (turnosAbertos(d).includes(t) ? t : turnosAbertos(d)[0]);
    const porDia = new Map<string, (typeof prontas)[number][]>();
    const semDia: string[] = [];
    for (const p of prontas) {
      const data = livre(dias.get(p.data)!, p.turno) ? p.data : livre(dias.get(ini)!, p.turno) ? ini : null;
      if (!data) {
        semDia.push(`${p.pessoa.nome} ${curto(p.data)}`);
        continue;
      }
      porDia.set(data, [...(porDia.get(data) ?? []), { ...p, turno: livre(dias.get(data)!, p.turno)! }]);
    }

    const lancados: string[] = [];
    const gravadas: number[] = [];
    for (const [data, lista] of porDia) {
      // o dia pode ter mudado desde a leitura: confere de novo na hora de gravar
      let entraram: typeof lista = [];
      let jaNoDia: number[] = [];
      await atualizarDia(data, (dia) => {
        const tem = new Set(dia.consumos.map((c) => c.takeat?.comanda));
        jaNoDia = lista.filter((p) => tem.has(p.comanda)).map((p) => p.comanda);
        entraram = lista.filter((p) => !tem.has(p.comanda) && turnosAbertos(dia).includes(p.turno));
        if (!entraram.length) return dia;
        const novos: Consumo[] = entraram.map((p) => ({
          id: `takeat-${p.comanda}`,
          pessoa: p.pessoa.id,
          valor: contaTakeat(p.partes).valor,
          descricao: p.itens.join(", "),
          criadoEm: p.em,
          turno: p.turno,
          takeat: { comanda: p.comanda, cliente: p.conta, ...p.partes },
        }));
        return { ...dia, consumos: [...dia.consumos, ...novos] };
      });
      gravadas.push(...jaNoDia, ...entraram.map((p) => p.comanda));
      for (const p of entraram) lancados.push(`${p.pessoa.nome} ${reais(contaTakeat(p.partes).valor)} (${curto(p.data)})`);
      for (const p of lista) if (!jaNoDia.includes(p.comanda) && !entraram.includes(p)) semDia.push(`${p.pessoa.nome} ${curto(p.data)}`);
    }
    if (gravadas.length)
      await atualizarEstado((e) => ({ ...e, prazoLidas: [...new Set([...(e.prazoLidas ?? []), ...gravadas])] }));

    const partes = [
      lancados.length
        ? `${lancados.length} ${lancados.length === 1 ? "consumo lançado" : "consumos lançados"}, com 10% de desconto: ${lancados.join("; ")}.`
        : "Nenhum consumo novo da equipe na planilha.",
    ];
    if (repetidas) partes.push(`${repetidas} ${repetidas === 1 ? "comanda já tinha sido lida" : "comandas já tinham sido lidas"} antes.`);
    if (semNinguem.length) partes.push(`Sem ninguém com esse nome na Equipe: ${semNinguem.join(", ")}.`);
    if (semDia.length) partes.push(`Sem dia aberto para lançar (reabra o pagamento): ${semDia.join(", ")}.`);
    if (lancados.length) {
      revalidatePath("/caixinha", "layout");
      revalidatePath("/minha-caixinha");
    }
    return { ok: !semNinguem.length && !semDia.length, mensagem: partes.join(" ") };
  } catch (erro) {
    console.error("caixinha: falha ao lançar a planilha a prazo", erro);
    return { ok: false, mensagem: FALHA };
  }
}

// ---------------------------------------------------------------- PC do restaurante

const MUDOU_O_TURNO = "O turno mudou desde que a tela abriu. A tela foi atualizada: confira antes de continuar.";
const ENCERRADO = "Este turno já foi encerrado. Para mudar alguma coisa, fale com o Bruno.";

/**
 * Marca ou desmarca alguém no turno de agora, com o % padrão da pessoa. O %
 * de quem já está marcado não muda (ajuste fino é só na tela da Caixinha).
 */
export async function acaoPcPresenca(data: string, turno: string, pessoa: string, presente: boolean): Promise<Resultado> {
  // as leituras que não dependem umas das outras vão juntas: cada uma em fila
  // era mais uma espera no toque do PC (07/12/2026)
  const [nome, agora, equipe, ajustes] = await Promise.all([
    quemNoPc(),
    turnoDoPc(),
    lerEquipe(),
    presente ? lerAjustes() : null,
  ]);
  if (!nome) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  // o turno do PC nunca é um já fechado: fechado no meio, a tela passa para o seguinte
  if (data !== agora.data || turno !== agora.turno) {
    revalidatePath("/caixinha-turno");
    return { ok: false, mensagem: MUDOU_O_TURNO };
  }
  const p = equipe.find((x) => x.id === pessoa && x.ativo);
  if (!p) return { ok: false, mensagem: "Essa pessoa não está na equipe." };
  const t = agora.turno;
  // freelancer padrão já entra com a diária
  const diaria = p.freelancerPadrao && ajustes ? ajustes.diaria : 0;
  let paga = false;
  let encerrado = false;
  const r = await mexerNoDia(
    agora.data,
    (dia) => {
      // encerrado entre a leitura acima e a gravação: não mexe
      if (dia.turnos[t].encerrado) {
        encerrado = true;
        return dia;
      }
      const lista = dia.turnos[t].presencas;
      const atual = lista.find((x) => x.id === pessoa);
      if (presente === Boolean(atual)) return dia;
      if (atual?.diariaPaga) {
        paga = true;
        return dia;
      }
      const nova = presente
        ? [...lista, novaPresenca(pessoa, pctPadrao(p, agora.data), diaria)]
        : lista.filter((x) => x.id !== pessoa);
      return { ...dia, turnos: { ...dia.turnos, [t]: { ...dia.turnos[t], presencas: nova } } };
    },
    t,
    async () => nome,
  );
  if (!r.ok) return r;
  if (encerrado) return { ok: false, mensagem: ENCERRADO };
  return paga ? { ok: false, mensagem: DIARIA_PAGA_PC } : r;
}

/**
 * "Freelancer" no PC: liga ou desliga a diária de quem está marcado no turno
 * de agora. O PC nunca vê o valor (Bruno, 07/12/2026). O freelancer lançado
 * pelo gestor e a diária já paga não mudam por aqui.
 */
export async function acaoPcDiaria(data: string, turno: string, pessoa: string, ligada: boolean): Promise<Resultado> {
  const [nome, agora, equipe, ajustes] = await Promise.all([
    quemNoPc(),
    turnoDoPc(),
    lerEquipe(),
    ligada ? lerAjustes() : null,
  ]);
  if (!nome) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  if (data !== agora.data || turno !== agora.turno) {
    revalidatePath("/caixinha-turno");
    return { ok: false, mensagem: MUDOU_O_TURNO };
  }
  if (!equipe.some((x) => x.id === pessoa && x.ativo)) return { ok: false, mensagem: "Essa pessoa não está na equipe." };
  const t = agora.turno;
  // lido só quando a diária vai ser ligada
  const valor = ajustes ? ajustes.diaria : null;
  let deu = "ok" as DeuDiaria;
  let encerrado = false;
  const r = await mexerNoDia(
    agora.data,
    (dia) => {
      if (dia.turnos[t].encerrado) {
        encerrado = true;
        return dia;
      }
      const m = mudarDiaria(dia, t, pessoa, valor);
      deu = m.deu;
      return m.dia;
    },
    t,
    async () => nome,
  );
  if (!r.ok) return r;
  if (encerrado) return { ok: false, mensagem: ENCERRADO };
  return resultadoDiaria(deu, DIARIA_PAGA_PC);
}

/**
 * O nome de quem está fechando no PC, conferido contra a lista da tela
 * (equipe e logins). null se não veio ou não está na lista.
 */
async function responsavelNoPc(escolhido: string): Promise<string | null> {
  const sessao = await sessaoAtual();
  if (!sessao || !(sessao.areas.includes("caixinha") || sessao.areas.includes("caixinha-turno"))) return null;
  const nome = (await responsaveis(sessao.usuario)).find((n) => n === escolhido.trim());
  return nome ? porNoPc(nome) : null;
}

const ESCOLHA_O_NOME = "Escolha o seu nome em \"Quem está fechando\" antes de continuar.";

/**
 * "Fechar caixinha" no PC: fecha o turno de agora sem pagar (Bruno,
 * 07/12/2026: o PC não paga mais no dia). As presenças ficam como estão e o
 * turno fica a pagar na Caixinha do gestor.
 */
export async function acaoPcNaoPago(data: string, turno: string, responsavel: string): Promise<Resultado> {
  const [quemFecha, nome, agora] = await Promise.all([quemNoPc(), responsavelNoPc(responsavel), turnoDoPc()]);
  if (!quemFecha) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  if (!nome) return { ok: false, mensagem: ESCOLHA_O_NOME };
  if (data !== agora.data || turno !== agora.turno) {
    revalidatePath("/caixinha-turno");
    return { ok: false, mensagem: MUDOU_O_TURNO };
  }
  const t = agora.turno;
  // a taxa que aparecia na tela (e o corte do delivery), para o aviso de quanto cada um tem a receber
  const turnoLido = agora.dia.turnos[t];
  const manual = turnoLido.taxaManual;
  const tk = manual === null ? (await taxasDoPeriodo([agora.data])).get(agora.data) : undefined;
  const taxa = manual ?? (tk?.ok ? tk.taxa[t] : null);
  const corte = corteDoTurno(agora.data, turnoLido, t, tk);
  let vazio = false;
  let jaEstava = false;
  const r = await mexerNoDia(
    agora.data,
    (dia) => {
      if (dia.turnos[t].encerrado) {
        jaEstava = true;
        return dia;
      }
      if (!dia.turnos[t].presencas.length) {
        vazio = true;
        return dia;
      }
      const encerrado = {
        em: new Date().toISOString(),
        por: nome,
        taxa,
        corte,
      };
      return { ...dia, turnos: { ...dia.turnos, [t]: { ...dia.turnos[t], encerrado } } };
    },
    t,
    async () => quemFecha,
  );
  if (!r.ok) return r;
  if (jaEstava) return { ok: false, mensagem: ENCERRADO };
  if (vazio) return { ok: false, mensagem: "Marque quem trabalhou antes de fechar." };
  avisarNaoPagoDepois(agora.data, [t], nome);
  return { ok: true, mensagem: `Caixinha do ${ROTULO_TURNO[t].toLowerCase()} fechado. Fica a pagar pelo Bruno.` };
}

/**
 * "Não pago no dia" pela Caixinha: a mesma marca do PC, num turno ou (com
 * turno null) nos turnos abertos do dia que têm alguém marcado. Nada é pago:
 * fica a pagar depois, e o PC não mexe mais nas presenças desses turnos.
 */
export async function acaoNaoPago(data: string, turno: string | null): Promise<Resultado> {
  const nome = await quem();
  if (!nome) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  if (turno !== null && !turnoValido(turno)) return { ok: false, mensagem: "Turno inválido." };
  if (!DATA.test(data)) return { ok: false, mensagem: "Dia inválido." };
  if (data > hoje()) return { ok: false, mensagem: "Este dia ainda não chegou." };
  // a taxa que aparecia na tela, guardada só para referência (como no PC)
  const antes = await lerDia(data);
  const tk = TURNOS.some((t) => antes.turnos[t].taxaManual === null)
    ? (await taxasDoPeriodo([data])).get(data)
    : undefined;
  let marcados: Turno[] = [];
  let jaEstava = false;
  const r = await mexerNoDia(
    data,
    (dia) => {
      const alvo = turno ? [turno] : turnosAbertos(dia);
      marcados = alvo.filter((t) => !dia.turnos[t].encerrado && dia.turnos[t].presencas.length > 0);
      jaEstava = alvo.length > 0 && alvo.every((t) => dia.turnos[t].encerrado);
      if (!marcados.length) return dia;
      const em = new Date().toISOString();
      const turnos = { ...dia.turnos };
      for (const t of marcados)
        turnos[t] = {
          ...turnos[t],
          encerrado: {
            em,
            por: nome,
            taxa: turnos[t].taxaManual ?? (tk?.ok ? tk.taxa[t] : null),
            corte: corteDoTurno(data, turnos[t], t, tk),
          },
        };
      return { ...dia, turnos };
    },
    turno ?? undefined,
  );
  if (!r.ok) return r;
  if (jaEstava) return { ok: false, mensagem: "Já estava marcado como não pago no dia." };
  if (!marcados.length) return { ok: false, mensagem: "Marque quem trabalhou antes." };
  avisarNaoPagoDepois(data, marcados, nome);
  return {
    ok: true,
    mensagem:
      marcados.length === 1
        ? `${ROTULO_TURNO[marcados[0]]} marcado como não pago no dia. Fica a pagar.`
        : "Almoço e jantar marcados como não pagos no dia. Ficam a pagar.",
  };
}

/** Desfaz o "Não pago no dia": o PC volta a marcar presença nesse turno. */
export async function acaoLiberarNoPc(data: string, turno: string): Promise<Resultado> {
  if (!turnoValido(turno)) return { ok: false, mensagem: "Turno inválido." };
  return mexerNoDia(
    data,
    (dia) => {
      const copia = { ...dia.turnos[turno] };
      delete copia.encerrado;
      return { ...dia, turnos: { ...dia.turnos, [turno]: copia } };
    },
    turno,
  );
}
