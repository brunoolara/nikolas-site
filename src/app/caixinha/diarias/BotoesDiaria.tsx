"use client";

// "Paguei" e "Desfazer" das diárias (aba Diárias). A diária é paga à parte da
// caixinha, pelos gestores (Bruno, 07/12/2026). `itens`: os turnos, como
// "AAAA-MM-DD:almoco".

import { useState, useTransition } from "react";
import { acaoDesfazerDiarias, acaoPagarDiarias } from "../acoes";

export function Paguei({ pessoa, nome, itens, total }: { pessoa: string; nome: string; itens: string[]; total: string }) {
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, iniciar] = useTransition();
  const qtas = itens.length === 1 ? "1 diária" : `${itens.length} diárias`;

  function pagar() {
    if (!window.confirm(`Marcar como pagas ${qtas} de ${nome}, ${total} no total?\n\nPague antes pelo Pix ou em dinheiro.`))
      return;
    iniciar(async () => {
      const r = await acaoPagarDiarias(pessoa, itens);
      setAviso({ ok: r.ok, texto: r.mensagem });
    });
  }

  return (
    <div>
      <button type="button" disabled={ocupado} onClick={pagar} className="p-btn p-btn-primario p-btn-sm">
        {ocupado ? "Aguarde…" : `Paguei ${total}`}
      </button>
      {aviso && !aviso.ok ? <p className="mt-1 text-xs text-red-700">{aviso.texto}</p> : null}
    </div>
  );
}

export function Desfazer({ pessoa, em, itens }: { pessoa: string; em: string; itens: string[] }) {
  const [aviso, setAviso] = useState("");
  const [ocupado, iniciar] = useTransition();

  function desfazer() {
    if (!window.confirm("Desfazer este pagamento? As diárias voltam a ficar a pagar.")) return;
    iniciar(async () => {
      const r = await acaoDesfazerDiarias(pessoa, em, itens);
      setAviso(r.ok ? "" : r.mensagem);
    });
  }

  return (
    <>
      <button
        type="button"
        disabled={ocupado}
        onClick={desfazer}
        className="text-xs font-semibold text-cafe hover:text-tinta hover:underline"
      >
        Desfazer
      </button>
      {aviso ? <span className="block text-xs text-red-700">{aviso}</span> : null}
    </>
  );
}
