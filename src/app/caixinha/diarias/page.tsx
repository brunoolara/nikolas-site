// Caixinha × diária, para os gestores (pedido do Bruno em 07/12/2026). A
// diária é paga à parte da caixinha, pelos gestores: aqui fica o que está a
// pagar de cada um, com o Pix, e o "Paguei". No período escolhido: quanto foi
// caixinha (a parte da taxa nos turnos já pagos) e quanto foi diária, quem
// teve diária e em quais turnos.

import Link from "next/link";
import Cabecalho from "@/components/painel/Cabecalho";
import { exigir } from "@/lib/acessos/sessao";
import { DATA, hoje, somarDias } from "@/lib/posts/tipos";
import { lerDias, lerEquipe } from "@/lib/caixinha/armazem";
import { curto } from "@/lib/caixinha/periodo";
import { chaveParaCopiar, mostrarChave, pixComValor, ROTULO_PIX } from "@/lib/caixinha/pix";
import { diasEntre, reais, ROTULO_TURNO, TURNOS, type Dia, type ParteDia, type Turno } from "@/lib/caixinha/tipos";
import Abas from "../Abas";
import BotoesPix from "../BotoesPix";
import EscolherPeriodo from "../EscolherPeriodo";
import { Desfazer, Paguei } from "./BotoesDiaria";

const MAX_DIAS = 92;
/** O "A pagar" olha estes dias para trás, qualquer que seja o período escolhido. */
const DIAS_A_PAGAR = 60;
const DIAS_CHAVE_NOVA = 14;

function segundaDe(d: string) {
  const [a, m, n] = d.split("-").map(Number);
  return somarDias(d, -((new Date(Date.UTC(a, m - 1, n)).getUTCDay() + 6) % 7));
}

/** As partes congeladas de um turno já pago (null se o turno ainda está aberto). */
function partesPagas(d: Dia, t: Turno): ParteDia[] | null {
  if (d.fechamento) return d.fechamento.partes;
  if (d.turnoPago?.turno === t) return d.turnoPago.partes;
  return null;
}

type Diaria = { data: string; turno: Turno; pessoa: string; valor: number; paga?: { em: string; por: string } };

/** As diárias de um dia, turno a turno. */
const diariasDe = (d: Dia): Diaria[] =>
  TURNOS.flatMap((t) =>
    d.turnos[t].presencas
      .filter((p) => p.diaria)
      .map((p) => ({ data: d.data, turno: t, pessoa: p.id, valor: p.diaria!, paga: p.diariaPaga })),
  );

/** "2026-12-05:almoco": como as ações recebem cada turno. */
const item = (d: Diaria) => `${d.data}:${d.turno}`;
const soma = (l: Diaria[]) => l.reduce((s, x) => s + x.valor, 0);
const qtas = (n: number) => `${n} ${n === 1 ? "diária" : "diárias"}`;
const turnoCurto = (d: Diaria) => `${curto(d.data)} ${ROTULO_TURNO[d.turno].toLowerCase()}`;
const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
const diaDe = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

type PorPessoa = { diarias: number; valor: number; aPagar: number; almoco: number; jantar: number; caixinha: number };

