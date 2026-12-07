// Contas lançadas no painel (desde 30/11/2026) e como elas se juntam às da
// Takeat na lista "A pagar". Sem servidor: a tela do celular usa este arquivo.
//
// A Takeat não deixa criar lançamento pela API, então o que não tem nota nasce
// aqui: boleto, Pix, cheque e dinheiro, com a categoria do plano da Takeat.
// Uma vez por semana o que já foi pago sobe à mão para a Takeat (o id de lá
// fica em `takeatId` e a conta trava). Nota fiscal nunca é digitada aqui: o
// boleto que chega antes dela fica "com nota" e se liga à nota quando ela
// entra na Takeat pelo Manifesto.

import type { Conta } from "./takeat";

export type Forma = "boleto" | "pix" | "cheque" | "dinheiro";
export const FORMAS: Forma[] = ["boleto", "pix", "cheque", "dinheiro"];
export const ROTULO_FORMA: Record<Forma, string> = { boleto: "Boleto", pix: "Pix", cheque: "Cheque", dinheiro: "Dinheiro" };

export type Pagamento = {
  /** Dia em que pagou (cheque: o dia em que foi entregue). */
  dia: string;
  forma: Forma;
  /** Conta do banco na Takeat; dinheiro não tem. */
  contaId: number | null;
  cheque?: { numero: string; bomPara: string };
  /** Dinheiro: do caixa do restaurante (sangria, já entra na Takeat como Caixa Diário) ou de outro lugar. */
  origem?: "sangria" | "outro";
  usuario: string;
  nome: string;
};

export type ContaPainel = {
  id: string;
  criada: string;
  usuario: string;
  nome: string;
  fornecedor: string;
  descricao: string;
  /** Centro de custo da Takeat e o nome dele ("Insumos: Carnes"). */
  centroId: number;
  categoria: string;
  valor: number;
  forma: Forma;
  /** Código do boleto, Pix copia e cola ou chave Pix. */
  codigo: string;
  /** Boleto: o vencimento. Pix e dinheiro: o dia combinado. Cheque: o dia de entregar ao fornecedor. null = a programar. */
  data: string | null;
  /** Cheque: o dia em que compensa (bom para). Contas lançadas antes de 04/12/2026 não têm. */
  compensa?: string | null;
  /** Compra com nota: espera a nota entrar na Takeat e se liga a ela. */
  comNota: boolean;
  /** A nota da Takeat a que esta conta foi ligada. */
  notaTakeat: number | null;
  /** Notas que alguém disse que não são desta conta. */
  naoE: number[];
  pagamento: Pagamento | null;
  /** Lançamento criado na Takeat na sessão da semana: daí em diante, travada. */
  takeatId: number | null;
};

export type Painel = {
  contas: ContaPainel[];
  /** Código colado aqui para uma conta da Takeat que veio sem (id da Takeat → código). */
  codigos: Record<string, string>;
  /** Chave Pix guardada por fornecedor (chaveFornecedor(nome) → chave). */
  chaves: Record<string, string>;
  /**
   * Contas da Takeat excluídas do painel (id da Takeat → quem e quando): compra
   * particular que entrou como nota do Nikola's, já paga por fora (pedido do
   * Bruno em 07/12/2026). Não aparecem no A pagar nem no Por mês; na Takeat
   * continuam até alguém apagar a nota lá.
   */
  fora: Record<string, Fora>;
};

export type Fora = { titulo: string; valor: number; vencimento: string; quando: string; usuario: string; nome: string };

/** As contas da Takeat sem as excluídas do painel. */
export const semFora = <T extends { id: number }>(takeat: T[], painel: Painel) =>
  takeat.filter((c) => !painel.fora[String(c.id)]);

export const chaveFornecedor = (nome: string) => nome.trim().toLowerCase().replace(/\s+/g, " ");

/** Uma linha da lista "A pagar", venha da Takeat ou do painel. */
export type Item = {
  chave: string;
  /** Conta da Takeat: o "Paguei" dá a baixa lá. */
  takeatId: number | null;
  /** Conta lançada no painel: o "Paguei" grava aqui. */
  painelId: string | null;
  titulo: string;
  descricao: string;
  valor: number;
  /** Vencimento, dia combinado ou, no cheque, dia de entregar; null = a programar. */
  data: string | null;
  /** Cheque lançado aqui: o dia em que compensa. */
  compensa: string | null;
  /** Nome da forma ("Boleto", "PIX"...). */
  forma: string | null;
  /** Forma da conta do painel. */
  formaPainel: Forma | null;
  formaId: number | null;
  contaId: number | null;
  codigo: string;
  /** O código foi colado no painel (na Takeat a conta está sem). */
  codigoAqui: boolean;
  nota: string | null;
  /** Lançada aqui com nota: a nota ainda não chegou na Takeat. */
  aguardandoNota: boolean;
  categorias: string[];
  /** Quem lançou no painel (nome e login). */
  lancadaPor: string | null;
  lancadaPorUsuario: string | null;
  /** Nota da Takeat ligada a uma conta já paga aqui: falta só a baixa lá (dia do pagamento). */
  pagaAqui: string | null;
};

