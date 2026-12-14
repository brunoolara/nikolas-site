// Caixinha: a taxa de serviço dividida com a equipe, paga todo dia.
//
// Regras do Nikola's (Bruno, 09/11/2026):
// - 95% da taxa de cada turno vai para a equipe; os 5% restantes ficam com a casa
//   (era 90% até 11/11/2026; dias fechados antes guardam o que foi pago).
// - Almoço e jantar são divididos separados, entre quem trabalhou em cada um.
// - Cada pessoa tem um % no turno (100 = parte cheia, 50 = delivery). A divisão
//   é proporcional a esse %: o que alguém deixa de receber fica com os outros,
//   e o total pago no turno é sempre a parte da equipe.
// - Corte do delivery (Bruno, 30/11/2026): quem é do delivery sai mais cedo e
//   entra, com o % dela no turno, só na taxa das mesas fechadas até o corte:
//   almoço 14h15 (sábado 14h30), jantar 22h15. A taxa das mesas fechadas
//   depois fica com quem ficou. Do delivery é quem tem 50% como parte de todo
//   dia na Equipe. Vale a partir de 30/11/2026; os dias anteriores ficam como
//   estavam (o delivery entrava na taxa toda). Domingo não tem corte (Bruno,
//   07/12/2026): o delivery entra na taxa toda, com o % do domingo.
// - O consumo do funcionário na casa é descontado cheio; se o dia fechar
//   negativo, o saldo passa para o próximo dia em que a pessoa receber.
// - Sócios não entram (simplesmente não são cadastrados na equipe).
// - Dá para fechar e pagar um turno sozinho (Bruno, 11/11/2026). O consumo é
//   lançado num turno e descontado no pagamento dele. Quando o outro turno é
//   pago, o dia fecha. Consumo antigo, sem turno, conta como do jantar.
// - Cada pessoa pode ter um % padrão, usado quando ela é marcada no turno
//   (Bruno, 12/11/2026): Maria Fernanda, Lorena e Andreia entram como
//   delivery (50%); a Maria Fernanda recebe parte cheia no domingo.
// - Exceções do turno, só pelos gestores na Caixinha (Bruno, 07/12/2026):
//   valor adicional, que vai inteiro para a equipe (sem os 5% da casa),
//   dividido pelo % de cada um, com ou sem o delivery (escolhido em cada
//   adicional); e freelancers, que entram como alguém da equipe (100%, dá para
//   mudar) na taxa toda e no adicional. O freelancer fica cadastrado como
//   pessoa desativada com `freelancer`, para não aparecer na lista do dia a
//   dia nem no PC, e volta com o mesmo cadastro se trabalhar de novo.
// - Diária (Bruno, 07/12/2026): quem trabalha um turno como freelancer,
//   seja de fora ou da equipe num dia extra, ganha a diária daquele turno
//   (almoço e jantar no mesmo dia = duas diárias). É dinheiro da casa e não
//   entra na caixinha: não sai da taxa, não muda a parte de ninguém, o
//   consumo não desconta dela e o pagamento da caixinha não a inclui. O
//   gestor paga as diárias à parte, na aba Diárias. O PC liga e desliga
//   "Freelancer" no turno, mas nunca mostra o valor. O valor fica gravado
//   na presença ao ligar: mudar o valor da diária não mexe no que passou.
// - Consumo da equipe pela Takeat (Bruno, 13/12/2026): a comanda do
//   funcionário é fechada a Prazo, no nome dele como cliente (os clientes
//   também usam o Prazo). O gestor liga, na Equipe, cada pessoa ao telefone
//   do cadastro dela na Takeat; o Prazo desse cliente é descontado da
//   caixinha com 10% de desconto no consumo (entrega e taxa de serviço, se
//   tiverem, entram cheias). Prazo de quem não está ligado é de cliente e
//   fica de fora. Enquanto o turno está aberto, o consumo vem da Takeat a
//   cada leitura; quando o turno é pago, fica gravado no dia e entra na lista
//   "Quitar na Takeat" (Estado.quitar), porque a API não dá baixa em conta a
//   prazo: alguém quita lá e marca aqui. O consumo lançado à mão continua
//   descontado do jeito que foi digitado.
//
// Sem código de servidor aqui: as telas do navegador também usam.

