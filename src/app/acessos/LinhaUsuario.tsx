"use client";

// Um funcionário na lista: áreas, ativo/desativado, trocar senha e excluir.

import { useState, useTransition } from "react";
import { AREAS, ROTULO_AREA, type Area } from "@/lib/acessos/areas";
import { mostrarCelular, mostrarCpf } from "@/lib/acessos/dados";
import { acaoAlterarUsuario, acaoExcluirUsuario, type Mudanca } from "./acoes";

/** Alguém da equipe da Caixinha e o login ligado a ele, se houver. */
export type DaEquipe = { id: string; nome: string; login: string | null };

type Props = {
  usuario: string;
  nome: string;
  areas: Area[];
  ativo: boolean;
  pessoa: string;
  gestor: boolean;
  socio: boolean;
  cpf?: string;
  celular?: string;
  equipe: DaEquipe[];
};

export default function LinhaUsuario({ usuario, nome, areas, ativo, pessoa, gestor, socio, cpf, celular, equipe }: Props) {
  const [aviso, setAviso] = useState("");
  const [novaSenha, setNovaSenha] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();

  function alterar(mudanca: Mudanca, depois?: () => void) {
    iniciar(async () => {
      const r = await acaoAlterarUsuario(usuario, mudanca);
      setAviso(r.mensagem);
      if (r.ok) depois?.();
    });
  }

  function excluir() {
    if (!window.confirm(`Excluir ${nome}? A pessoa perde o acesso na hora.`)) return;
    iniciar(async () => {
      const r = await acaoExcluirUsuario(usuario);
      if (!r.ok) setAviso(r.mensagem);
    });
  }

  return (
    <article className={`p-cartao p-4 ${ativo ? "" : "border-dashed opacity-60 shadow-none"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">
          {nome} <span className="font-normal text-cafe">· {usuario}</span>
        </h3>
        {socio ? <span className="p-selo p-selo-verde">Sócio</span> : null}
        {ativo ? null : <span className="p-selo p-selo-vermelho">Desativado</span>}
      </div>
      <p className="mt-1 text-sm tabular-nums text-cafe">
        CPF {cpf ? mostrarCpf(cpf) : "não informado"} · Celular {celular ? mostrarCelular(celular) : "não informado"}
      </p>

      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
        {AREAS.map((area) => (
          <label key={area} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={areas.includes(area)}
              disabled={ocupado}
              onChange={(e) =>
                alterar({ areas: e.target.checked ? [...areas, area] : areas.filter((a) => a !== area) })
              }
            />
            {ROTULO_AREA[area]}
          </label>
        ))}
      </div>

      <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-cafe">Na equipe da Caixinha é</span>
        <select
          value={pessoa}
          disabled={ocupado}
          onChange={(e) => alterar({ pessoa: e.target.value || null })}
          className="p-campo w-auto py-1.5"
        >
          <option value="">Ninguém</option>
          {equipe.map((p) => (
            <option key={p.id} value={p.id} disabled={Boolean(p.login && p.login !== usuario)}>
              {p.nome}
              {p.login && p.login !== usuario ? ` (login ${p.login})` : ""}
            </option>
          ))}
        </select>
      </label>

      {novaSenha !== null ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            value={novaSenha}
            onChange={(e) => setNovaSenha(e.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            placeholder="Nova senha (6 números)"
            autoComplete="new-password"
            className="p-campo w-auto"
          />
          <button
            type="button"
            disabled={ocupado}
            onClick={() => alterar({ senha: novaSenha }, () => setNovaSenha(null))}
            className="p-btn p-btn-primario"
          >
            Salvar senha
          </button>
          <button type="button" onClick={() => setNovaSenha(null)} className="p-btn p-btn-fantasma">
            Cancelar
          </button>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-2 border-t border-linha/70 pt-3">
        {novaSenha === null ? (
          <button type="button" onClick={() => setNovaSenha("")} className="p-btn p-btn-secundario p-btn-sm">
            Trocar senha
          </button>
        ) : null}
        <button
          type="button"
          disabled={ocupado}
          onClick={() => alterar({ ativo: !ativo })}
          className="p-btn p-btn-secundario p-btn-sm"
        >
          {ativo ? "Desativar" : "Reativar"}
        </button>
        <button
          type="button"
          disabled={ocupado}
          onClick={() => alterar({ gestor: !gestor })}
          className="p-btn p-btn-secundario p-btn-sm"
        >
          {gestor ? "Passar para Funcionários" : "Passar para Gestores"}
        </button>
        {gestor ? (
          <button
            type="button"
            disabled={ocupado}
            onClick={() => alterar({ socio: !socio })}
            className="p-btn p-btn-secundario p-btn-sm"
            title="Sócio vê os pagamentos de toda a equipe: salário, 13º e holerites"
          >
            {socio ? "Tirar de sócio" : "Marcar como sócio"}
          </button>
        ) : null}
        <button type="button" disabled={ocupado} onClick={excluir} className="p-btn p-btn-perigo p-btn-sm ml-auto">
          Excluir
        </button>
      </div>

      {aviso ? <p className="mt-2 text-sm text-cafe">{aviso}</p> : null}
    </article>
  );
}
