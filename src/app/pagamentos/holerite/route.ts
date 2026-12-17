// O holerite (a página do recibo) de uma pessoa num pagamento (?id=).
// O funcionário só baixa o próprio, e só depois de pago; quem é a pessoa vem
// da sessão, nunca do endereço. Os sócios baixam o de qualquer um (?pessoa=).

import { ehSocio, sessaoAtual } from "@/lib/acessos/sessao";
import { lerHolerite, lerPagamentos } from "@/lib/rh/armazem";
import { ID_PAGAMENTO } from "@/lib/rh/tipos";

export async function GET(req: Request) {
  const sessao = await sessaoAtual();
  if (!sessao) return new Response("Entre no painel.", { status: 401 });
  const url = new URL(req.url);
  const id = url.searchParams.get("id") ?? "";
  const socio = ehSocio(sessao);
  const pessoa = socio ? (url.searchParams.get("pessoa") ?? sessao.pessoa ?? "") : (sessao.pessoa ?? "");
  if (!ID_PAGAMENTO.test(id) || !pessoa) return new Response("Holerite não encontrado.", { status: 404 });

  const pagamento = (await lerPagamentos()).find((p) => p.id === id);
  const item = pagamento?.itens.find((i) => i.pessoa === pessoa);
  if (!pagamento || !item?.holerite || (!socio && pagamento.situacao !== "pago"))
    return new Response("Holerite não encontrado.", { status: 404 });

  const pdf = await lerHolerite(id, pessoa);
  if (!pdf) return new Response("Holerite não encontrado.", { status: 404 });
  const nome = `Holerite - ${pagamento.titulo} - ${item.nomeOmni}.pdf`.replace(/[^\p{L}\p{N} .º_-]/gu, "");
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(nome)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
