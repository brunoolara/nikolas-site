// Pagar vários dias de uma vez: escolhe o início e o fim, confere dia a dia
// e fecha tudo num pagamento só (o saldo negativo conta uma vez, no total).
// Com ?id= mostra um pagamento já feito.

import Link from "next/link";
import Cabecalho from "@/components/painel/Cabecalho";
import { exigir } from "@/lib/acessos/sessao";
import { DATA, hoje, rotuloData, somarDias } from "@/lib/posts/tipos";
import { lerDias, lerEquipe, lerEstado, lerPagamento } from "@/lib/caixinha/armazem";
import { curto, montarPeriodo, taxasNoPagamento } from "@/lib/caixinha/periodo";
import {
  arredondar,
  lerIdPagamento,
  PAGAMENTO_ID,
  reais,
  ROTULO_TURNO,
  TURNOS,
  type AQuitar,
  type Pessoa,
} from "@/lib/caixinha/tipos";
import Abas from "../Abas";
import EscolherPeriodo from "../EscolherPeriodo";
import TabelaPagamento from "../TabelaPagamento";
import Comprovantes from "../Comprovantes";
import { BotaoPdf, FecharPeriodo, ReabrirPagamento } from "./Botoes";
import QuitarTakeat, { type GrupoAQuitar } from "./QuitarTakeat";
import LerPlanilhaPrazo from "./LerPlanilhaPrazo";

const linkDia = (d: string) => (d === hoje() ? "/caixinha" : `/caixinha?dia=${d}`);

/** O dia "AAAA-MM-DD" de um horário ISO, no fuso do restaurante. */
const diaLocal = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));

/**
 * A lista de quitar, por pessoa: as pendentes juntas; as quitadas, por quem
 * quitou e quando (cada "Quitei" é um grupo, para o Desfazer).
 */
function gruposAQuitar(lista: AQuitar[], equipe: Pessoa[], quitadas: boolean): GrupoAQuitar[] {
  const grupos = new Map<string, GrupoAQuitar>();
  for (const q of lista) {
    if (Boolean(q.quitada) !== quitadas) continue;
    const chave = q.quitada ? `${q.pessoa}|${q.quitada.em}` : q.pessoa;
    const g = grupos.get(chave) ?? {
      chave,
      nome: equipe.find((p) => p.id === q.pessoa)?.nome ?? "(removido)",
      cliente: q.cliente,
      comandas: [],
      contas: [],
      prazo: 0,
      descontado: 0,
      ...(q.quitada ? { quitada: `${curto(diaLocal(q.quitada.em))} por ${q.quitada.por}` } : {}),
    };
    g.comandas.push(q.comanda);
    g.contas.push(`${curto(q.data)}: ${reais(q.prazo)}`);
    g.prazo = arredondar(g.prazo + q.prazo);
    g.descontado = arredondar(g.descontado + q.descontado);
    grupos.set(chave, g);
  }
  return [...grupos.values()];
}

function segundaDe(d: string) {
  const [a, m, n] = d.split("-").map(Number);
  const semana = new Date(Date.UTC(a, m - 1, n)).getUTCDay();
  return somarDias(d, -((semana + 6) % 7));
}

