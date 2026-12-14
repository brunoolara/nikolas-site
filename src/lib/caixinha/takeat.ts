// Taxa de serviço do dia, lida da Takeat pelo cliente comum (lib/takeat),
// que cuida da chave, do token e da cota diária. A Caixinha tem prioridade
// "essencial": é a última a ficar sem cota.
//
// A taxa segue a conta da Caixinha do Hawks: de cada comanda paga, o que foi
// pago além do consumo, limitado ao total com serviço. Ficam fora comandas
// canceladas, delivery e as que ainda não têm pagamento. O turno é o da
// ABERTURA da mesa (start_time): mesa aberta no almoço fica inteira no almoço.
//
// O Prazo de cada comanda com cliente volta à parte (ConsumoTakeat em
// tipos.ts): o do cliente ligado a alguém da Equipe é consumo da equipe e é
// descontado da caixinha. A taxa não muda: comanda a prazo com serviço entra
// na taxa como qualquer outra.

import "server-only";
import { mensagemDe, takeatGet } from "@/lib/takeat/cliente";
import { comandasDoPeriodo, type Comanda } from "@/lib/takeat/comandas";
import {
  arredondar,
  corteDelivery,
  CORTE_DESDE,
  ehDomingo,
  telefoneLimpo,
  TURNOS,
  type ConsumoTakeat,
  type Cortes,
  type Dia,
  type Turno,
  type TurnoDia,
} from "./tipos";

/** Mesa aberta a partir desta hora (horário de Ouro Fino) é jantar. */
const INICIO_JANTAR = 17 * 60;
/** Até esta hora da madrugada a mesa ainda conta como jantar do dia anterior. */
const FIM_MADRUGADA = 6 * 60;

export type TaxaTakeat =
  | {
      ok: true;
      taxa: Record<Turno, number>;
      comandas: Record<Turno, number>;
      /** A parte da taxa que veio de mesas fechadas até o corte do delivery. */
      ateCorte: Record<Turno, number>;
      /** O Prazo das comandas com cliente (o da equipe é separado em comConsumoTakeat). */
      consumos: ConsumoTakeat[];
    }
  | { ok: false; motivo: string };

/** "AAAA-MM-DD" e minutos do dia, no horário de Ouro Fino. */
function horaLocal(iso: string): { data: string; minutos: number } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d))
    p[x.type] = x.value;
  const hora = p.hour === "24" ? 0 : Number(p.hour);
  return { data: `${p.year}-${p.month}-${p.day}`, minutos: hora * 60 + Number(p.minute) };
}

