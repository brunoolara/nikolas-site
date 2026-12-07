"use server";

// "Paguei" e "Desfazer": a única coisa que o painel grava na Takeat é a baixa
// da conta. As contas lançadas no painel (sem nota, ou boleto esperando a
// nota) ficam na loja do painel. Quem fez cada coisa fica no registro.

import { revalidatePath } from "next/cache";
import { sessaoAtual } from "@/lib/acessos/sessao";
import type { Resultado } from "@/lib/acessos/acoes";
import { DATA, hoje, somarDias } from "@/lib/posts/tipos";
import { reais } from "@/lib/caixinha/tipos";
import { darBaixa, lerAbertas, lerCentros } from "@/lib/contas/takeat";
import { alterarPainel, novoId } from "@/lib/contas/painel";
import {
  chaveFornecedor,
  emAberto,
  FORMAS,
  type ContaPainel,
  type Forma,
  type Pagamento,
  type Painel,
} from "@/lib/contas/tipos";
import { lerCodigo } from "@/lib/contas/codigo";
import { ErroTakeat, mensagemDe } from "@/lib/takeat/cliente";
import { registrar } from "@/lib/registro";
import { ehGestor } from "@/lib/notificacoes/armazem";

async function quem() {
  const s = await sessaoAtual();
  return s?.areas.includes("contas") ? s : null;
}

// Funcionário lança, cola código e liga nota; marcar como pago (e desfazer) é dos gestores.
const SO_GESTOR: Resultado = { ok: false, mensagem: "Só os gestores marcam como pago." };

// Em teste local (respostas da Takeat de arquivo), nada vai para o registro de verdade.
const emTeste = () => process.env.NODE_ENV === "development" && Boolean(process.env.TAKEAT_FIXTURE_DIR);

const rotuloDe = (titulo: string, valor: number) =>
  `${titulo.slice(0, 80)}${Number.isFinite(valor) ? ` (${reais(valor)})` : ""}`;

function falha(erro: unknown): Resultado {
  if (erro instanceof ErroTakeat && erro.status === 403)
    return {
      ok: false,
      mensagem:
        "A chave da Takeat do painel não tem permissão para dar baixa. Por enquanto, marque como pago no Gestor da Takeat.",
    };
  console.error("contas: falha na baixa", erro);
  return { ok: false, mensagem: mensagemDe(erro) };
}

export async function acaoPaguei(
  id: number,
  dados: { dia: string; contaId: number; formaId: number | null; titulo: string; valor: number },
): Promise<Resultado> {
  const s = await quem();
  if (!s) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  if (!ehGestor(s)) return SO_GESTOR;
  const dia = hoje();
  if (!Number.isInteger(id) || !Number.isInteger(dados.contaId)) return { ok: false, mensagem: "Conta inválida." };
  if (dados.formaId !== null && !Number.isInteger(dados.formaId)) return { ok: false, mensagem: "Forma inválida." };
  if (!DATA.test(dados.dia) || dados.dia > dia || dados.dia < somarDias(dia, -60))
    return { ok: false, mensagem: "Escolha o dia do pagamento (até hoje)." };
  try {
    await darBaixa(id, { pago: true, dia: dados.dia, contaId: dados.contaId, formaId: dados.formaId });
  } catch (erro) {
    return falha(erro);
  }
  if (!emTeste())
    await registrar({
      tipo: "conta",
      usuario: s.usuario,
      nome: s.nome,
      onde: `marcou como paga: ${rotuloDe(dados.titulo, dados.valor)}`,
    });
  revalidatePath("/contas");
  return { ok: true, mensagem: "" };
}

// ── Contas lançadas no painel ─────────────────────────────────────────────

export type NovaConta = {
  comNota: boolean;
  forma: Forma;
  codigo: string;
  fornecedor: string;
  guardarChave: boolean;
  centroId: number;
  valor: number;
  /** Boleto: vencimento. Cheque: dia de entregar ao fornecedor. Pix e dinheiro: dia combinado ou null (a programar). */
  data: string | null;
  /** Cheque: dia em que compensa. */
  compensa?: string | null;
  descricao: string;
};

const digitosDe = (codigo: string) => {
  const c = lerCodigo(codigo, hoje());
  return c.tipo === "boleto" || c.tipo === "consumo" ? c.copiar : null;
};

