// A moldura de todas as telas do painel.
//
// No computador: a barra de cima com a marca, as áreas que a pessoa pode
// abrir (a atual marcada), o sino dos avisos, o nome (vai para o perfil) e Sair.
// No celular, como um aplicativo: em cima o ☰ ao lado do N abre o menu lateral
// com todas as áreas; embaixo ficam fixos os cinco botões do dia a dia
// (Início, Ao vivo, Criar, Avisos e Perfil).
// Para funcionário com notificações desligadas no aparelho, abre o aviso que pede para ativar.
// Antes disso, quem está na equipe da Caixinha sem CPF, celular ou chave Pix
// vê o pop-up do cadastro obrigatório (só ele, para não abrir dois de uma vez).

import { Suspense } from "react";
import Link from "next/link";
import Logo from "@/components/Logo";
import { ehSocio, sessaoAtual, type Sessao } from "@/lib/acessos/sessao";
import type { Area } from "@/lib/acessos/areas";
import { contarNovos } from "@/lib/avisos";
import Icone, { type NomeIcone } from "./Icone";
import Sair from "./Sair";
import MenuLateral from "./MenuLateral";
import BarraInferior, { type Atalho } from "./BarraInferior";
import AvisoNotificacoes from "./AvisoNotificacoes";
import Abertura from "./Abertura";
import CadastroObrigatorio from "./CadastroObrigatorio";
import ComunicadoObrigatorio from "./ComunicadoObrigatorio";
import { pendentesDe } from "@/lib/comunicados";
import { faltaNoCadastro } from "@/lib/acessos/cadastro";
import { lerUsuarios } from "@/lib/acessos/usuarios";
import { lerEquipe } from "@/lib/caixinha/armazem";
import { ehGestor, tiposDe } from "@/lib/notificacoes/armazem";
import { chavePublica, pushConfigurado } from "@/lib/notificacoes/enviar";

export type Secao = "inicio" | Area | "adiantamentos" | "pagamentos" | "caixa" | "faturamento" | "cmv" | "acessos" | "avisos" | "perfil";

type Item = {
  chave: Secao;
  href: string;
  nome: string;
  icone: NomeIcone;
  area?: Area;
  master?: boolean;
  /** Master e gestores (ehGestor). */
  gestor?: boolean;
  /** Quem está na equipe da Caixinha (login com pessoa) e os gestores. */
  equipe?: boolean;
  /** Quem está na equipe da Caixinha (vê os próprios) e os sócios (veem os de todos). */
  pagamentos?: boolean;
};

/** A pessoa vê este item? */
export const podeVer = (
  i: { area?: Area; master?: boolean; gestor?: boolean; equipe?: boolean; pagamentos?: boolean },
  s: Sessao,
  semNada = true,
) =>
  i.pagamentos
    ? Boolean(s.pessoa) || ehSocio(s)
    : i.master
    ? s.master
    : i.gestor
      ? ehGestor(s)
      : i.equipe
        ? Boolean(s.pessoa) || ehGestor(s)
        : i.area
          ? s.areas.includes(i.area)
          : semNada;

export const ITENS: Item[] = [
  { chave: "inicio", href: "/", nome: "Início", icone: "inicio" },
  { chave: "cardapio", href: "/alterar-cardapio", nome: "Cardápio", icone: "cardapio", area: "cardapio" },
  { chave: "posts", href: "/posts", nome: "Posts", icone: "posts", area: "posts" },
  { chave: "operacao", href: "/operacao", nome: "Ao vivo", icone: "operacao", area: "operacao" },
  { chave: "caixinha", href: "/caixinha", nome: "Caixinha", icone: "caixinha", area: "caixinha" },
  {
    chave: "caixinha-turno",
    href: "/caixinha-turno",
    nome: "Turno",
    icone: "caixinha",
    area: "caixinha-turno",
  },
  {
    chave: "minha-caixinha",
    href: "/minha-caixinha",
    nome: "Minha caixinha",
    icone: "caixinha",
    area: "minha-caixinha",
  },
  { chave: "pagamentos", href: "/pagamentos", nome: "Meus pagamentos", icone: "holerite", pagamentos: true },
  { chave: "adiantamentos", href: "/adiantamentos", nome: "Adiantamento", icone: "adiantamento", equipe: true },
  { chave: "estoque", href: "/estoque", nome: "Estoque", icone: "estoque", area: "estoque" },
  { chave: "contas", href: "/contas", nome: "Contas", icone: "contas", area: "contas" },
  { chave: "faturamento", href: "/faturamento", nome: "Faturamento", icone: "faturamento", gestor: true },
  { chave: "caixa", href: "/caixa", nome: "Caixa", icone: "caixa", gestor: true },
  { chave: "cmv", href: "/cmv", nome: "CMV", icone: "cmv", master: true },
  { chave: "acessos", href: "/acessos", nome: "Acessos", icone: "acessos", master: true },
];

function atalhosDe(sessao: Sessao): Atalho[] {
  const a: Atalho[] = [];
  if (sessao.areas.includes("estoque"))
    a.push({ href: "/estoque", nome: "Lançar estoque", descricao: "A contagem desta semana", icone: "estoque" });
  if (sessao.areas.includes("caixinha"))
    a.push({
      href: "/caixinha#consumo",
      nome: "Lançar consumo",
      descricao: "O que alguém da equipe consumiu hoje",
      icone: "caixinha",
    });
  if (ehGestor(sessao))
    a.push({
      href: "/avisos/comunicados",
      nome: "Novo comunicado",
      descricao: "Um aviso para a equipe, com confirmação de leitura",
      icone: "sino",
    });
  if (sessao.master)
    a.push({ href: "/posts/novo", nome: "Novo post", descricao: "Para o status do WhatsApp", icone: "posts" });
  return a;
}

