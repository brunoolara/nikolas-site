"use client";

import { useState, useTransition } from "react";
import { acaoEnviarComunicado } from "./acoes";

type Pessoa = { usuario: string; nome: string; gestor: boolean };

const TITULO_MAX = 80;
const TEXTO_MAX = 2000;

export default function NovoComunicado({ pessoas }: { pessoas: Pessoa[] }) {
  const [titulo, setTitulo] = useState("");
  const [texto, setTexto] = useState("");
  const [alcance, setAlcance] = useState<"todos" | "escolhidos">("todos");
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, iniciar] = useTransition();

  const quantos = alcance === "todos" ? pessoas.length : escolhidos.length;

  function alternar(usuario: string) {
    setEscolhidos((l) => (l.includes(usuario) ? l.filter((u) => u !== usuario) : [...l, usuario]));
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (!quantos) return setMsg({ ok: false, texto: "Escolha pelo menos uma pessoa." });
    if (!confirm(`Enviar para ${quantos} ${quantos === 1 ? "pessoa" : "pessoas"}? Sai notificação no celular de quem tem.`)) return;
    iniciar(async () => {
      const r = await acaoEnviarComunicado({ titulo, texto, alcance, usuarios: escolhidos });
      setMsg({ ok: r.ok, texto: r.mensagem });
      if (r.ok) {
        setTitulo("");
        setTexto("");
        setEscolhidos([]);
        setAlcance("todos");
      }
    });
  }

  const grupo = (gestor: boolean) => pessoas.filter((p) => p.gestor === gestor);

  return (
    <form onSubmit={enviar} className="p-cartao mt-6 space-y-4 p-4 sm:p-5">
      <h2 className="font-display text-xl">Novo comunicado</h2>
      <label className="block">
        <span className="p-rotulo">Título</span>
        <input
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          maxLength={TITULO_MAX}
          required
          placeholder="Ex.: 13º disponível para consulta"
          className="p-campo"
        />
      </label>
      <label className="block">
        <span className="p-rotulo">Mensagem</span>
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={TEXTO_MAX}
          required
          rows={5}
          className="p-campo"
        />
      </label>

      <fieldset>
        <legend className="p-rotulo">Para quem</legend>
        <div className="mt-1 flex flex-wrap gap-4">
          <label className="flex min-h-11 items-center gap-2">
            <input type="radio" name="alcance" checked={alcance === "todos"} onChange={() => setAlcance("todos")} />
            Todos ({pessoas.length})
          </label>
          <label className="flex min-h-11 items-center gap-2">
            <input type="radio" name="alcance" checked={alcance === "escolhidos"} onChange={() => setAlcance("escolhidos")} />
            Escolher pessoas
          </label>
        </div>
        {alcance === "escolhidos" ? (
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {[
              ["Equipe", grupo(false)],
              ["Gestores", grupo(true)],
            ].map(([nome, lista]) =>
              (lista as Pessoa[]).length ? (
                <div key={nome as string}>
                  <p className="text-xs font-semibold text-cafe">{nome as string}</p>
                  <ul className="mt-1">
                    {(lista as Pessoa[]).map((p) => (
                      <li key={p.usuario}>
                        <label className="flex min-h-10 items-center gap-2">
                          <input type="checkbox" checked={escolhidos.includes(p.usuario)} onChange={() => alternar(p.usuario)} />
                          {p.nome}
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null,
            )}
          </div>
        ) : null}
      </fieldset>

      {msg ? (
        <p className={`p-aviso ${msg.ok ? "p-aviso-ok" : "p-aviso-erro"}`} role="status">
          {msg.texto}
        </p>
      ) : null}

      <button type="submit" disabled={ocupado} className="p-btn p-btn-primario min-h-11 w-full sm:w-auto">
        {ocupado ? "Enviando…" : `Enviar para ${quantos} ${quantos === 1 ? "pessoa" : "pessoas"}`}
      </button>
    </form>
  );
}
