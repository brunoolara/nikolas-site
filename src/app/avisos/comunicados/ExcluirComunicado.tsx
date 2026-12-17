"use client";

import { useTransition } from "react";
import { acaoExcluirComunicado } from "./acoes";

export default function ExcluirComunicado({ id }: { id: string }) {
  const [ocupado, iniciar] = useTransition();
  return (
    <button
      type="button"
      disabled={ocupado}
      className="p-btn p-btn-perigo p-btn-sm"
      onClick={() => {
        if (!confirm("Excluir este comunicado? Ele some para todos, junto com o registro de quem leu.")) return;
        iniciar(async () => {
          const r = await acaoExcluirComunicado(id);
          if (!r.ok) alert(r.mensagem);
        });
      }}
    >
      {ocupado ? "Excluindo…" : "Excluir"}
    </button>
  );
}
