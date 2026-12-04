// Nova conta: o que não tem nota fiscal (ou o boleto que chegou antes da
// nota) é lançado aqui, com a categoria do plano da Takeat. Com ?editar=id,
// o mesmo formulário corrige uma conta já lançada, enquanto ela está em aberto.

import Cabecalho from "@/components/painel/Cabecalho";
import { exigir } from "@/lib/acessos/sessao";
import { hoje } from "@/lib/posts/tipos";
import { lerAbertas, lerCentros } from "@/lib/contas/takeat";
import { lerPainel } from "@/lib/contas/painel";
import { emAberto } from "@/lib/contas/tipos";
import { mensagemDe } from "@/lib/takeat/cliente";
import NovaConta from "./NovaConta";

export const maxDuration = 60;

export default async function PaginaNovaConta({ searchParams }: PageProps<"/contas/nova">) {
  if (!(await exigir("contas")).liberado) return null;
  const { editar } = await searchParams;
  let dados: [Awaited<ReturnType<typeof lerCentros>>, Awaited<ReturnType<typeof lerAbertas>>, Awaited<ReturnType<typeof lerPainel>>];
  try {
    dados = await Promise.all([lerCentros(), lerAbertas(), lerPainel()]);
  } catch (erro) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8">
        <p role="alert" className="p-aviso p-aviso-erro">
          {mensagemDe(erro)}
        </p>
      </div>
    );
  }
  const [centros, { contas }, painel] = dados;
  const fornecedores = [...new Set([...painel.contas.map((c) => c.fornecedor), ...contas.map((c) => c.titulo)])].sort(
    (a, b) => a.localeCompare(b, "pt-BR"),
  );
  const conta = typeof editar === "string" ? painel.contas.find((c) => c.id === editar) : undefined;

  return (
    <div className="mx-auto max-w-xl px-4 pb-32 pt-8 sm:pt-10">
      <Cabecalho titulo={editar ? "Editar conta" : "Nova conta"} voltar={{ href: "/contas", rotulo: "Contas a pagar" }} />
      {editar && (!conta || !emAberto(conta)) ? (
        <p role="alert" className="p-aviso p-aviso-erro mt-6">
          {conta ? "Esta conta já foi paga ou ligada a uma nota e não se edita mais." : "Esta conta não existe mais."}
        </p>
      ) : (
        <NovaConta centros={centros} fornecedores={fornecedores} chaves={painel.chaves} hoje={hoje()} conta={conta} />
      )}
    </div>
  );
}