/** O que a conta (nova ou editada) grava no painel, já conferido. */
type Conferida = {
  campos: Pick<
    ContaPainel,
    "fornecedor" | "descricao" | "centroId" | "categoria" | "valor" | "forma" | "codigo" | "data" | "comNota"
  >;
  compensa: string | null;
  digitos: string | null;
  guardarChave: boolean;
};

/** Confere o formulário da Nova conta (ou da edição): devolve a mensagem de erro ou os campos. */
async function conferir(d: NovaConta): Promise<Conferida | string> {
  const dia = hoje();
  const fornecedor = String(d.fornecedor ?? "").trim().replace(/\s+/g, " ");
  const descricao = String(d.descricao ?? "").trim();
  const forma = d.forma;
  const codigo = forma === "boleto" || forma === "pix" ? String(d.codigo ?? "").trim() : "";
  const valor = Math.round(Number(d.valor) * 100) / 100;
  if (!FORMAS.includes(forma)) return "Escolha a forma de pagamento.";
  if (!fornecedor || fornecedor.length > 80) return "Escreva o fornecedor (até 80 letras).";
  if (!Number.isFinite(valor) || valor <= 0 || valor >= 1_000_000) return "Confira o valor.";
  if (codigo.length > 600 || descricao.length > 200) return "Texto comprido demais.";
  if (forma === "boleto" && !codigo) return "Cole o código do boleto.";
  // boleto tem vencimento e cheque tem entrega e compensação; Pix e dinheiro podem ficar a programar
  const data = d.data === null && forma !== "boleto" && forma !== "cheque" ? null : String(d.data ?? "");
  if (data !== null && (!DATA.test(data) || data < somarDias(dia, -60) || data > somarDias(dia, 366)))
    return forma === "boleto"
      ? "Escolha o vencimento."
      : forma === "cheque"
        ? "Escolha a data de entrega do cheque ao fornecedor."
        : "Escolha o dia combinado.";
  const compensa = forma === "cheque" ? String(d.compensa ?? "") : null;
  if (compensa !== null && (!DATA.test(compensa) || compensa < data! || compensa > somarDias(data!, 180)))
    return "Escolha a data de compensação do cheque (do dia da entrega em diante).";

  let centros: Awaited<ReturnType<typeof lerCentros>>;
  let takeat: Awaited<ReturnType<typeof lerAbertas>>["contas"];
  try {
    [centros, { contas: takeat }] = await Promise.all([lerCentros(), lerAbertas()]);
  } catch (erro) {
    return mensagemDe(erro);
  }
  const centro = centros.find((c) => c.id === d.centroId);
  if (!centro) return "Escolha a categoria.";

  // o mesmo boleto lançado duas vezes vira dois pagamentos
  const digitos = digitosDe(codigo);
  const naTakeat = digitos ? takeat.find((t) => digitosDe(t.codigo) === digitos) : undefined;
  if (naTakeat) return `Este boleto já está lançado na Takeat: ${rotuloDe(naTakeat.titulo, naTakeat.valor)}.`;

  return {
    campos: {
      fornecedor,
      descricao,
      centroId: centro.id,
      categoria: centro.nome,
      valor,
      forma,
      codigo,
      data,
      comNota: Boolean(d.comNota),
    },
    compensa,
    digitos,
    guardarChave: forma === "pix" && Boolean(d.guardarChave) && lerCodigo(codigo, dia).tipo === "chave",
  };
}

/** O mesmo boleto já lançado aqui (fora a própria conta, na edição). */
function repetidaNoPainel(p: Painel, c: Conferida, fora?: string) {
  const repetida = c.digitos ? p.contas.find((x) => x.id !== fora && digitosDe(x.codigo) === c.digitos) : undefined;
  return repetida ? `Este boleto já foi lançado aqui: ${rotuloDe(repetida.fornecedor, repetida.valor)}.` : null;
}

export async function acaoNovaConta(d: NovaConta): Promise<Resultado> {
  const s = await quem();
  if (!s) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  const c = await conferir(d);
  if (typeof c === "string") return { ok: false, mensagem: c };
  const { campos, compensa } = c;

  const erro = await alterarPainel((p) => {
    const repetida = repetidaNoPainel(p, c);
    if (repetida) return repetida;
    p.contas.push({
      id: novoId(),
      criada: new Date().toISOString(),
      usuario: s.usuario,
      nome: s.nome,
      ...campos,
      ...(compensa ? { compensa } : {}),
      notaTakeat: null,
      naoE: [],
      pagamento: null,
      takeatId: null,
    });
    if (c.guardarChave) p.chaves[chaveFornecedor(campos.fornecedor)] = campos.codigo;
  });
  if (erro) return { ok: false, mensagem: erro };
  if (!emTeste())
    await registrar({
      tipo: "conta",
      usuario: s.usuario,
      nome: s.nome,
      onde: `lançou: ${rotuloDe(campos.fornecedor, campos.valor)}`,
    });
  revalidatePath("/contas");
  return { ok: true, mensagem: "" };
}

