"use client";

// O formulário da conta nova, pensado para o celular: o código colado já
// preenche valor e vencimento (boleto), a chave Pix fica guardada por
// fornecedor e a categoria é a do plano da Takeat. Com `conta`, é o mesmo
// formulário para corrigir uma conta já lançada (enquanto está em aberto).

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Opcao } from "@/lib/contas/takeat";
import { chaveFornecedor, FORMAS, ROTULO_FORMA, type ContaPainel, type Forma } from "@/lib/contas/tipos";
import { lerCodigo, ROTULO_CODIGO } from "@/lib/contas/codigo";
import { reais } from "@/lib/caixinha/tipos";
import { acaoEditarConta, acaoNovaConta } from "../acoes";
import LerDaFoto from "../LerDaFoto";

type Props = {
  centros: Opcao[];
  fornecedores: string[];
  chaves: Record<string, string>;
  hoje: string;
  /** Conta lançada que está sendo corrigida. */
  conta?: ContaPainel;
};

const ddmm = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;
const comoTexto = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "1.284,60", "1284,6" ou "1284.60" → 1284.6 */
function lerValor(texto: string): number {
  const t = texto.replace(/[R$\s]/g, "");
  if (t.includes(",")) return Number(t.replace(/\./g, "").replace(",", "."));
  if (/^\d+\.\d{1,2}$/.test(t)) return Number(t);
  return Number(t.replace(/\./g, ""));
}

/** O campo de valor sempre em reais, como no app do banco: os números entram
 * pelos centavos ("1" → "0,01", "128460" → "1.284,60"). Vazio mostra o 0,00. */
function mascarar(texto: string): string {
  const digitos = texto.replace(/\D/g, "").replace(/^0+/, "").slice(0, 11);
  return digitos ? comoTexto(Number(digitos) / 100) : "";
}

/** Centros "Grupo: Sub" agrupados pelo grupo, para o select. */
function porGrupo(centros: Opcao[]) {
  const grupos = new Map<string, Opcao[]>();
  for (const c of centros) {
    const grupo = c.nome.split(":")[0].trim();
    grupos.set(grupo, [...(grupos.get(grupo) ?? []), c]);
  }
  return [...grupos];
}

