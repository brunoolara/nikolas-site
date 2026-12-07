"use client";

// A tela do PC: um botão grande por pessoa (toca para marcar ou desmarcar),
// a taxa do turno, quanto cada um recebe e o botão "Fechar caixinha", que
// fecha o turno sem pagar: o valor fica a pagar pelo gestor (Bruno, 07/12/2026).
// Embaixo de quem está marcado, "Freelancer neste turno" liga ou desliga a
// diária, sem mostrar o valor (só os gestores veem, na Caixinha).
//
// O toque muda a tela na hora (useOptimistic) e o servidor confirma depois;
// se ele recusar, a tela volta ao que era e o aviso diz por quê. Os valores
// de quem está marcado só chegam com a resposta do servidor.

import { useOptimistic, useState, useTransition } from "react";
import { PARTE_EQUIPE, PCT_DELIVERY, reais, ROTULO_TURNO, type Turno } from "@/lib/caixinha/tipos";
import { acaoPcDiaria, acaoPcNaoPago, acaoPcPresenca } from "@/app/caixinha/acoes";

export type PessoaTela = {
  id: string;
  nome: string;
  presente: boolean;
  /** % no turno (ou o padrão, se ainda não marcada). */
  pct: number;
  parte: number;
  recebe: number;
  /** O valor a receber já desconta consumo ou saldo. */
  descontou: boolean;
  /** Lançado pelo gestor na Caixinha: aqui não se desmarca. */
  freelancer: boolean;
  /** "Sempre freelancer" na Equipe: ao ser marcada, já entra com a diária. */
  freelancerPadrao: boolean;
  /** Trabalhou como freelancer neste turno (tem diária). O valor não vem para cá. */
  freelancerNoTurno: boolean;
  /** A diária já foi paga pelo gestor: aqui não muda. */
  diariaPaga: boolean;
};

type Props = {
  data: string;
  turno: Turno;
  titulo: string;
  taxa: number | null;
  equipeRecebe: number | null;
  origem: string;
  pessoas: PessoaTela[];
  pago: { em: string; por: string } | null;
  /** Fechado sem pagamento (o "Fechar caixinha"). */
  encerrado: { em: string; por: string } | null;
  /** Quem pode estar fechando (o gerente do dia escolhe o próprio nome). */
  responsaveis: string[];
};

/** Um toque ainda sem a resposta do servidor. */
type Mudanca = { id: string; presente?: boolean; freelancerNoTurno?: boolean };
type Cartao = PessoaTela & { pendente?: boolean };

function aplicar(lista: Cartao[], m: Mudanca): Cartao[] {
  return lista.map((p) => {
    if (p.id !== m.id) return p;
    const novo: Cartao = { ...p, pendente: true };
    if (m.presente !== undefined) {
      novo.presente = m.presente;
      // desmarcar tira a diária junto; marcar quem é sempre freelancer já liga
      novo.freelancerNoTurno = m.presente && p.freelancerPadrao;
    }
    if (m.freelancerNoTurno !== undefined) novo.freelancerNoTurno = m.freelancerNoTurno;
    return novo;
  });
}

const rotuloPct = (pct: number) => (pct === 100 ? "" : pct === PCT_DELIVERY ? "delivery" : `${pct}% da parte`);