/**
 * Corrigir uma conta lançada no painel enquanto ela está em aberto. Gestor e
 * funcionário com a área contas (pedido do Bruno em 04/12/2026); o registro
 * guarda quem mudou o quê, e o valor de antes.
 */
export async function acaoEditarConta(id: string, d: NovaConta): Promise<Resultado> {
  const s = await quem();
  if (!s) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  const c = await conferir(d);
  if (typeof c === "string") return { ok: false, mensagem: c };
  const { campos, compensa } = c;

  let onde = "";
  const erro = await alterarPainel((p) => {
    const conta = p.contas.find((x) => x.id === id);
    if (!conta) return "Esta conta não existe mais. Recarregue a tela.";
    if (!emAberto(conta)) return "Conta paga ou ligada a uma nota não se edita.";
    const repetida = repetidaNoPainel(p, c, id);
    if (repetida) return repetida;
    const mudou = [
      conta.valor !== campos.valor ? `valor era ${reais(conta.valor)}` : "",
      conta.fornecedor !== campos.fornecedor ? `fornecedor era ${conta.fornecedor}` : "",
      conta.forma !== campos.forma ? "forma" : "",
      conta.data !== campos.data || (conta.compensa ?? null) !== compensa ? "data" : "",
      conta.centroId !== campos.centroId ? "categoria" : "",
      conta.codigo !== campos.codigo ? "código" : "",
      conta.comNota !== campos.comNota ? "nota" : "",
      conta.descricao !== campos.descricao ? "descrição" : "",
    ].filter(Boolean);
    Object.assign(conta, campos);
    if (compensa) conta.compensa = compensa;
    else delete conta.compensa;
    if (c.guardarChave) p.chaves[chaveFornecedor(campos.fornecedor)] = campos.codigo;
    onde = `editou: ${rotuloDe(campos.fornecedor, campos.valor)}${mudou.length ? ` · ${mudou.join(", ")}` : ""}`;
  });
  if (erro) return { ok: false, mensagem: erro };
  if (!emTeste()) await registrar({ tipo: "conta", usuario: s.usuario, nome: s.nome, onde });
  revalidatePath("/contas");
  return { ok: true, mensagem: "" };
}

export type PagamentoPainel = {
  forma: Forma;
  dia: string;
  contaId: number | null;
  chequeNumero?: string;
  bomPara?: string;
  origem?: "sangria" | "outro";
};

export async function acaoPagueiPainel(id: string, d: PagamentoPainel): Promise<Resultado> {
  const s = await quem();
  if (!s) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  if (!ehGestor(s)) return SO_GESTOR;
  const dia = hoje();
  if (!FORMAS.includes(d.forma)) return { ok: false, mensagem: "Escolha a forma." };
  if (!DATA.test(d.dia) || d.dia > dia || d.dia < somarDias(dia, -60))
    return { ok: false, mensagem: "Escolha o dia do pagamento (até hoje)." };
  const pagamento: Pagamento = { dia: d.dia, forma: d.forma, contaId: null, usuario: s.usuario, nome: s.nome };
  if (d.forma !== "dinheiro") {
    if (!Number.isInteger(d.contaId)) return { ok: false, mensagem: "Escolha a conta de onde saiu." };
    pagamento.contaId = d.contaId;
  }
  if (d.forma === "cheque") {
    const numero = String(d.chequeNumero ?? "").trim();
    const bomPara = String(d.bomPara ?? "");
    if (!/^\d{1,12}$/.test(numero)) return { ok: false, mensagem: "Escreva o número do cheque." };
    if (!DATA.test(bomPara) || bomPara < d.dia || bomPara > somarDias(d.dia, 180))
      return { ok: false, mensagem: "Escolha o bom para (do dia da entrega em diante)." };
    pagamento.cheque = { numero, bomPara };
  }
  if (d.forma === "dinheiro") {
    if (d.origem !== "sangria" && d.origem !== "outro") return { ok: false, mensagem: "Diga de onde saiu o dinheiro." };
    pagamento.origem = d.origem;
  }
  let rotulo = "";
  const erro = await alterarPainel((p) => {
    const c = p.contas.find((x) => x.id === id);
    if (!c) return "Esta conta não existe mais. Recarregue a tela.";
    if (c.pagamento) return "Esta conta já foi marcada como paga.";
    c.pagamento = pagamento;
    rotulo = rotuloDe(c.fornecedor, c.valor);
  });
  if (erro) return { ok: false, mensagem: erro };
  if (!emTeste()) await registrar({ tipo: "conta", usuario: s.usuario, nome: s.nome, onde: `marcou como paga: ${rotulo}` });
  revalidatePath("/contas");
  return { ok: true, mensagem: "" };
}