export default async function Pagamento({ searchParams }: PageProps<"/caixinha/pagamento">) {
  const { sessao, liberado } = await exigir("caixinha");
  if (!liberado) return null;
  const busca = await searchParams;
  const estado = await lerEstado();
  const dia = hoje();

  const id = typeof busca.id === "string" && PAGAMENTO_ID.test(busca.id) ? busca.id : null;
  if (id) {
    const ultimo = estado.pagamentos?.at(-1);
    const podeReabrir = (p: { id: string; fim: string }) => (ultimo ? ultimo === p.id : estado.ultimoFechado === p.fim);
    return <PagamentoFeito id={id} master={sessao.master} podeReabrir={podeReabrir} />;
  }

  // padrão: do dia seguinte ao último pago até hoje
  const desdeUltimo = estado.ultimoFechado && estado.ultimoFechado < dia ? somarDias(estado.ultimoFechado, 1) : dia;
  let ini = typeof busca.ini === "string" && DATA.test(busca.ini) ? busca.ini : desdeUltimo;
  let fim = typeof busca.fim === "string" && DATA.test(busca.fim) ? busca.fim : dia;
  if (fim > dia) fim = dia;
  if (ini > fim) [ini, fim] = [fim, ini];
  const { datas, problemas, resumo, comAviso, linhas, taxaTotal, adicionalTotal, paraAEquipe, total, podeFechar, diasDe } = await montarPeriodo(
    ini,
    fim,
    estado,
  );

  const ontem = somarDias(dia, -1);
  const atalhos = [
    ...(estado.ultimoFechado && estado.ultimoFechado < dia ? [{ rotulo: "Desde o último pagamento", ini: desdeUltimo, fim: dia }] : []),
    { rotulo: "Esta semana", ini: segundaDe(dia), fim: dia },
    { rotulo: "Semana passada", ini: somarDias(segundaDe(dia), -7), fim: somarDias(segundaDe(dia), -1) },
    { rotulo: "Últimos 7 dias", ini: somarDias(dia, -6), fim: dia },
    { rotulo: "Ontem", ini: ontem, fim: ontem },
  ];
  const anteriores = [...(estado.pagamentos ?? [])].reverse().slice(0, 8);
  const equipe = estado.quitar?.length ? await lerEquipe() : [];

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:py-10">
      <Cabecalho
        titulo="Caixinha"
        descricao="Escolha o primeiro e o último dia para pagar vários dias juntos. O consumo e o saldo de cada um contam no total do período."
      />
      <Abas atual="pagamento" master={sessao.master} />
      <QuitarTakeat
        pendentes={gruposAQuitar(estado.quitar ?? [], equipe, false)}
        quitadas={gruposAQuitar(estado.quitar ?? [], equipe, true)}
      />
      <EscolherPeriodo acao="/caixinha/pagamento" ini={ini} fim={fim} max={dia} atalhos={atalhos} />

      {problemas.map((p) => (
        <p key={p} className="p-aviso p-aviso-alerta mt-4">
          {p}
        </p>
      ))}

      {/* antes de pagar: o consumo entra em dia ainda não pago */}
      {resumo.some((r) => !r.dia.fechamento) ? <LerPlanilhaPrazo ini={ini} /> : null}

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Numero titulo="Dias" valor={String(datas.length)} sub={`${rotuloData(ini)} a ${rotuloData(fim)}`} />
        <Numero titulo="Taxa de serviço" valor={reais(taxaTotal)} sub="almoço + jantar" />
        <Numero
          titulo="Para a equipe"
          valor={reais(paraAEquipe)}
          sub={adicionalTotal ? `A parte da equipe na taxa + ${reais(adicionalTotal)} de adicional` : "A parte da equipe na taxa"}
        />
        <Numero titulo="A pagar" valor={reais(total)} sub="já sem consumo e saldo" destaque />
      </div>

      <section className="p-cartao mt-6 p-5">
        <h3 className="p-cartao-titulo">Dia a dia</h3>
        <ul className="mt-2 divide-y divide-linha/70 text-sm">
          {resumo.map((r) => {
            const { pessoas, pagoAntes, consumo } = r;
            return (
              <li key={r.dia.data} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
                <Link href={linkDia(r.dia.data)} className="font-semibold text-verde hover:underline first-letter:uppercase">
                  {curto(r.dia.data)}
                </Link>
                <span className="tabular-nums text-cafe">
                  {TURNOS.map((t) => `${ROTULO_TURNO[t]} ${t === pagoAntes ? "já pago" : reais(r.taxa[t])}`).join(" · ")} ·{" "}
                  {pessoas}{" "}
                  {pessoas === 1 ? "pessoa" : "pessoas"}
                  {consumo ? ` · consumo ${reais(consumo)}` : ""}
                </span>
                {r.dia.fechamento ? (
                  <span className="p-selo basis-full sm:basis-auto">já pago</span>
                ) : r.avisos.length ? (
                  <span className="basis-full text-xs font-semibold text-[var(--p-vermelho)]">{r.avisos.join(" · ")}</span>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="p-cartao mt-6 p-5">
        <h3 className="p-cartao-titulo">Pagamento do período</h3>
        {linhas.length ? (
          <TabelaPagamento modo="pagamento" linhas={linhas} diasDe={diasDe} />
        ) : (
          <p className="mt-2 text-sm text-cafe">Ninguém marcado nesses dias ainda.</p>
        )}
        {podeFechar ? (
          <FecharPeriodo
            ini={ini}
            fim={fim}
            dias={datas.length}
            total={reais(total)}
            pdf={`/caixinha/pagamento/pdf?ini=${ini}&fim=${fim}`}
          />
        ) : comAviso.length && !problemas.length ? (
          <p className="mt-5 border-t border-linha/70 pt-4 text-sm text-cafe">
            Acerte os dias marcados em vermelho acima para poder fechar.
          </p>
        ) : null}
      </section>

      {!problemas.length && datas.length ? <Comprovantes fonte={{ ini, fim }} linhas={linhas} /> : null}

      {anteriores.length ? (
        <section className="p-cartao mt-6 p-5">
          <h3 className="p-cartao-titulo">Pagamentos feitos</h3>
          <ul className="mt-2 divide-y divide-linha/70 text-sm">
            {anteriores.map((p) => (
              <li key={p} className="py-2">
                <Link href={`/caixinha/pagamento?id=${p}`} className="font-semibold text-verde hover:underline">
                  {rotuloPagamento(p)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Numero({ titulo, valor, sub, destaque }: { titulo: string; valor: string; sub: string; destaque?: boolean }) {
  return (
    <div className={`p-cartao p-4 ${destaque ? "border-verde/40 bg-[var(--p-verde-fundo)]" : ""}`}>
      <p className="p-kpi-rotulo">{titulo}</p>
      <p className="p-kpi-valor">{valor}</p>
      <p className="mt-0.5 text-xs text-cafe">{sub}</p>
    </div>
  );
}

/** "seg, 09/11 a qua, 11/11" ou "qua, 11/11 · Almoço" */
function rotuloPagamento(id: string) {
  const { ini, fim, turno } = lerIdPagamento(id);
  return (ini === fim ? curto(ini) : `${curto(ini)} a ${curto(fim)}`) + (turno ? ` · ${ROTULO_TURNO[turno]}` : "");
}

async function PagamentoFeito({
  id,
  master,
  podeReabrir,
}: {
  id: string;
  master: boolean;
  podeReabrir: (p: { id: string; fim: string }) => boolean;
}) {
  const pag = await lerPagamento(id);
  const voltar = (
    <>
      <Cabecalho titulo="Caixinha" />
      <Abas atual="pagamento" master={master} />
    </>
  );
  if (!pag)
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:py-10">
        {voltar}
        <p className="p-aviso p-aviso-info mt-4">
          Este pagamento não existe mais (foi reaberto).{" "}
          <Link href="/caixinha/pagamento" className="font-semibold underline">
            Escolher o período
          </Link>
        </p>
      </div>
    );

  const dias = await lerDias(pag.dias);
  const taxas = dias.map((d) => taxasNoPagamento(d, pag.id));
  const taxaTotal = taxas.reduce((s, t) => s + (t.almoco ?? 0) + (t.jantar ?? 0), 0);
  const total = pag.linhas.reduce((s, l) => s + l.pagar, 0);
  const consumo = pag.linhas.reduce((s, l) => s + l.consumo, 0);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:py-10">
      {voltar}
      <h2 className="mt-6 font-display text-2xl first-letter:uppercase">
        {pag.ini === pag.fim ? rotuloData(pag.ini) : `${rotuloData(pag.ini)} a ${rotuloData(pag.fim)}`}
        {pag.turno ? ` · ${ROTULO_TURNO[pag.turno]}` : ""}
      </h2>
      <p className="p-aviso p-aviso-ok mt-3">
        Pago por {pag.por} em {new Date(pag.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Numero titulo="Dias" valor={String(pag.dias.length)} sub="no pagamento" />
        <Numero
          titulo="Taxa de serviço"
          valor={reais(taxaTotal)}
          sub={pag.turno ? `só o ${ROTULO_TURNO[pag.turno].toLowerCase()}` : "almoço + jantar"}
        />
        <Numero titulo="Consumo descontado" valor={reais(consumo)} sub="da equipe" />
        <Numero titulo="Pago" valor={reais(total)} sub={`${pag.linhas.filter((l) => l.pagar > 0).length} pessoas`} destaque />
      </div>

      <section className="p-cartao mt-6 p-5">
        <h3 className="p-cartao-titulo">Quanto cada um recebeu</h3>
        <TabelaPagamento modo="pagamento" linhas={pag.linhas} pago />
        {podeReabrir(pag) ? (
          <ReabrirPagamento id={pag.id} dias={pag.dias.length} pdf={`/caixinha/pagamento/pdf?id=${pag.id}`} />
        ) : (
          <div className="mt-5 border-t border-linha/70 pt-4">
            <BotaoPdf href={`/caixinha/pagamento/pdf?id=${pag.id}`} />
          </div>
        )}
      </section>

      <Comprovantes fonte={{ id: pag.id }} linhas={pag.linhas} />

      <section className="p-cartao mt-6 p-5">
        <h3 className="p-cartao-titulo">Dias do pagamento</h3>
        <ul className="mt-2 divide-y divide-linha/70 text-sm">
          {dias.map((d, i) => (
            <li key={d.data} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <Link href={linkDia(d.data)} className="font-semibold text-verde hover:underline first-letter:uppercase">
                {curto(d.data)}
              </Link>
              <span className="tabular-nums text-cafe">
                {TURNOS.filter((t) => taxas[i][t] !== undefined)
                  .map((t) => `${ROTULO_TURNO[t]} ${reais(taxas[i][t]!)}`)
                  .join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