export const PARTE_EQUIPE = 0.95;

import type { ChavePix } from "./pix";

export type Turno = "almoco" | "jantar";
export const TURNOS: Turno[] = ["almoco", "jantar"];
export const ROTULO_TURNO: Record<Turno, string> = { almoco: "Almoço", jantar: "Jantar" };

export type Pessoa = {
  id: string;
  nome: string;
  ativo: boolean;
  criadoEm: string;
  /** % com que entra no turno ao ser marcada (sem = 100). */
  parte?: number;
  /** % no domingo, se for diferente (sem = o mesmo de `parte`). */
  parteDomingo?: number;
  /** Chave Pix para receber a caixinha: a pessoa cadastra no Perfil, ou quem cuida da Caixinha na Equipe. */
  pix?: ChavePix & { em: string; por: string };
  /** Freelancer: lançado pelo gestor num turno, sempre com `ativo` false. */
  freelancer?: true;
  /** Da equipe, mas sempre trabalha como freelancer: ao ser marcada num turno, já entra com a diária. */
  freelancerPadrao?: true;
  /** Telefone do cadastro dela como cliente na Takeat (só dígitos, sem o 55): o Prazo desse cliente é dela. */
  telefone?: string;
  /** O nome desse cadastro na Takeat, quando foi escolhido na lista (para mostrar). */
  clienteTakeat?: string;
};

/** 0 = domingo, 6 = sábado. */
const diaDaSemana = (data: string) => new Date(`${data}T12:00:00Z`).getUTCDay();
export const ehDomingo = (data: string) => diaDaSemana(data) === 0;

/** O % com que a pessoa entra num turno do dia `data`, pela regra dela. */
export const pctPadrao = (p: Pick<Pessoa, "parte" | "parteDomingo">, data: string): number =>
  (ehDomingo(data) ? (p.parteDomingo ?? p.parte) : p.parte) ?? 100;

/** O jantar começa nesta hora (minutos do dia, horário de Brasília). Bruno, 30/11/2026. */
export const VIRADA_JANTAR = 17 * 60 + 59;
/** Até esta hora da madrugada ainda é o jantar do dia anterior; depois, o almoço do dia. */
export const VIRADA_ALMOCO = 1 * 60 + 59;

/**
 * O dia de serviço e o turno de agora, no horário de Brasília: almoço das
 * 01h59 às 17h59; depois, jantar até as 01h59 do dia seguinte (o jantar que
 * passa da meia-noite ainda é do dia anterior).
 */
export function turnoAgora(agora = new Date()): { data: string; turno: Turno } {
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(agora))
    p[x.type] = x.value;
  const minutos = (Number(p.hour) % 24) * 60 + Number(p.minute);
  const data = `${p.year}-${p.month}-${p.day}`;
  if (minutos < VIRADA_ALMOCO) {
    const ontem = new Date(Date.UTC(+p.year, +p.month - 1, +p.day - 1)).toISOString().slice(0, 10);
    return { data: ontem, turno: "jantar" };
  }
  return { data, turno: minutos >= VIRADA_JANTAR ? "jantar" : "almoco" };
}

/**
 * Quem trabalhou no turno e com quanto da parte (1 a 100). `diaria`: o valor
 * da diária, se trabalhou como freelancer no turno (gravado ao ligar);
 * `diariaPaga`: quando o gestor marcou a diária como paga.
 */
export type Presenca = { id: string; pct: number; diaria?: number; diariaPaga?: { em: string; por: string } };

/** Valor da diária quando ninguém mudou na Equipe (Bruno, 07/12/2026). */
export const DIARIA_PADRAO = 90;

/** O % do delivery. */
export const PCT_DELIVERY = 50;
/** Do delivery é quem tem 50% como parte de todo dia (no domingo pode ter outro %). */
export const ehDelivery = (p: Pick<Pessoa, "parte">) => p.parte === PCT_DELIVERY;
export const idsDelivery = (equipe: Pessoa[]) => new Set(equipe.filter(ehDelivery).map((p) => p.id));
/**
 * Mesa fechada até esta hora (minutos do dia, horário de Brasília) entra na
 * parte do delivery: almoço 14h15, sábado 14h30; jantar 22h15. Domingo não
 * tem corte (ver corteDoTurno).
 */
