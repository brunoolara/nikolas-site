"use client";

// A lista do celular: contas em aberto por prazo, da Takeat e lançadas no
// painel, cada uma com "Copiar código" e "Paguei".
// - Conta da Takeat: "Paguei" pergunta conta, forma e dia e dá a baixa lá;
//   sem código, dá para colar o código aqui (fica no painel).
// - Conta do painel: "Paguei" grava aqui (com número e bom para do cheque,
//   ou de onde saiu o dinheiro); sobe para a Takeat na sessão da semana.
// Depois de pagar, a conta sai da lista e fica em "Pagas agora", com
// "Desfazer", até a tela ser recarregada. No topo, as notas que chegaram na
// Takeat com o valor de um boleto lançado aqui "com nota": é o mesmo?
// Conta lançada no painel tem "Editar" para todos (gestor e funcionário).

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import type { Opcao } from "@/lib/contas/takeat";
import { FORMAS, ROTULO_FORMA, type Fora, type Forma, type Item, type Sugestao } from "@/lib/contas/tipos";
import { lerCodigo, ROTULO_CODIGO, type TipoCodigo } from "@/lib/contas/codigo";
import { reais } from "@/lib/caixinha/tipos";
import { rotuloData, somarDias } from "@/lib/posts/tipos";
import { copiarTexto } from "@/lib/copiar";
import type { Resultado } from "@/lib/acessos/acoes";
import LerDaFoto from "./LerDaFoto";
import {
  acaoApagarPainel,
  acaoColarCodigo,
  acaoDesfazer,
  acaoDesfazerPainel,
  acaoExcluirDoPainel,
  acaoLigarNota,
  acaoNaoELigar,
  acaoPaguei,
  acaoPagueiPainel,
  acaoVoltarAoPainel,
} from "./acoes";

type Props = {
  itens: Item[];
  sugestoes: Sugestao[];
  bancos: Opcao[];
  formas: Opcao[];
  hoje: string;
  /** Gestor vê os totais e o "Paguei"; o funcionário não (o servidor também barra). */
  gestor: boolean;
  usuario: string;
  /** Contas da Takeat excluídas do painel (só o gestor recebe). */
  excluidas?: (Fora & { id: number })[];
};

const ddmm = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;

// Os mesmos cortes dos números do topo, para os totais baterem.
function grupos(itens: Item[], hoje: string) {
  const semana = somarDias(hoje, 7);
  const lista = [
    { nome: "Vencidas", itens: itens.filter((c) => c.data !== null && c.data < hoje), aberto: true },
    { nome: "Hoje", itens: itens.filter((c) => c.data === hoje), aberto: true },
    { nome: "Próximos 7 dias", itens: itens.filter((c) => c.data !== null && c.data > hoje && c.data <= semana), aberto: true },
    { nome: "Mais para frente", itens: itens.filter((c) => c.data !== null && c.data > semana), aberto: false },
    { nome: "A programar", itens: itens.filter((c) => c.data === null), aberto: true },
  ];
  return lista.filter((g) => g.itens.length);
}

function formaSugerida(item: Item, tipo: TipoCodigo, formas: Opcao[]): number | null {
  const procurar = (nome: string) => formas.find((f) => f.nome.toLowerCase() === nome)?.id ?? null;
  // pelo nome: a forma da conta pode ser a repetida que saiu da lista
  if (item.forma) return procurar(item.forma.toLowerCase()) ?? item.formaId;
  if (tipo === "boleto" || tipo === "consumo") return procurar("boleto");
  if (tipo === "pix" || tipo === "chave") return procurar("pix");
  return null;
}

type Aberta = { item: Item; modo: "pagar" | "colar" };

