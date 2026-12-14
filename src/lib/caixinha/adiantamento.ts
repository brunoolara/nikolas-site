// Adiantamento de dinheiro da equipe (pedido do Bruno em 14/12/2026).
//
// O funcionário pede um valor; os gestores recebem no celular e aprovam ou
// recusam (quem aprova fica responsável). Aprovado, o funcionário é avisado
// de que recebe por Pix; recusado, também é avisado. Depois do Pix, o gestor
// marca "Paguei" (o valor entra como débito na caixinha da pessoa, no dia do
// pagamento, sem desconto) ou "Não paguei". Aprovado e não marcado em 1 hora,
// quem aprovou recebe um lembrete, e depois um por dia até marcar.
// Sem código de servidor, para as telas também usarem.

import type { Turno } from "./tipos";

export type SituacaoAdiantamento = "pedido" | "aprovado" | "recusado" | "pago" | "naoPago";

export type Adiantamento = {
  id: string;
  /** Pessoa da equipe da Caixinha. */
  pessoa: string;
  nome: string;
  /** Login que pediu (quem recebe os avisos). */
  usuario: string;
  valor: number;
  pedidoEm: string;
  situacao: SituacaoAdiantamento;
  /** Quem aprovou ou recusou (login e nome) e quando. */
  decididoPor?: string;
  decididoPorNome?: string;
  decididoEm?: string;
  /** Quem marcou pago ou não pago, e quando. */
  marcadoPor?: string;
  marcadoEm?: string;
  /** Pago: o dia e o turno da caixinha em que entrou o débito. */
  dia?: string;
  turno?: Turno;
  /** Último lembrete mandado a quem aprovou. */
  lembradoEm?: string;
};

export const ROTULO_SITUACAO: Record<SituacaoAdiantamento, string> = {
  pedido: "Aguardando aprovação",
  aprovado: "Aprovado, aguardando o Pix",
  recusado: "Recusado",
  pago: "Pago",
  naoPago: "Não pago",
};

/** O id do débito na caixinha: o mesmo adiantamento nunca entra duas vezes. */
export const idDoDebito = (a: { id: string }) => `adiantamento-${a.id}`;

const HORA = 3600_000;

/**
 * Já é hora de lembrar quem aprovou? O primeiro 1 hora depois da aprovação;
 * os seguintes um por dia (23h50, para o relógio de 15 em 15 minutos não ir
 * empurrando o horário para a frente).
 */
export function lembreteVencido(a: Adiantamento, agora: number): boolean {
  if (a.situacao !== "aprovado" || !a.decididoEm) return false;
  const desde = Date.parse(a.lembradoEm ?? a.decididoEm);
  return agora - desde >= (a.lembradoEm ? 23 * HORA + 50 * 60_000 : HORA);
}
