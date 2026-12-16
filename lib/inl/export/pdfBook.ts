/**
 * E4b (D88, D90): "One PDF": the batch's figures as one document, a page per figure, each page copied from the
 * figure's own PDF (figures.ts' `figurePdf`) with `@cantoo/pdf-lib`, so it keeps its size, its vectors and its
 * embedded font subsets. pdf-lib is loaded with `await import` here, as figures.ts does, so nothing of it is in the
 * page's first load. `onPage` is awaited after each page is copied: the batch runner yields there, so a book of 64
 * figures never holds the page for long, and stops there when it is cancelled (a thrown error ends the book).
 */

export interface PdfBookOptions {
  title?: string;
  /** Called after each page (1-based) is copied; may throw to stop. */
  onPage?: (page: number, of: number) => void | Promise<void>;
}

/** The pages of every PDF in `pdfs`, in order, as one PDF. */
export async function pdfBook(pdfs: readonly Uint8Array[], o: PdfBookOptions = {}): Promise<Uint8Array> {
  const lib = await import('@cantoo/pdf-lib');
  const book = await lib.PDFDocument.create();
  if (o.title) book.setTitle(o.title.slice(0, 200));
  book.setCreator('INL & DNL analyser, yotasage.github.io');
  book.setProducer('pdf-lib');
  for (let i = 0; i < pdfs.length; i++) {
    const src = await lib.PDFDocument.load(pdfs[i], { updateMetadata: false });
    const pages = await book.copyPages(src, src.getPageIndices());
    for (const p of pages) book.addPage(p);
    await o.onPage?.(i + 1, pdfs.length);
  }
  // Without object streams, as figures.ts: the font and page dictionaries stay plain text.
  return book.save({ useObjectStreams: false });
}

/** The size in points of every page of a PDF (for checks and the status line). */
export async function pdfPageSizes(pdf: Uint8Array): Promise<Array<{ width: number; height: number }>> {
  const lib = await import('@cantoo/pdf-lib');
  const doc = await lib.PDFDocument.load(pdf, { updateMetadata: false });
  return doc.getPages().map((p) => p.getSize());
}
