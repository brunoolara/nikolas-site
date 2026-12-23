// A moldura de todas as telas do painel.
//
// No computador e no iPad deitado: a coluna verde da esquerda (MenuFixo) com
// todas as áreas que a pessoa pode abrir, por assunto, o nome (vai para o
// perfil) e Sair.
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
import type { NomeIcone } from "./Icone";
import type { Grupo, ItemMenu } from "./ListaMenu";
import MenuFixo from "./MenuFixo";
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
  /** No menu, onde cabe o nome inteiro ("Caixa" e "Caixinha" se confundem). */
  nomeNoMenu?: string;
  icone: NomeIcone;
  grupo: Grupo;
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
  { chave: "inicio", href: "/", nome: "Início", icone: "inicio", grupo: "" },
  { chave: "avisos", href: "/avisos", nome: "Avisos", icone: "sino", grupo: "" },
  { chave: "operacao", href: "/operacao", nome: "Ao vivo", icone: "operacao", grupo: "", area: "operacao" },
  { chave: "cardapio", href: "/alterar-cardapio", nome: "Cardápio", icone: "cardapio", grupo: "Restaurante", area: "cardapio" },
  { chave: "posts", href: "/posts", nome: "Posts", icone: "posts", grupo: "Restaurante", area: "posts" },
  { chave: "estoque", href: "/estoque", nome: "Estoque", icone: "estoque", grupo: "Restaurante", area: "estoque" },
  { chave: "caixinha", href: "/caixinha", nome: "Caixinha", icone: "caixinha", grupo: "Equipe", area: "caixinha" },
  {
    chave: "caixinha-turno",
    href: "/caixinha-turno",
    nome: "Turno",
    nomeNoMenu: "Caixinha do turno",
    icone: "turno",
    grupo: "Equipe",
    area: "caixinha-turno",
  },
  {
    chave: "minha-caixinha",
    href: "/minha-caixinha",
    nome: "Minha caixinha",
    icone: "carteira",
    grupo: "Equipe",
    area: "minha-caixinha",
  },
  { chave: "pagamentos", href: "/pagamentos", nome: "Meus pagamentos", icone: "holerite", grupo: "Equipe", pagamentos: true },
  { chave: "adiantamentos", href: "/adiantamentos", nome: "Adiantamento", icone: "adiantamento", grupo: "Equipe", equipe: true },
  { chave: "acessos", href: "/acessos", nome: "Acessos", icone: "acessos", grupo: "Equipe", master: true },
  { chave: "contas", href: "/contas", nome: "Contas", icone: "contas", grupo: "Financeiro", area: "contas" },
  {
    chave: "caixa",
    href: "/caixa",
    nome: "Caixa",
    nomeNoMenu: "Fechamento de caixa",
    icone: "caixa",
    grupo: "Financeiro",
    gestor: true,
  },
  { chave: "faturamento", href: "/faturamento", nome: "Faturamento", icone: "faturamento", grupo: "Financeiro", gestor: true },
  { chave: "cmv", href: "/cmv", nome: "CMV", icone: "cmv", grupo: "Financeiro", master: true },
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
  const segundo = itens.find((i) => i.chave === "operacao") ?? itens.find((i) => i.chave !== "inicio" && i.chave !== "avisos") ?? itens[0];
  const menu: ItemMenu[] = itens.map(({ chave, href, nome, nomeNoMenu, icone, grupo }) => ({
    chave,
    href,
    nome: nomeNoMenu ?? nome,
    icone,
    grupo,
  }));
  // em Avisos o número some: abrir a tela já conta como visto
  const contador =
    atual === "avisos" ? null : (
      <Suspense fallback={null}>
        <Contador sessao={sessao} />
      </Suspense>
    );

  return (
    <>
      <Abertura />
      <MenuFixo itens={menu} nome={sessao.nome} atual={atual} contador={contador} />
      {/* verde da marca; no Início ele continua na faixa da saudação, sem a linha de baixo */}
      <header
        className={`p-topo sticky top-0 z-30 bg-verde text-papel lg:hidden print:hidden ${atual === "inicio" ? "" : "border-b border-verde-escuro"}`}
      >
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-4">
          <MenuLateral itens={menu} atual={atual} nome={sessao.nome} />
          <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-md" aria-label="Início do painel">
            <Logo className="h-8 w-8" variante="claro" />
            <span className="block leading-tight">
              <span className="marca block font-display text-lg">Nikola&apos;s</span>
              <span className="block text-[11px] uppercase tracking-[0.14em] text-papel/70">Painel</span>
            </span>
          </Link>
        </div>
      </header>

      <Suspense fallback={null}>
        <Pendencias sessao={sessao} atual={atual} />
      </Suspense>

      <BarraInferior
        atual={atual}
        segundo={{ chave: segundo.chave, href: segundo.href, nome: segundo.nome, icone: segundo.icone }}
        atalhos={atalhosDe(sessao)}
        contador={contador}
      />
    </>
  );
}