export async function acaoDesfazerPainel(id: string): Promise<Resultado> {
  const s = await quem();
  if (!s) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  if (!ehGestor(s)) return SO_GESTOR;
  let rotulo = "";
  const erro = await alterarPainel((p) => {
    const c = p.contas.find((x) => x.id === id);
    if (!c) return "Esta conta não existe mais. Recarregue a tela.";
    if (c.takeatId !== null) return "Esta conta já subiu para a Takeat. Desfaça lá.";
    c.pagamento = null;
    rotulo = rotuloDe(c.fornecedor, c.valor);
  });
  if (erro) return { ok: false, mensagem: erro };
  if (!emTeste())
    await registrar({ tipo: "conta", usuario: s.usuario, nome: s.nome, onde: `desfez o pagamento: ${rotulo}` });
  revalidatePath("/contas");
  return { ok: true, mensagem: "" };
}

export async function acaoApagarPainel(id: string): Promise<Resultado> {
  const s = await quem();
  if (!s) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  let rotulo = "";
  const erro = await alterarPainel((p) => {
    const c = p.contas.find((x) => x.id === id);
    if (!c) return "Esta conta já foi apagada.";
    if (c.pagamento || c.takeatId !== null || c.notaTakeat !== null)
      return "Conta paga ou ligada a uma nota não se apaga.";
    if (!ehGestor(s) && c.usuario !== s.usuario) return "Só quem lançou ou um gestor apaga esta conta.";
    p.contas = p.contas.filter((x) => x.id !== id);
    rotulo = rotuloDe(c.fornecedor, c.valor);
  });
  if (erro) return { ok: false, mensagem: erro };
  if (!emTeste()) await registrar({ tipo: "conta", usuario: s.usuario, nome: s.nome, onde: `apagou: ${rotulo}` });
  revalidatePath("/contas");
  return { ok: true, mensagem: "" };
}

/** Código do boleto ou Pix para uma conta da Takeat que veio sem. Vazio apaga. */
export async function acaoColarCodigo(takeatId: number, codigo: string, titulo: string, valor: number): Promise<Resultado> {
  const s = await quem();
  if (!s) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  const texto = String(codigo ?? "").trim();
  if (!Number.isInteger(takeatId)) return { ok: false, mensagem: "Conta inválida." };
  if (texto.length > 600) return { ok: false, mensagem: "Código comprido demais." };
  const erro = await alterarPainel((p) => {
    if (texto) p.codigos[String(takeatId)] = texto;
    else delete p.codigos[String(takeatId)];
  });
  if (erro) return { ok: false, mensagem: erro };
  if (!emTeste())
    await registrar({
      tipo: "conta",
      usuario: s.usuario,
      nome: s.nome,
      onde: `${texto ? "colou o código de" : "tirou o código de"}: ${rotuloDe(titulo, valor)}`,
    });
  revalidatePath("/contas");
  return { ok: true, mensagem: "" };
}

/** "É o mesmo": a conta lançada aqui com nota passa a ser a nota da Takeat. */
export async function acaoLigarNota(painelId: string, takeatId: number): Promise<Resultado> {
  const s = await quem();
  if (!s) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  if (!Number.isInteger(takeatId)) return { ok: false, mensagem: "Nota inválida." };
  let rotulo = "";
  const erro = await alterarPainel((p) => {
    const c = p.contas.find((x) => x.id === painelId);
    if (!c) return "Esta conta não existe mais. Recarregue a tela.";
    if (c.notaTakeat !== null) return "Esta conta já está ligada a uma nota.";
    if (p.contas.some((x) => x.notaTakeat === takeatId)) return "Esta nota já está ligada a outra conta.";
    c.notaTakeat = takeatId;
    rotulo = rotuloDe(c.fornecedor, c.valor);
  });
  if (erro) return { ok: false, mensagem: erro };
  if (!emTeste())
    await registrar({ tipo: "conta", usuario: s.usuario, nome: s.nome, onde: `ligou à nota da Takeat: ${rotulo}` });
  revalidatePath("/contas");
  return { ok: true, mensagem: "" };
}