/** Uma nota que chegou na Takeat com o mesmo valor de um boleto lançado aqui "com nota". */
export type Sugestao = {
  painelId: string;
  takeatId: number;
  fornecedor: string;
  valor: number;
  data: string | null;
  tituloNota: string;
  nota: string;
  vencimentoNota: string;
};

const mesmoValor = (a: number, b: number) => Math.abs(a - b) < 0.005;

const distancia = (a: string | null, b: string) => (a ? Math.abs(Date.parse(a) - Date.parse(b)) : Infinity);

/** Contas do painel que ainda aparecem na lista: não pagas e não ligadas a uma nota. */
export const emAberto = (c: ContaPainel) => !c.pagamento && c.notaTakeat === null && c.takeatId === null;

/**
 * Junta as contas em aberto da Takeat com as do painel. Nota ligada a uma
 * conta do painel aparece uma vez só, como a da Takeat, com o código daqui.
 */
export function montarItens(todas: Conta[], painel: Painel): Item[] {
  const takeat = semFora(todas, painel);
  const ligadas = new Map(painel.contas.filter((c) => c.notaTakeat !== null).map((c) => [c.notaTakeat!, c]));
  const daTakeat = takeat.map((c): Item => {
    const ligada = ligadas.get(c.id);
    const colado = painel.codigos[String(c.id)] || ligada?.codigo || "";
    return {
      chave: `t${c.id}`,
      takeatId: c.id,
      painelId: null,
      titulo: c.titulo,
      descricao: c.descricao,
      valor: c.valor,
      data: c.vencimento,
      compensa: null,
      forma: c.forma,
      formaPainel: null,
      formaId: c.formaId,
      contaId: c.contaId,
      codigo: c.codigo || colado,
      codigoAqui: !c.codigo && Boolean(colado),
      nota: c.nota,
      aguardandoNota: false,
      categorias: c.categorias.map((x) => x.nome),
      lancadaPor: null,
      lancadaPorUsuario: null,
      pagaAqui: ligada?.pagamento?.dia ?? null,
    };
  });
  const daqui = painel.contas.filter(emAberto).map(
    (c): Item => ({
      chave: `p${c.id}`,
      takeatId: null,
      painelId: c.id,
      titulo: c.fornecedor,
      descricao: c.descricao,
      valor: c.valor,
      data: c.data,
      compensa: c.compensa ?? null,
      forma: ROTULO_FORMA[c.forma],
      formaPainel: c.forma,
      formaId: null,
      contaId: null,
      codigo: c.codigo,
      codigoAqui: false,
      nota: null,
      aguardandoNota: c.comNota,
      categorias: [c.categoria],
      lancadaPor: c.nome,
      lancadaPorUsuario: c.usuario,
      pagaAqui: null,
    }),
  );
  return [...daTakeat, ...daqui].sort(
    (a, b) => (a.data ?? "9999").localeCompare(b.data ?? "9999") || b.valor - a.valor,
  );
}

/** Para cada conta "com nota" ainda solta, a nota da Takeat de mesmo valor e vencimento mais perto. */
export function sugerirNotas(todas: Conta[], painel: Painel): Sugestao[] {
  const takeat = semFora(todas, painel);
  const jaLigadas = new Set(painel.contas.map((c) => c.notaTakeat).filter((id) => id !== null));
  const usadas = new Set<number>();
  const sugestoes: Sugestao[] = [];
  for (const p of painel.contas) {
    if (!p.comNota || p.notaTakeat !== null || p.takeatId !== null) continue;
    const nota = takeat
      .filter((t) => t.nota && mesmoValor(t.valor, p.valor) && !p.naoE.includes(t.id))
      .filter((t) => !jaLigadas.has(t.id) && !usadas.has(t.id))
      .sort((a, b) => distancia(p.data, a.vencimento) - distancia(p.data, b.vencimento))[0];
    if (!nota) continue;
    usadas.add(nota.id);
    sugestoes.push({
      painelId: p.id,
      takeatId: nota.id,
      fornecedor: p.fornecedor,
      valor: p.valor,
      data: p.data,
      tituloNota: nota.titulo,
      nota: nota.nota!,
      vencimentoNota: nota.vencimento,
    });
  }
  return sugestoes;
}

/** Pagas pelo painel que ainda não estão na Takeat: sobem na sessão da semana (com nota, quem sobe é a nota). */
export function paraSubir(painel: Painel): ContaPainel[] {
  return painel.contas.filter(
    (c) =>
      c.pagamento &&
      !c.comNota &&
      c.takeatId === null &&
      c.notaTakeat === null &&
      !(c.pagamento.forma === "dinheiro" && c.pagamento.origem === "sangria"),
  );
}