export default async function Diarias({ searchParams }: PageProps<"/caixinha/diarias">) {
  // o layout já barra, mas o Next pode pedir só a página sem rodar o layout
  const { sessao, liberado } = await exigir("caixinha");
  if (!liberado) return null;

  const busca = await searchParams;
  const dia = hoje();
  const inicioMes = `${dia.slice(0, 7)}-01`;
  let ini = typeof busca.ini === "string" && DATA.test(busca.ini) ? busca.ini : inicioMes;
  let fim = typeof busca.fim === "string" && DATA.test(busca.fim) ? busca.fim : dia;
  if (fim > dia) fim = dia;
  if (ini > fim) [ini, fim] = [fim, ini];
  let datas = diasEntre(ini, fim);
  const cortado = datas.length > MAX_DIAS;
  if (cortado) {
    datas = datas.slice(-MAX_DIAS);
    ini = datas[0];
  }

  // o período e os últimos dias (para o "A pagar"), numa leitura só
  const todas = [...new Set([...datas, ...diasEntre(somarDias(dia, -(DIAS_A_PAGAR - 1)), dia)])].sort();
  const [lidos, equipe] = await Promise.all([lerDias(todas), lerEquipe()]);
  const porData = new Map(todas.map((d, i) => [d, lidos[i]]));
  const dias = datas.map((d) => porData.get(d)!);
  const pessoa = new Map(equipe.map((p) => [p.id, p]));
  const nome = (id: string) => pessoa.get(id)?.nome ?? "(removido)";

  // ---- no período
  let caixinha = 0;
  let turnosAbertos = 0;
  for (const d of dias)
    for (const t of TURNOS) {
      const pagas = partesPagas(d, t);
      if (pagas) for (const p of pagas) caixinha += p[t];
      else if (d.turnos[t].presencas.length) turnosAbertos += 1;
    }
  const doPeriodo = dias.flatMap(diariasDe);
  const pagasNoPeriodo = doPeriodo.filter((d) => d.paga);
  const aPagarNoPeriodo = doPeriodo.filter((d) => !d.paga);

  const porPessoa = new Map<string, PorPessoa>();
  for (const d of doPeriodo) {
    const x = porPessoa.get(d.pessoa) ?? { diarias: 0, valor: 0, aPagar: 0, almoco: 0, jantar: 0, caixinha: 0 };
    x.diarias += 1;
    x.valor += d.valor;
    if (!d.paga) x.aPagar += d.valor;
    x[d.turno] += 1;
    porPessoa.set(d.pessoa, x);
  }
  // a caixinha de quem teve diária, nos turnos pagos do período
  for (const d of dias)
    for (const t of TURNOS)
      for (const p of partesPagas(d, t) ?? []) {
        const x = porPessoa.get(p.pessoa);
        if (x) x.caixinha += p[t];
      }
  const linhas = [...porPessoa.entries()].sort(
    (a, b) => b[1].valor - a[1].valor || nome(a[0]).localeCompare(nome(b[0]), "pt-BR"),
  );

  // ---- a pagar: tudo o que não foi pago, no período e nos últimos dias
  const lidas = todas.flatMap((d) => diariasDe(porData.get(d)!));
  const aPagar = new Map<string, Diaria[]>();
  for (const d of lidas) if (!d.paga) aPagar.set(d.pessoa, [...(aPagar.get(d.pessoa) ?? []), d]);
  const cartoes = [...aPagar.entries()].sort((a, b) => nome(a[0]).localeCompare(nome(b[0]), "pt-BR"));
  const desde = somarDias(dia, -DIAS_CHAVE_NOVA);

  // ---- pagamentos de diárias que tocam o período (com todas as diárias de cada um)
  const pagamentos = new Map<string, { pessoa: string; em: string; por: string; itens: Diaria[] }>();
  for (const d of lidas) {
    if (!d.paga) continue;
    const k = `${d.pessoa}|${d.paga.em}`;
    const g = pagamentos.get(k) ?? { pessoa: d.pessoa, em: d.paga.em, por: d.paga.por, itens: [] };
    g.itens.push(d);
    pagamentos.set(k, g);
  }
  const noPeriodo = (d: Diaria) => d.data >= ini && d.data <= fim;
  const feitos = [...pagamentos.values()].filter((g) => g.itens.some(noPeriodo)).sort((a, b) => b.em.localeCompare(a.em));

  const mesPassadoFim = somarDias(inicioMes, -1);
  const atalhos = [
    { rotulo: "Este mês", ini: inicioMes, fim: dia },
    { rotulo: "Mês passado", ini: `${mesPassadoFim.slice(0, 7)}-01`, fim: mesPassadoFim },
    { rotulo: "Esta semana", ini: segundaDe(dia), fim: dia },
    { rotulo: "Semana passada", ini: somarDias(segundaDe(dia), -7), fim: somarDias(segundaDe(dia), -1) },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:py-10">
      <Cabecalho
        titulo="Caixinha"
        descricao="A diária é paga à parte da caixinha, pela casa. Aqui fica o que está a pagar de cada um e o que foi caixinha e diária no período."
      />
      <Abas atual="diarias" master={sessao.master} />

      <section className="p-cartao mt-4 p-5">
        <h3 className="p-cartao-titulo">Diárias a pagar</h3>
        {cartoes.length ? (
          <>
            <p className="mt-1 text-sm text-cafe">
              Todas as que ainda não foram pagas, dos últimos {DIAS_A_PAGAR} dias e do período escolhido. Pague pelo
              Pix ou em dinheiro e toque em “Paguei”.
            </p>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {cartoes.map(([id, itens]) => {
                const p = pessoa.get(id);
                const total = soma(itens);
                const trocada = p?.pix ? diaDe(p.pix.em) : "";
                return (
                  <li key={id} className="rounded-[var(--p-raio-sm)] border border-linha">
                    <div className="flex items-baseline justify-between gap-3 px-3 pt-3">
                      <span className="font-semibold">
                        {nome(id)}
                        {p?.freelancer ? <span className="ml-2 text-xs font-normal text-cafe">freelancer</span> : null}
                      </span>
                      <span className="text-lg font-semibold tabular-nums">{reais(total)}</span>
                    </div>
                    <p className="px-3 pt-0.5 text-xs text-cafe">
                      {qtas(itens.length)}: {itens.map(turnoCurto).join(", ")}
                    </p>
                    <div className="mt-2 space-y-2.5 border-t border-linha/70 px-3 py-2.5">
                      {p?.pix ? (
                        <BotoesPix
                          rotulo={ROTULO_PIX[p.pix.tipo]}
                          mostrar={mostrarChave(p.pix)}
                          chave={chaveParaCopiar(p.pix)}
                          codigo={pixComValor(p.pix, total, p.nome)}
                          nova={trocada >= desde ? `${trocada.slice(8, 10)}/${trocada.slice(5, 7)}` : null}
                        />
                      ) : (
                        <p className="text-xs text-cafe">
                          Sem chave Pix.{" "}
                          <Link href="/caixinha/equipe" className="font-semibold text-verde hover:underline">
                            Cadastrar na Equipe
                          </Link>
                        </p>
                      )}
                      <Paguei pessoa={id} nome={nome(id)} itens={itens.map(item)} total={reais(total)} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="mt-2 text-sm text-cafe">Nenhuma diária a pagar.</p>
        )}
      </section>

      <div className="mt-6">
        <EscolherPeriodo acao="/caixinha/diarias" ini={ini} fim={fim} max={dia} atalhos={atalhos} />
      </div>
      {cortado ? (
        <p className="p-aviso p-aviso-info mt-4">A tela mostra no máximo {MAX_DIAS} dias: ficaram os mais recentes.</p>
      ) : null}

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Numero
          titulo="Caixinha"
          valor={reais(caixinha)}
          sub={
            turnosAbertos
              ? `Turnos pagos. ${turnosAbertos} ${turnosAbertos === 1 ? "turno ainda aberto não entra" : "turnos ainda abertos não entram"}.`
              : "Turnos pagos, antes do consumo."
          }
        />
        <Numero titulo="Diárias pagas" valor={reais(soma(pagasNoPeriodo))} sub={qtas(pagasNoPeriodo.length)} destaque />
        <Numero titulo="Diárias a pagar" valor={reais(soma(aPagarNoPeriodo))} sub={`${qtas(aPagarNoPeriodo.length)} no período`} />
      </div>
      <p className="mt-2 text-xs text-cafe">
        Na Takeat, a caixinha vai em Salários: Caixinha e as diárias em Salários: Freelancers.
      </p>

      {feitos.length ? (
        <section className="p-cartao mt-6 p-5">
          <h3 className="p-cartao-titulo">Diárias pagas</h3>
          <ul className="mt-2 divide-y divide-linha/70 text-sm">
            {feitos.map((g) => (
              <li key={`${g.pessoa}-${g.em}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                <span>
                  <span className="font-semibold">{nome(g.pessoa)}</span>
                  <span className="text-cafe">
                    {" "}
                    · {qtas(g.itens.length)}: {g.itens.map(turnoCurto).join(", ")}
                  </span>
                </span>
                <span className="text-right text-cafe">
                  <span className="font-semibold tabular-nums text-tinta">{reais(soma(g.itens))}</span> · pago em{" "}
                  {quando(g.em)} por {g.por} ·{" "}
                  <Desfazer pessoa={g.pessoa} em={g.em} itens={g.itens.map(item)} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="p-cartao mt-6 p-5">
        <h3 className="p-cartao-titulo">Quem teve diária no período</h3>
        {linhas.length ? (
          <div className="p-rolagem mt-3 overflow-x-auto">
            <table className="p-tabela">
              <thead>
                <tr>
                  <th>Pessoa</th>
                  <th className="num">Diárias</th>
                  <th className="num">Valor</th>
                  <th className="num">A pagar</th>
                  <th className="num">Caixinha</th>
                  <th className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map(([id, p]) => (
                  <tr key={id}>
                    <td className="font-medium">
                      {nome(id)}
                      {pessoa.get(id)?.freelancer ? <span className="block text-xs text-cafe">freelancer</span> : null}
                    </td>
                    <td className="num whitespace-nowrap">
                      {p.diarias}
                      <span className="block text-xs text-cafe">
                        {p.almoco} alm · {p.jantar} jan
                      </span>
                    </td>
                    <td className="num">{reais(p.valor)}</td>
                    <td className="num">{p.aPagar ? reais(p.aPagar) : "—"}</td>
                    <td className="num">{p.caixinha ? reais(p.caixinha) : "—"}</td>
                    <td className="num font-semibold">{reais(p.valor + p.caixinha)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-cafe">
              Valor: todas as diárias do período, pagas e a pagar. Caixinha: a parte da taxa nos turnos já pagos, antes do
              consumo.
            </p>
          </div>
        ) : (
          <p className="mt-2 text-sm text-cafe">Ninguém teve diária neste período.</p>
        )}
      </section>
    </div>
  );
}

function Numero({ titulo, valor, sub, destaque }: { titulo: string; valor: string; sub: string; destaque?: boolean }) {
  return (
    <div className={`p-cartao p-4 ${destaque ? "border-verde/40 bg-[var(--p-verde-fundo)]" : ""}`}>
      <p className="p-kpi-rotulo">{titulo}</p>
      <p className="p-kpi-valor tabular-nums">{valor}</p>
      <p className="mt-0.5 text-xs text-cafe">{sub}</p>
    </div>
  );
}