export default function NovaConta({ centros, fornecedores, chaves, hoje, conta }: Props) {
  const router = useRouter();
  const [comNota, setComNota] = useState<boolean | null>(conta?.comNota ?? null);
  const [forma, setForma] = useState<Forma | null>(conta?.forma ?? null);
  const [codigo, setCodigo] = useState(conta?.codigo ?? "");
  const [chaveGuardada, setChaveGuardada] = useState(false);
  const [fornecedor, setFornecedor] = useState(conta?.fornecedor ?? "");
  // na edição, só guarda a chave se a pessoa marcar (a do fornecedor pode ser outra)
  const [guardarChave, setGuardarChave] = useState(!conta);
  const [centroId, setCentroId] = useState(conta?.centroId ?? 0);
  const [valor, setValor] = useState(conta ? comoTexto(conta.valor) : "");
  const [data, setData] = useState(conta?.data ?? "");
  const [programar, setProgramar] = useState(conta ? conta.data === null : true);
  const [compensa, setCompensa] = useState(conta?.compensa ?? "");
  const [descricao, setDescricao] = useState(conta?.descricao ?? "");
  const [erro, setErro] = useState("");
  const [ocupado, iniciar] = useTransition();

  const lido = lerCodigo(codigo, hoje);
  const ehBoleto = forma === "boleto";
  const ehCheque = forma === "cheque";
  const temCodigo = forma === "boleto" || forma === "pix";

  function mudarCodigo(texto: string) {
    setCodigo(texto);
    setChaveGuardada(false);
    const c = lerCodigo(texto, hoje);
    // o que o próprio código diz entra nos campos ainda vazios
    if (c.valor !== null && !valor) setValor(comoTexto(c.valor));
    if (c.vencimento && !data) setData(c.vencimento);
  }

  async function colar() {
    try {
      const texto = (await navigator.clipboard.readText()).trim();
      if (texto) mudarCodigo(texto);
    } catch {
      setErro("O navegador não deixou colar daqui. Toque e segure no campo e escolha Colar.");
    }
  }

  function mudarFornecedor(nome: string) {
    setFornecedor(nome);
    const chave = chaves[chaveFornecedor(nome)];
    if (forma === "pix" && chave && (!codigo || chaveGuardada)) {
      setCodigo(chave);
      setChaveGuardada(true);
    }
  }

  function escolherForma(f: Forma) {
    setForma(f);
    const chave = chaves[chaveFornecedor(fornecedor)];
    if (f === "pix" && chave && !codigo) {
      setCodigo(chave);
      setChaveGuardada(true);
    }
  }

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (comNota === null) return setErro("Diga se a compra tem nota fiscal.");
    if (!forma) return setErro("Escolha a forma de pagamento.");
    const numero = lerValor(valor);
    if (!Number.isFinite(numero) || numero <= 0) return setErro("Confira o valor.");
    if (!centroId) return setErro("Escolha a categoria.");
    const dia = ehBoleto || ehCheque || !programar ? data : null;
    if (dia === "")
      return setErro(
        ehBoleto ? "Escolha o vencimento." : ehCheque ? "Escolha a data de entrega do cheque." : "Escolha o dia combinado.",
      );
    if (ehCheque && (!compensa || compensa < data))
      return setErro("Escolha a data de compensação do cheque (do dia da entrega em diante).");
    const dados = {
      comNota,
      forma,
      codigo: temCodigo ? codigo : "",
      fornecedor,
      guardarChave,
      centroId,
      valor: numero,
      data: dia,
      compensa: ehCheque ? compensa : null,
      descricao,
    };
    iniciar(async () => {
      const r = conta ? await acaoEditarConta(conta.id, dados) : await acaoNovaConta(dados);
      if (!r.ok) return setErro(r.mensagem);
      router.push(conta ? "/contas?editada=1" : "/contas?lancada=1");
    });
  }

  return (
    <form onSubmit={salvar} className="mt-6 space-y-6">
      <fieldset>
        <legend className="p-rotulo">Tem nota fiscal?</legend>
        <div className="mt-2 flex gap-2">
          <button type="button" className="p-chip" aria-pressed={comNota === true} onClick={() => setComNota(true)}>
            Sim
          </button>
          <button type="button" className="p-chip" aria-pressed={comNota === false} onClick={() => setComNota(false)}>
            Não
          </button>
        </div>
        {comNota === true ? (
          <span className="p-ajuda">
            A nota entra na Takeat pelo Manifesto. Aqui fica o boleto até ela chegar; aí o painel pergunta se é o mesmo. Se a
            nota já aparece na lista, use “Colar código” nela em vez de lançar de novo.
          </span>
        ) : comNota === false ? (
          <span className="p-ajuda">Depois de paga, sobe para a Takeat na sessão da semana.</span>
        ) : null}
      </fieldset>

      <fieldset>
        <legend className="p-rotulo">Forma de pagamento</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {FORMAS.map((f) => (
            <button key={f} type="button" className="p-chip" aria-pressed={forma === f} onClick={() => escolherForma(f)}>
              {ROTULO_FORMA[f]}
            </button>
          ))}
        </div>
      </fieldset>

      {temCodigo ? (
        <div>
          <label htmlFor="codigo" className="p-rotulo">
            {ehBoleto ? "Código do boleto" : "Chave Pix ou Pix copia e cola"}
          </label>
          <textarea
            id="codigo"
            className="p-campo mt-1 min-h-0 font-mono text-sm"
            rows={2}
            value={codigo}
            onChange={(e) => mudarCodigo(e.target.value)}
            placeholder={ehBoleto ? "Linha digitável (47 ou 48 números)" : "CNPJ, e-mail, telefone ou o código do Pix"}
            autoComplete="off"
            spellCheck={false}
          />
          <div className={`mt-2 grid gap-2 ${ehBoleto ? "grid-cols-2" : "grid-cols-1"}`}>
            <button type="button" className="p-btn p-btn-secundario" onClick={colar}>
              Colar
            </button>
            {ehBoleto ? (
              <LerDaFoto
                aoLer={(linha) => {
                  setErro("");
                  mudarCodigo(linha);
                }}
                aoErro={setErro}
              />
            ) : null}
          </div>
          {ehBoleto && !codigo ? (
            <span className="p-ajuda">Boleto de papel: “Ler da foto” e fotografe de perto a faixa do código de barras.</span>
          ) : null}
          {chaveGuardada ? (
            <span className="p-ajuda">Chave guardada para este fornecedor.</span>
          ) : lido.tipo !== "nenhum" ? (
            <p className="p-aviso p-aviso-ok mt-2">
              Lido do código: {ROTULO_CODIGO[lido.tipo]}
              {lido.valor !== null ? ` · ${reais(lido.valor)}` : ""}
              {lido.vencimento ? ` · vence ${ddmm(lido.vencimento)}` : ""}
            </p>
          ) : null}
          {ehBoleto && (lido.tipo === "pix" || lido.tipo === "chave") ? (
            <p className="p-aviso p-aviso-alerta mt-2">Isto parece Pix, não boleto. Confira a forma de pagamento.</p>
          ) : null}
        </div>
      ) : null}

      <div>
        <label htmlFor="fornecedor" className="p-rotulo">
          Fornecedor
        </label>
        <input
          id="fornecedor"
          className="p-campo mt-1"
          list="fornecedores"
          value={fornecedor}
          onChange={(e) => mudarFornecedor(e.target.value)}
          maxLength={80}
          autoComplete="off"
          required
        />
        <datalist id="fornecedores">
          {fornecedores.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
        {forma === "pix" && lido.tipo === "chave" && !chaveGuardada ? (
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={guardarChave} onChange={(e) => setGuardarChave(e.target.checked)} />
            Guardar esta chave para o fornecedor
          </label>
        ) : null}
      </div>

      <div>
        <label htmlFor="categoria" className="p-rotulo">
          Categoria
        </label>
        <select
          id="categoria"
          className="p-campo mt-1"
          value={centroId}
          onChange={(e) => setCentroId(Number(e.target.value))}
          required
        >
          <option value={0} disabled>
            Escolha (plano de contas da Takeat)
          </option>
          {porGrupo(centros).map(([grupo, lista]) => (
            <optgroup key={grupo} label={grupo}>
              {lista.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome.split(":").slice(1).join(":").trim() || c.nome}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="valor" className="p-rotulo">
            Valor
          </label>
          <div className="relative mt-1">
            <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-cafe">
              R$
            </span>
            <input
              id="valor"
              className="p-campo pl-10 tabular-nums"
              inputMode="numeric"
              placeholder="0,00"
              autoComplete="off"
              value={valor}
              onChange={(e) => setValor(mascarar(e.target.value))}
              onPaste={(e) => {
                // valor colado com vírgula ("1284,6") é lido como valor, não como centavos
                const n = lerValor(e.clipboardData.getData("text"));
                if (!Number.isFinite(n) || n <= 0) return;
                e.preventDefault();
                setValor(comoTexto(n));
              }}
              required
            />
          </div>
        </div>
        {ehBoleto ? (
          <div>
            <label htmlFor="data" className="p-rotulo">
              Vencimento
            </label>
            <input id="data" type="date" className="p-campo mt-1" value={data} onChange={(e) => setData(e.target.value)} required />
          </div>
        ) : null}
      </div>

      {ehCheque ? (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="entrega" className="p-rotulo">
              Entrega ao fornecedor
            </label>
            <input
              id="entrega"
              type="date"
              className="p-campo mt-1"
              value={data}
              onChange={(e) => setData(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="compensa" className="p-rotulo">
              Compensação
            </label>
            <input
              id="compensa"
              type="date"
              className="p-campo mt-1"
              value={compensa}
              min={data || undefined}
              onChange={(e) => setCompensa(e.target.value)}
              required
            />
          </div>
          <span className="p-ajuda col-span-2">
            Entrega: o dia em que o cheque vai para o fornecedor. Compensação: o “bom para”, quando o dinheiro sai da conta.
          </span>
        </div>
      ) : forma && !ehBoleto ? (
        <fieldset>
          <legend className="p-rotulo">Quando pagar</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="p-chip" aria-pressed={programar} onClick={() => setProgramar(true)}>
              A programar
            </button>
            <button type="button" className="p-chip" aria-pressed={!programar} onClick={() => setProgramar(false)}>
              Já tem dia combinado
            </button>
          </div>
          {programar ? (
            <span className="p-ajuda">Fica em “A programar” até alguém escolher o dia.</span>
          ) : (
            <input
              type="date"
              aria-label="Dia combinado"
              className="p-campo mt-2"
              value={data}
              onChange={(e) => setData(e.target.value)}
              required
            />
          )}
        </fieldset>
      ) : null}

      <div>
        <label htmlFor="descricao" className="p-rotulo">
          Descrição <span className="font-normal text-cafe">(opcional)</span>
        </label>
        <input
          id="descricao"
          className="p-campo mt-1"
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          maxLength={200}
          placeholder="O que foi comprado"
        />
      </div>

      {erro ? (
        <p role="alert" className="p-aviso p-aviso-erro">
          {erro}
        </p>
      ) : null}

      <div className="p-acoes-fixas">
        <div className="mx-auto flex max-w-xl px-4 py-3">
          <button type="submit" className="p-btn p-btn-primario w-full" disabled={ocupado}>
            {ocupado ? "Salvando…" : conta ? "Salvar alterações" : "Salvar conta"}
          </button>
        </div>
      </div>
    </form>
  );
}