export function corteDelivery(data: string, turno: Turno): number {
  if (turno === "jantar") return 22 * 60 + 15;
  return diaDaSemana(data) === 6 ? 14 * 60 + 30 : 14 * 60 + 15;
}
/** Primeiro dia com o corte do delivery. */
export const CORTE_DESDE = "2026-11-30";

/**
 * Quanto da taxa de cada turno veio de mesas fechadas até o corte do delivery.
 * null (ou turno ausente) = sem corte: o delivery entra na taxa toda.
 */
export type Cortes = Partial<Record<Turno, number | null>>;

/** Valor adicional de caixinha num turno, lançado pelo gestor. */
export type Adicional = {
  valor: number;
  /** O delivery entra no adicional? */
  delivery: boolean;
};

export type TurnoDia = {
  presencas: Presenca[];
  /** Taxa digitada à mão. null = usa a da Takeat. */
  taxaManual: number | null;
  /** Vai inteiro para a equipe, além da taxa (ver Adicional). */
  adicional?: Adicional;
  /**
   * Encerrado no PC do restaurante sem pagar ("Não pago no dia"): o PC não
   * mexe mais nas presenças e o turno fica a pagar pelo Bruno. `taxa` (e o
   * `corte` do delivery) é a que aparecia na hora, para o aviso de quanto cada
   * um tem a receber.
   */
  encerrado?: { em: string; por: string; taxa: number | null; corte?: number | null };
};

export type Consumo = {
  id: string;
  pessoa: string;
  valor: number;
  descricao: string;
  criadoEm: string;
  /** Turno em que é descontado (sem turno = jantar). */
  turno?: Turno;
  /** Veio de uma comanda a prazo da Takeat (ver ConsumoTakeat); `valor` já tem o desconto. */
  takeat?: PartesPrazo & { comanda: number; /** O cliente da comanda na Takeat. */ cliente?: string };
};

export const turnoDoConsumo = (c: Consumo): Turno => c.turno ?? "jantar";

/** Desconto no consumo da equipe que vem da Takeat (Bruno, 13/12/2026). */
export const DESCONTO_CONSUMO = 0.1;

/**
 * O que foi a Prazo numa comanda, em partes: `consumo` (até o consumo da
 * comanda, com desconto), `entrega` e `servico` (o resto, sem desconto).
 * A soma das três é o valor da conta a prazo na Takeat.
 */
export type PartesPrazo = { consumo: number; entrega: number; servico?: number };

/** Uma comanda da Takeat com pagamento a Prazo e cliente com telefone (lida em takeat.ts). */
export type ConsumoTakeat = PartesPrazo & {
  comanda: number;
  /** Abertura da comanda. */
  em: string;
  turno: Turno;
  /** O cliente da comanda. */
  nome: string | null;
  telefone: string;
  itens: string[];
};

/** Só os dígitos, sem o 55 do Brasil, para comparar telefones. */
export function telefoneLimpo(t: string | null | undefined): string {
  const d = (t ?? "").replace(/\D/g, "");
  return d.length >= 12 && d.startsWith("55") ? d.slice(2) : d;
}

/** O valor a prazo na Takeat, o desconto e o que sai da caixinha. */
export function contaTakeat(c: PartesPrazo) {
  const desconto = arredondar(c.consumo * DESCONTO_CONSUMO);
  const prazo = arredondar(c.consumo + c.entrega + (c.servico ?? 0));
  return { prazo, desconto, valor: arredondar(prazo - desconto) };
}

/** "R$ 58,00 − 10% (R$ 5,80) + entrega R$ 9,00", para mostrar de onde veio o valor. */
export function textoDaConta(c: PartesPrazo): string {
  const { desconto } = contaTakeat(c);
  const pct = `${Math.round(DESCONTO_CONSUMO * 100)}%`;
  return (
    `${reais(c.consumo)} − ${pct} (${reais(desconto)})` +
    (c.entrega ? ` + entrega ${reais(c.entrega)}` : "") +
    (c.servico ? ` + serviço ${reais(c.servico)}` : "")
  );
}

