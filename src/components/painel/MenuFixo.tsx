"use client";

// O menu do computador e do iPad deitado (a partir de 1024 px): uma coluna
// verde fixa à esquerda com todas as áreas, ícone e nome, por assunto (pedido
// do Bruno em 23/12/2026: na barra de cima só cabiam os ícones, sem legenda).
// Em telas menores ele some e valem o ☰ (MenuLateral) e o rodapé.

import Link from "next/link";
import { useEffect, useRef } from "react";
import Logo from "@/components/Logo";
import ListaMenu, { type ItemMenu } from "./ListaMenu";
import { acaoSair } from "@/lib/acessos/acoes";

type Pessoa = { itens: ItemMenu[]; nome: string };

/**
 * O último menu mostrado. Ao trocar de área a moldura é refeita; com isto a
 * tela de espera (Carregando.tsx) desenha o mesmo menu, sem ele piscar.
 */
let ultimo: Pessoa | null = null;
export const ultimoMenu = () => ultimo;

export default function MenuFixo({
  itens,
  nome,
  atual,
  contador,
}: Pessoa & { atual: string; contador?: React.ReactNode }) {
  const lista = useRef<HTMLElement>(null);

  useEffect(() => {
    if (itens.length) ultimo = { itens, nome };
  }, [itens, nome]);

  // tela baixa: se a área aberta ficou fora da vista, rola só o menu até ela
  useEffect(() => {
    const nav = lista.current;
    const item = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !item) return;
    const n = nav.getBoundingClientRect();
    const i = item.getBoundingClientRect();
    if (i.top < n.top || i.bottom > n.bottom) nav.scrollTop += i.top - n.top - n.height / 2;
  }, [atual]);

  return (
    <aside className="p-menu print:hidden">
      <Link href="/" className="flex shrink-0 items-center gap-2.5 px-5 pb-3 pt-5" aria-label="Início do painel">
        <Logo className="h-9 w-9" variante="claro" />
        <span className="block leading-tight">
          <span className="marca block font-display text-xl">Nikola&apos;s</span>
          <span className="block text-[11px] uppercase tracking-[0.14em] text-papel/70">Painel</span>
        </span>
      </Link>

      <nav ref={lista} className="min-h-0 flex-1 overflow-y-auto px-3 pb-3" aria-label="Áreas do painel">
        <ListaMenu itens={itens} atual={atual} contador={contador} />
      </nav>

      {nome ? (
        <div className="flex shrink-0 items-center gap-1 border-t border-papel/15 px-3 py-2">
          <Link href="/perfil" aria-current={atual === "perfil" ? "page" : undefined} className="p-menu-item min-w-0 flex-1">
            <span className="min-w-0 leading-tight">
              <span className="block truncate">{nome}</span>
              <span className="block text-xs font-normal opacity-75">Meu perfil</span>
            </span>
          </Link>
          <button type="button" onClick={() => acaoSair()} className="p-menu-item shrink-0">
            Sair
          </button>
        </div>
      ) : null}
    </aside>
  );
}
