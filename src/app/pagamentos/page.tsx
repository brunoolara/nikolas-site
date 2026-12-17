// Meus pagamentos. O funcionário vê os próximos pagamentos (valor previsto e a
// data, sem holerite) e os recebidos (com o holerite, ou "em breve" enquanto a
// Omni não manda). Os sócios publicam a partir dos PDFs da Omni e veem tudo.

import Link from "next/link";
import { redirect } from "next/navigation";
import Cabecalho from "@/components/painel/Cabecalho";
import { ehSocio, sessaoAtual } from "@/lib/acessos/sessao";
import { lerEquipe } from "@/lib/caixinha/armazem";
import { reais } from "@/lib/caixinha/tipos";
import { hoje } from "@/lib/posts/tipos";
import { lerPagamentos } from "@/lib/rh/armazem";
import { diaDoPagamento, totalDe, type ItemPagamento, type Pagamento } from "@/lib/rh/tipos";
import NovoPagamento from "./NovoPagamento";
import AcoesPagamento from "./AcoesPagamento";

const maisNovoPrimeiro = (a: Pagamento, b: Pagamento) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm);

export default async function Pagamentos() {
  // o layout já barra, mas o Next pode pedir só a página sem rodar o layout
  const sessao = await sessaoAtual();
  if (!sessao) redirect("/");
  const socio = ehSocio(sessao);
  if (!sessao.pessoa && !socio) return null;

  const [pagamentos, equipe] = await Promise.all([lerPagamentos(), socio ? lerEquipe() : []]);

  const meus = sessao.pessoa
    ? pagamentos
        .map((p) => ({ p, item: p.itens.find((i) => i.pessoa === sessao.pessoa) }))
        .filter((x): x is { p: Pagamento; item: ItemPagamento } => Boolean(x.item))
    : [];
  const proximos = meus.filter((x) => x.p.situacao === "previsto").sort((a, b) => a.p.data.localeCompare(b.p.data));
  const recebidos = meus.filter((x) => x.p.situacao === "pago").sort((a, b) => maisNovoPrimeiro(a.p, b.p));

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:py-10">
      <Cabecalho
        titulo={sessao.pessoa ? "Meus pagamentos" : "Pagamentos da equipe"}
        descricao={
          sessao.pessoa
            ? "Seu salário, 13º e o que mais a folha pagar, com o holerite de cada um."
            : "A folha da equipe a partir dos PDFs da Omni. Só os sócios veem esta tela; cada funcionário vê só o próprio."
        }
      />

      {sessao.pessoa ? (
        <div className="mt-6 grid max-w-2xl gap-6">
          <section>
            <h2 className="font-display text-2xl">Próximos pagamentos</h2>
            {proximos.length ? (
              <div className="mt-3 grid gap-3">
                {proximos.map(({ p, item }) => (
                  <article key={p.id} className="p-cartao p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-semibold">{p.titulo}</h3>
                        <p className="mt-0.5 text-sm text-cafe first-letter:uppercase">
                          Previsto para {diaDoPagamento(p.data)}
                        </p>
                      </div>
                      <span className="p-selo p-selo-ambar">Previsto</span>
                    </div>
                    <p className="p-kpi-valor mt-3 tabular-nums">{reais(item.liquido)}</p>
                    <p className="mt-1 text-sm text-cafe">
                      Valor líquido, já com os descontos. O holerite aparece aqui depois do pagamento.
                    </p>
                  </article>
                ))}
              </div>
            ) : (
              <Vazio>Nenhum pagamento previsto agora.</Vazio>
            )}
          </section>

          <section>
            <h2 className="font-display text-2xl">Recebidos</h2>
            {recebidos.length ? (
              <ul className="p-cartao mt-3 divide-y divide-linha/70">
                {recebidos.map(({ p, item }) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{p.titulo}</p>
                      <p className="text-sm text-cafe">
                        Pago em {diaDoPagamento(p.data)} · <span className="tabular-nums">{reais(item.liquido)}</span>
                      </p>
                    </div>
                    {item.holerite ? (
                      <a
                        href={`/pagamentos/holerite?id=${p.id}`}
                        target="_blank"
                        rel="noopener"
                        className="p-btn p-btn-secundario p-btn-sm"
                      >
                        Holerite (PDF)
                      </a>
                    ) : (
                      <span className="p-selo">Holerite em breve</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <Vazio>Nenhum pagamento recebido ainda.</Vazio>
            )}
          </section>

          {sessao.areas.includes("minha-caixinha") ? (
            <Link href="/minha-caixinha" className="p-cartao flex items-center justify-between gap-3 p-4 hover:bg-creme/40">
              <span>
                <span className="block font-semibold">Caixinha</span>
                <span className="block text-sm text-cafe">A sua parte da taxa de serviço, turno a turno.</span>
              </span>
              <span aria-hidden="true" className="text-cafe">
                →
              </span>
            </Link>
          ) : null}
        </div>
      ) : null}

      {socio ? (
        <div className={`${sessao.pessoa ? "mt-10" : "mt-6"} grid gap-4`}>
          {sessao.pessoa ? (
            <div>
              <h2 className="font-display text-2xl">Pagamentos da equipe</h2>
              <p className="mt-1 text-sm text-cafe">Só os sócios veem esta parte. Cada funcionário vê só o próprio.</p>
            </div>
          ) : null}
          <NovoPagamento
            equipe={equipe
              .filter((p) => !p.freelancer)
              .map((p) => ({ id: p.id, nome: p.nome }))
              .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))}
            hoje={hoje()}
          />
          {[...pagamentos].sort(maisNovoPrimeiro).map((p) => (
            <CartaoSocio key={p.id} p={p} nomes={new Map(equipe.map((e) => [e.id, e.nome]))} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function CartaoSocio({ p, nomes }: { p: Pagamento; nomes: Map<string, string> }) {
  const comHolerite = p.itens.filter((i) => i.holerite).length;
  return (
    <article className="p-cartao p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold">{p.titulo}</h3>
          <p className="mt-0.5 text-sm text-cafe first-letter:uppercase">
            {p.situacao === "pago" ? "Pago em" : "Previsto para"} {diaDoPagamento(p.data)} · {p.itens.length}{" "}
            {p.itens.length === 1 ? "pessoa" : "pessoas"} · holerites {comHolerite} de {p.itens.length}
          </p>
        </div>
        <div className="text-right">
          <span className={`p-selo ${p.situacao === "pago" ? "p-selo-verde" : "p-selo-ambar"}`}>
            {p.situacao === "pago" ? "Pago" : "Previsto"}
          </span>
          <p className="mt-1 font-semibold tabular-nums">{reais(totalDe(p))}</p>
        </div>
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold text-verde">Ver por pessoa</summary>
        <ul className="mt-2 divide-y divide-linha/70 text-sm">
          {[...p.itens]
            .sort((a, b) => (nomes.get(a.pessoa) ?? a.nomeOmni).localeCompare(nomes.get(b.pessoa) ?? b.nomeOmni, "pt-BR"))
            .map((i) => (
              <li key={i.pessoa} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  {nomes.get(i.pessoa) ?? i.nomeOmni}
                  <span className="block text-xs text-cafe">{i.nomeOmni}</span>
                </span>
                <span className="flex items-center gap-3">
                  {i.holerite ? (
                    <a
                      href={`/pagamentos/holerite?id=${p.id}&pessoa=${i.pessoa}`}
                      target="_blank"
                      rel="noopener"
                      className="text-verde underline"
                    >
                      holerite
                    </a>
                  ) : (
                    <span className="text-xs text-cafe">sem holerite</span>
                  )}
                  <span className="tabular-nums font-semibold">{reais(i.liquido)}</span>
                </span>
              </li>
            ))}
        </ul>
      </details>
      <AcoesPagamento id={p.id} titulo={p.titulo} previsto={p.situacao === "previsto"} data={p.data} />
    </article>
  );
}

function Vazio({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-3 rounded-[var(--p-raio)] border border-dashed border-linha bg-white/60 p-6 text-center text-sm text-cafe">
      {children}
    </p>
  );
}