export type LinhaPagamento = {
  pessoa: string;
  nome: string;
  /** Parte da taxa em cada turno. */
  almoco: number;
  jantar: number;
  consumo: number;
  /** Saldo negativo que veio de dias anteriores (0 ou menos). */
  saldoAnterior: number;
  /** almoco + jantar - consumo + saldoAnterior. */
  liquido: number;
  /** O que a pessoa recebe hoje (0 se ficou negativa). */
  pagar: number;
  /** O que passa para o próximo dia (0 ou menos). */
  novoSaldo: number;
};

/** O que cada pessoa ganhou e consumiu num dia, sem saldo (o saldo é do pagamento). */
export type ParteDia = { pessoa: string; nome: string; almoco: number; jantar: number; consumo: number };

/** Um turno pago sozinho, antes do dia fechar. Fica no dia mesmo depois de fechado. */
export type TurnoPago = {
  turno: Turno;
  em: string;
  por: string;
  taxa: number;
  /** Partes só deste turno (o outro com zero) e o consumo lançado nele. */
  partes: ParteDia[];
  pagamento: string;
};

/**
 * Um dia fechado: a taxa usada, as partes do dia e o pagamento em que entrou.
 * Se um turno foi pago antes, `partes` e `taxa` têm o dia inteiro (os dois
 * turnos) e `pagamento` é o do turno que fechou o dia.
 */
export type Fechamento = {
  em: string;
  por: string;
  taxa: Record<Turno, number>;
  partes: ParteDia[];
  /** Id do pagamento (ver Pagamento). */
  pagamento: string;
};

/**
 * Um pagamento cobre um ou mais dias seguidos (de `ini` a `fim`). As partes
 * dos dias são somadas e o saldo negativo é aplicado uma vez, no total.
 */
export type Pagamento = {
  id: string;
  ini: string;
  fim: string;
  dias: string[];
  em: string;
  por: string;
  linhas: LinhaPagamento[];
  /** Saldos antes deste pagamento, para poder reabrir. */
  saldosAntes: Record<string, number>;
  /** Último dia fechado antes deste pagamento (null se for o primeiro). */
  fechadoAntes: string | null;
  /** Pagamento de um turno só (ini = fim). */
  turno?: Turno;
};

export const idPagamento = (ini: string, fim: string, turno?: Turno) => `${ini}_${fim}${turno ? `_${turno}` : ""}`;
export const PAGAMENTO_ID = /^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}(_(almoco|jantar))?$/;
/** As partes de um id de pagamento. */
export function lerIdPagamento(id: string): { ini: string; fim: string; turno?: Turno } {
  const turno = id.slice(22);
  return { ini: id.slice(0, 10), fim: id.slice(11, 21), ...(turno ? { turno: turno as Turno } : {}) };
}
/** Um pagamento cobre no máximo isto de dias. */
export const MAX_DIAS_PAGAMENTO = 31;

export type Dia = {
  data: string;
  turnos: Record<Turno, TurnoDia>;
  consumos: Consumo[];
  turnoPago?: TurnoPago;
  fechamento?: Fechamento;
};

/** Os turnos do dia que ainda não foram pagos. */
export const turnosAbertos = (dia: Dia): Turno[] =>
  dia.fechamento ? [] : TURNOS.filter((t) => dia.turnoPago?.turno !== t);

/**
 * O dia com o consumo da equipe lido da Takeat: o Prazo dos clientes ligados
 * a alguém da Equipe pelo telefone (o resto é Prazo de cliente). Entra só em
 * turno aberto: a comanda de um turno já pago vai para o outro turno, se ele
 * ainda estiver aberto. Comanda já gravada no dia (turno pago) não entra de novo.
 */
