"use client";

// Um turno do dia: a taxa (da Takeat ou digitada) e quem trabalhou, com o %
// de cada um. Cada mudança grava na hora; o % grava quando sai do campo.
// O valor adicional e o freelancer de fora só existem aqui, na Caixinha dos
// gestores. A diária também se liga no PC ("Freelancer"), mas o valor só
// aparece aqui; ela é paga à parte, na aba Diárias, e por isso muda mesmo com
// o turno da caixinha já pago (só a diária já paga fica travada).

import { useState, useTransition } from "react";
import { paraAEquipe, reais, ROTULO_TURNO, type Adicional, type Presenca, type Turno } from "@/lib/caixinha/tipos";
import {
  acaoAdicional,
  acaoDiaria,
  acaoFreelancer,
  acaoLiberarNoPc,
  acaoPresenca,
  acaoTaxaManual,
  acaoTodosPresentes,
} from "./acoes";

type Props = {
  data: string;
  turno: Turno;
  fechado: boolean;
  /** `padrao`: o % com que a pessoa entra quando é marcada. */
  pessoas: { id: string; nome: string; padrao: number; freelancer: boolean }[];
  presencas: Presenca[];
  taxa: number;
  taxaManual: number | null;
  adicional: Adicional | null;
  takeat: { taxa: number; comandas: number } | null;
  partes: Record<string, number>;
  /** Marcado "Não pago no dia" (no PC ou na Caixinha); `em` já vem como "às 14:30". */
  encerrado: { em: string; por: string } | null;
  /** O valor da diária de agora (o que entra ao ligar). */
  valorDiaria: number;
};

const numero = (texto: string) => Number(texto.replace(/\./g, "").replace(",", "."));

