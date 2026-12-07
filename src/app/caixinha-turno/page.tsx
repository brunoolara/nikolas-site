// Caixinha do turno: a tela que fica logada no PC do restaurante quando o
// Bruno não está (pedido de 12/11/2026). Mostra só o turno de agora (vira às
// 17h59 e às 01h59, ou assim que o turno é fechado: lib/caixinha/turno-pc.ts):
// quem trabalhou, a taxa da Takeat menos os 5%
// da casa e quanto cada um recebe. Quem está no PC marca a presença (cada um
// entra com o % padrão dele) e fecha o caixinha do turno sem pagar: o gestor
// paga depois (Bruno, 07/12/2026). Taxa digitada, % diferente, consumo,
// outros dias e reabrir ficam só na Caixinha do Bruno.
// "Freelancer neste turno" (07/12/2026) liga a diária de quem está marcado,
// mas o valor da diária nunca chega a esta tela: vai só sim ou não.

import Cabecalho from "@/components/painel/Cabecalho";
import AutoAtualizar from "@/app/operacao/AutoAtualizar";
import { exigir } from "@/lib/acessos/sessao";
import { responsaveis } from "@/lib/caixinha/responsaveis";
import { rotuloData } from "@/lib/posts/tipos";
import { lerEquipe, lerEstado, lerPagamento } from "@/lib/caixinha/armazem";
import { corteDoTurno, taxaDoDia, type TaxaTakeat } from "@/lib/caixinha/takeat";
import { turnoDoPc } from "@/lib/caixinha/turno-pc";
import { calcularDia, idsDelivery, paraAEquipe, pctPadrao, reais, repartir, ROTULO_TURNO } from "@/lib/caixinha/tipos";
import Tela, { type PessoaTela } from "./Tela";

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

export default async function CaixinhaDoTurno() {
  // o layout já barra, mas o Next pode pedir só a página sem rodar o layout
  const { sessao, liberado } = await exigir("caixinha-turno");
  if (!liberado) return null;

  // tudo de uma vez: cada leitura em fila é mais uma espera no toque do PC
  const lendoEquipe = lerEquipe();
  const [{ data, turno, dia }, equipe, estado, nomes] = await Promise.all([
    turnoDoPc(),
    lendoEquipe,
    lerEstado(),
    responsaveis(sessao.usuario, lendoEquipe),
  ]);
  const tp = dia.turnoPago;
  const pagoNoTurno = tp?.turno === turno ? tp : null;
  const pagamentoId = pagoNoTurno?.pagamento ?? dia.fechamento?.pagamento ?? null;
  const pago = pagoNoTurno ?? dia.fechamento ?? null;
  const presencas = dia.turnos[turno].presencas;
  const encerrado = pago ? null : (dia.turnos[turno].encerrado ?? null);

  // a taxa: congelada se já foi pago; senão a digitada pelo Bruno ou a da Takeat
  let taxa: number | null;
  let origem = "";
  let tk: TaxaTakeat | null = null;
  if (pagoNoTurno) taxa = pagoNoTurno.taxa;
  else if (dia.fechamento) taxa = dia.fechamento.taxa[turno];
  else if (dia.turnos[turno].taxaManual !== null) {
    taxa = dia.turnos[turno].taxaManual;
    origem = "Lançada pelo Bruno.";
  } else {
    tk = await taxaDoDia(data);
    taxa = tk.ok ? tk.taxa[turno] : null;
    origem = tk.ok
      ? `Da Takeat: ${tk.comandas[turno]} ${tk.comandas[turno] === 1 ? "comanda paga" : "comandas pagas"} até agora.`
      : `Sem a taxa da Takeat agora (${tk.motivo}).`;
  }

  // quanto da taxa entra na parte do delivery (só no turno aberto)
  const corte = pago ? null : corteDoTurno(data, dia.turnos[turno], turno, tk);
  // lançado pelo gestor na Caixinha; aqui só aparece na conta
  const adicional = dia.turnos[turno].adicional;
  if (adicional) origem = `${origem} Inclui ${reais(adicional.valor)} de adicional.`.trim();

  // quanto cada um recebe: do pagamento feito, ou a conta do turno aberto
  const pagamento = pagamentoId ? await lerPagamento(pagamentoId) : null;
  const recebe = new Map<string, { valor: number; descontou: boolean }>();
  if (pago) {
    // dia fechado inteiro com o jantar junto: a parte do turno vem do fechamento
    const congeladas = pagoNoTurno ? pagoNoTurno.partes : dia.fechamento!.partes;
    for (const p of congeladas) recebe.set(p.pessoa, { valor: p[turno], descontou: false });
    if (pagamento?.turno === turno)
      for (const l of pagamento.linhas) recebe.set(l.pessoa, { valor: l.pagar, descontou: l.pagar < l[turno] });
  } else if (taxa !== null) {
    for (const l of calcularDia(dia, { almoco: 0, jantar: 0, [turno]: taxa }, equipe, estado.saldos, [turno], {
      [turno]: corte,
    }))
      recebe.set(l.pessoa, { valor: l.pagar, descontou: l.pagar < l[turno] });
  }
  // pago: as partes que foram pagas; aberto: a conta de agora
  const partes = pago
    ? new Map((pagoNoTurno?.partes ?? dia.fechamento!.partes).map((p) => [p.pessoa, p[turno]]))
    : repartir(taxa ?? 0, presencas, corte, idsDelivery(equipe), adicional);

  const pessoas: PessoaTela[] = equipe
    .filter((p) => p.ativo || presencas.some((x) => x.id === p.id))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    .map((p) => {
      const presenca = presencas.find((x) => x.id === p.id);
      const pct = presenca?.pct ?? null;
      return {
        id: p.id,
        nome: p.nome,
        presente: pct !== null,
        pct: pct ?? pctPadrao(p, data),
        parte: partes.get(p.id) ?? 0,
        recebe: recebe.get(p.id)?.valor ?? partes.get(p.id) ?? 0,
        descontou: recebe.get(p.id)?.descontou ?? false,
        freelancer: Boolean(p.freelancer),
        freelancerPadrao: Boolean(p.freelancerPadrao),
        freelancerNoTurno: Boolean(presenca?.diaria),
        diariaPaga: Boolean(presenca?.diariaPaga),
      };
    });

  const titulo = `${ROTULO_TURNO[turno]} · ${rotuloData(data)}`;
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:py-10">
      <Cabecalho
        titulo="Caixinha do turno"
        descricao="Marque quem trabalhou neste turno. No fim, escolha o seu nome e toque em “Fechar caixinha”."
        acoes={<AutoAtualizar lidoEm={new Date().toISOString()} />}
      />
      <Tela
        data={data}
        turno={turno}
        titulo={titulo}
        taxa={taxa}
        equipeRecebe={taxa === null ? null : paraAEquipe(taxa, adicional)}
        origem={origem}
        pessoas={pessoas}
        pago={pago ? { em: hora(pago.em), por: pago.por } : null}
        encerrado={encerrado ? { em: hora(encerrado.em), por: encerrado.por } : null}
        responsaveis={pago || encerrado ? [] : nomes}
      />
    </div>
  );
}
