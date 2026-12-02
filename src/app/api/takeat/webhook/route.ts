// Webhook de pedidos da Takeat (beta, dezembro de 2026): a cada mudança de
// status de um pedido, a Takeat manda um POST assinado para cá.
//
// O evento só diz qual pedido mudou e para qual status (sem cliente, itens ou
// endereço), e a criação do pedido não gera evento. No Nikola's, 3 de cada 4
// deliveries já nascem aceitos, então o primeiro evento deles é o "Pronto"
// (a saída). Por isso o relógio de 2 min continua sendo quem descobre pedido
// novo e atraso. O webhook faz o Ao vivo ver logo o aceite, a saída, a
// finalização e o cancelamento: cada evento de delivery só anota a hora, e a
// próxima vez que a tela ou o relógio pedir o Ao vivo, a leitura é refeita
// (ver anotarEvento em src/lib/takeat/comandas.ts). Como a tela relê a Takeat
// em vez de usar o status do evento, evento repetido ou fora de ordem não faz mal.
//
// Cadastro: o dono cria o webhook no portal da Takeat (menu "Webhooks de
// pedidos") com o endereço https://www.nikolasrestaurante.com.br/api/takeat/webhook
// (com www: a Takeat não segue redirecionamento). O segredo que o portal mostra
// uma vez só vai na Vercel, em TAKEAT_WEBHOOK_SECRET.

import { createHmac, timingSafeEqual } from "node:crypto";
import { anotarEvento } from "@/lib/takeat/comandas";

export const dynamic = "force-dynamic";

type Evento = { event_id?: string; type?: string; channel?: string };

/** Assinatura "v1=" + hex(HMAC-SHA256(segredo, timestamp + "." + corpo bruto)), com até 5 min de diferença. */
function assinado(req: Request, corpo: Buffer, segredo: string): boolean {
  const ts = req.headers.get("x-takeat-timestamp") ?? "";
  if (!/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const esperado = createHmac("sha256", segredo).update(`${ts}.`).update(corpo).digest();
  // Ao trocar o segredo no portal, por 24 h a Takeat assina com os dois, e a
  // assinatura do anterior vem em X-Takeat-Previous-Signature. Aceitar
  // qualquer uma das duas deixa trocar o segredo na Vercel sem perder evento.
  return ["x-takeat-signature", "x-takeat-previous-signature"].some((nome) => {
    const valor = req.headers.get(nome) ?? "";
    return /^v1=[0-9a-f]{64}$/.test(valor) && timingSafeEqual(esperado, Buffer.from(valor.slice(3), "hex"));
  });
}

export async function POST(req: Request) {
  const segredo = process.env.TAKEAT_WEBHOOK_SECRET?.trim();
  // 503: a Takeat tenta de novo (até 8 vezes, ao longo de algumas horas)
  if (!segredo) return Response.json({ erro: "webhook não configurado" }, { status: 503 });

  const corpo = Buffer.from(await req.arrayBuffer());
  if (!assinado(req, corpo, segredo)) return Response.json({ erro: "assinatura inválida" }, { status: 401 });

  let evento: Evento;
  try {
    evento = JSON.parse(corpo.toString("utf8")) as Evento;
  } catch {
    return Response.json({ erro: "corpo inválido" }, { status: 400 });
  }
  if (evento.event_id !== req.headers.get("x-takeat-event-id"))
    return Response.json({ erro: "evento não confere" }, { status: 400 });

  // mesa, balcão e totem também chegam aqui; o Ao vivo só ganha com o delivery
  if (evento.type === "order.status.changed" && evento.channel === "delivery") {
    try {
      await anotarEvento();
    } catch (erro) {
      // 500: a Takeat tenta de novo
      console.error("takeat: não consegui anotar o evento do webhook", erro);
      return Response.json({ erro: "falhou" }, { status: 500 });
    }
  }
  return Response.json({ ok: true });
}
