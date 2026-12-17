"use client";

// A janela do comunicado (pedido do Bruno em 16/12/2026): ao abrir o painel,
// quem tem comunicado sem confirmar vê o mais antigo, no meio da tela. Só fecha
// com "Estou ciente", que guarda a hora; havendo outro, ele aparece em seguida.
// Sem o nome de quem escreveu nem a hora do envio (pedido do Bruno).

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { acaoConfirmarLeitura } from "@/app/avisos/comunicados/acoes";

export default function ComunicadoObrigatorio({
  id,
  titulo,
  texto,
  restantes,
}: {
  id: string;
  titulo: string;
  texto: string;
  /** Quantos mais esperam depois deste. */
  restantes: number;
}) {
  const janela = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [erro, setErro] = useState("");
  const [ocupado, iniciar] = useTransition();

  useEffect(() => {
    if (!janela.current?.open) janela.current?.showModal();
  }, [id]);

  function confirmar() {
    setErro("");
    iniciar(async () => {
      const r = await acaoConfirmarLeitura(id);
      if (!r.ok) return setErro(r.mensagem);
      if (!restantes) janela.current?.close();
      router.refresh();
    });
  }

  return (
    <dialog
      ref={janela}
      className="p-janela"
      aria-label={titulo}
      // obrigatório: o Esc não fecha
      onCancel={(e) => e.preventDefault()}
    >
      <div className="max-h-[85dvh] space-y-4 overflow-y-auto p-5">
        <div>
          <p className="p-rotulo">Comunicado{restantes ? ` · mais ${restantes} depois deste` : ""}</p>
          <h2 className="mt-1 font-display text-xl">{titulo}</h2>
        </div>
        <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{texto}</p>
        {erro ? (
          <p className="p-aviso p-aviso-erro" role="alert">
            {erro}
          </p>
        ) : null}
        <button type="button" onClick={confirmar} disabled={ocupado} className="p-btn p-btn-primario min-h-11 w-full">
          {ocupado ? "Confirmando…" : "Estou ciente"}
        </button>
      </div>
    </dialog>
  );
}
