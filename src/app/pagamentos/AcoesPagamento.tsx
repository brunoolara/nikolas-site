"use client";

// Os botões de um pagamento na lista dos sócios: marcar como pago (com a data),
// anexar os holerites e excluir.

import { useState, useTransition } from "react";
import { acaoAnexarHolerites, acaoExcluirPagamento, acaoMarcarPago } from "./acoes";

type Props = { id: string; titulo: string; previsto: boolean; data: string };

export default function AcoesPagamento({ id, titulo, previsto, data }: Props) {
  const [dia, setDia] = useState(data);
  const [aviso, setAviso] = useState<{ ok: boolean; mensagem: string } | null>(null);
  const [ocupado, iniciar] = useTransition();

  function rodar(acao: () => Promise<{ ok: boolean; mensagem: string }>) {
    setAviso(null);
    iniciar(async () => setAviso(await acao()));
  }

  return (
    <div className="mt-3 border-t border-linha/70 pt-3">
      <div className="flex flex-wrap items-end gap-3">
        {previsto ? (
          <>
            <label>
              <span className="p-rotulo">Pago em</span>
              <input type="date" value={dia} onChange={(e) => setDia(e.target.value)} className="p-campo h-10" />
            </label>
            <button
              type="button"
              disabled={ocupado}
              onClick={() => {
                if (window.confirm(`Marcar "${titulo}" como pago? A equipe passa a ver como recebido, com o holerite.`))
                  rodar(() => acaoMarcarPago(id, dia));
              }}
              className="p-btn p-btn-primario p-btn-sm min-h-10"
            >
              Marcar como pago
            </button>
          </>
        ) : null}
        <label className="p-btn p-btn-secundario p-btn-sm min-h-10 cursor-pointer">
          {ocupado ? "Aguarde…" : "Anexar holerites (PDF)"}
          <input
            type="file"
            accept="application/pdf,.pdf"
            disabled={ocupado}
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              const dados = new FormData();
              dados.set("pdf", f);
              rodar(() => acaoAnexarHolerites(id, dados));
            }}
          />
        </label>
        <button
          type="button"
          disabled={ocupado}
          onClick={() => {
            if (window.confirm(`Excluir "${titulo}"? Some para a equipe, com os holerites.`))
              rodar(() => acaoExcluirPagamento(id));
          }}
          className="p-btn p-btn-perigo p-btn-sm min-h-10 ml-auto"
        >
          Excluir
        </button>
      </div>
      {aviso ? (
        <p className={`p-aviso mt-3 ${aviso.ok ? "p-aviso-ok" : "p-aviso-alerta"}`} role="status">
          {aviso.mensagem}
        </p>
      ) : null}
    </div>
  );
}
