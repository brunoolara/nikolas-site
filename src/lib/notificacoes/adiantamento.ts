// Os avisos do adiantamento no celular (ver lib/caixinha/adiantamento.ts):
// o pedido vai para todos os gestores, a decisão volta para quem pediu e o
// lembrete de marcar o Pix vai só para quem aprovou. Saem depois da resposta
// (after): uma falha aqui nunca desfaz o pedido nem a decisão.

import "server-only";
import { lerUsuarios } from "@/lib/acessos/usuarios";
import { atualizarAdiantamentos, lerAdiantamentos } from "@/lib/caixinha/armazem";
import { lembreteVencido, type Adiantamento } from "@/lib/caixinha/adiantamento";
import { reais } from "@/lib/caixinha/tipos";
import { lerInscricoes } from "./armazem";
import { gestores } from "./caixinha";
import { enviar, type Mensagem } from "./enviar";

const VALIDADE = 12 * 3600;
const primeiro = (nome: string) => nome.trim().split(" ")[0];

async function mandar(usuarios: string[], mensagem: Mensagem): Promise<number> {
  const inscricoes = await lerInscricoes();
  return enviar(
    inscricoes.filter((i) => usuarios.includes(i.usuario)),
    mensagem,
    VALIDADE,
  );
}

/** Pedido novo: todos os gestores. */
export async function avisarPedido(a: Adiantamento): Promise<void> {
  await mandar(gestores(await lerUsuarios()), {
    title: "Pedido de adiantamento",
    body: `${a.nome} pediu ${reais(a.valor)} de adiantamento. Toque para aprovar ou recusar.`,
    tag: `adiantamento-${a.id}`,
    url: "/adiantamentos",
  });
}

/** Aprovado ou recusado: quem pediu. */
export async function avisarDecisao(a: Adiantamento): Promise<void> {
  const nome = primeiro(a.nome);
  await mandar(
    [a.usuario],
    a.situacao === "aprovado"
      ? {
          title: "Adiantamento aprovado",
          body: `${nome}, seu adiantamento de ${reais(a.valor)} foi aprovado. Em breve você recebe por Pix.`,
          tag: `adiantamento-${a.id}`,
          url: "/adiantamentos",
        }
      : {
          title: "Adiantamento recusado",
          body: `${nome}, seu pedido de adiantamento de ${reais(a.valor)} foi recusado.`,
          tag: `adiantamento-${a.id}`,
          url: "/adiantamentos",
        },
  );
}

/**
 * O relógio (de 15 em 15 minutos): aprovado e não marcado há 1 hora, lembra
 * quem aprovou; depois, uma vez por dia até marcar.
 */
export async function lembrarAdiantamentos(): Promise<{ lembrados: number }> {
  const agora = Date.now();
  const vencidos = (await lerAdiantamentos()).filter((a) => lembreteVencido(a, agora));
  if (!vencidos.length) return { lembrados: 0 };
  const em = new Date(agora).toISOString();
  const ids = vencidos.map((a) => a.id);
  // anota antes de mandar: se duas leituras do relógio se cruzarem, só uma lembra
  let anotados: string[] = [];
  await atualizarAdiantamentos((lista) => {
    anotados = lista.filter((a) => ids.includes(a.id) && lembreteVencido(a, agora)).map((a) => a.id);
    return lista.map((a) => (anotados.includes(a.id) ? { ...a, lembradoEm: em } : a));
  });
  await Promise.all(
    vencidos
      .filter((a) => anotados.includes(a.id) && a.decididoPor)
      .map((a) =>
        mandar([a.decididoPor!], {
          title: "Adiantamento para marcar",
          body: `Você aprovou ${reais(a.valor)} para ${a.nome}. Marque no painel se o Pix foi pago ou não.`,
          tag: `adiantamento-lembrete-${a.id}`,
          url: "/adiantamentos",
        }),
      ),
  );
  return { lembrados: anotados.length };
}
