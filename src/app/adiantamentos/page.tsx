// Adiantamento: o funcionário pede e acompanha os pedidos; os gestores veem
// os pedidos para aprovar, os aprovados esperando o Pix (com a chave e o Pix
// com valor) e o que já foi resolvido.

import Cabecalho from "@/components/painel/Cabecalho";
import { redirect } from "next/navigation";
import { sessaoAtual } from "@/lib/acessos/sessao";
import { ehGestor } from "@/lib/notificacoes/armazem";
import { lerAdiantamentos, lerEquipe } from "@/lib/caixinha/armazem";
import { ROTULO_SITUACAO, type Adiantamento } from "@/lib/caixinha/adiantamento";
import { reais } from "@/lib/caixinha/tipos";
import { chaveParaCopiar, mostrarChave, pixComValor, ROTULO_PIX } from "@/lib/caixinha/pix";
import BotoesPix from "../caixinha/BotoesPix";
import PedirAdiantamento from "./PedirAdiantamento";
import BotoesAdiantamento from "./BotoesAdiantamento";

const quando = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));

const SELO: Record<Adiantamento["situacao"], string> = {
  pedido: "p-selo-ambar",
  aprovado: "p-selo-ambar",
  recusado: "p-selo-vermelho",
  pago: "p-selo-verde",
  naoPago: "p-selo-vermelho",
};

function Situacao({ a }: { a: Adiantamento }) {
  return <span className={`p-selo ${SELO[a.situacao]}`}>{ROTULO_SITUACAO[a.situacao]}</span>;
}

/** Quem decidiu e quem marcou, numa linha. */
function Historia({ a }: { a: Adiantamento }) {
  const partes = [`Pedido ${quando(a.pedidoEm)}`];
  if (a.decididoEm)
    partes.push(`${a.situacao === "recusado" ? "recusado" : "aprovado"} por ${a.decididoPorNome} ${quando(a.decididoEm)}`);
  if (a.marcadoEm) partes.push(`${a.situacao === "pago" ? "pago" : "não pago"}, marcado por ${a.marcadoPor} ${quando(a.marcadoEm)}`);
  return <p className="mt-0.5 text-xs text-cafe first-letter:uppercase">{partes.join(" · ")}</p>;
}

export default async function Adiantamentos() {
  // o layout já barra, mas o Next pode pedir só a página sem rodar o layout
  const sessao = await sessaoAtual();
  if (!sessao) redirect("/");
  const gestor = ehGestor(sessao);
  if (!sessao.pessoa && !gestor) return null;

  const [lista, equipe] = await Promise.all([lerAdiantamentos(), gestor ? lerEquipe() : []]);
  const recentes = [...lista].sort((a, b) => b.pedidoEm.localeCompare(a.pedidoEm));
  const meus = sessao.pessoa ? recentes.filter((a) => a.pessoa === sessao.pessoa).slice(0, 20) : [];
  const pedidos = recentes.filter((a) => a.situacao === "pedido");
  const aprovados = recentes.filter((a) => a.situacao === "aprovado");
  const resolvidos = recentes.filter((a) => a.situacao !== "pedido" && a.situacao !== "aprovado").slice(0, 30);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:py-10">
      <Cabecalho
        titulo="Adiantamento"
        descricao={
          gestor
            ? "Os pedidos de adiantamento da equipe: aprove ou recuse e, depois do Pix, marque como pago."
            : "Peça um adiantamento. Aprovado, você recebe por Pix e o valor sai da sua caixinha no próximo pagamento."
        }
      />

      <div className="mt-6 grid max-w-2xl gap-4">
        {sessao.pessoa ? (
          <section className="p-cartao p-5">
            <h2 className="p-cartao-titulo">Pedir adiantamento</h2>
            <p className="mt-1 text-sm text-cafe">
              Os gestores recebem o pedido no celular. Você recebe um aviso quando aprovarem ou recusarem.
            </p>
            <PedirAdiantamento />
            {meus.length ? (
              <ul className="mt-5 divide-y divide-linha/70 border-t border-linha/70">
                {meus.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold tabular-nums">{reais(a.valor)}</p>
                      <Historia a={a} />
                    </div>
                    <Situacao a={a} />
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        {gestor ? (
          <>
            <section className="p-cartao p-5">
              <h2 className="p-cartao-titulo">Para aprovar</h2>
              {pedidos.length ? (
                <ul className="mt-3 divide-y divide-linha/70">
                  {pedidos.map((a) => (
                    <li key={a.id} className="grid gap-3 py-3 sm:grid-cols-[1fr_16rem] sm:items-center">
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {a.nome} <span className="tabular-nums">· {reais(a.valor)}</span>
                        </p>
                        <Historia a={a} />
                      </div>
                      <BotoesAdiantamento id={a.id} nome={a.nome} valor={a.valor} modo="decidir" />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-cafe">Nenhum pedido esperando.</p>
              )}
            </section>

            <section className="p-cartao p-5">
              <h2 className="p-cartao-titulo">Aprovados, falta o Pix</h2>
              <p className="mt-1 text-sm text-cafe">
                Depois de fazer o Pix, marque como pago. Sem marcar, quem aprovou recebe um lembrete em 1 hora e depois
                um por dia.
              </p>
              {aprovados.length ? (
                <ul className="mt-3 divide-y divide-linha/70">
                  {aprovados.map((a) => {
                    const pix = equipe.find((p) => p.id === a.pessoa)?.pix;
                    return (
                      <li key={a.id} className="grid gap-3 py-3 sm:grid-cols-[1fr_16rem]">
                        <div className="min-w-0">
                          <p className="font-semibold">
                            {a.nome} <span className="tabular-nums">· {reais(a.valor)}</span>
                          </p>
                          <Historia a={a} />
                          <div className="mt-2">
                            {pix ? (
                              <BotoesPix
                                rotulo={ROTULO_PIX[pix.tipo]}
                                mostrar={mostrarChave(pix)}
                                chave={chaveParaCopiar(pix)}
                                codigo={pixComValor(pix, a.valor, a.nome)}
                                nova={null}
                              />
                            ) : (
                              <p className="text-xs text-[var(--p-vermelho)]">Sem chave Pix cadastrada.</p>
                            )}
                          </div>
                        </div>
                        <BotoesAdiantamento id={a.id} nome={a.nome} valor={a.valor} modo="marcar" />
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-cafe">Nenhum adiantamento esperando o Pix.</p>
              )}
            </section>

            {resolvidos.length ? (
              <section className="p-cartao p-5">
                <h2 className="p-cartao-titulo">Resolvidos</h2>
                <ul className="mt-3 divide-y divide-linha/70">
                  {resolvidos.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-3">
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {a.nome} <span className="tabular-nums">· {reais(a.valor)}</span>
                        </p>
                        <Historia a={a} />
                      </div>
                      <Situacao a={a} />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
