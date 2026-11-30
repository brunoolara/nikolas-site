// Qual turno a tela do PC do restaurante mostra (Bruno, 30/11/2026): o do
// relógio (turnoAgora: vira às 17h59 e às 01h59, horário de Brasília), mas,
// se ele já foi fechado (pago no dia ou "Não pago no dia"), o seguinte. Assim
// a tela passa para o próximo turno assim que alguém fecha, e sozinha nas
// viradas quando ninguém fecha. A tela e as ações do PC usam esta mesma conta.

import "server-only";
import { lerDia } from "./armazem";
import { turnoAgora, type Dia, type Turno } from "./tipos";

/** O turno já foi fechado: pago (sozinho ou com o dia) ou marcado "Não pago no dia". */
const fechado = (dia: Dia, t: Turno) => Boolean(dia.fechamento || dia.turnoPago?.turno === t || dia.turnos[t].encerrado);

function seguinte(data: string, turno: Turno): { data: string; turno: Turno } {
  if (turno === "almoco") return { data, turno: "jantar" };
  const [a, m, d] = data.split("-").map(Number);
  return { data: new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10), turno: "almoco" };
}

export async function turnoDoPc(agora = new Date()): Promise<{ data: string; turno: Turno; dia: Dia }> {
  let { data, turno } = turnoAgora(agora);
  let dia = await lerDia(data);
  // no máximo dois passos: almoço e jantar fechados de uma vez levam ao almoço do dia seguinte
  for (let passo = 0; passo < 2 && fechado(dia, turno); passo++) {
    ({ data, turno } = seguinte(data, turno));
    if (dia.data !== data) dia = await lerDia(data);
  }
  return { data, turno, dia };
}
