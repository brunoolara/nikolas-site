// Adiantamento: quem está na equipe da Caixinha pede, os gestores aprovam e
// marcam o Pix (ver lib/caixinha/adiantamento.ts).

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { sessaoAtual } from "@/lib/acessos/sessao";
import { ehGestor } from "@/lib/notificacoes/armazem";
import SemAcesso from "@/components/painel/SemAcesso";
import Moldura from "@/components/painel/Moldura";
import "@/components/painel/painel.css";

export const metadata: Metadata = {
  title: "Adiantamento",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function LayoutAdiantamentos({ children }: { children: React.ReactNode }) {
  const sessao = await sessaoAtual();
  if (!sessao) redirect("/");
  return (
    <div className="painel">
      {sessao.pessoa || ehGestor(sessao) ? (
        <>
          <Moldura atual="adiantamentos" />
          {children}
        </>
      ) : (
        <SemAcesso nome={sessao.nome} />
      )}
    </div>
  );
}
