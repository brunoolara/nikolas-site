"use client";

// Novo pagamento: o sócio envia o PDF da Omni, confere quem é quem na prévia
// e publica. Extrato = só os valores (o holerite fica "em breve"); recibo =
// valores e o holerite de cada um, página por página.

import { useState, useTransition } from "react";
import { reais } from "@/lib/caixinha/tipos";
import { acaoAnalisar, acaoPublicar, type Previa } from "./acoes";

type Props = { equipe: { id: string; nome: string }[]; hoje: string };

export default function NovoPagamento({ equipe, hoje }: Props) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [pessoas, setPessoas] = useState<Record<string, string>>({});
  const [titulo, setTitulo] = useState("");
  const [data, setData] = useState(hoje);
  const [situacao, setSituacao] = useState<"previsto" | "pago">("previsto");
  const [aviso, setAviso] = useState<{ ok: boolean; mensagem: string } | null>(null);
  const [ocupado, iniciar] = useTransition();

  function recomecar() {
    setArquivo(null);
    setPrevia(null);
    setPessoas({});
  }

  function analisar(f: File) {
    setArquivo(f);
    setAviso(null);
    const dados = new FormData();
    dados.set("pdf", f);
    iniciar(async () => {
      const r = await acaoAnalisar(dados);
      if (!r.ok || !r.previa) {
        setAviso(r);
        setArquivo(null);
        return;
      }
      setPrevia(r.previa);
      setTitulo(r.previa.titulo);
      setPessoas(Object.fromEntries(r.previa.linhas.map((l) => [l.codigo, l.pessoa ?? ""])));
    });
  }

  function publicar() {
    if (!arquivo || !previa) return;
    const dados = new FormData();
    dados.set("pdf", arquivo);
    dados.set("titulo", titulo);
    dados.set("data", data);
    dados.set("situacao", situacao);
    dados.set("pessoas", JSON.stringify(pessoas));
    iniciar(async () => {
      const r = await acaoPublicar(dados);
      setAviso(r);
      if (r.ok) recomecar();
    });
  }

  const ligadas = previa ? previa.linhas.filter((l) => pessoas[l.codigo]) : [];
  const total = ligadas.reduce((s, l) => s + (l.liquido ?? 0), 0);

  return (
    <section className="p-cartao p-5">
      <h3 className="p-cartao-titulo">Novo pagamento</h3>
      <p className="mt-1 text-sm text-cafe">
        Envie o PDF da Omni. O <strong>extrato</strong> traz só os valores: cada um vê quanto recebe, com o holerite
        &quot;em breve&quot;. O <strong>recibo</strong> (uma página por pessoa) traz os valores e o holerite de cada um.
      </p>

      {!previa ? (
        <label className="mt-3 block">
          <span className="p-rotulo">PDF da Omni</span>
          <input
            type="file"
            accept="application/pdf,.pdf"
            disabled={ocupado}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) analisar(f);
              e.target.value = "";
            }}
            className="block w-full text-sm"
          />
          {ocupado ? <span className="mt-2 block text-sm text-cafe">Lendo o PDF…</span> : null}
        </label>
      ) : (
        <div className="mt-4 grid gap-4">
          <p className="text-sm text-cafe">
            {arquivo?.name} · {previa.tipo === "recibo" ? "recibos com holerite" : "extrato (só valores)"}
          </p>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="sm:col-span-3">
              <span className="p-rotulo">Nome do pagamento</span>
              <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={80} className="p-campo" />
            </label>
            <label>
              <span className="p-rotulo">Data</span>
              <input type="date" value={data} onChange={(e) => setData(e.target.value)} className="p-campo h-11" />
            </label>
            <label className="sm:col-span-2">
              <span className="p-rotulo">Situação</span>
              <select
                value={situacao}
                onChange={(e) => setSituacao(e.target.value === "pago" ? "pago" : "previsto")}
                className="p-campo h-11"
              >
                <option value="previsto">Previsto: a equipe vê o valor e a data; o holerite só depois de pago</option>
                <option value="pago">Já pago</option>
              </select>
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="p-tabela w-full">
              <thead>
                <tr>
                  <th className="text-left">Na Omni</th>
                  <th className="text-left">Na equipe</th>
                  <th>Líquido</th>
                </tr>
              </thead>
              <tbody>
                {previa.linhas.map((l) => (
                  <tr key={l.codigo}>
                    <td className="text-left text-sm">{l.nomeOmni}</td>
                    <td className="text-left">
                      <select
                        value={pessoas[l.codigo] ?? ""}
                        onChange={(e) => setPessoas((p) => ({ ...p, [l.codigo]: e.target.value }))}
                        className="p-campo h-10 min-w-40 text-sm"
                        aria-label={`Quem é ${l.nomeOmni} na equipe`}
                      >
                        <option value="">Fica de fora</option>
                        {equipe.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nome}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="tabular-nums">{l.liquido === null ? "não li" : reais(l.liquido)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="text-left font-semibold" colSpan={2}>
                    Total de {ligadas.length} {ligadas.length === 1 ? "pessoa" : "pessoas"}
                  </td>
                  <td className="font-semibold tabular-nums">{reais(total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={ocupado} onClick={publicar} className="p-btn p-btn-primario min-h-11 px-6">
              {ocupado ? "Publicando…" : "Publicar para a equipe"}
            </button>
            <button type="button" disabled={ocupado} onClick={recomecar} className="p-btn p-btn-secundario min-h-11">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {aviso ? (
        <p className={`p-aviso mt-3 ${aviso.ok ? "p-aviso-ok" : "p-aviso-erro"}`} role="status">
          {aviso.mensagem}
        </p>
      ) : null}
    </section>
  );
}
