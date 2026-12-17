"use server";

// Enviar, confirmar e excluir comunicados (ver lib/comunicados.ts). Quem
// envia e exclui: os gestores. Quem confirma: quem recebeu.

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { sessaoAtual } from "@/lib/acessos/sessao";
import { lerUsuarios, MASTER } from "@/lib/acessos/usuarios";
import { ehGestor, lerInscricoes } from "@/lib/notificacoes/armazem";
import { enviar } from "@/lib/notificacoes/enviar";
import {
  confirmarLeitura,
  criarComunicado,
  excluirComunicado,
  TEXTO_MAX,
  TITULO_MAX,
  type Comunicado,
  type Destinatario,
} from "@/lib/comunicados";

type Resposta = { ok: boolean; mensagem: string };

const FALHA = "Não consegui gravar. Tente de novo em instantes.";

function revalidar() {
  revalidatePath("/", "layout");
}

async function avisarNoCelular(c: Comunicado): Promise<void> {
  const quem = c.para.map((d) => d.usuario);
  const inscricoes = (await lerInscricoes()).filter((i) => quem.includes(i.usuario));
  await enviar(
    inscricoes,
    {
      title: c.titulo,
      body: c.texto.length > 140 ? `${c.texto.slice(0, 137)}…` : c.texto,
      tag: `comunicado-${c.id}`,
      url: "/avisos",
    },
    // o celular pode estar desligado: a loja de push guarda por um dia
    24 * 3600,
  );
}

export async function acaoEnviarComunicado(dados: {
  titulo: string;
  texto: string;
  alcance: "todos" | "escolhidos";
  usuarios: string[];
}): Promise<Resposta> {
  const sessao = await sessaoAtual();
  if (!sessao || !ehGestor(sessao)) return { ok: false, mensagem: "Só os gestores enviam comunicados." };
  const titulo = dados.titulo.trim().slice(0, TITULO_MAX);
  const texto = dados.texto.trim().slice(0, TEXTO_MAX);
  if (!titulo) return { ok: false, mensagem: "Coloque um título." };
  if (!texto) return { ok: false, mensagem: "Escreva o comunicado." };

  const ativos: Destinatario[] = [
    { usuario: MASTER, nome: "Bruno" },
    ...(await lerUsuarios()).filter((u) => u.ativo && u.usuario !== MASTER).map((u) => ({ usuario: u.usuario, nome: u.nome })),
  ];
  // quem escreve não precisa confirmar o próprio comunicado
  const para =
    dados.alcance === "todos"
      ? ativos.filter((d) => d.usuario !== sessao.usuario)
      : ativos.filter((d) => dados.usuarios.includes(d.usuario));
  if (!para.length) return { ok: false, mensagem: "Escolha pelo menos uma pessoa." };

  let novo: Comunicado;
  try {
    novo = await criarComunicado({ titulo, texto, alcance: dados.alcance, para, por: sessao.usuario, porNome: sessao.nome });
  } catch (erro) {
    console.error("comunicados: falha ao gravar", erro);
    return { ok: false, mensagem: FALHA };
  }
  after(() => avisarNoCelular(novo).catch((e) => console.error("comunicados: push falhou", e)));
  revalidar();
  return { ok: true, mensagem: `Enviado para ${para.length} ${para.length === 1 ? "pessoa" : "pessoas"}.` };
}

export async function acaoConfirmarLeitura(id: string): Promise<Resposta> {
  const sessao = await sessaoAtual();
  if (!sessao) return { ok: false, mensagem: "Entre de novo no painel." };
  try {
    if (!(await confirmarLeitura(id, sessao.usuario))) return { ok: false, mensagem: "Este comunicado não é para você." };
  } catch (erro) {
    console.error("comunicados: falha ao confirmar", erro);
    return { ok: false, mensagem: FALHA };
  }
  revalidar();
  return { ok: true, mensagem: "Confirmado." };
}

export async function acaoExcluirComunicado(id: string): Promise<Resposta> {
  const sessao = await sessaoAtual();
  if (!sessao || !ehGestor(sessao)) return { ok: false, mensagem: "Só os gestores excluem comunicados." };
  try {
    await excluirComunicado(id);
  } catch (erro) {
    console.error("comunicados: falha ao excluir", erro);
    return { ok: false, mensagem: FALHA };
  }
  revalidar();
  return { ok: true, mensagem: "Excluído." };
}
