"use client";

// Os botões do gestor: aprovar ou recusar um pedido; depois do Pix, pago ou não pago.

import { useState, useTransition } from "react";
import { reais } from "@/lib/caixinha/tipos";
import { acaoDecidirAdiantamento, acaoMarcarAdiantamento } from "./acoes";

type Props = { id: string; nome: string; valor: number; modo: "decidir" | "marcar" };

export default function BotoesAdiantamento({ id, nome, valor, modo }: Props) {
  const [aviso, setAviso] = useState<{ ok: boolean; mensagem: string } | null>(null);
  const [ocupado, iniciar] = useTransition();

  function agir(sim: boolean) {
    const pergunta =
      modo === "decidir"
        ? sim
          ? `Aprovar ${reais(valor)} para ${nome}? A pessoa recebe o aviso de que vai receber por Pix.`
          : `Recusar o pedido de ${reais(valor)} de ${nome}?`
        : sim
          ? `Confirmar que o Pix de ${reais(valor)} para ${nome} foi feito? O valor sai da caixinha no próximo pagamento.`
          : `Marcar que o adiantamento de ${reais(valor)} para ${nome} não foi pago?`;
    if (!window.confirm(pergunta)) return;
    iniciar(async () => {
      setAviso(await (modo === "decidir" ? acaoDecidirAdiantamento(id, sim) : acaoMarcarAdiantamento(id, sim)));
    });
  }

  return (
    <div>
      <div className="flex gap-2">
        <button type="button" disabled={ocupado} onClick={() => agir(true)} className="p-btn p-btn-primario p-btn-sm flex-1">
          {modo === "decidir" ? "Aprovar" : "Paguei"}
        </button>
        <button type="button" disabled={ocupado} onClick={() => agir(false)} className="p-btn p-btn-secundario p-btn-sm flex-1">
          {modo === "decidir" ? "Recusar" : "Não paguei"}
        </button>
      </div>
      {aviso ? (
        <p className={`mt-2 text-sm ${aviso.ok ? "text-verde" : "text-[var(--p-vermelho)]"}`} role="status">
          {aviso.mensagem}
        </p>
      ) : null}
    </div>
  );
}
