"use client";

// O pedido do funcionário: só o valor.

import { useState, useTransition } from "react";
import { reais } from "@/lib/caixinha/tipos";
import { acaoPedirAdiantamento } from "./acoes";

const numero = (texto: string) => Number(texto.replace(/\./g, "").replace(",", "."));

export default function PedirAdiantamento() {
  const [valor, setValor] = useState("");
  const [aviso, setAviso] = useState<{ ok: boolean; mensagem: string } | null>(null);
  const [ocupado, iniciar] = useTransition();

  function pedir(e: React.FormEvent) {
    e.preventDefault();
    const v = numero(valor);
    if (!(v > 0)) return setAviso({ ok: false, mensagem: "Coloque o valor do adiantamento." });
    if (!window.confirm(`Pedir ${reais(v)} de adiantamento?`)) return;
    iniciar(async () => {
      const r = await acaoPedirAdiantamento(v);
      setAviso(r);
      if (r.ok) setValor("");
    });
  }

  return (
    <form onSubmit={pedir} className="mt-4 flex flex-wrap items-end gap-3">
      <label className="min-w-0 flex-1 sm:max-w-xs">
        <span className="p-rotulo">Valor (R$)</span>
        <input
          value={valor}
          onChange={(e) => {
            setValor(e.target.value.replace(/[^\d.,]/g, ""));
            setAviso(null);
          }}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          className="p-campo tabular-nums"
        />
      </label>
      <button type="submit" disabled={ocupado} className="p-btn p-btn-primario min-h-11 px-6">
        {ocupado ? "Enviando…" : "Pedir adiantamento"}
      </button>
      {aviso ? (
        <p className={`p-aviso w-full ${aviso.ok ? "p-aviso-ok" : "p-aviso-erro"}`} role="status">
          {aviso.mensagem}
        </p>
      ) : null}
    </form>
  );
}
