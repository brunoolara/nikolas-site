"use client";

import { useState, useTransition } from "react";
import { acaoAdicionarPessoa, acaoAlterarPessoa, acaoPixDaPessoa, acaoValorDiaria } from "../acoes";
import EditorPix from "../EditorPix";
import ClienteTakeat from "./ClienteTakeat";

type Pessoa = {
  id: string;
  nome: string;
  ativo: boolean;
  /** Lançado num turno pelo gestor; não tem parte padrão nem se desativa. */
  freelancer: boolean;
  /** Da equipe, mas sempre trabalha como freelancer: entra no turno já com a diária. */
  freelancerPadrao: boolean;
  /** % com que entra no turno (100 = parte cheia). */
  parte: number;
  /** % no domingo; null = o mesmo de todo dia. */
  parteDomingo: number | null;
  /** Telefone do cadastro na Takeat (o Prazo dele é dela); "" = sem. */
  telefone: string;
  /** O nome desse cadastro na Takeat; "" = não se sabe. */
  clienteTakeat: string;
  saldoTexto: string;
  pix: { rotulo: string; mostrar: string } | null;
};

const OPCOES = [100, 75, 50, 25];

const emReais = (v: number) => v.toFixed(2).replace(".", ",");
const numero = (texto: string) => Number(texto.replace(/\./g, "").replace(",", "."));

