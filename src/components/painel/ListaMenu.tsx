"use client";

// A lista de áreas do painel, sempre com ícone e nome e separada por assunto.
// É a mesma no menu fixo do computador (MenuFixo) e na gaveta do ☰
// (MenuLateral): quem aprende num lugar acha no outro.

import Link from "next/link";
import Icone, { type NomeIcone } from "./Icone";

/** Na ordem em que aparecem. O primeiro não leva título. */
export const GRUPOS = ["", "Restaurante", "Equipe", "Financeiro"] as const;
export type Grupo = (typeof GRUPOS)[number];

export type ItemMenu = { chave: string; href: string; nome: string; icone: NomeIcone; grupo: Grupo };

type Props = {
  itens: ItemMenu[];
  atual: string;
  /** O número de avisos, que chega depois. */
  contador?: React.ReactNode;
  aoEscolher?: () => void;
};

export default function ListaMenu({ itens, atual, contador, aoEscolher }: Props) {
  return GRUPOS.map((g) => {
    const doGrupo = itens.filter((i) => i.grupo === g);
    if (!doGrupo.length) return null;
    return (
      <div key={g || "topo"} className="p-menu-grupo">
        {g ? <p className="p-menu-titulo">{g}</p> : null}
        <ul aria-label={g || undefined}>
          {doGrupo.map((i) => (
            <li key={i.chave}>
              <Link
                href={i.href}
                aria-current={i.chave === atual ? "page" : undefined}
                onClick={aoEscolher}
                className="p-menu-item"
              >
                <span className="relative shrink-0">
                  <Icone nome={i.icone} className="h-5 w-5" />
                  {i.chave === "avisos" ? contador : null}
                </span>
                {i.nome}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  });
}
