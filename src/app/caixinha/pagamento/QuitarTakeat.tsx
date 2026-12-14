"use client";

// As contas a prazo da equipe que a caixinha já descontou e que ainda faltam
// quitar na Takeat (a API não dá baixa em conta a prazo). Quem quitou lá marca
// aqui; a quitada fica uns dias na lista, com o Desfazer.

import { useState, useTransition } from "react";
import { reais } from "@/lib/caixinha/tipos";
import { acaoQuitei } from "../acoes";

export type GrupoAQuitar = {
  chave: string;
  nome: string;
  cliente: string;
  comandas: number[];
  /** "qui, 10/12: R$ 67,00" de cada conta. */
  contas: string[];
  prazo: number;
  descontado: number;
  /** Só nas quitadas: "seg, 14/12 por Bruno". */
  quitada?: string;
};

export default function QuitarTakeat({ pendentes, quitadas }: { pendentes: GrupoAQuitar[]; quitadas: GrupoAQuitar[] }) {
  const [aviso, setAviso] = useState("");
  const [ocupado, iniciar] = useTransition();

  function marcar(g: GrupoAQuitar, desfazer: boolean) {
    const texto = desfazer
      ? `Voltar as contas de ${g.nome} para a lista de quitar?`
      : `Já quitou na Takeat as contas a prazo de ${g.cliente} (${reais(g.prazo)})?`;
    if (!window.confirm(texto)) return;
    iniciar(async () => {
      const r = await acaoQuitei(g.comandas, desfazer);
      setAviso(r.ok ? "" : r.mensagem);
    });
  }

  if (!pendentes.length && !quitadas.length) return null;
  return (
    <section className={`p-cartao mt-6 p-5 ${pendentes.length ? "border-[#ecd4a3]" : ""}`}>
      <h3 className="p-cartao-titulo">Quitar na Takeat</h3>
      <p className="text-sm text-cafe">
        Contas a prazo da equipe que já foram descontadas na caixinha. Quite na Takeat o valor cheio da conta e marque aqui.
      </p>
      {pendentes.length ? (
        <ul className="mt-3 divide-y divide-linha/70 text-sm">
          {pendentes.map((g) => (
            <li key={g.chave} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <span className="min-w-0 flex-1 basis-full sm:basis-0">
                <span className="block">
                  <strong>{g.nome}</strong>
                  <span className="text-cafe"> · cliente {g.cliente}</span>
                </span>
                <span className="block text-xs text-cafe">{g.contas.join(" · ")}</span>
              </span>
              <span className="text-right">
                <span className="block font-semibold tabular-nums">{reais(g.prazo)} na Takeat</span>
                <span className="block text-xs text-cafe tabular-nums">descontado {reais(g.descontado)}</span>
              </span>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => marcar(g, false)}
                className="p-btn p-btn-primario p-btn-sm"
              >
                Quitei na Takeat
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="p-aviso p-aviso-ok mt-3">Nada para quitar.</p>
      )}
      {quitadas.length ? (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-cafe">Quitadas nos últimos dias</summary>
          <ul className="mt-2 divide-y divide-linha/70">
            {quitadas.map((g) => (
              <li key={g.chave} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                <span className="min-w-0 flex-1">
                  {g.nome} · {reais(g.prazo)}
                  <span className="text-cafe"> · quitada {g.quitada}</span>
                </span>
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => marcar(g, true)}
                  className="p-btn p-btn-secundario p-btn-sm"
                >
                  Desfazer
                </button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {aviso ? <p className="p-aviso p-aviso-erro mt-3">{aviso}</p> : null}
    </section>
  );
}