/** O número de alertas no sino. Vem depois do resto, para não atrasar a página. */
async function Contador({ sessao }: { sessao: Sessao }) {
  const n = await contarNovos(sessao);
  if (!n) return null;
  return (
    <span className="p-contador" aria-label={`${n} ${n === 1 ? "aviso" : "avisos"}`}>
      {n > 9 ? "9+" : n}
    </span>
  );
}

/** O pop-up que cabe agora: o cadastro obrigatório ou, com ele completo, o das notificações. */
async function Pendencias({ sessao, atual }: { sessao: Sessao; atual: Secao }) {
  if (sessao.pessoa) {
    const [usuarios, equipe] = await Promise.all([lerUsuarios(), lerEquipe()]);
    const u = usuarios.find((x) => x.usuario === sessao.usuario);
    const falta = u ? faltaNoCadastro(u, equipe) : [];
    if (falta.length) return <CadastroObrigatorio falta={falta} />;
  }
  const comunicados = await pendentesDe(sessao.usuario).catch(() => []);
  if (comunicados.length) {
    const c = comunicados[0];
    return (
      <ComunicadoObrigatorio
        key={c.id}
        id={c.id}
        titulo={c.titulo}
        texto={c.texto}
        restantes={comunicados.length - 1}
      />
    );
  }
  return !sessao.master && atual !== "perfil" && pushConfigurado() && tiposDe(sessao).length ? (
    <AvisoNotificacoes chavePublica={chavePublica()} />
  ) : null;
}

export default async function Moldura({ atual }: { atual: Secao }) {
  const sessao = await sessaoAtual();
  if (!sessao) return null;
  const itens = ITENS.filter((i) => podeVer(i, sessao));
  const segundo = itens.find((i) => i.chave === "operacao") ?? itens.find((i) => i.chave !== "inicio") ?? itens[0];

  return (
    <>
      <Abertura />
      {/* verde da marca; no Início ele continua na faixa da saudação, sem a linha de baixo */}
      <header
        className={`p-topo sticky top-0 z-30 bg-verde text-papel print:hidden ${atual === "inicio" ? "" : "border-b border-verde-escuro"}`}
      >
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-4 lg:h-auto lg:gap-3 lg:py-2.5">
          <MenuLateral
            itens={itens.map(({ chave, href, nome, icone }) => ({ chave, href, nome, icone }))}
            atual={atual}
            nome={sessao.nome}
          />
          <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-md" aria-label="Início do painel">
            <Logo className="h-8 w-8" variante="claro" />
            <span className="block leading-tight">
              <span className="marca block font-display text-lg">Nikola&apos;s</span>
              <span className="block text-[11px] uppercase tracking-[0.14em] text-papel/70">Painel</span>
            </span>
          </Link>

          <nav className="ml-2 hidden flex-1 items-center gap-0.5 lg:flex" aria-label="Áreas do painel">
            {itens.map((i) => (
              <LinkArea key={i.chave} item={i} ativo={i.chave === atual} />
            ))}
          </nav>

          <div className="ml-auto hidden items-center gap-2 lg:flex">
            <Link
              href="/avisos"
              aria-current={atual === "avisos" ? "page" : undefined}
              className="relative flex h-10 w-10 items-center justify-center rounded-md text-papel/80 hover:bg-verde-escuro hover:text-papel aria-[current=page]:bg-papel aria-[current=page]:text-verde"
              aria-label="Avisos"
            >
              <Icone nome="sino" className="h-5 w-5" />
              {atual === "avisos" ? null : (
                <Suspense fallback={null}>
                  <Contador sessao={sessao} />
                </Suspense>
              )}
            </Link>
            <Link
              href="/perfil"
              aria-current={atual === "perfil" ? "page" : undefined}
              className="rounded-md px-2 py-2 text-sm text-papel/80 hover:bg-verde-escuro hover:text-papel aria-[current=page]:font-semibold aria-[current=page]:text-papel"
            >
              {sessao.nome}
            </Link>
            <Sair />
          </div>
        </div>
      </header>

      <Suspense fallback={null}>
        <Pendencias sessao={sessao} atual={atual} />
      </Suspense>

      <BarraInferior
        atual={atual}
        segundo={{ chave: segundo.chave, href: segundo.href, nome: segundo.nome, icone: segundo.icone }}
        atalhos={atalhosDe(sessao)}
        contador={
          // em Avisos o número some: abrir a tela já conta como visto
          atual === "avisos" ? null : (
            <Suspense fallback={null}>
              <Contador sessao={sessao} />
            </Suspense>
          )
        }
      />
    </>
  );
}

/** No computador: a área aberta com o nome; as outras só com o ícone (o nome no title), para caberem todas. */
function LinkArea({ item, ativo }: { item: Item; ativo: boolean }) {
  return (
    <Link
      href={item.href}
      aria-current={ativo ? "page" : undefined}
      title={ativo ? undefined : item.nome}
      className={`flex h-10 shrink-0 items-center gap-1.5 rounded-md text-sm font-semibold ${
        ativo ? "bg-papel px-3 text-verde" : "w-10 justify-center text-papel/75 hover:bg-verde-escuro hover:text-papel"
      }`}
    >
      <Icone nome={item.icone} className="h-[18px] w-[18px]" />
      <span className={ativo ? undefined : "sr-only"}>{item.nome}</span>
    </Link>
  );
}
