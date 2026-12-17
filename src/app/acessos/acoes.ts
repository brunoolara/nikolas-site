"use server";

// Cadastro dos funcionários. Tudo aqui é só do master.

import { revalidatePath } from "next/cache";
import { eMaster } from "@/lib/acessos/sessao";
import { lerEquipe } from "@/lib/caixinha/armazem";
import type { Resultado } from "@/lib/acessos/acoes";
import {
  AREAS,
  MASTER,
  ERRO_SENHA,
  SENHA_VALIDA,
  USUARIO_VALIDO,
  cifrar,
  gravarUsuarios,
  lerUsuarios,
  type Area,
  type Usuario,
} from "@/lib/acessos/usuarios";

const soAreas = (areas: string[]) => AREAS.filter((a) => areas.includes(a));

/**
 * Confere a ligação do login com a equipe da Caixinha: a pessoa existe, não
 * está ligada a outro login, e a "Minha caixinha" só vai com alguém ligado.
 */
async function conferirPessoa(usuario: string, areas: Area[], pessoa: string | undefined, usuarios: Usuario[]) {
  if (pessoa) {
    if (!(await lerEquipe()).some((p) => p.id === pessoa)) return "Essa pessoa não está na equipe da Caixinha.";
    const outro = usuarios.find((u) => u.pessoa === pessoa && u.usuario !== usuario);
    if (outro) return `Essa pessoa já está ligada ao login ${outro.usuario}.`;
  }
  if (areas.includes("minha-caixinha") && !pessoa)
    return "Para liberar a Minha caixinha, escolha antes quem a pessoa é na equipe da Caixinha.";
  return null;
}

export async function acaoCriarUsuario(_estado: Resultado, dados: FormData): Promise<Resultado> {
  if (!(await eMaster())) return { ok: false, mensagem: "Só o master cadastra funcionários." };

  const usuario = String(dados.get("usuario") ?? "").trim().toLowerCase();
  const nome = String(dados.get("nome") ?? "").trim();
  const senha = String(dados.get("senha") ?? "");
  const areas = soAreas(dados.getAll("areas").map(String));
  const pessoa = String(dados.get("pessoa") ?? "") || undefined;
  const gestor = dados.get("tipo") === "gestor";

  if (!USUARIO_VALIDO.test(usuario))
    return { ok: false, mensagem: "Usuário: de 3 a 30 letras minúsculas, números, ponto ou hífen, sem espaço." };
  if (usuario === MASTER) return { ok: false, mensagem: "Esse usuário é o do master." };
  if (!nome) return { ok: false, mensagem: "Coloque o nome da pessoa." };
  if (!SENHA_VALIDA.test(senha)) return { ok: false, mensagem: ERRO_SENHA };
  if (!areas.length) return { ok: false, mensagem: "Marque pelo menos uma área." };

  const usuarios = await lerUsuarios();
  if (usuarios.some((u) => u.usuario === usuario)) return { ok: false, mensagem: "Já existe alguém com esse usuário." };
  const erroPessoa = await conferirPessoa(usuario, areas, pessoa, usuarios);
  if (erroPessoa) return { ok: false, mensagem: erroPessoa };

  await gravarUsuarios([
    ...usuarios,
    { usuario, nome, areas, ...(pessoa ? { pessoa } : {}), ...(gestor ? { gestor } : {}), ativo: true, ...cifrar(senha), versao: 1, criadoEm: new Date().toISOString() },
  ]);
  revalidatePath("/acessos");
  return { ok: true, mensagem: `${nome} cadastrado.` };
}

/** `pessoa: null` desfaz a ligação com a equipe da Caixinha. */
export type Mudanca = { areas?: Area[]; ativo?: boolean; senha?: string; nome?: string; pessoa?: string | null; gestor?: boolean; socio?: boolean };

export async function acaoAlterarUsuario(usuario: string, mudanca: Mudanca): Promise<Resultado> {
  if (!(await eMaster())) return { ok: false, mensagem: "Só o master altera funcionários." };

  const usuarios = await lerUsuarios();
  const u = usuarios.find((x) => x.usuario === usuario);
  if (!u) return { ok: false, mensagem: "Funcionário não encontrado." };

  if (mudanca.senha !== undefined && !SENHA_VALIDA.test(mudanca.senha)) return { ok: false, mensagem: ERRO_SENHA };
  if (mudanca.areas && !soAreas(mudanca.areas).length) return { ok: false, mensagem: "Deixe pelo menos uma área." };

  if (mudanca.areas !== undefined || mudanca.pessoa !== undefined) {
    const areas = mudanca.areas ? soAreas(mudanca.areas) : u.areas;
    const pessoa = mudanca.pessoa === undefined ? u.pessoa : mudanca.pessoa || undefined;
    const erroPessoa = await conferirPessoa(usuario, areas, pessoa, usuarios);
    if (erroPessoa) return { ok: false, mensagem: erroPessoa };
  }

  const novo = { ...u };
  if (mudanca.pessoa !== undefined) {
    if (mudanca.pessoa) novo.pessoa = mudanca.pessoa;
    else delete novo.pessoa;
  }
  if (mudanca.nome?.trim()) novo.nome = mudanca.nome.trim();
  if (mudanca.areas) novo.areas = soAreas(mudanca.areas);
  if (mudanca.ativo !== undefined) novo.ativo = mudanca.ativo;
  if (mudanca.gestor !== undefined) {
    if (mudanca.gestor) novo.gestor = true;
    else {
      delete novo.gestor;
      delete novo.socio;
    }
  }
  if (mudanca.socio !== undefined) {
    if (mudanca.socio && novo.gestor) novo.socio = true;
    else delete novo.socio;
  }
  if (mudanca.senha !== undefined) Object.assign(novo, cifrar(mudanca.senha));
  // senha nova ou desativação tiram a pessoa de onde ela estiver logada
  if (mudanca.senha !== undefined || mudanca.ativo === false) novo.versao = u.versao + 1;

  await gravarUsuarios(usuarios.map((x) => (x.usuario === usuario ? novo : x)));
  revalidatePath("/acessos");
  const mensagem =
    mudanca.senha !== undefined
      ? "Senha trocada."
      : mudanca.gestor !== undefined
        ? `${novo.nome} agora está em ${mudanca.gestor ? "Gestores" : "Funcionários"}.`
        : mudanca.socio !== undefined
          ? novo.socio
            ? `${novo.nome} agora vê os pagamentos de toda a equipe.`
            : `${novo.nome} não vê mais os pagamentos da equipe.`
          : "Salvo.";
  return { ok: true, mensagem };
}

export async function acaoExcluirUsuario(usuario: string): Promise<Resultado> {
  if (!(await eMaster())) return { ok: false, mensagem: "Só o master exclui funcionários." };
  const usuarios = await lerUsuarios();
  await gravarUsuarios(usuarios.filter((x) => x.usuario !== usuario));
  revalidatePath("/acessos");
  return { ok: true, mensagem: "Excluído." };
}
