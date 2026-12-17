// Meus pagamentos (pedido do Bruno em 16/12/2026): salário, 13º e o que mais
// a folha pagar, com o holerite de cada pessoa. Os valores vêm dos PDFs da
// Omni (ver omni.ts). Sem código de servidor, para as telas também usarem.

export type ItemPagamento = {
  /** Id da pessoa na equipe da Caixinha. */
  pessoa: string;
  /** Código e nome do funcionário na Omni. */
  codigo: string;
  nomeOmni: string;
  liquido: number;
  /** Tem o holerite (a página do recibo) guardado. */
  holerite?: true;
};

export type Pagamento = {
  id: string;
  /** "Salário de novembro", "13º salário: 2ª parcela"… */
  titulo: string;
  /** AAAA-MM-DD: o dia em que foi pago ou, se previsto, em que vai ser pago. */
  data: string;
  situacao: "previsto" | "pago";
  itens: ItemPagamento[];
  criadoEm: string;
  criadoPor: string;
  pagoEm?: string;
  pagoPor?: string;
};

export const ID_PAGAMENTO = /^[a-z0-9-]{6,60}$/;

export const totalDe = (p: Pagamento) => Math.round(p.itens.reduce((s, i) => s + i.liquido, 0) * 100) / 100;

/** "18/12/2026, sexta-feira" */
export function diaDoPagamento(data: string): string {
  const d = new Date(`${data}T12:00:00-03:00`);
  const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
  const semana = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long" }).format(d);
  return `${dia}, ${semana}`;
}