export default function Equipe({ pessoas, valorDiaria }: { pessoas: Pessoa[]; valorDiaria: number }) {
  const [novo, setNovo] = useState("");
  const [diaria, setDiaria] = useState(emReais(valorDiaria));
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null);
  const [aviso, setAviso] = useState("");
  const [ocupado, iniciar] = useTransition();
  const ligados = Object.fromEntries(pessoas.filter((p) => p.telefone).map((p) => [p.telefone, p.nome]));

  function rodar(acao: () => Promise<{ ok: boolean; mensagem: string }>, depois?: () => void) {
    iniciar(async () => {
      const r = await acao();
      setAviso(r.mensagem);
      if (r.ok) depois?.();
    });
  }

  return (
    <div className="mt-6">
      <form
        className="p-cartao flex gap-2 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          rodar(() => acaoAdicionarPessoa(novo), () => setNovo(""));
        }}
      >
        <input
          value={novo}
          onChange={(e) => setNovo(e.target.value)}
          placeholder="Nome do funcionário"
          className="p-campo min-w-0 flex-1"
          aria-label="Nome do funcionário"
        />
        <button
          type="submit"
          disabled={ocupado}
          className="p-btn p-btn-primario"
        >
          Adicionar
        </button>
      </form>
      {aviso ? <p className="p-aviso p-aviso-info mt-3">{aviso}</p> : null}

      <form
        className="p-cartao mt-3 flex flex-wrap items-center gap-2 p-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          rodar(() => acaoValorDiaria(numero(diaria)));
        }}
      >
        <label htmlFor="valor-diaria" className="font-semibold">
          Diária de freelancer
        </label>
        <span className="flex items-center gap-1.5">
          <span className="text-cafe">R$</span>
          <input
            id="valor-diaria"
            inputMode="decimal"
            value={diaria}
            onChange={(e) => setDiaria(e.target.value)}
            className="p-campo w-28 text-right tabular-nums"
          />
        </span>
        <button
          type="submit"
          disabled={ocupado || numero(diaria) === valorDiaria}
          className="p-btn p-btn-secundario p-btn-sm"
        >
          Salvar
        </button>
        <span className="basis-full text-xs text-cafe">
          Por turno. É o valor que entra quando a diária é ligada no turno; as já ligadas ficam como estão. Quem tem “Sempre freelancer” já entra no turno com a diária.
        </span>
      </form>

      <ul className="mt-4 grid gap-2">
        {pessoas.length ? (
          pessoas.map((p) => (
            <li
              key={p.id}
              className={`p-cartao flex flex-wrap items-center gap-2 p-3 text-sm ${
                p.ativo || p.freelancer ? "" : "border-dashed opacity-60 shadow-none"
              }`}
            >
              {editando?.id === p.id ? (
                <>
                  <input
                    value={editando.nome}
                    onChange={(e) => setEditando({ id: p.id, nome: e.target.value })}
                    className="p-campo min-w-0 flex-1"
                    aria-label="Novo nome"
                  />
                  <button
                    type="button"
                    disabled={ocupado}
                    className="p-btn p-btn-secundario p-btn-sm"
                    onClick={() => rodar(() => acaoAlterarPessoa(p.id, { nome: editando.nome }), () => setEditando(null))}
                  >
                    Salvar
                  </button>
                  <button type="button" className="p-btn p-btn-fantasma p-btn-sm" onClick={() => setEditando(null)}>
                    Cancelar
                  </button>
                </>
              ) : (
                <>
                  {/* no celular o nome ocupa a linha toda: antes encolhia a zero e ficava embaixo do "Parte" */}
                  <span className="min-w-0 grow basis-full font-semibold sm:basis-0">
                    {p.nome}
                    {p.ativo ? null : (
                      <span className="font-normal text-cafe"> · {p.freelancer ? "freelancer" : "desativado"}</span>
                    )}
                    {p.saldoTexto ? <span className="block font-normal text-red-700">deve {p.saldoTexto}</span> : null}
                  </span>
                  {p.freelancer ? null : (
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-cafe">
                    <label className="flex items-center gap-1.5">
                      Parte
                      <select
                        value={p.parte}
                        disabled={ocupado}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          rodar(() => acaoAlterarPessoa(p.id, { parte: v === 100 ? null : v }));
                        }}
                        className="p-campo w-auto py-1"
                      >
                        {OPCOES.map((o) => (
                          <option key={o} value={o}>
                            {o}%
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex items-center gap-1.5">
                      Domingo
                      <select
                        value={p.parteDomingo ?? ""}
                        disabled={ocupado}
                        onChange={(e) =>
                          rodar(() =>
                            acaoAlterarPessoa(p.id, { parteDomingo: e.target.value ? Number(e.target.value) : null }),
                          )
                        }
                        className="p-campo w-auto py-1"
                      >
                        <option value="">igual</option>
                        {OPCOES.map((o) => (
                          <option key={o} value={o}>
                            {o}%
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5" title="Ao ser marcada num turno, já entra como freelancer, com a diária">
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--color-verde)]"
                        checked={p.freelancerPadrao}
                        disabled={ocupado}
                        onChange={(e) => rodar(() => acaoAlterarPessoa(p.id, { freelancerPadrao: e.target.checked }))}
                      />
                      Sempre freelancer
                    </label>
                    <ClienteTakeat
                      pessoa={p.id}
                      telefone={p.telefone}
                      cliente={p.clienteTakeat}
                      ligados={ligados}
                      avisar={setAviso}
                    />
                  </span>
                  )}
                  <button type="button" className="p-btn p-btn-secundario p-btn-sm" onClick={() => setEditando({ id: p.id, nome: p.nome })}>
                    Renomear
                  </button>
                  {p.freelancer ? null : (
                    <button
                      type="button"
                      disabled={ocupado}
                      className="p-btn p-btn-fantasma p-btn-sm"
                      onClick={() => rodar(() => acaoAlterarPessoa(p.id, { ativo: !p.ativo }))}
                    >
                      {p.ativo ? "Desativar" : "Reativar"}
                    </button>
                  )}
                  {p.ativo || p.freelancer ? (
                    <div className="w-full border-t border-linha/70 pt-2">
                      <EditorPix atual={p.pix} acao={(tipo, chave) => acaoPixDaPessoa(p.id, tipo, chave)} compacto />
                    </div>
                  ) : null}
                </>
              )}
            </li>
          ))
        ) : (
          <li className="rounded-[var(--p-raio)] border border-dashed border-linha bg-white/60 p-6 text-center text-sm text-cafe">Ninguém cadastrado ainda.</li>
        )}
      </ul>
    </div>
  );
}