export default function Lista({ itens, sugestoes, bancos, formas, hoje, gestor, usuario, excluidas = [] }: Props) {
  const [pagas, setPagas] = useState<Record<string, { item: Item; dia: string }>>({});
  const [copiado, setCopiado] = useState<string | null>(null);
  const [aberta, setAberta] = useState<Aberta | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, iniciar] = useTransition();
  const janela = useRef<HTMLDialogElement>(null);
  const contaPadrao = bancos.find((b) => /caixa/i.test(b.nome))?.id ?? bancos[0]?.id ?? 0;

  async function copiar(item: Item, texto: string) {
    if (await copiarTexto(texto)) {
      setCopiado(item.chave);
      setTimeout(() => setCopiado((c) => (c === item.chave ? null : c)), 4000);
    } else setErro("Não consegui copiar. Toque e segure no código para copiar à mão.");
  }

  function abrir(item: Item, modo: Aberta["modo"]) {
    setErro("");
    setAberta({ item, modo });
    janela.current?.showModal();
  }

  /** Roda a ação; se der certo, fecha a janela e faz o resto. */
  function rodar(acao: () => Promise<Resultado>, depois?: () => void) {
    setErro("");
    iniciar(async () => {
      const r = await acao();
      if (!r.ok) return setErro(r.mensagem);
      depois?.();
      janela.current?.close();
    });
  }

  function pagou(item: Item, dia: string) {
    setPagas((p) => ({ ...p, [item.chave]: { item, dia } }));
  }

  function desfazer(item: Item) {
    rodar(
      () => (item.takeatId !== null ? acaoDesfazer(item.takeatId, item.titulo, item.valor) : acaoDesfazerPainel(item.painelId!)),
      () =>
        setPagas((p) => {
          const novo = { ...p };
          delete novo[item.chave];
          return novo;
        }),
    );
  }

  function apagar(item: Item) {
    if (!item.painelId || !confirm(`Apagar a conta de ${item.titulo} (${reais(item.valor)})?`)) return;
    rodar(() => acaoApagarPainel(item.painelId!));
  }

  function excluir(item: Item) {
    if (
      item.takeatId === null ||
      !confirm(
        `Excluir do painel a conta de ${item.titulo} (${reais(item.valor)})?

` +
          "Use para compra que não é do Nikola's ou que já foi paga por fora. Ela some do A pagar e do Por mês, " +
          "mas continua na Takeat: apague a nota lá também.",
      )
    )
      return;
    rodar(() => acaoExcluirDoPainel(item.takeatId!, { titulo: item.titulo, valor: item.valor, vencimento: item.data ?? "" }));
  }

  const pagasAgora = Object.values(pagas);
  const emAberto = itens.filter((c) => !pagas[c.chave]);
  const acoes = { ocupado, gestor, usuario, aoCopiar: copiar, aoAbrir: abrir, aoDesfazer: desfazer, aoApagar: apagar, aoExcluir: excluir };

  return (
    <>
      {erro && !aberta ? (
        <p role="alert" className="p-aviso p-aviso-erro mt-6">
          {erro}
        </p>
      ) : null}

      {sugestoes.map((s) => (
        <section key={s.painelId} className="p-cartao mt-6 border-[var(--color-verde)] p-4">
          <p className="font-semibold">Chegou a nota de um boleto lançado aqui</p>
          <p className="mt-1 text-sm text-cafe">
            Lançado aqui: {s.fornecedor} · {reais(s.valor)}
            {s.data ? ` · ${ddmm(s.data)}` : ""}
            <br />
            Na Takeat: {s.tituloNota} · Nota {s.nota} · vence {ddmm(s.vencimentoNota)}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              className="p-btn p-btn-primario"
              disabled={ocupado}
              onClick={() => rodar(() => acaoLigarNota(s.painelId, s.takeatId))}
            >
              É o mesmo: ligar
            </button>
            <button
              type="button"
              className="p-btn p-btn-secundario"
              disabled={ocupado}
              onClick={() => rodar(() => acaoNaoELigar(s.painelId, s.takeatId))}
            >
              São diferentes
            </button>
          </div>
        </section>
      ))}

      {pagasAgora.length ? (
        <section className="mt-8">
          <h2 className="font-display text-xl">Pagas agora</h2>
          <ul className="mt-3 space-y-3">
            {pagasAgora.map(({ item, dia }) => (
              <Cartao key={item.chave} item={item} hoje={hoje} pagaEm={dia} copiado={false} {...acoes} />
            ))}
          </ul>
        </section>
      ) : null}

      {!emAberto.length ? (
        <p className="mt-8 rounded-[var(--p-raio)] border border-dashed border-linha bg-white/60 p-6 text-center text-sm text-cafe">
          {gestor ? "Nenhuma conta em aberto para os próximos 60 dias." : "Nenhuma conta vence hoje nem nos próximos 7 dias."}
        </p>
      ) : null}

      {grupos(emAberto, hoje).map((g) => {
        const total = g.itens.reduce((s, c) => s + c.valor, 0);
        return (
          <details key={g.nome} open={g.aberto} className="group mt-8">
            <summary className="-my-2 flex cursor-pointer list-none items-baseline justify-between gap-3 py-2 [&::-webkit-details-marker]:hidden">
              <h2 className={`font-display text-xl ${g.nome === "Vencidas" ? "text-[var(--p-vermelho)]" : ""}`}>
                {g.nome}
                <span className="ml-2 font-sans text-sm font-normal text-cafe">
                  {g.itens.length} {g.itens.length === 1 ? "conta" : "contas"}
                  <span className="group-open:hidden"> · ver</span>
                </span>
              </h2>
              {gestor ? <span className="shrink-0 font-semibold tabular-nums">{reais(total)}</span> : null}
            </summary>
            <ul className="mt-3 space-y-3">
              {g.itens.map((c) => (
                <Cartao key={c.chave} item={c} hoje={hoje} copiado={copiado === c.chave} {...acoes} />
              ))}
            </ul>
          </details>
        );
      })}

      {excluidas.length ? (
        <details className="p-cartao mt-8 overflow-hidden">
          <summary className="flex cursor-pointer list-none items-baseline justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
            <span className="font-semibold">
              Excluídas do painel
              <span className="ml-2 text-sm font-normal text-cafe">
                {excluidas.length} {excluidas.length === 1 ? "conta" : "contas"} · ver
              </span>
            </span>
          </summary>
          <ul className="divide-y divide-linha/70 border-t border-linha">
            {excluidas.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="block truncate">{f.titulo}</span>
                  <span className="block text-xs text-cafe">
                    {reais(f.valor)}
                    {f.vencimento ? ` · vence ${ddmm(f.vencimento)}` : ""} · excluída por {f.nome} em{" "}
                    {ddmm(f.quando.slice(0, 10))}
                  </span>
                </span>
                <button
                  type="button"
                  className="p-btn p-btn-fantasma p-btn-sm shrink-0"
                  disabled={ocupado}
                  onClick={() => rodar(() => acaoVoltarAoPainel(f.id))}
                >
                  Voltar
                </button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <dialog
        ref={janela}
        className="p-folha"
        aria-label={aberta?.modo === "colar" ? "Colar código" : "Confirmar pagamento"}
        onClose={() => setAberta(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget && !ocupado) e.currentTarget.close();
        }}
      >
        {aberta ? (
          <div className="p-folha-corpo space-y-4" key={`${aberta.item.chave}-${aberta.modo}`}>
            <div className="mx-auto h-1 w-10 rounded-full bg-linha" aria-hidden="true" />
            {aberta.modo === "colar" ? (
              <FormColar
                item={aberta.item}
                hoje={hoje}
                ocupado={ocupado}
                aoSalvar={(texto) =>
                  rodar(() => acaoColarCodigo(aberta.item.takeatId!, texto, aberta.item.titulo, aberta.item.valor))
                }
              />
            ) : aberta.item.takeatId !== null ? (
              <FormBaixa
                item={aberta.item}
                bancos={bancos}
                formas={formas}
                contaPadrao={contaPadrao}
                hoje={hoje}
                ocupado={ocupado}
                aoConfirmar={(d) =>
                  rodar(
                    () => acaoPaguei(aberta.item.takeatId!, { ...d, titulo: aberta.item.titulo, valor: aberta.item.valor }),
                    () => pagou(aberta.item, d.dia),
                  )
                }
              />
            ) : (
              <FormPagueiPainel
                item={aberta.item}
                bancos={bancos}
                contaPadrao={contaPadrao}
                hoje={hoje}
                ocupado={ocupado}
                aoConfirmar={(d) =>
                  rodar(
                    () => acaoPagueiPainel(aberta.item.painelId!, d),
                    () => pagou(aberta.item, d.dia),
                  )
                }
              />
            )}
            {erro ? (
              <p role="alert" className="p-aviso p-aviso-erro">
                {erro}
              </p>
            ) : null}
            <button
              type="button"
              className="p-btn p-btn-secundario w-full"
              onClick={() => janela.current?.close()}
              disabled={ocupado}
            >
              Cancelar
            </button>
          </div>
        ) : null}
      </dialog>
    </>
  );
}

function Titulo({ titulo, item }: { titulo: string; item: Item }) {
  return (
    <div>
      <h2 className="font-display text-xl">{titulo}</h2>
      <p className="mt-1 text-sm text-cafe">
        {item.titulo} · <strong className="text-tinta">{reais(item.valor)}</strong>
        {item.data ? ` · ${item.formaPainel && item.formaPainel !== "boleto" ? "combinado para" : "vence"} ${ddmm(item.data)}` : ""}
      </p>
    </div>
  );
}

/** Baixa na Takeat: a conta já está lá. */
function FormBaixa(props: {
  item: Item;
  bancos: Opcao[];
  formas: Opcao[];
  contaPadrao: number;
  hoje: string;
  ocupado: boolean;
  aoConfirmar: (d: { dia: string; contaId: number; formaId: number | null }) => void;
}) {
  const { item, bancos, formas, contaPadrao, hoje, ocupado } = props;
  const tipo = lerCodigo(item.codigo, hoje).tipo;
  return (
    <form
      className="space-y-4"
      action={(form) => {
        const forma = Number(form.get("forma"));
        props.aoConfirmar({
          dia: String(form.get("dia")),
          contaId: Number(form.get("conta")),
          formaId: forma > 0 ? forma : null,
        });
      }}
    >
      <Titulo titulo="Confirmar pagamento" item={item} />
      <label className="block">
        <span className="p-rotulo">Saiu de qual conta</span>
        <select name="conta" className="p-campo mt-1 w-full" defaultValue={item.contaId ?? contaPadrao} required>
          {bancos.map((b) => (
            <option key={b.id} value={b.id}>
              {b.nome}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="p-rotulo">Forma</span>
        <select name="forma" className="p-campo mt-1 w-full" defaultValue={formaSugerida(item, tipo, formas) ?? 0}>
          <option value={0}>Não informar</option>
          {formas.map((f) => (
            <option key={f.id} value={f.id}>
              {f.nome}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="p-rotulo">Dia em que pagou</span>
        <input
          type="date"
          name="dia"
          className="p-campo mt-1 w-full"
          defaultValue={item.pagaAqui ?? hoje}
          max={hoje}
          min={somarDias(hoje, -60)}
          required
        />
      </label>
      <button type="submit" className="p-btn p-btn-primario w-full" disabled={ocupado}>
        {ocupado ? "Gravando na Takeat…" : "Confirmar pagamento"}
      </button>
    </form>
  );
}

/** Conta lançada no painel: o pagamento fica aqui até a sessão da semana. */
function FormPagueiPainel(props: {
  item: Item;
  bancos: Opcao[];
  contaPadrao: number;
  hoje: string;
  ocupado: boolean;
  aoConfirmar: (d: {
    forma: Forma;
    dia: string;
    contaId: number | null;
    chequeNumero?: string;
    bomPara?: string;
    origem?: "sangria" | "outro";
  }) => void;
}) {
  const { item, bancos, contaPadrao, hoje, ocupado } = props;
  const [forma, setForma] = useState<Forma>(item.formaPainel ?? "pix");
  return (
    <form
      className="space-y-4"
      action={(form) => {
        props.aoConfirmar({
          forma,
          dia: String(form.get("dia")),
          contaId: forma === "dinheiro" ? null : Number(form.get("conta")),
          ...(forma === "cheque"
            ? { chequeNumero: String(form.get("numero")), bomPara: String(form.get("bompara")) }
            : {}),
          ...(forma === "dinheiro" ? { origem: form.get("origem") === "sangria" ? "sangria" : "outro" } : {}),
        });
      }}
    >
      <Titulo titulo="Confirmar pagamento" item={item} />
      <fieldset>
        <legend className="p-rotulo">Forma</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {FORMAS.map((f) => (
            <button key={f} type="button" className="p-chip" aria-pressed={forma === f} onClick={() => setForma(f)}>
              {ROTULO_FORMA[f]}
            </button>
          ))}
        </div>
      </fieldset>

      {forma === "cheque" ? (
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="p-rotulo">Nº do cheque</span>
            <input name="numero" inputMode="numeric" pattern="\d{1,12}" className="p-campo mt-1 tabular-nums" required />
          </label>
          <label className="block">
            <span className="p-rotulo">Bom para</span>
            <input
              type="date"
              name="bompara"
              className="p-campo mt-1"
              defaultValue={item.compensa ?? (item.data && item.data > hoje ? item.data : hoje)}
              min={somarDias(hoje, -60)}
              required
            />
          </label>
        </div>
      ) : null}

      {forma === "dinheiro" ? (
        <fieldset className="space-y-2">
          <legend className="p-rotulo">De onde saiu o dinheiro</legend>
          <label className="p-cartao flex items-start gap-3 p-3">
            <input type="radio" name="origem" value="sangria" required className="mt-1" />
            <span>
              <span className="block font-semibold">Do caixa do restaurante (sangria)</span>
              <span className="block text-sm text-cafe">Já entra na Takeat como Caixa Diário. Não sobe de novo.</span>
            </span>
          </label>
          <label className="p-cartao flex items-start gap-3 p-3">
            <input type="radio" name="origem" value="outro" className="mt-1" />
            <span>
              <span className="block font-semibold">De outro lugar</span>
              <span className="block text-sm text-cafe">Sobe para a Takeat na sessão da semana.</span>
            </span>
          </label>
        </fieldset>
      ) : (
        <label className="block">
          <span className="p-rotulo">Saiu de qual conta</span>
          <select name="conta" className="p-campo mt-1 w-full" defaultValue={contaPadrao} required>
            {bancos.map((b) => (
              <option key={b.id} value={b.id}>
                {b.nome}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="block">
        <span className="p-rotulo">{forma === "cheque" ? "Dia em que entregou o cheque" : "Dia em que pagou"}</span>
        <input
          type="date"
          name="dia"
          className="p-campo mt-1 w-full"
          // cheque lançado com dia de entrega que já passou: esse é o dia
          defaultValue={item.compensa && item.data && item.data <= hoje ? item.data : hoje}
          max={hoje}
          min={somarDias(hoje, -60)}
          required
        />
      </label>

      <p className="text-sm text-cafe">
        {item.aguardandoNota
          ? "Com nota: quem vai para a Takeat é a nota, quando chegar pelo Manifesto."
          : forma === "cheque"
            ? "O cheque conta como saída da conta no bom para. Sobe para a Takeat na sessão da semana."
            : "Sobe para a Takeat na sessão da semana."}
      </p>

      <button type="submit" className="p-btn p-btn-primario w-full" disabled={ocupado}>
        {ocupado ? "Gravando…" : "Confirmar pagamento"}
      </button>
    </form>
  );
}

/** Código colado aqui para uma conta da Takeat que veio sem. */
function FormColar(props: { item: Item; hoje: string; ocupado: boolean; aoSalvar: (texto: string) => void }) {
  const { item, hoje, ocupado } = props;
  const [texto, setTexto] = useState(item.codigoAqui ? item.codigo : "");
  const [erroFoto, setErroFoto] = useState("");
  const lido = lerCodigo(texto, hoje);
  const diferencas = [
    lido.valor !== null && Math.abs(lido.valor - item.valor) > 0.009 ? `diz ${reais(lido.valor)}` : "",
    lido.vencimento !== null && item.data && lido.vencimento !== item.data ? `vence em ${ddmm(lido.vencimento)}` : "",
  ].filter(Boolean);

  async function colar() {
    try {
      setTexto((await navigator.clipboard.readText()).trim());
    } catch {
      // sem permissão: a pessoa cola à mão no campo
    }
  }

  return (
    <form className="space-y-4" action={() => props.aoSalvar(texto)}>
      <Titulo titulo="Código para pagar" item={item} />
      <label className="block">
        <span className="p-rotulo">Código do boleto, chave Pix ou Pix copia e cola</span>
        <textarea
          className="p-campo mt-1 min-h-0 font-mono text-sm"
          rows={3}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="p-btn p-btn-secundario" onClick={colar}>
          Colar
        </button>
        <LerDaFoto
          aoLer={(linha) => {
            setErroFoto("");
            setTexto(linha);
          }}
          aoErro={setErroFoto}
        />
      </div>
      {erroFoto ? <p className="p-aviso p-aviso-alerta">{erroFoto}</p> : null}
      {lido.tipo !== "nenhum" ? (
        <p className="p-aviso p-aviso-ok">
          Lido: {ROTULO_CODIGO[lido.tipo]}
          {lido.valor !== null ? ` · ${reais(lido.valor)}` : ""}
          {lido.vencimento ? ` · vence ${ddmm(lido.vencimento)}` : ""}
        </p>
      ) : null}
      {diferencas.length ? (
        <p className="p-aviso p-aviso-alerta">Confira: o código {diferencas.join(" e ")}, diferente da conta.</p>
      ) : null}
      <p className="text-sm text-cafe">Fica guardado no painel. Na Takeat, a conta continua sem o código.</p>
      <button type="submit" className="p-btn p-btn-primario w-full" disabled={ocupado || (!texto.trim() && !item.codigoAqui)}>
        {ocupado ? "Gravando…" : texto.trim() || !item.codigoAqui ? "Salvar código" : "Tirar o código"}
      </button>
    </form>
  );
}

type PropsCartao = {
  item: Item;
  hoje: string;
  pagaEm?: string;
  copiado: boolean;
  ocupado: boolean;
  aoCopiar: (c: Item, texto: string) => void;
  aoAbrir: (c: Item, modo: Aberta["modo"]) => void;
  aoDesfazer: (c: Item) => void;
  aoApagar: (c: Item) => void;
  aoExcluir: (c: Item) => void;
  gestor: boolean;
  usuario: string;
};

function Cartao(props: PropsCartao) {
  const { item, hoje, pagaEm, copiado, ocupado, aoCopiar, aoAbrir, aoDesfazer, aoApagar, aoExcluir, gestor, usuario } = props;
  const codigo = lerCodigo(item.codigo, hoje);
  const atrasada = item.data !== null && item.data < hoje;
  const combinada = item.formaPainel !== null && item.formaPainel !== "boleto";
  const diferencas = [
    codigo.valor !== null && Math.abs(codigo.valor - item.valor) > 0.009 ? `diz ${reais(codigo.valor)}` : "",
    codigo.vencimento !== null && item.data && codigo.vencimento !== item.data ? `vence em ${ddmm(codigo.vencimento)}` : "",
  ].filter(Boolean);
  const subtitulo = item.descricao && item.descricao !== item.titulo ? item.descricao : null;
  const quando = !item.data
    ? "A programar"
    : item.compensa
      ? `${atrasada ? "Era para entregar" : "Entregar"} ${rotuloData(item.data)} · compensa ${ddmm(item.compensa)}`
      : `${combinada ? (atrasada ? "Era para" : "Pagar") : atrasada ? "Venceu" : "Vence"} ${rotuloData(item.data)}`;
  // funcionário apaga só o que ele mesmo lançou (o servidor confere)
  const podeApagar = item.painelId !== null && (gestor || item.lancadaPorUsuario === usuario);
  // conta da Takeat que não é do Nikola's: só o gestor tira do painel
  const podeExcluir = gestor && item.takeatId !== null && !item.pagaAqui;
  const botaoCodigo =
    codigo.tipo !== "nenhum" ? (
      <button type="button" className="p-btn p-btn-primario" onClick={() => aoCopiar(item, codigo.copiar)}>
        {copiado ? "Copiado ✓" : codigo.tipo === "pix" || codigo.tipo === "chave" ? "Copiar Pix" : "Copiar código"}
      </button>
    ) : item.takeatId !== null ? (
      <button type="button" className="p-btn p-btn-secundario" onClick={() => aoAbrir(item, "colar")} disabled={ocupado}>
        Colar código
      </button>
    ) : null;
  // cheque e dinheiro não têm o que copiar
  const semCodigoPrevisto = item.formaPainel === "cheque" || item.formaPainel === "dinheiro";

  if (pagaEm)
    return (
      <li className="p-cartao flex items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="truncate font-semibold">{item.titulo}</p>
          <p className="text-sm text-[var(--color-verde-escuro)]">
            Pago em {ddmm(pagaEm)} · {reais(item.valor)}
          </p>
        </div>
        <button type="button" className="p-btn p-btn-fantasma p-btn-sm" onClick={() => aoDesfazer(item)} disabled={ocupado}>
          Desfazer
        </button>
      </li>
    );

  return (
    <li className="p-cartao p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold leading-snug">{item.titulo}</p>
          {subtitulo ? <p className="mt-0.5 text-sm text-cafe">{subtitulo}</p> : null}
        </div>
        <p className={`shrink-0 text-lg font-semibold tabular-nums ${atrasada ? "text-[var(--p-vermelho)]" : ""}`}>
          {reais(item.valor)}
        </p>
      </div>

      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-cafe">
        <span className={atrasada ? "font-semibold text-[var(--p-vermelho)]" : ""}>{quando}</span>
        {item.forma ? <span className="p-selo">{item.forma}</span> : null}
        {item.nota ? (
          <span className="p-selo">Nota {item.nota}</span>
        ) : item.aguardandoNota ? (
          <span className="p-selo p-selo-ambar">Aguardando nota</span>
        ) : (
          <span className="p-selo">Sem nota</span>
        )}
      </p>
      {item.categorias.length ? (
        <p className="mt-1 text-xs text-cafe">
          {item.categorias[0]}
          {item.categorias.length > 1 ? ` e mais ${item.categorias.length - 1}` : ""}
          {item.lancadaPor ? ` · lançada no painel por ${item.lancadaPor}` : ""}
        </p>
      ) : null}

      {item.pagaAqui ? (
        <p className="p-aviso p-aviso-alerta mt-3">
          Paga pelo painel em {ddmm(item.pagaAqui)}. Falta a baixa na Takeat{gestor ? ": toque em Paguei" : ""}.
        </p>
      ) : null}

      {codigo.tipo === "nenhum" ? (
        semCodigoPrevisto ? null : (
          <p className="mt-3 text-sm text-cafe">
            {item.takeatId !== null ? "Veio sem código para pagar." : "Sem chave Pix."}
          </p>
        )
      ) : (
        <div className="mt-3 rounded-[var(--p-raio-sm)] bg-creme px-3 py-2">
          <p className="text-xs font-semibold text-cafe">
            {ROTULO_CODIGO[codigo.tipo]}
            {item.codigoAqui ? " · colado no painel" : ""}
          </p>
          <p className="mt-0.5 break-all font-mono text-sm">{codigo.copiar}</p>
        </div>
      )}

      {diferencas.length ? (
        <p className="p-aviso p-aviso-alerta mt-3">
          Confira antes de pagar: o código {diferencas.join(" e ")}, diferente da conta lançada.
        </p>
      ) : null}

      {gestor ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {botaoCodigo}
          <button
            type="button"
            className={`p-btn p-btn-secundario ${botaoCodigo ? "" : "col-span-2"}`}
            onClick={() => aoAbrir(item, "pagar")}
            disabled={ocupado}
          >
            Paguei
          </button>
        </div>
      ) : botaoCodigo ? (
        <div className="mt-3 grid">{botaoCodigo}</div>
      ) : null}
      {copiado ? <p className="mt-2 text-sm text-cafe">Agora abra o app do banco e cole.</p> : null}
      {item.codigoAqui || item.painelId !== null || podeExcluir ? (
        <div className="mt-2 flex justify-end gap-1">
          {item.painelId !== null ? (
            <Link href={`/contas/nova?editar=${item.painelId}`} className="p-btn p-btn-fantasma p-btn-sm">
              Editar
            </Link>
          ) : null}
          {item.codigoAqui ? (
            <button type="button" className="p-btn p-btn-fantasma p-btn-sm" onClick={() => aoAbrir(item, "colar")} disabled={ocupado}>
              Trocar o código
            </button>
          ) : null}
          {podeExcluir ? (
            <button type="button" className="p-btn p-btn-fantasma p-btn-sm" onClick={() => aoExcluir(item)} disabled={ocupado}>
              Excluir do painel
            </button>
          ) : null}
          {podeApagar ? (
            <button type="button" className="p-btn p-btn-fantasma p-btn-sm" onClick={() => aoApagar(item)} disabled={ocupado}>
              Apagar
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
