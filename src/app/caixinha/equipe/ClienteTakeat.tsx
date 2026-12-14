"use client";

// Liga a pessoa ao cadastro dela como cliente na Takeat: o Prazo desse cliente
// é descontado da caixinha dela. A lista vem dos clientes que compraram a
// Prazo nos últimos 30 dias (só é buscada ao abrir); quem não está na lista
// entra pelo telefone.

import { useState, useTransition } from "react";
import { acaoAlterarPessoa, acaoClientesAPrazo } from "../acoes";

type Cliente = { telefone: string; nome: string; vezes: number };

// uma busca só para a página toda, mesmo abrindo várias pessoas
let lista: Promise<Awaited<ReturnType<typeof acaoClientesAPrazo>>> | null = null;

const finalDe = (tel: string) => `final ${tel.slice(-4)}`;
const DIGITAR = "digitar";

export default function ClienteTakeat({
  pessoa,
  telefone,
  cliente,
  ligados,
  avisar,
}: {
  pessoa: string;
  telefone: string;
  cliente: string;
  /** telefone → nome de quem já está ligado a ele. */
  ligados: Record<string, string>;
  avisar: (mensagem: string) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [clientes, setClientes] = useState<Cliente[] | null>(null);
  const [escolha, setEscolha] = useState("");
  const [digitado, setDigitado] = useState("");
  const [ocupado, iniciar] = useTransition();

  function abrir() {
    setAberto(true);
    setEscolha(telefone);
    iniciar(async () => {
      lista ??= acaoClientesAPrazo();
      const r = await lista;
      if (r.ok) setClientes(r.clientes);
      else {
        lista = null;
        setClientes([]);
        avisar(r.mensagem);
      }
    });
  }

  function salvar(tel: string | null, nome?: string) {
    iniciar(async () => {
      const r = await acaoAlterarPessoa(pessoa, { telefone: tel, ...(nome ? { cliente: nome } : {}) });
      avisar(r.mensagem);
      if (r.ok) setAberto(false);
    });
  }

  const rotulo = telefone ? `${cliente || "Telefone"} · ${finalDe(telefone)}` : "não ligado";
  if (!aberto)
    return (
      <span className="flex items-center gap-1.5" title="O Prazo desse cliente na Takeat é descontado da caixinha dela, com 10% de desconto">
        Prazo na Takeat: <strong className={telefone ? "" : "text-cafe"}>{rotulo}</strong>
        <button type="button" onClick={abrir} className="p-btn p-btn-secundario p-btn-sm">
          {telefone ? "Trocar" : "Ligar"}
        </button>
      </span>
    );

  const escolhido = clientes?.find((c) => c.telefone === escolha);
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      Prazo na Takeat:
      <select
        value={escolha}
        onChange={(e) => setEscolha(e.target.value)}
        disabled={ocupado || !clientes}
        className="p-campo w-auto py-1"
        aria-label="Cliente na Takeat"
      >
        {!clientes ? <option value={escolha}>Buscando na Takeat…</option> : null}
        <option value="">Não ligar</option>
        {telefone && clientes && !clientes.some((c) => c.telefone === telefone) ? (
          <option value={telefone}>{rotulo}</option>
        ) : null}
        {(clientes ?? []).map((c) => (
          <option key={c.telefone} value={c.telefone} disabled={Boolean(ligados[c.telefone]) && c.telefone !== telefone}>
            {c.nome} · {finalDe(c.telefone)}
            {ligados[c.telefone] && c.telefone !== telefone ? ` (já é de ${ligados[c.telefone]})` : ""}
          </option>
        ))}
        <option value={DIGITAR}>Digitar o telefone…</option>
      </select>
      {escolha === DIGITAR ? (
        <input
          value={digitado}
          onChange={(e) => setDigitado(e.target.value)}
          inputMode="tel"
          placeholder="DDD + número"
          className="p-campo w-36 py-1"
          aria-label="Telefone do cadastro na Takeat"
        />
      ) : null}
      <button
        type="button"
        disabled={ocupado || !clientes || (escolha === DIGITAR && !digitado.trim())}
        onClick={() =>
          escolha === DIGITAR
            ? salvar(digitado.trim())
            : salvar(escolha || null, escolhido?.nome ?? (escolha === telefone ? cliente : undefined))
        }
        className="p-btn p-btn-primario p-btn-sm"
      >
        Salvar
      </button>
      <button type="button" disabled={ocupado} onClick={() => setAberto(false)} className="p-btn p-btn-secundario p-btn-sm">
        Cancelar
      </button>
    </span>
  );
}
