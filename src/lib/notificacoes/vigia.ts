// O que avisar numa leitura do delivery, sem nada de servidor: recebe o que já
// foi avisado e os pedidos de agora, e devolve o que é novo e o estado a gravar.

import type { PedidoDelivery } from "@/lib/operacao/regras";
import type { EstadoDelivery } from "./armazem";

const AVISO_PREPARO_MIN = 90;
/** Quantos pedidos já avisados guardar, para o arquivo não crescer para sempre. */
const GUARDAR = 500;

/** Minutos desde que o pedido entrou em preparação. */
export function minutosEmPreparo(p: PedidoDelivery, agora: number): number {
  const desde = new Date(p.marcos.find((m) => m.rotulo === "Aceito")?.em || p.inicio).getTime();
  return Math.max(0, Math.round((agora - desde) / 60_000));
}

export type Decisao = { novos: PedidoDelivery[]; atrasados: PedidoDelivery[]; estado: EstadoDelivery };

/** Sem estado guardado (primeira leitura), só anota os pedidos que já existem. */
export function decidir(guardado: EstadoDelivery | null, pedidos: PedidoDelivery[], agora: number): Decisao {
  const em = new Date(agora).toISOString();
  const ids = pedidos.map((p) => p.id);
  if (!guardado) return { novos: [], atrasados: [], estado: { vistos: ids, atrasados: [], em } };

  const novos = pedidos.filter(
    (p) => !guardado.vistos.includes(p.id) && p.etapa !== "finalizado" && p.etapa !== "saiu",
  );
  const atrasados = pedidos.filter(
    (p) =>
      p.etapa === "preparo" && minutosEmPreparo(p, agora) >= AVISO_PREPARO_MIN && !guardado.atrasados.includes(p.id),
  );
  // Não tira da lista o pedido que faltou nesta leitura: o relógio e o webhook
  // podem ler em servidores diferentes, e uma leitura de até 2 min atrás faria
  // o pedido recém-avisado parecer novo outra vez.
  const juntar = (antes: number[], agoraIds: number[]) => [...new Set([...antes, ...agoraIds])].slice(-GUARDAR);
  return {
    novos,
    atrasados,
    estado: {
      vistos: juntar(guardado.vistos, ids),
      atrasados: juntar(guardado.atrasados, atrasados.map((p) => p.id)),
      em,
    },
  };
}
