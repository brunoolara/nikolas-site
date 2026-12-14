"use client";

// Nome (só mostra), CPF e celular, que a própria pessoa preenche. Obrigatórios
// para quem está na equipe da Caixinha (desde 14/12/2026); para os outros, opcionais.

import { useState, useTransition } from "react";
import { digitandoCelular, digitandoCpf, mostrarCelular, mostrarCpf } from "@/lib/acessos/dados";
import { acaoMeusDados } from "./acoes";

type Props = { nome: string; cpf: string; celular: string; obrigatorio: boolean };

export default function MeusDados({ nome, cpf, celular, obrigatorio }: Props) {
  const [c, setC] = useState(cpf ? mostrarCpf(cpf) : "");
  const [cel, setCel] = useState(celular ? mostrarCelular(celular) : "");
  const [aviso, setAviso] = useState<{ ok: boolean; mensagem: string } | null>(null);
  const [ocupado, iniciar] = useTransition();

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    iniciar(async () => setAviso(await acaoMeusDados(c, cel)));
  }

  return (
    <section className="p-cartao mt-4 p-5">
      <h2 className="p-cartao-titulo">Meus dados</h2>
      <p className="mt-1 text-sm text-cafe">
        Só a gerência vê. {obrigatorio ? "CPF e celular são obrigatórios." : "CPF e celular não são obrigatórios."}
      </p>
      <form onSubmit={salvar} className="mt-4 grid gap-4 sm:grid-cols-3">
        <label className="block text-sm font-semibold">
          Nome
          <input value={nome} readOnly disabled className="p-campo mt-1" />
        </label>
        <label className="block text-sm font-semibold">
          CPF
          <input
            value={c}
            onChange={(e) => setC(digitandoCpf(e.target.value))}
            inputMode="numeric"
            autoComplete="off"
            required={obrigatorio}
            placeholder="000.000.000-00"
            className="p-campo mt-1 tabular-nums"
          />
        </label>
        <label className="block text-sm font-semibold">
          Celular
          <input
            value={cel}
            onChange={(e) => setCel(digitandoCelular(e.target.value))}
            inputMode="tel"
            autoComplete="tel-national"
            required={obrigatorio}
            placeholder="(35) 99999-9999"
            className="p-campo mt-1 tabular-nums"
          />
        </label>
        <div className="sm:col-span-3">
          <button type="submit" disabled={ocupado} className="p-btn p-btn-primario min-h-11 px-6">
            {ocupado ? "Salvando…" : "Salvar dados"}
          </button>
        </div>
      </form>
      {aviso ? <p className={`p-aviso mt-4 ${aviso.ok ? "p-aviso-ok" : "p-aviso-erro"}`}>{aviso.mensagem}</p> : null}
    </section>
  );
}
