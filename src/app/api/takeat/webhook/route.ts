// Webhook de pedidos da Takeat (beta, dezembro de 2026): a cada pedido criado
// ou mudança de status, a Takeat manda um POST assinado para cá.
//
// O evento só diz qual pedido mudou e para qual status (sem cliente, itens ou
// endereço), então a tela relê a Takeat em vez de usar o status do evento;
// evento repetido ou fora de ordem não faz mal. Cada evento de delivery anota a
// hora, e a próxima vez que a tela ou o relógio pedir o Ao vivo, a leitura é
// refeita (ver anotarEvento em src/lib/takeat/comandas.ts).
//
// Pedido criado (order.created, desde 09/12/2026) também roda a vigilância do
// delivery na hora, para o celular avisar logo. A Takeat está liberando esse
// evento aos poucos, por origem do pedido, e até lá ele pode não vir: por isso
// o relógio de 2 min continua.
//
// Cadastro: o dono cria o webhook no portal da Takeat (menu "Webhooks de
// pedidos") com o endereço https://www.nikolasrestaurante.com.br/api/takeat/webhook
// (com www: a Takeat não segue redirecionamento). O segredo que o portal mostra
// uma vez só vai na Vercel, em TAKEAT_WEBHOOK_SECRET.

import { createHmac, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { vigiarDelivery } from "@/lib/notificacoes/delivery";
import { anotarEvento, esperaParaReler } from "@/lib/takeat/comandas";

export const dynamic = "force-dynamic";
/** A vigilância roda depois da resposta e pode esperar até 30 s para reler a Takeat. */
export const maxDuration = 90;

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
  const criado = evento.type === "order.created";
  if ((criado || evento.type === "order.status.changed") && evento.channel === "delivery") {
    try {
      await anotarEvento();
    } catch (erro) {
      // 500: a Takeat tenta de novo
      console.error("takeat: não consegui anotar o evento do webhook", erro);
      return Response.json({ erro: "falhou" }, { status: 500 });
    }
    // a Takeat espera a resposta por 5 s: avisa depois de responder
    if (criado)
      after(async () => {
        try {
          const espera = esperaParaReler();
          if (espera) await new Promise((r) => setTimeout(r, espera + 100));
          await vigiarDelivery();
        } catch (erro) {
          console.error("takeat: não consegui avisar o pedido novo do webhook", erro);
        }
      });
  }
  return Response.json({ ok: true });
}