function somarDias(data: string, n: number): string {
  const [a, m, d] = data.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Em que dia e turno da Caixinha cai uma mesa aberta neste horário. */
function classificar(iso: string): { data: string; turno: Turno } | null {
  const l = horaLocal(iso);
  if (!l) return null;
  if (l.minutos < FIM_MADRUGADA) return { data: somarDias(l.data, -1), turno: "jantar" };
  return { data: l.data, turno: l.minutos >= INICIO_JANTAR ? "jantar" : "almoco" };
}

/** A mesa fechou até o corte do delivery do turno dela? Mesa ainda aberta fica depois. */
function fechouAteOCorte(c: Comanda, lugar: { data: string; turno: Turno }): boolean {
  const fim = c.end_time || c.completed_at;
  const l = fim ? horaLocal(fim) : null;
  return Boolean(l && l.data === lugar.data && l.minutos <= corteDelivery(lugar.data, lugar.turno));
}

/**
 * Quanto da taxa do turno entra na parte do delivery. null = sem corte (dia
 * antes da regra, domingo, taxa digitada à mão ou Takeat sem resposta): aí o
 * delivery entra na taxa toda, como antes.
 */
export function corteDoTurno(data: string, turno: TurnoDia, t: Turno, tk: TaxaTakeat | null | undefined): number | null {
  if (data < CORTE_DESDE || ehDomingo(data) || turno.taxaManual !== null || !tk?.ok) return null;
  return tk.ateCorte[t];
}

/** O corte de cada turno pedido do dia (ver corteDoTurno). */
export const cortesDoDia = (dia: Dia, tk: TaxaTakeat | null | undefined, turnos: Turno[] = TURNOS): Cortes =>
  Object.fromEntries(turnos.map((t) => [t, corteDoTurno(dia.data, dia.turnos[t], t, tk)]));

/** Pagamento "Prazo" (conta a prazo do cliente). */
const ehPrazo = (p: Comanda["payments"][number]) =>
  p.payment_method?.keyword === "prazo" || /prazo/i.test(p.payment_method?.name ?? "");
const valorDe = (p: Comanda["payments"][number]) => Number(p.payment_value) || 0;
const cancelada = (c: Comanda) => c.status === "canceled" || Boolean(c.delivery_canceled_at);

function taxaDaComanda(c: Comanda): number {
  if (cancelada(c) || c.is_delivery) return 0;
  const pagamentos = c.payments ?? [];
  if (!pagamentos.length) return 0;
  const pago = pagamentos.reduce((s, p) => s + valorDe(p), 0);
  const consumo = Number(c.total_price) || 0;
  const comServico = Number(c.total_service_price) || consumo;
  return Math.max(0, Math.min(pago, comServico) - consumo);
}

/** "2× Pipoca Doce Gourmet (Ninho)": os itens não cancelados da comanda. */
function itensDa(c: Comanda): string[] {
  const itens: string[] = [];
  for (const b of c.bills ?? [])
    for (const k of b.order_baskets ?? []) {
      if (k.canceled_at) continue;
      for (const o of k.orders ?? []) {
        if (o.canceled_at || !o.product) continue;
        const comps = [
          ...new Set(
            (o.complement_categories ?? []).flatMap((cc) =>
              (cc.order_complements ?? []).map((oc) => oc.complement?.name).filter((n): n is string => Boolean(n)),
            ),
          ),
        ];
        const qtd = Number(o.amount) || 1;
        itens.push(`${qtd !== 1 ? `${qtd}× ` : ""}${o.product.name}${comps.length ? ` (${comps.join(", ")})` : ""}`);
      }
    }
  return itens;
}

/** O cliente da comanda (o da primeira conta que tem cliente). */
const clienteDa = (c: Comanda) => (c.bills ?? []).find((b) => b.buyer)?.buyer ?? null;

/**
 * O que foi a Prazo numa comanda com cliente, em partes: primeiro a taxa de
 * entrega, depois o consumo (até o consumo da comanda) e o resto, que é taxa
 * de serviço. Sem Prazo ou sem telefone do cliente: null.
 */
function consumoDaComanda(c: Comanda, turno: Turno): ConsumoTakeat | null {
  if (cancelada(c)) return null;
  const prazo = arredondar((c.payments ?? []).filter(ehPrazo).reduce((s, p) => s + valorDe(p), 0));
  if (prazo <= 0) return null;
  const cliente = clienteDa(c);
  const telefone = telefoneLimpo(cliente?.phone);
  if (!telefone) return null;
  const entrega = arredondar(Math.min(prazo, c.is_delivery ? Number(c.delivery_tax_price) || 0 : 0));
  const consumo = arredondar(Math.min(prazo - entrega, Number(c.total_price) || 0));
  const servico = arredondar(prazo - entrega - consumo);
  return {
    comanda: c.id,
    em: c.start_time,
    turno,
    nome: cliente?.name?.trim() || null,
    telefone,
    itens: itensDa(c),
    consumo,
    entrega,
    ...(servico > 0 ? { servico } : {}),
  };
}

/**
 * Os clientes que compraram a Prazo de `ini` a `fim`, para ligar alguém da
 * Equipe ao cadastro dela na Takeat sem digitar o telefone.
 */
export async function clientesAPrazo(ini: string, fim: string): Promise<{ telefone: string; nome: string; vezes: number }[]> {
  const comandas = await comandasDoPeriodo(ini, fim);
  const porTelefone = new Map<string, { telefone: string; nome: string; vezes: number }>();
  for (const c of comandas) {
    if (cancelada(c) || !(c.payments ?? []).some(ehPrazo)) continue;
    const cliente = clienteDa(c);
    const telefone = telefoneLimpo(cliente?.phone);
    if (!telefone) continue;
    const x = porTelefone.get(telefone) ?? { telefone, nome: cliente?.name?.trim() || "Sem nome", vezes: 0 };
    x.vezes += 1;
    porTelefone.set(telefone, x);
  }
  return [...porTelefone.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

// Cada clique na Caixinha redesenha a página, então a taxa de cada dia fica
// guardada por alguns minutos: hoje e ontem mudam (mesas ainda abertas),
// dias mais antigos quase nunca.
const guardadas = new Map<string, { em: number; taxa: TaxaTakeat }>();
const MINUTO = 60_000;

/** A taxa de serviço de cada turno do dia `data` ("AAAA-MM-DD"). */
export async function taxaDoDia(data: string, fresca = false): Promise<TaxaTakeat> {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const validade = data >= somarDias(hoje, -1) ? 2 * MINUTO : 60 * MINUTO;
  const guardada = guardadas.get(data);
  if (!fresca && guardada?.taxa.ok && Date.now() - guardada.em < validade) return guardada.taxa;

  const taxa = await consultar(data);
  if (taxa.ok) guardadas.set(data, { em: Date.now(), taxa });
  return taxa;
}

async function consultar(data: string): Promise<TaxaTakeat> {
  try {
    // do começo do dia até as 6h do dia seguinte, em horário de Ouro Fino
    // (UTC-3), sem passar de agora: a Takeat não aceita fim no futuro
    const fim = new Date(Math.min(Date.parse(`${somarDias(data, 1)}T09:00:00Z`), Date.now())).toISOString();
    const corpo = await takeatGet<Comanda[] | { data?: Comanda[] }>(
      "/v1/table-sessions",
      { start_date: `${data}T03:00:00Z`, end_date: fim },
      "essencial",
    );
    const comandas = Array.isArray(corpo) ? corpo : (corpo.data ?? []);
    return somarTaxas(comandas, [data]).get(data)!;
  } catch (erro) {
    console.error("caixinha: falha ao ler a Takeat", erro instanceof Error ? erro.message : erro);
    return { ok: false, motivo: mensagemDe(erro) };
  }
}

/** Soma a taxa de cada turno das comandas, separada pelos dias pedidos. */
function somarTaxas(comandas: Comanda[], dias: string[]): Map<string, TaxaTakeat> {
  const conta = new Map(
    dias.map((d) => [
      d,
      {
        taxa: { almoco: 0, jantar: 0 },
        quantas: { almoco: 0, jantar: 0 },
        ateCorte: { almoco: 0, jantar: 0 },
        consumos: [] as ConsumoTakeat[],
      },
    ]),
  );
  for (const c of comandas) {
    const lugar = c.start_time ? classificar(c.start_time) : null;
    const dia = lugar && conta.get(lugar.data);
    if (!lugar || !dia) continue;
    const consumo = consumoDaComanda(c, lugar.turno);
    if (consumo) dia.consumos.push(consumo);
    const valor = taxaDaComanda(c);
    if (!valor) continue;
    dia.taxa[lugar.turno] += valor;
    dia.quantas[lugar.turno] += 1;
    if (fechouAteOCorte(c, lugar)) dia.ateCorte[lugar.turno] += valor;
  }
  return new Map(
    [...conta].map(([d, x]) => [
      d,
      {
        ok: true as const,
        taxa: { almoco: arredondar(x.taxa.almoco), jantar: arredondar(x.taxa.jantar) },
        comandas: x.quantas,
        ateCorte: { almoco: arredondar(x.ateCorte.almoco), jantar: arredondar(x.ateCorte.jantar) },
        consumos: x.consumos,
      },
    ]),
  );
}

/**
 * A taxa de vários dias. Hoje e ontem vão à Takeat como no dia a dia (mesas
 * ainda podem estar abertas); os dias anteriores saem das fatias de comandas
 * guardadas, que custam uma consulta a cada três dias e só na primeira vez.
 * `fresca` é para o fechamento: hoje e ontem sem a memória de alguns minutos.
 */
export async function taxasDoPeriodo(dias: string[], fresca = false): Promise<Map<string, TaxaTakeat>> {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const ontem = somarDias(hoje, -1);
  const antigos = dias.filter((d) => d < ontem);
  const recentes = dias.filter((d) => d >= ontem && d <= hoje);
  const resultado = new Map<string, TaxaTakeat>();

  if (antigos.length) {
    try {
      // até o dia seguinte ao último: a madrugada conta no jantar do dia anterior
      const comandas = await comandasDoPeriodo(antigos[0], somarDias(antigos[antigos.length - 1], 1), "essencial");
      for (const [d, t] of somarTaxas(comandas, antigos)) resultado.set(d, t);
    } catch (erro) {
      console.error("caixinha: falha ao ler a Takeat", erro instanceof Error ? erro.message : erro);
      for (const d of antigos) resultado.set(d, { ok: false, motivo: mensagemDe(erro) });
    }
  }
  for (const d of recentes) resultado.set(d, await taxaDoDia(d, fresca));
  // dia no futuro ainda não tem taxa
  for (const d of dias) if (!resultado.has(d)) resultado.set(d, somarTaxas([], [d]).get(d)!);
  return resultado;
}
