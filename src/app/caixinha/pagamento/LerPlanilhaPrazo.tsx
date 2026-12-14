"use client";

// O consumo a prazo da equipe entra na caixinha pela planilha das contas a
// prazo da Takeat (a API não mostra essas contas): o gestor baixa lá e envia
// aqui; o painel lança o consumo das contas "(Funcionário)" com 10% de desconto.

import { useState, useTransition } from "react";
import { acaoLerPlanilhaPrazo } from "../acoes";

export default function LerPlanilhaPrazo({ ini }: { ini: string }) {
  const [aviso, setAviso] = useState<{ ok: boolean; mensagem: string } | null>(null);
  const [ocupado, iniciar] = useTransition();

  function enviar(dados: FormData) {
    iniciar(async () => {
      const r = await acaoLerPlanilhaPrazo(dados);
      setAviso(r);
    });
  }

  return (
    <section className="p-cartao mt-6 p-5">
      <h3 className="p-cartao-titulo">Consumo a prazo da equipe</h3>
      <p className="text-sm text-cafe">
        Na Takeat, em Cadastros › Contas a prazo, deixe o Início antes do primeiro dia não pago (na virada do mês, volte
        ao mês anterior), toque em Baixar planilha e envie o arquivo aqui. O consumo de cada conta &quot;(Funcionário)&quot;
        entra na caixinha com 10% de desconto; comanda já lida não entra de novo.
      </p>
      <form action={enviar} className="mt-3 flex flex-wrap items-center gap-3">
        <input type="hidden" name="ini" value={ini} />
        <input
          type="file"
          name="planilha"
          required
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="min-w-0 flex-1 text-sm"
        />
        <button type="submit" disabled={ocupado} className="p-btn p-btn-primario min-h-11 px-6">
          {ocupado ? "Lendo…" : "Ler planilha"}
        </button>
      </form>
      {aviso ? (
        <p className={`p-aviso mt-3 ${aviso.ok ? "p-aviso-ok" : "p-aviso-erro"}`} role="status">
          {aviso.mensagem}
        </p>
      ) : null}
    </section>
  );
}
