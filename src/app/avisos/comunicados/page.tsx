// Comunicados da equipe (só gestores): escrever um novo, para todos ou para
// pessoas escolhidas, e ver quem já tocou em "Estou ciente" e a que horas.

import { redirect } from "next/navigation";
import Cabecalho from "@/components/painel/Cabecalho";
import { sessaoAtual } from "@/lib/acessos/sessao";
import { lerUsuarios, MASTER } from "@/lib/acessos/usuarios";
import { ehGestor } from "@/lib/notificacoes/armazem";
import { lerComunicados } from "@/lib/comunicados";
import NovoComunicado from "./NovoComunicado";
import ExcluirComunicado from "./ExcluirComunicado";

const FUSO = "America/Sao_Paulo";
const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default async function Comunicados() {
  const sessao = await sessaoAtual();
  if (!sessao) redirect("/");
  if (!ehGestor(sessao)) redirect("/avisos");

  const [usuarios, comunicados] = await Promise.all([lerUsuarios(), lerComunicados()]);
  const pessoas = [
    ...(sessao.usuario === MASTER ? [] : [{ usuario: MASTER, nome: "Bruno", gestor: true }]),
    ...usuarios
      .filter((u) => u.ativo && u.usuario !== sessao.usuario)
      .map((u) => ({ usuario: u.usuario, nome: u.nome, gestor: Boolean(u.gestor) })),
  ].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:py-10">
      <Cabecalho
        titulo="Comunicados"
        descricao="Sai notificação no celular e, ao abrir o painel, a pessoa só segue depois de tocar em “Estou ciente”. Aqui fica quem leu e quando."
      />

      <NovoComunicado pessoas={pessoas} />

      <section className="mt-8">
        <h2 className="p-rotulo">Enviados</h2>
        {comunicados.length ? (
          <ul className="mt-2 grid gap-3">
            {comunicados.map((c) => {
              const leram = c.para.filter((d) => c.leituras[d.usuario]);
              const faltam = c.para.filter((d) => !c.leituras[d.usuario]);
              const todos = !faltam.length;
              return (
                <li key={c.id} className="p-cartao p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-semibold leading-snug">{c.titulo}</h3>
                      <p className="mt-0.5 text-xs text-cafe">
                        {c.porNome} · {quando(c.criadoEm)} · {c.alcance === "todos" ? "para todos" : "para pessoas escolhidas"}
                      </p>
                    </div>
                    <span className={`p-selo ${todos ? "p-selo-verde" : "p-selo-ambar"}`}>
                      {leram.length} de {c.para.length} confirmaram
                    </span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm">{c.texto}</p>
                  <details className="mt-3">
                    <summary className="cursor-pointer text-sm font-semibold text-verde">Quem confirmou</summary>
                    <ul className="mt-2 divide-y divide-linha/70 text-sm">
                      {[...leram]
                        .sort((a, b) => c.leituras[a.usuario].localeCompare(c.leituras[b.usuario]))
                        .map((d) => (
                          <li key={d.usuario} className="flex justify-between gap-3 py-1.5">
                            <span>{d.nome}</span>
                            <span className="tabular-nums text-cafe">ciente {quando(c.leituras[d.usuario])}</span>
                          </li>
                        ))}
                      {faltam.map((d) => (
                        <li key={d.usuario} className="flex justify-between gap-3 py-1.5">
                          <span>{d.nome}</span>
                          <span className="text-[var(--p-vermelho)]">ainda não confirmou</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                  <div className="mt-3">
                    <ExcluirComunicado id={c.id} />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="p-cartao mt-2 p-6 text-center text-sm text-cafe">Nenhum comunicado enviado ainda.</p>
        )}
      </section>
    </div>
  );
}
