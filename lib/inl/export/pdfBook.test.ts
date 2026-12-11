// Step E4b of docs/inl-dnl/milestones-7.md (D88, D90): One PDF. Three figures' PDFs at three page sizes become one
// document of three pages, each its figure's size, read back by pdf-lib.
import assert from 'node:assert/strict';
import test from 'node:test';
import { pdfBook, pdfPageSizes } from './pdfBook';

async function onePage(w: number, h: number, text: string): Promise<Uint8Array> {
  const lib = await import('@cantoo/pdf-lib');
  const doc = await lib.PDFDocument.create();
  const page = doc.addPage([w, h]);
  const font = await doc.embedFont(lib.StandardFonts.Helvetica);
  page.drawText(text, { x: 10, y: h / 2, size: 12, font });
  page.drawLine({ start: { x: 0, y: 0 }, end: { x: w, y: h }, thickness: 1 });
  return doc.save();
}

test('a three-figure book has three pages at the three sizes, in order', async () => {
  // IEEE one column, A4 portrait (the thesis page) and a 16:9 slide.
  const sizes: Array<[number, number]> = [[252, 189], [595.28, 841.89], [720, 405]];
  const pdfs = await Promise.all(sizes.map(([w, h], i) => onePage(w, h, `figure ${i + 1}`)));
  const pages: number[] = [];
  const book = await pdfBook(pdfs, { title: 'INL & DNL figures', onPage: (n, of) => void pages.push(n * 10 + of) });
  assert.deepEqual(pages, [13, 23, 33]);
  const got = await pdfPageSizes(book);
  assert.equal(got.length, 3);
  got.forEach((s, i) => {
    assert.ok(Math.abs(s.width - sizes[i][0]) < 1e-3 && Math.abs(s.height - sizes[i][1]) < 1e-3, `page ${i + 1}: ${s.width} x ${s.height}`);
  });
  const lib = await import('@cantoo/pdf-lib');
  const doc = await lib.PDFDocument.load(book);
  assert.equal(doc.getTitle(), 'INL & DNL figures');
});

test('an onPage that throws stops the book', async () => {
  const pdfs = [await onePage(100, 100, 'a'), await onePage(200, 100, 'b')];
  await assert.rejects(pdfBook(pdfs, { onPage: () => { throw new Error('cancelled'); } }), /cancelled/);
});