/** "São diferentes": não sugerir mais esta nota para esta conta. */
export async function acaoNaoELigar(painelId: string, takeatId: number): Promise<Resultado> {
  const s = await quem();
  if (!s) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  if (!Number.isInteger(takeatId)) return { ok: false, mensagem: "Nota inválida." };
  const erro = await alterarPainel((p) => {
    const c = p.contas.find((x) => x.id === painelId);
    if (!c) return "Esta conta não existe mais. Recarregue a tela.";
    if (!c.naoE.includes(takeatId)) c.naoE.push(takeatId);
  });
  if (erro) return { ok: false, mensagem: erro };
  revalidatePath("/contas");
  return { ok: true, mensagem: "" };
}

export async function acaoDesfazer(id: number, titulo: string, valor: number): Promise<Resultado> {
  const s = await quem();
  if (!s) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  if (!ehGestor(s)) return SO_GESTOR;
  if (!Number.isInteger(id)) return { ok: false, mensagem: "Conta inválida." };
  try {
    await darBaixa(id, { pago: false });
  } catch (erro) {
    return falha(erro);
  }
  if (!emTeste())
    await registrar({
      tipo: "conta",
      usuario: s.usuario,
      nome: s.nome,
      onde: `desfez o pagamento: ${rotuloDe(titulo, valor)}`,
    });
  revalidatePath("/contas");
  return { ok: true, mensagem: "" };
}

/**
 * "Excluir do painel": conta da Takeat que não é do Nikola's (compra
 * particular já paga por fora). Some do A pagar e do Por mês; na Takeat ela
 * continua até alguém apagar a nota lá. Só gestor; "Voltar" desfaz.
 */
export async function acaoExcluirDoPainel(
  takeatId: number,
  d: { titulo: string; valor: number; vencimento: string },
): Promise<Resultado> {
  const s = await quem();
  if (!s) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  if (!ehGestor(s)) return { ok: false, mensagem: "Só os gestores excluem contas da Takeat do painel." };
  if (!Number.isInteger(takeatId)) return { ok: false, mensagem: "Conta inválida." };
  const titulo = String(d.titulo ?? "").slice(0, 120);
  const valor = Number(d.valor);
  const vencimento = DATA.test(String(d.vencimento)) ? String(d.vencimento) : "";
  const erro = await alterarPainel((p) => {
    p.fora ??= {};
    if (p.fora[String(takeatId)]) return "Esta conta já foi excluída do painel.";
    if (p.contas.some((c) => c.notaTakeat === takeatId))
      return "Esta nota está ligada a uma conta lançada no painel. Desligue ou apague a conta antes.";
    p.fora[String(takeatId)] = { titulo, valor, vencimento, quando: new Date().toISOString(), usuario: s.usuario, nome: s.nome };
  });
  if (erro) return { ok: false, mensagem: erro };
  if (!emTeste())
    await registrar({ tipo: "conta", usuario: s.usuario, nome: s.nome, onde: `excluiu do painel: ${rotuloDe(titulo, valor)}` });
  revalidatePath("/contas");
  return { ok: true, mensagem: "" };
}

export async function acaoVoltarAoPainel(takeatId: number): Promise<Resultado> {
  const s = await quem();
  if (!s) return { ok: false, mensagem: "Sessão expirada. Entre de novo." };
  if (!ehGestor(s)) return SO_GESTOR;
  let rotulo = "";
  const erro = await alterarPainel((p) => {
    const f = p.fora?.[String(takeatId)];
    if (!f) return "Esta conta já voltou para o painel.";
    rotulo = rotuloDe(f.titulo, f.valor);
    delete p.fora[String(takeatId)];
  });
  if (erro) return { ok: false, mensagem: erro };
  if (!emTeste()) await registrar({ tipo: "conta", usuario: s.usuario, nome: s.nome, onde: `voltou ao painel: ${rotulo}` });
  revalidatePath("/contas");
  return { ok: true, mensagem: "" };
}
