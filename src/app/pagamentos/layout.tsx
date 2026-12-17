// Meus pagamentos: o funcionário vê o próprio salário, 13º e holerites; os
// sócios publicam e veem os de toda a equipe (ver lib/rh).

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ehSocio, sessaoAtual } from "@/lib/acessos/sessao";
import SemAcesso from "@/components/painel/SemAcesso";
import Moldura from "@/components/painel/Moldura";
import "@/components/painel/painel.css";

export const metadata: Metadata = {
  title: "Meus pagamentos",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function LayoutPagamentos({ children }: { children: React.ReactNode }) {
  const sessao = await sessaoAtual();
  if (!sessao) redirect("/");
  return (
    <div className="painel">
      {sessao.pessoa || ehSocio(sessao) ? (
        <>
          <Moldura atual="pagamentos" />
          {children}
        </>
      ) : (
        <SemAcesso nome={sessao.nome} />
      )}
    </div>
  );
}
