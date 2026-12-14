// Quem entra no rateio da caixinha. Sócios não entram. Quem saiu da casa é
// desativado, não apagado, para os dias antigos continuarem com o nome.

import Cabecalho from "@/components/painel/Cabecalho";
import { exigir } from "@/lib/acessos/sessao";
import { lerAjustes, lerEquipe, lerEstado } from "@/lib/caixinha/armazem";
import { reais } from "@/lib/caixinha/tipos";
import { mostrarChave, ROTULO_PIX } from "@/lib/caixinha/pix";
import Equipe from "./Equipe";
import Abas from "../Abas";

export default async function PaginaEquipe() {
  const { sessao, liberado } = await exigir("caixinha");
  if (!liberado) return null;
  const [equipe, estado, ajustes] = await Promise.all([lerEquipe(), lerEstado(), lerAjustes()]);
  // a equipe, depois os freelancers, depois quem foi desativado
  const ordem = (p: (typeof equipe)[number]) => (p.ativo ? 0 : p.freelancer ? 1 : 2);
  const pessoas = equipe
    .sort((a, b) => ordem(a) - ordem(b) || a.nome.localeCompare(b.nome, "pt-BR"))
    .map((p) => ({
      id: p.id,
      nome: p.nome,
      ativo: p.ativo,
      freelancer: Boolean(p.freelancer),
      freelancerPadrao: Boolean(p.freelancerPadrao),
      parte: p.parte ?? 100,
      parteDomingo: p.parteDomingo ?? null,
      telefone: p.telefone ?? "",
      clienteTakeat: p.clienteTakeat ?? "",
      saldo: estado.saldos[p.id] ?? 0,
      pix: p.pix ? { rotulo: ROTULO_PIX[p.pix.tipo], mostrar: mostrarChave(p.pix) } : null,
    }));

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:py-10">
      <Cabecalho
        titulo="Equipe da caixinha"
        descricao="Todos os funcionários entram no rateio; sócios ficam de fora. A parte é o % com que a pessoa entra no turno ao ser marcada (dá para mudar no dia). Quem tem saldo negativo aparece com o valor que ainda deve. A chave Pix aparece no pagamento; quem tem login cadastra a sua no Perfil."
      />
      <Abas atual="equipe" master={sessao.master} />
      <Equipe
        pessoas={pessoas.map((p) => ({ ...p, saldoTexto: p.saldo < 0 ? reais(-p.saldo) : "" }))}
        valorDiaria={ajustes.diaria}
      />
    </div>
  );
}
