// Chamado todo dia às 9h pela agenda da Vercel (vercel.json, "aviso-cadastro"):
// avisa no celular quem ainda não completou o cadastro obrigatório. Só
// responde a quem manda o segredo CRON_SECRET (a agenda manda no
// Authorization: Bearer).

import { createHash, timingSafeEqual } from "node:crypto";
import { avisarCadastroPendente } from "@/lib/notificacoes/cadastro";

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
    return Response.json(await avisarCadastroPendente());
  } catch (erro) {
    console.error("notificacoes: aviso do cadastro falhou", erro);
    return Response.json({ erro: "falhou" }, { status: 500 });
  }
}