export default function EditorTurno(props: Props) {
  const { data, turno, fechado, pessoas, presencas, taxa, taxaManual, adicional, takeat, partes, encerrado, valorDiaria } =
    props;
  const [aviso, setAviso] = useState("");
  const [ocupado, iniciar] = useTransition();
  const [digitando, setDigitando] = useState<string | null>(null);
  const [lancando, setLancando] = useState<{ valor: string; delivery: boolean } | null>(null);
  const [freela, setFreela] = useState<string | null>(null);

  function rodar(acao: () => Promise<{ ok: boolean; mensagem: string }>, depois?: () => void) {
    iniciar(async () => {
      const r = await acao();
      setAviso(r.ok ? "" : r.mensagem);
      if (r.ok) depois?.();
    });
  }

  const pctDe = (id: string) => presencas.find((p) => p.id === id)?.pct ?? null;
  const presencaDe = (id: string) => presencas.find((p) => p.id === id);
  const presentes = presencas.length;
  const diarias = presencas.filter((p) => p.diaria);
  const totalDiarias = diarias.reduce((s, p) => s + (p.diaria ?? 0), 0);

  return (
    <section className="p-cartao p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="p-cartao-titulo">{ROTULO_TURNO[turno]}</h3>
        <span className="p-selo">
          {presentes} {presentes === 1 ? "pessoa" : "pessoas"}
        </span>
      </div>

      {encerrado ? (
        <p className="p-aviso p-aviso-alerta mt-3">
          Não pago no dia: marcado {encerrado.em} por {encerrado.por}. Fica a pagar.{" "}
          <button
            type="button"
            disabled={ocupado}
            className="font-semibold text-verde hover:underline"
            onClick={() => rodar(() => acaoLiberarNoPc(data, turno))}
          >
            Desfazer
          </button>
        </p>
      ) : null}
      {!fechado && taxa > 0 && !presencas.some((p) => p.pct > 0) ? (
        <p className="p-aviso p-aviso-alerta mt-3">
          Este turno teve taxa e ninguém marcado: o dia não fecha assim.
        </p>
      ) : null}
      <div className="mt-3 rounded-[var(--p-raio-sm)] bg-creme/70 p-3 text-sm">
        <p>
          Taxa do turno: <strong className="tabular-nums">{reais(taxa)}</strong>
          <span className="text-cafe"> · equipe recebe {reais(paraAEquipe(taxa, adicional ?? undefined))}</span>
        </p>
        {diarias.length ? (
          <p className="mt-1 text-cafe">
            {diarias.length === 1 ? "1 diária" : `${diarias.length} diárias`}:{" "}
            <strong className="tabular-nums text-tinta">{reais(totalDiarias)}</strong>, fora da caixinha: a casa paga à parte,
            na aba Diárias.
          </p>
        ) : null}
        {fechado ? null : taxaManual !== null ? (
          <p className="mt-1 text-cafe">
            Digitada à mão.{" "}
            <button
              type="button"
              disabled={ocupado}
              className="font-semibold text-verde hover:underline"
              onClick={() => rodar(() => acaoTaxaManual(data, turno, null))}
            >
              Usar a da Takeat
            </button>
          </p>
        ) : takeat ? (
          <p className="mt-1 text-cafe">
            Da Takeat, {takeat.comandas} {takeat.comandas === 1 ? "comanda paga" : "comandas pagas"}.
          </p>
        ) : null}
        {fechado ? null : digitando === null ? (
          <button type="button" className="mt-1 text-sm font-semibold text-verde hover:underline" onClick={() => setDigitando("")}>
            Digitar a taxa
          </button>
        ) : (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              inputMode="decimal"
              value={digitando}
              onChange={(e) => setDigitando(e.target.value)}
              placeholder="0,00"
              className="p-campo w-32"
              aria-label={`Taxa do ${ROTULO_TURNO[turno]}`}
            />
            <button
              type="button"
              disabled={ocupado}
              className="p-btn p-btn-primario p-btn-sm"
              onClick={() => rodar(() => acaoTaxaManual(data, turno, numero(digitando)), () => setDigitando(null))}
            >
              Salvar
            </button>
            <button type="button" className="p-btn p-btn-fantasma p-btn-sm" onClick={() => setDigitando(null)}>
              Cancelar
            </button>
          </div>
        )}

        {adicional && !lancando ? (
          <p className="mt-2 border-t border-linha/70 pt-2">
            Adicional: <strong className="tabular-nums">{reais(adicional.valor)}</strong>
            <span className="text-cafe">
              {" "}
              · inteiro para a equipe, {adicional.delivery ? "com o delivery" : "sem o delivery"}
            </span>
            {fechado ? null : (
              <>
                {" "}
                <button
                  type="button"
                  className="font-semibold text-verde hover:underline"
                  onClick={() => setLancando({ valor: String(adicional.valor).replace(".", ","), delivery: adicional.delivery })}
                >
                  Mudar
                </button>{" "}
                <button
                  type="button"
                  disabled={ocupado}
                  className="font-semibold text-verde hover:underline"
                  onClick={() => rodar(() => acaoAdicional(data, turno, null, false))}
                >
                  Tirar
                </button>
              </>
            )}
          </p>
        ) : null}
        {fechado ? null : lancando === null ? (
          adicional ? null : (
            <button
              type="button"
              className="mt-1 block text-sm font-semibold text-verde hover:underline"
              onClick={() => setLancando({ valor: "", delivery: true })}
            >
              Lançar valor adicional
            </button>
          )
        ) : (
          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-linha/70 pt-2">
            <input
              inputMode="decimal"
              value={lancando.valor}
              onChange={(e) => setLancando({ ...lancando, valor: e.target.value })}
              placeholder="0,00"
              className="p-campo w-32"
              aria-label={`Valor adicional do ${ROTULO_TURNO[turno]}`}
            />
            <select
              value={lancando.delivery ? "sim" : "nao"}
              onChange={(e) => setLancando({ ...lancando, delivery: e.target.value === "sim" })}
              className="p-campo w-auto"
              aria-label="O delivery entra no adicional?"
            >
              <option value="sim">Delivery entra</option>
              <option value="nao">Delivery não entra</option>
            </select>
            <button
              type="button"
              disabled={ocupado}
              className="p-btn p-btn-primario p-btn-sm"
              onClick={() =>
                rodar(() => acaoAdicional(data, turno, numero(lancando.valor), lancando.delivery), () => setLancando(null))
              }
            >
              Salvar
            </button>
            <button type="button" className="p-btn p-btn-fantasma p-btn-sm" onClick={() => setLancando(null)}>
              Cancelar
            </button>
          </div>
        )}
      </div>

      <ul className="mt-3 divide-y divide-linha/70">
        {pessoas.map((p) => {
          const pct = pctDe(p.id);
          const presenca = presencaDe(p.id);
          const diaria = presenca?.diaria ?? 0;
          const paga = Boolean(presenca?.diariaPaga);
          return (
            <li key={p.id} className="flex min-h-12 flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5 text-sm">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  className="size-5 accent-[var(--color-verde)]"
                  aria-label={`${p.nome} trabalhou no ${ROTULO_TURNO[turno]}`}
                  checked={pct !== null}
                  // diária já paga: para desmarcar, desfazer o pagamento na aba Diárias
                  disabled={fechado || ocupado || paga}
                  onChange={(e) => rodar(() => acaoPresenca(data, turno, p.id, e.target.checked ? p.padrao : null))}
                />
                <span className="truncate">{p.nome}</span>
                {p.freelancer ? <span className="p-selo shrink-0">freelancer</span> : null}
              </label>
              {pct !== null ? (
                <>
                  <input
                    key={`${p.id}-${pct}`}
                    type="number"
                    min={1}
                    max={100}
                    defaultValue={pct}
                    disabled={fechado || ocupado}
                    onBlur={(e) => {
                      const novo = Number(e.target.value);
                      if (novo !== pct) rodar(() => acaoPresenca(data, turno, p.id, novo));
                    }}
                    className="p-campo w-16 px-2 text-right tabular-nums"
                    aria-label={`% de ${p.nome} no ${ROTULO_TURNO[turno]}`}
                  />
                  <span className="text-cafe">%</span>
                  <span className="w-24 text-right font-semibold tabular-nums">{reais(partes[p.id] ?? 0)}</span>
                  {/* a diária na linha de baixo, alinhada com o nome */}
                  <span className="flex basis-full items-center gap-2 pl-7.5 text-xs">
                    {diaria ? (
                      <>
                        <span className="p-selo p-selo-verde">
                          Diária {reais(diaria)}
                          {paga ? " · paga" : ""}
                        </span>
                        {paga ? null : (
                          <button
                            type="button"
                            disabled={ocupado}
                            className="font-semibold text-cafe hover:text-tinta hover:underline"
                            aria-label={`Tirar a diária de ${p.nome} no ${ROTULO_TURNO[turno]}`}
                            onClick={() => rodar(() => acaoDiaria(data, turno, p.id, false))}
                          >
                            Tirar
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={ocupado}
                        className="font-semibold text-verde hover:underline"
                        aria-label={`Ligar a diária de ${p.nome} no ${ROTULO_TURNO[turno]}`}
                        onClick={() => rodar(() => acaoDiaria(data, turno, p.id, true))}
                      >
                        + Diária {reais(valorDiaria)}
                      </button>
                    )}
                  </span>
                </>
              ) : null}
            </li>
          );
        })}
      </ul>

      {fechado ? null : freela === null ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {pessoas.some((p) => pctDe(p.id) === null) ? (
            <button
              type="button"
              disabled={ocupado}
              className="p-btn p-btn-fantasma p-btn-sm"
              onClick={() => rodar(() => acaoTodosPresentes(data, turno))}
            >
              Marcar todos
            </button>
          ) : null}
          <button type="button" className="p-btn p-btn-fantasma p-btn-sm" onClick={() => setFreela("")}>
            Adicionar freelancer
          </button>
        </div>
      ) : (
        <form
          className="mt-2 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            rodar(() => acaoFreelancer(data, turno, freela), () => setFreela(null));
          }}
        >
          <input
            value={freela}
            onChange={(e) => setFreela(e.target.value)}
            placeholder="Nome do freelancer"
            className="p-campo min-w-0 flex-1"
            aria-label={`Nome do freelancer no ${ROTULO_TURNO[turno]}`}
            autoFocus
          />
          <button type="submit" disabled={ocupado} className="p-btn p-btn-primario p-btn-sm">
            Adicionar
          </button>
          <button type="button" className="p-btn p-btn-fantasma p-btn-sm" onClick={() => setFreela(null)}>
            Cancelar
          </button>
        </form>
      )}
      {aviso ? <p className="p-aviso p-aviso-erro mt-3">{aviso}</p> : null}
    </section>
  );
}
