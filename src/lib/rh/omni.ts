// Leitura dos PDFs da folha que a Omni (contabilidade) manda, a partir do
// texto de cada página. Sem código de servidor, para dar para testar fora.
//
// - Extrato ("Extrato Mensal", "Extrato 13° Adiantamento"…): várias pessoas
//   por página, cada uma com código, nome, CPF, proventos e descontos. Serve
//   para os valores; não é entregue a ninguém, porque mostra os colegas.
// - Recibo ("Recibo 13° Integral" e os holerites do mês): uma página por
//   pessoa, com o código e o nome. Cada página vira o holerite da pessoa.

export type LinhaExtrato = {
  codigo: string;
  nome: string;
  cpf: string;
  proventos: number;
  descontos: number;
  liquido: number;
};

export type PaginaRecibo = {
  /** Índice da página no PDF (0 = primeira). */
  pagina: number;
  codigo: string;
  nome: string;
  liquido: number | null;
};

/** "1.234,56" → 1234.56 */
export const numero = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
const centavos = (n: number) => Math.round(n * 100) / 100;

/** Primeira página que parece extrato (não recibo)? */
export const pareceExtrato = (paginas: string[]) => paginas.some((p) => /Empr\.:/.test(p) && /Proventos:/.test(p));
export const pareceRecibo = (paginas: string[]) => paginas.some((p) => /Nome do Funcion.rio/.test(p) && /Valor L.quido/.test(p));

/** O título do cálculo e a competência, para sugerir o nome do pagamento. */
export function cabecalhoExtrato(paginas: string[]): { calculo: string; competencia: string } | null {
  const t = paginas[0] ?? "";
  const calc = t.match(/C.lculo:\s*([^\n]+)/);
  // a competência fica sozinha na linha ("11/2026"); a emissão tem dia
  const comp = t.match(/^(\d{2})\/(\d{4})$/m);
  if (!calc || !comp) return null;
  return { calculo: calc[1].trim(), competencia: `${comp[2]}-${comp[1]}` };
}

export function lerExtrato(paginas: string[]): LinhaExtrato[] {
  const linhas: LinhaExtrato[] = [];
  for (const texto of paginas) {
    // cada pessoa começa na linha "CÓDIGO NOMEEmpr.:"
    const blocos = texto.split(/\n(?=\d+ [^\n]*?Empr\.:)/);
    for (const b of blocos) {
      const cab = b.match(/^(\d+) ([^\n]*?)Empr\.:/);
      const cpf = b.match(/(\d{3}\.\d{3}\.\d{3}-\d{2})/);
      const prov = b.match(/Proventos:\s*([\d.]+,\d{2})/);
      const desc = b.match(/Descontos:\s*([\d.]+,\d{2})/);
      if (!cab || !cpf || !prov || !desc) continue;
      const proventos = numero(prov[1]);
      const descontos = numero(desc[1]);
      linhas.push({
        codigo: cab[1],
        nome: cab[2].trim(),
        cpf: cpf[1].replace(/\D/g, ""),
        proventos,
        descontos,
        liquido: centavos(proventos - descontos),
      });
    }
  }
  return linhas;
}

export function lerRecibo(paginas: string[]): PaginaRecibo[] {
  const lista: PaginaRecibo[] = [];
  paginas.forEach((texto, pagina) => {
    const cab = texto.match(/CC:\n(\d+)\nC.digo\n([^\n]+)\nNome do Funcion/);
    if (!cab) return;
    // depois de "Declaro ter recebido…" vêm vencimentos, descontos e líquido;
    // só vale se a conta fecha (o texto do PDF às vezes sai em outra ordem)
    const tot = texto.match(/neste recibo\.\n([\d.]+,\d{2})\n([\d.]+,\d{2})\n([\d.]+,\d{2})/);
    let liquido: number | null = null;
    if (tot) {
      const [v, d, l] = [numero(tot[1]), numero(tot[2]), numero(tot[3])];
      if (Math.abs(v - d - l) < 0.011) liquido = l;
    }
    lista.push({ pagina, codigo: cab[1], nome: cab[2].trim(), liquido });
  });
  return lista;
}

const semAcento = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/**
 * O nome da equipe bate com o nome completo da Omni? Todas as palavras do
 * nome da equipe (com 3 letras ou mais) precisam estar no nome da Omni.
 */
export function nomeBate(daEquipe: string, daOmni: string): boolean {
  const omni = new Set(semAcento(daOmni).split(/\s+/));
  const palavras = semAcento(daEquipe)
    .split(/\s+/)
    .filter((p) => p.length >= 3);
  return palavras.length > 0 && palavras.every((p) => omni.has(p));
}
