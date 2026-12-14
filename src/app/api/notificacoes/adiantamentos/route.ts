// Chamado de 15 em 15 minutos pela agenda da Vercel (vercel.json,
// "lembrete-adiantamento"): lembra o gestor que aprovou um adiantamento e
// ainda não marcou se o Pix foi pago. Só responde a quem manda o segredo
// CRON_SECRET (a agenda manda no Authorization: Bearer).

import { createHash, timingSafeEqual } from "node:crypto";
import { lembrarAdiantamentos } from "@/lib/notificacoes/adiantamento";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function autorizado(req: Request): boolean {
  const segredo = process.env.CRON_SECRET;
  const enviado = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!segredo || !enviado) return false;
  const a = createHash("sha256").update(segredo).digest();
  const b = createHash("sha256").update(enviado).digest();
  return timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!autorizado(req)) return Response.json({ erro: "não autorizado" }, { status: 401 });
  try {
    return Response.json(await lembrarAdiantamentos());
  } catch (erro) {
    console.error("notificacoes: lembrete do adiantamento falhou", erro);
    return Response.json({ erro: "falhou" }, { status: 500 });
  }
}