export function comConsumoTakeat(dia: Dia, lidos: ConsumoTakeat[] | undefined, equipe: Pessoa[]): Dia {
  const abertos = turnosAbertos(dia);
  const gravadas = new Set(dia.consumos.map((c) => c.takeat?.comanda));
  const novos: Consumo[] = [];
  for (const l of lidos ?? []) {
    const turno = abertos.includes(l.turno) ? l.turno : abertos[0];
    const pessoa = equipe.find((p) => p.telefone && p.telefone === l.telefone)?.id;
    if (!turno || !pessoa || gravadas.has(l.comanda)) continue;
    novos.push({
      id: `takeat-${l.comanda}`,
      pessoa,
      valor: contaTakeat(l).valor,
      descricao: l.itens.join(", "),
      criadoEm: l.em,
      turno,
      takeat: {
        comanda: l.comanda,
        ...(l.nome ? { cliente: l.nome } : {}),
        consumo: l.consumo,
        entrega: l.entrega,
        ...(l.servico ? { servico: l.servico } : {}),
      },
    });
  }
  return novos.length ? { ...dia, consumos: [...dia.consumos, ...novos] } : dia;
}

/** Uma conta a prazo da equipe já descontada na caixinha, esperando a baixa na Takeat. */
export type AQuitar = {
  comanda: number;
  /** Dia da comanda na Caixinha. */
  data: string;
  pessoa: string;
  /** O cliente da comanda na Takeat. */
  cliente: string;
  /** O valor da conta a prazo na Takeat. */
  prazo: number;
  /** O que saiu da caixinha (com o desconto). */
  descontado: number;
  /** O pagamento da caixinha que descontou. */
  pagamento: string;
  /** Marcada como quitada na Takeat (fica na lista por uns dias, para desfazer). */
  quitada?: { em: string; por: string };
};

/** Quanto tempo a conta quitada fica na lista, com o Desfazer. */
export const DIAS_QUITADA = 14;

/** A lista depois de um pagamento: entram as contas novas (a já listada não entra de novo) e saem as quitadas antigas. */
export function juntarAQuitar(lista: AQuitar[] | undefined, novas: AQuitar[], agora = Date.now()): AQuitar[] {
  const limite = agora - DIAS_QUITADA * 86_400_000;
  const atuais = (lista ?? []).filter((q) => !q.quitada || new Date(q.quitada.em).getTime() >= limite);
  const ja = new Set(atuais.map((q) => q.comanda));
  return [...atuais, ...novas.filter((q) => !ja.has(q.comanda))];
}

/**
 * As contas a prazo que um pagamento acabou de descontar: os consumos da
 * Takeat de `turnos` que estão no dia lido (`dia`) e ainda não estavam
 * gravados (`salvo`).
 */
export function contasAQuitar(salvo: Dia, dia: Dia, turnos: Turno[], pagamento: string, equipe: Pessoa[]): AQuitar[] {
  const gravadas = new Set(salvo.consumos.map((c) => c.takeat?.comanda));
  return dia.consumos.flatMap((c) =>
    c.takeat && !gravadas.has(c.takeat.comanda) && turnos.includes(turnoDoConsumo(c))
      ? [
          {
            comanda: c.takeat.comanda,
            data: dia.data,
            pessoa: c.pessoa,
            cliente: c.takeat.cliente ?? equipe.find((p) => p.id === c.pessoa)?.nome ?? "",
            prazo: contaTakeat(c.takeat).prazo,
            descontado: c.valor,
            pagamento,
          },
        ]
      : [],
  );
}

export type Estado = {
  /** Saldo negativo de cada pessoa (só quem deve aparece). */
  saldos: Record<string, number>;
  /** Último dia fechado; os dias se fecham em ordem. */
  ultimoFechado: string | null;
  /** Ids dos pagamentos feitos, do mais antigo ao mais novo. */
  pagamentos?: string[];
  /** Contas a prazo da equipe descontadas e ainda não quitadas na Takeat. */
  quitar?: AQuitar[];
};

export const diaVazio = (data: string): Dia => ({
  data,
  turnos: { almoco: { presencas: [], taxaManual: null }, jantar: { presencas: [], taxaManual: null } },
  consumos: [],
});

const centavos = (v: number) => Math.round(v * 100);
export const arredondar = (v: number) => centavos(v) / 100;
/** O que a equipe recebe no turno: 95% da taxa e o adicional inteiro. */
export const paraAEquipe = (taxa: number, adicional?: Adicional) =>
  arredondar(taxa * PARTE_EQUIPE + (adicional?.valor ?? 0));

