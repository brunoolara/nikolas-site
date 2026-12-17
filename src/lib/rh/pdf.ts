// O texto de cada página de um PDF da Omni e a página solta de cada recibo.

import "server-only";
import { extractText, getDocumentProxy } from "unpdf";
import { PDFDocument } from "pdf-lib";

export async function textoDasPaginas(pdf: Uint8Array): Promise<string[]> {
  // o pdfjs pode ficar com o buffer: lê de uma cópia
  const doc = await getDocumentProxy(pdf.slice());
  const { text } = await extractText(doc, { mergePages: false });
  return text;
}

/** Um PDF só com estas páginas do original (índices a partir de 0). */
export async function separarPaginas(pdf: Uint8Array, paginas: number[]): Promise<Uint8Array> {
  const origem = await PDFDocument.load(pdf);
  const novo = await PDFDocument.create();
  for (const p of await novo.copyPages(origem, paginas)) novo.addPage(p);
  return novo.save();
}
