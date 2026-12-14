// O cadastro obrigatório de quem está na equipe da Caixinha (pedido do Bruno
// em 14/12/2026): CPF, celular e chave Pix. Vale para o login ligado a uma
// pessoa da equipe; os sócios e o login do PC (sem pessoa) não precisam.
// Quem falta vê o pop-up ao abrir o painel e recebe o aviso das 9h.
// Sem código de servidor, para as telas também usarem.

import type { Pessoa } from "@/lib/caixinha/tipos";

export type Falta = "cpf" | "celular" | "pix";

const ROTULO: Record<Falta, string> = { cpf: "CPF", celular: "celular", pix: "chave Pix" };

/** O que falta no cadastro desta pessoa (vazio: está completo ou não precisa). */
export function faltaNoCadastro(
  u: { ativo: boolean; pessoa?: string; cpf?: string; celular?: string },
  equipe: Pessoa[],
): Falta[] {
  if (!u.ativo || !u.pessoa) return [];
  // pessoa que saiu da equipe não tem onde guardar a chave: não trava o login
  const pessoa = equipe.find((p) => p.id === u.pessoa);
  if (!pessoa) return [];
  const falta: Falta[] = [];
  if (!u.cpf) falta.push("cpf");
  if (!u.celular) falta.push("celular");
  if (!pessoa.pix) falta.push("pix");
  return falta;
}

/** "CPF, celular e chave Pix" */
export function textoDaFalta(falta: Falta[]): string {
  const nomes = falta.map((f) => ROTULO[f]);
  return nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}` : (nomes[0] ?? "");
}