export default function Tela(props: Props) {
  const { data, turno, titulo, taxa, equipeRecebe, origem, pago, encerrado, responsaveis } = props;
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pessoas, mudar] = useOptimistic<Cartao[], Mudanca>(props.pessoas, aplicar);
  // os toques nos nomes: não travam a tela, só deixam os valores esmaecidos
  const [ocupado, iniciar] = useTransition();
  const [fechando, iniciarFechar] = useTransition();
  // quem está fechando: escolhido a cada vez, para o fechamento ficar no nome certo
  const [quem, setQuem] = useState("");
  const presentes = pessoas.filter((p) => p.presente);
  const total = presentes.reduce((s, p) => s + p.recebe, 0);
  const nomeTurno = ROTULO_TURNO[turno].toLowerCase();
  const travado = Boolean(pago || encerrado);

  function marcar(p: Cartao) {
    setAviso(null);
    iniciar(async () => {
      mudar({ id: p.id, presente: !p.presente });
      const r = await acaoPcPresenca(data, turno, p.id, !p.presente);
      if (!r.ok) setAviso({ ok: false, texto: r.mensagem });
    });
  }

  function freela(p: Cartao) {
    setAviso(null);
    iniciar(async () => {
      mudar({ id: p.id, freelancerNoTurno: !p.freelancerNoTurno });
      const r = await acaoPcDiaria(data, turno, p.id, !p.freelancerNoTurno);
      if (!r.ok) setAviso({ ok: false, texto: r.mensagem });
    });
  }

  function fechar() {
    const quantas = `${presentes.length} ${presentes.length === 1 ? "pessoa" : "pessoas"}`;
    const texto =
      `Fechar o caixinha do ${nomeTurno}?\n\n${quantas}${taxa === null ? "" : `, ${reais(total)} no total`}. ` +
      `O valor fica a pagar pelo Bruno. Fechado por ${quem}.\n\nDepois de fechado, só o Bruno consegue mudar.`;
    if (!window.confirm(texto)) return;
    iniciarFechar(async () => {
      const r = await acaoPcNaoPago(data, turno, quem);
      setAviso({ ok: r.ok, texto: r.mensagem });
    });
  }

  // enquanto o servidor não confirma, os valores podem mudar
  const esmaecido = ocupado ? "opacity-50 transition-opacity" : "transition-opacity";

  return (
    <div className="mt-6">
      <section className="p-cartao p-5 sm:p-6">
        <p className="font-display text-3xl first-letter:uppercase sm:text-4xl">{titulo}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <p className="p-kpi-rotulo">Taxa do turno</p>
            <p className="p-kpi-valor tabular-nums">{taxa === null ? "—" : reais(taxa)}</p>
          </div>
          <div>
            <p className="p-kpi-rotulo">Para a equipe (menos {Math.round((1 - PARTE_EQUIPE) * 100)}% da casa)</p>
            <p className="p-kpi-valor tabular-nums text-verde">{equipeRecebe === null ? "—" : reais(equipeRecebe)}</p>
          </div>
        </div>
        {origem ? <p className="mt-2 text-sm text-cafe">{origem}</p> : null}
        {pago ? (
          <p className="p-aviso p-aviso-ok mt-4 text-base">
            {ROTULO_TURNO[turno]} pago às {pago.em} por {pago.por}. Para mudar alguma coisa, fale com o Bruno.
          </p>
        ) : encerrado ? (
          <p className="p-aviso p-aviso-alerta mt-4 text-base">
            Caixinha do {nomeTurno} fechado às {encerrado.em} por {encerrado.por}. Fica a pagar pelo Bruno.
          </p>
        ) : null}
      </section>

      <section className="mt-6">
        <h2 className="font-display text-2xl">
          {travado ? "Quem trabalhou" : "Quem trabalhou? Toque no seu nome"}
          <span className="ml-2 align-middle text-base font-normal text-cafe">
            {presentes.length} {presentes.length === 1 ? "pessoa" : "pessoas"}
          </span>
        </h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(travado ? presentes : pessoas).map((p) => (
            <li
              key={p.id}
              aria-busy={p.pendente || undefined}
              className={`overflow-hidden rounded-[var(--p-raio)] border-2 transition-colors duration-150 ${
                p.presente ? "border-verde bg-verde/10" : `border-linha bg-white ${travado ? "" : "hover:border-verde/50"}`
              }`}
            >
              <button
                type="button"
                disabled={travado || p.freelancer || p.diariaPaga}
                onClick={() => marcar(p)}
                aria-pressed={p.presente}
                className="flex min-h-20 w-full touch-manipulation items-center gap-3 p-4 text-left disabled:cursor-default"
              >
                <span
                  className={`flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-lg font-bold transition-colors duration-150 ${
                    p.presente ? "border-verde bg-verde text-papel" : "border-linha text-transparent"
                  }`}
                  aria-hidden
                >
                  ✓
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xl leading-tight font-semibold">{p.nome}</span>
                  <span className="block text-sm text-cafe">
                    {p.freelancer
                      ? "freelancer"
                      : p.presente
                        ? rotuloPct(p.pct) || "parte cheia"
                        : rotuloPct(p.pct) || "não marcado"}
                  </span>
                </span>
                {p.presente ? (
                  <span className={`shrink-0 text-right ${esmaecido}`}>
                    {/* marcado agora: o valor vem com a resposta do servidor */}
                    <span className="block text-2xl font-semibold tabular-nums">
                      {p.pendente ? "…" : reais(p.recebe)}
                    </span>
                    {p.descontou && !p.pendente ? (
                      <span className="block text-xs text-cafe">já descontado o consumo</span>
                    ) : null}
                  </span>
                ) : null}
              </button>
              {/* o freelancer lançado na Caixinha já é freelancer: não tem o botão */}
              {p.presente && !p.freelancer && (!travado || p.freelancerNoTurno) ? (
                <div className="border-t border-verde/20 px-4 py-2">
                  <button
                    type="button"
                    disabled={travado || p.diariaPaga}
                    onClick={() => freela(p)}
                    aria-pressed={p.freelancerNoTurno}
                    aria-label={`${p.nome} trabalhou como freelancer neste turno`}
                    className={`inline-flex min-h-10 touch-manipulation items-center gap-2 rounded-full border-2 px-3.5 text-sm font-semibold transition-colors duration-150 disabled:cursor-default ${
                      p.freelancerNoTurno
                        ? "border-verde bg-verde text-papel"
                        : "border-linha bg-white text-cafe hover:border-verde/60 hover:text-verde"
                    }`}
                  >
                    <span aria-hidden>{p.freelancerNoTurno ? "✓" : "+"}</span>
                    Freelancer neste turno
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {aviso ? (
        <p className={`p-aviso mt-5 text-base ${aviso.ok ? "p-aviso-ok" : "p-aviso-erro"}`}>{aviso.texto}</p>
      ) : null}

      {travado ? null : (
        <section className="p-cartao mt-6 flex flex-wrap items-end justify-between gap-4 p-5">
          <div>
            <p className="p-kpi-rotulo">Total a pagar no {nomeTurno}</p>
            <p className={`p-kpi-valor tabular-nums ${esmaecido}`}>{reais(total)}</p>
            {taxa === null ? (
              <p className="mt-1 text-sm text-cafe">Sem a taxa da Takeat agora. Dá para fechar: o Bruno confere a taxa.</p>
            ) : null}
          </div>
          <label className="w-full sm:w-auto sm:min-w-72">
            <span className="p-rotulo text-base">Quem está fechando?</span>
            <select value={quem} onChange={(e) => setQuem(e.target.value)} className="p-campo min-h-12 text-base">
              <option value="">Escolha o seu nome</option>
              {responsaveis.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={ocupado || fechando || !presentes.length || !quem}
            onClick={fechar}
            className="p-btn p-btn-primario min-h-14 px-8 text-lg"
          >
            {fechando ? "Fechando…" : `Fechar caixinha do ${nomeTurno}`}
          </button>
        </section>
      )}
    </div>
  );
}
