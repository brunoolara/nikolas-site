// O aviso das 9h (pedido do Bruno em 14/12/2026): quem está na equipe da
// Caixinha e ainda não tem CPF, celular ou chave Pix recebe no celular o
// pedido para completar. Quem não tem notificação ligada vê o pop-up ao
// abrir o painel (CadastroObrigatorio).

import "server-only";
import { faltaNoCadastro, textoDaFalta } from "@/lib/acessos/cadastro";
import { lerUsuarios } from "@/lib/acessos/usuarios";
import { lerEquipe } from "@/lib/caixinha/armazem";
import { lerInscricoes } from "./armazem";
import { enviar } from "./enviar";

export async function avisarCadastroPendente(): Promise<{ pendentes: number; avisados: number }> {
  const [usuarios, equipe, inscricoes] = await Promise.all([lerUsuarios(), lerEquipe(), lerInscricoes()]);
  let pendentes = 0;
  let avisados = 0;
  await Promise.all(
    usuarios.map(async (u) => {
      const falta = faltaNoCadastro(u, equipe);
      if (!falta.length) return;
      pendentes++;
      const n = await enviar(
        inscricoes.filter((i) => i.usuario === u.usuario),
        {
          title: "Complete seu cadastro",
          body: `Falta ${textoDaFalta(falta)}. É obrigatório para receber a caixinha. Toque para preencher.`,
          // a mesma etiqueta todo dia: o aviso de hoje substitui o de ontem
          tag: "cadastro",
          url: "/perfil",
        },
        12 * 3600,
      );
      if (n) avisados++;
    }),
  );
  return { pendentes, avisados };
}
