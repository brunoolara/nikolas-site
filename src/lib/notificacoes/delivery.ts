// A vigilância do delivery: chamada a cada 2 minutos pelo relógio (pg_cron do
// Supabase do Nikola's) e, desde 09/12/2026, pelo webhook da Takeat quando um
// pedido é criado. Lê os pedidos da Takeat — a mesma leitura do Ao vivo,
// guardada por 2 min, então as duas coisas juntas gastam uma consulta — e
// avisa quem tem o Ao vivo e ligou o aviso:
// - pedido novo: assim que aparece;
// - atrasado: só quando o pedido está há 1h30 ou mais "em preparação" (Bruno,
//   12/11/2026). Pronto, saiu ou entregue não avisa mais: avisava pedido que já
//   tinha saído e só não tinha sido marcado como saiu na Takeat. O tempo conta
//   de quando o pedido foi aceito (ou da abertura, se não tiver o aceite).
// Na primeira leitura (sem estado guardado) só anota o que já existe, para
// não disparar uma enxurrada de "pedido novo" de coisas antigas.

import "server-only";
import { atualizaAgora, comandasAoVivo } from "@/lib/takeat/comandas";
import { ehDelivery, instanteAtual, pedidoDelivery, inicioDoServico, type PedidoDelivery } from "@/lib/operacao/regras";
import { MASTER, lerUsuarios } from "@/lib/acessos/usuarios";
import {
  PREFERENCIAS_PADRAO,
  atualizarEstadoDelivery,
  lerInscricoes,
  lerPreferencias,
  type Inscricao,
  type TipoAviso,
} from "./armazem";
import { enviar } from "./enviar";
import { decidir, minutosEmPreparo } from "./vigia";
import { guardarNoHistorico } from "./historico";
import { reais } from "@/lib/caixinha/tipos";

/** Quem pode receber avisos do delivery: o master e quem tem o Ao vivo. */
/** Quem tem o Ao vivo e quer esse aviso, e os aparelhos inscritos dessas pessoas. */
async function quemRecebe(tipo: TipoAviso): Promise<{ usuarios: string[]; aparelhos: Inscricao[] }> {
  const [inscricoes, prefs, cadastro] = await Promise.all([lerInscricoes(), lerPreferencias(), lerUsuarios()]);
  const usuarios = [MASTER, ...cadastro.filter((u) => u.ativo && u.areas.includes("operacao")).map((u) => u.usuario)].filter(
    (u) => ({ ...PREFERENCIAS_PADRAO, ...prefs[u] })[tipo],
  );
  return { usuarios, aparelhos: inscricoes.filter((i) => usuarios.includes(i.usuario)) };
}

const resumoItens = (p: PedidoDelivery) => {
  const n = p.itens.reduce((s, i) => s + i.qtd, 0);
  return n === 1 ? "1 item" : `${n} itens`;
};

const quem = (p: PedidoDelivery) => [p.senha ? `#${p.senha}` : "", p.cliente].filter(Boolean).join(" ");

const horaLocal = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

export type Resultado = { pulou?: string; novos: number; atrasados: number; enviados: number };

export async function vigiarDelivery(): Promise<Resultado> {
  if (!atualizaAgora()) return { pulou: "pausa da madrugada", novos: 0, atrasados: 0, enviados: 0 };
  const leitura = await comandasAoVivo();
  if (leitura.erro) return { pulou: leitura.erro, novos: 0, atrasados: 0, enviados: 0 };

  const agora = instanteAtual();
  const desde = inicioDoServico(agora);
  const pedidos = leitura.comandas
    .filter(ehDelivery)
    .map((c) => pedidoDelivery(c, agora))
    .filter((p) => p.etapa !== "cancelado" && new Date(p.inicio).getTime() >= desde - 6 * 3_600_000);

  // Grava o estado ANTES de avisar: o relógio e o webhook podem rodar juntos, e
  // a gravação com ifMatch deixa só um deles ver cada pedido como novo.
  let primeira = false;
  let novos: PedidoDelivery[] = [];
  let atrasados: PedidoDelivery[] = [];
  await atualizarEstadoDelivery((guardado) => {
    const d = decidir(guardado, pedidos, agora);
    primeira = !guardado;
    novos = d.novos;
    atrasados = d.atrasados;
    return d.estado;
  });
  if (primeira)
    return { pulou: "primeira leitura: só anotei os pedidos que já existiam", novos: 0, atrasados: 0, enviados: 0 };

  let enviados = 0;
  if (novos.length) {
    const { usuarios, aparelhos } = await quemRecebe("deliveryNovo");
    for (const p of novos) {
      enviados += await enviar(aparelhos, {
        title: p.retirada ? "Novo pedido para retirar" : "Novo pedido de delivery",
        body: [quem(p), p.bairro, resumoItens(p)].filter(Boolean).join(" · "),
        tag: `delivery-${p.id}`,
        url: "/operacao?ver=delivery",
      });
      // na tela Avisos, resumido: a hora do pedido, o cliente e o valor (pedido do Bruno em 26/11/2026)
      await guardarNoHistorico({
        tipo: "deliveryNovo",
        para: usuarios,
        titulo: `${p.retirada ? "Pedido para retirar" : "Novo pedido"} · ${horaLocal(p.inicio)}`,
        texto: [quem(p) || "Cliente sem nome", reais(p.valor)].join(" · "),
        url: "/operacao?ver=delivery",
      });
    }
  }
  if (atrasados.length) {
    const { usuarios, aparelhos } = await quemRecebe("deliveryAtrasado");
    for (const p of atrasados) {
      const mensagem = {
        title: "Delivery atrasado",
        body: `${quem(p)}: ${minutosEmPreparo(p, agora)} min em preparação.`,
        tag: `atraso-${p.id}`,
        url: "/operacao?ver=delivery",
      };
      enviados += await enviar(aparelhos, mensagem);
      await guardarNoHistorico({ tipo: "deliveryAtrasado", para: usuarios, titulo: mensagem.title, texto: mensagem.body, url: mensagem.url });
    }
  }

  return { novos: novos.length, atrasados: atrasados.length, enviados };
}