/**
 * Divide `bolo` (em centavos) entre `presencas`, proporcional ao % de cada um,
 * somando em `centavosDe`. Os centavos que sobram do arredondamento vão para
 * as maiores frações, para a soma bater exatamente com o bolo.
 */
function dividir(bolo: number, presencas: Presenca[], centavosDe: Map<string, number>) {
  const soma = presencas.reduce((s, p) => s + p.pct, 0);
  if (!soma || bolo <= 0) return;
  const partes = presencas.map((p) => {
    const exato = (bolo * p.pct) / soma;
    return { id: p.id, base: Math.floor(exato), resto: exato - Math.floor(exato) };
  });
  let sobra = bolo - partes.reduce((s, p) => s + p.base, 0);
  for (const p of [...partes].sort((a, b) => b.resto - a.resto)) {
    if (sobra <= 0) break;
    p.base += 1;
    sobra -= 1;
  }
  for (const p of partes) centavosDe.set(p.id, (centavosDe.get(p.id) ?? 0) + p.base);
}

/**
 * Divide a parte da equipe na taxa entre os presentes, proporcional ao % de cada um.
 * Com `ateCorte` (a taxa das mesas fechadas até o corte do delivery), quem está
 * em `delivery` entra só nessa parte; a do resto da taxa fica com os outros.
 * O `adicional` entra inteiro, entre todos ou só entre quem não é do delivery.
 */
export function repartir(
  taxa: number,
  presencas: Presenca[],
  ateCorte?: number | null,
  delivery: ReadonlySet<string> = new Set(),
  adicional?: Adicional,
): Map<string, number> {
  const centavosDe = new Map<string, number>(presencas.map((p) => [p.id, 0]));
  const validas = presencas.filter((p) => p.pct > 0);
  const ficaram = validas.filter((p) => !delivery.has(p.id));
  const bolo = centavos(Math.max(0, taxa) * PARTE_EQUIPE);
  // sem corte, sem ninguém do delivery ou só gente do delivery: um bolo só
  if (ateCorte == null || ficaram.length === validas.length || !ficaram.length) dividir(bolo, validas, centavosDe);
  else {
    const antes = Math.min(bolo, centavos(Math.max(0, ateCorte) * PARTE_EQUIPE));
    dividir(antes, validas, centavosDe);
    dividir(bolo - antes, ficaram, centavosDe);
  }
  // sem ninguém fora do delivery, o adicional fica com quem está
  if (adicional) dividir(centavos(adicional.valor), adicional.delivery || !ficaram.length ? validas : ficaram, centavosDe);
  return new Map([...centavosDe].map(([id, c]) => [id, c / 100]));
}

const porNome = <T extends { nome: string }>(x: T, y: T) => x.nome.localeCompare(y.nome, "pt-BR");

/**
 * As partes de cada pessoa num dia, com as taxas já decididas. Com `turnos`,
 * conta só esses turnos (a taxa e o consumo lançado neles). `cortes`: quanto
 * de cada taxa entra na parte do delivery (ver Cortes).
 */
export function partesDoDia(
  dia: Dia,
  taxa: Record<Turno, number>,
  equipe: Pessoa[],
  turnos: Turno[] = TURNOS,
  cortes: Cortes = {},
): ParteDia[] {
  const vazio = new Map<string, number>();
  const delivery = idsDelivery(equipe);
  const { almoco: a, jantar: j } = dia.turnos;
  const almoco = turnos.includes("almoco") ? repartir(taxa.almoco, a.presencas, cortes.almoco, delivery, a.adicional) : vazio;
  const jantar = turnos.includes("jantar") ? repartir(taxa.jantar, j.presencas, cortes.jantar, delivery, j.adicional) : vazio;
  const consumo = new Map<string, number>();
  for (const c of dia.consumos)
    if (turnos.includes(turnoDoConsumo(c))) consumo.set(c.pessoa, (consumo.get(c.pessoa) ?? 0) + c.valor);

  // entra quem trabalhou e quem consumiu
  const ids = new Set<string>([...almoco.keys(), ...jantar.keys(), ...consumo.keys()]);
  const nome = (id: string) => equipe.find((p) => p.id === id)?.nome ?? "(removido)";
  return [...ids]
    .map((id) => ({
      pessoa: id,
      nome: nome(id),
      almoco: almoco.get(id) ?? 0,
      jantar: jantar.get(id) ?? 0,
      consumo: arredondar(consumo.get(id) ?? 0),
    }))
    .sort(porNome);
}

