"use client";

// O pop-up do cadastro obrigatório (pedido do Bruno em 14/12/2026): quem está
// na equipe da Caixinha e ainda não tem CPF, celular ou chave Pix vê esta
// folha ao abrir o painel, com os campos do que falta. Não fecha sem salvar:
// some quando o cadastro fica completo.

import { useEffect, useRef, useState, useTransition } from "react";
import { digitandoCelular, digitandoCpf } from "@/lib/acessos/dados";
import { textoDaFalta, type Falta } from "@/lib/acessos/cadastro";
import { conferirChavePix, ROTULO_PIX, TIPOS_PIX, type TipoChavePix } from "@/lib/caixinha/pix";
import { EXEMPLO, TECLADO } from "@/app/caixinha/EditorPix";
import { acaoCompletarCadastro } from "@/app/perfil/acoes";

export default function CadastroObrigatorio({ falta }: { falta: Falta[] }) {
  const janela = useRef<HTMLDialogElement>(null);
  const [cpf, setCpf] = useState("");
  const [celular, setCelular] = useState("");
  const [tipoPix, setTipoPix] = useState<TipoChavePix>("cpf");
  const [chavePix, setChavePix] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, iniciar] = useTransition();

  useEffect(() => {
    janela.current?.showModal();
  }, []);

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (falta.includes("pix")) {
      const r = conferirChavePix(tipoPix, chavePix);
      if (!r.ok) return setErro(r.erro);
    }
    iniciar(async () => {
      const r = await acaoCompletarCadastro({ cpf, celular, tipoPix, chavePix });
      if (r.ok) janela.current?.close();
      else setErro(r.mensagem);
    });
  }

  return (
    <dialog
      ref={janela}
      className="p-folha"
      aria-label="Complete seu cadastro"
      // obrigatório: o Esc não fecha
      onCancel={(e) => e.preventDefault()}
    >
      <form onSubmit={salvar} className="p-folha-corpo max-h-[85dvh] space-y-4 overflow-y-auto">
        <div className="mx-auto h-1 w-10 rounded-full bg-linha" aria-hidden="true" />
        <div>
          <h2 className="font-display text-xl">Complete seu cadastro</h2>
          <p className="mt-1 text-sm text-cafe">
            Falta {textoDaFalta(falta)}. É obrigatório para receber a caixinha. Só a gerência vê.
          </p>
        </div>

        {falta.includes("cpf") ? (
          <label className="block">
            <span className="p-rotulo">CPF</span>
            <input
              value={cpf}
              onChange={(e) => setCpf(digitandoCpf(e.target.value))}
              inputMode="numeric"
              autoComplete="off"
              required
              placeholder="000.000.000-00"
              className="p-campo tabular-nums"
            />
          </label>
        ) : null}

        {falta.includes("celular") ? (
          <label className="block">
            <span className="p-rotulo">Celular com DDD</span>
            <input
              value={celular}
              onChange={(e) => setCelular(digitandoCelular(e.target.value))}
              inputMode="tel"
              autoComplete="tel-national"
              required
              placeholder="(35) 99999-9999"
              className="p-campo tabular-nums"
            />
          </label>
        ) : null}

        {falta.includes("pix") ? (
          <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
            <label>
              <span className="p-rotulo">Tipo da chave Pix</span>
              <select
                value={tipoPix}
                onChange={(e) => setTipoPix(e.target.value as TipoChavePix)}
                className="p-campo sm:w-auto"
              >
                {TIPOS_PIX.map((t) => (
                  <option key={t} value={t}>
                    {ROTULO_PIX[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-0">
              <span className="p-rotulo">Chave Pix</span>
              <input
                value={chavePix}
                onChange={(e) => setChavePix(e.target.value)}
                inputMode={TECLADO[tipoPix]}
                type={tipoPix === "email" ? "email" : "text"}
                autoComplete="off"
                required
                placeholder={EXEMPLO[tipoPix]}
                className="p-campo"
              />
            </label>
          </div>
        ) : null}

        {erro ? (
          <p className="p-aviso p-aviso-erro" role="alert">
            {erro}
          </p>
        ) : null}

        <button type="submit" disabled={ocupado} className="p-btn p-btn-primario min-h-11 w-full">
          {ocupado ? "Salvando…" : "Salvar cadastro"}
        </button>
      </form>
    </dialog>
  );
}