/**
 * Soma as partes de vários dias e aplica o saldo negativo que cada um trazia:
 * o que a pessoa recebe no pagamento e o que fica devendo depois dele.
 */
export function somarPagamento(dias: ParteDia[][], saldos: Record<string, number>): LinhaPagamento[] {
  const soma = new Map<string, ParteDia>();
  for (const partes of dias)
    for (const p of partes) {
      const s = soma.get(p.pessoa) ?? { ...p, almoco: 0, jantar: 0, consumo: 0 };
      s.almoco += p.almoco;
      s.jantar += p.jantar;
      s.consumo += p.consumo;
      soma.set(p.pessoa, s);
    }
  return [...soma.values()]
    .map((p) => {
      const a = arredondar(p.almoco);
      const j = arredondar(p.jantar);
      const c = arredondar(p.consumo);
      const s = saldos[p.pessoa] ?? 0;
      const liquido = arredondar(a + j - c + s);
      return {
        pessoa: p.pessoa,
        nome: p.nome,
        almoco: a,
        jantar: j,
        consumo: c,
        saldoAnterior: s,
        liquido,
        pagar: Math.max(0, liquido),
        novoSaldo: Math.min(0, liquido),
      };
    })
    .sort(porNome);
}

/** O pagamento de um dia só (ou dos turnos dados), pessoa a pessoa. */
export const calcularDia = (
  dia: Dia,
  taxa: Record<Turno, number>,
  equipe: Pessoa[],
  saldos: Record<string, number>,
  turnos: Turno[] = TURNOS,
  cortes: Cortes = {},
) => somarPagamento([partesDoDia(dia, taxa, equipe, turnos, cortes)], saldos);

/** Junta as partes de dois pagamentos do mesmo dia (turno pago antes + o resto). */
export function juntarPartes(a: ParteDia[], b: ParteDia[]): ParteDia[] {
  const soma = new Map<string, ParteDia>();
  for (const p of [...a, ...b]) {
    const s = soma.get(p.pessoa);
    soma.set(
      p.pessoa,
      s
        ? {
            ...s,
            almoco: arredondar(s.almoco + p.almoco),
            jantar: arredondar(s.jantar + p.jantar),
            consumo: arredondar(s.consumo + p.consumo),
          }
        : { ...p },
    );
  }
  return [...soma.values()].sort(porNome);
}

/** As partes que entraram num pagamento, para um dia dele. */
export function partesNoPagamento(dia: Dia, pagamento: string): ParteDia[] {
  const tp = dia.turnoPago;
  if (tp?.pagamento === pagamento) return tp.partes;
  if (dia.fechamento?.pagamento !== pagamento) return [];
  if (!tp) return dia.fechamento.partes;
  // o dia inteiro menos o turno pago antes
  return dia.fechamento.partes
    .map((p) => {
      const antes = tp.partes.find((x) => x.pessoa === p.pessoa);
      return antes
        ? {
            ...p,
            almoco: arredondar(p.almoco - antes.almoco),
            jantar: arredondar(p.jantar - antes.jantar),
            consumo: arredondar(p.consumo - antes.consumo),
          }
        : p;
    })
    .filter((p) => p.almoco || p.jantar || p.consumo);
}

/** Os dias de `ini` a `fim`, inclusive. */
export function diasEntre(ini: string, fim: string): string[] {
  const lista: string[] = [];
  for (let d = ini; d <= fim && lista.length <= 400; ) {
    lista.push(d);
    const [a, m, n] = d.split("-").map(Number);
    d = new Date(Date.UTC(a, m - 1, n + 1)).toISOString().slice(0, 10);
  }
  return lista;
}

export const reais = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 });
