// Step E2b of docs/plotter/plan.md: the PDF written from the display list. Every item kind becomes its content
// operators (balanced q/Q and BT/ET, no NaN or infinity), alpha goes through ExtGStates, images carry an SMask, text
// is only pdf-lib hex strings (hostile text never reaches the stream as operators), every render fixture writes a file
// pdf-lib reads back, and the page is as wide as the physical size preset says.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as pdfLib from '@cantoo/pdf-lib';
import { EXPORT_PRESETS, presetSetup, setupLayout } from '../exportPresets';
import { exportPlotPdf } from '../exportPdf';
import { renderFixtures } from '../render/renderFixtures';
import type { DisplayList } from './display';
import { exportDisplayList } from './export';
import { PdfFonts, writeDisplayListPdf } from './pdf';

const FIXTURES = renderFixtures();
const font = { weight: '500', size: 10, family: '"Inter Variable", sans-serif' };
const bold = { weight: 'bold', size: 12, family: '"Times New Roman", serif' };

async function write(list: DisplayList): Promise<{ content: string; bytes: Uint8Array; doc: pdfLib.PDFDocument }> {
  const doc = await pdfLib.PDFDocument.create();
  const fonts = new PdfFonts(doc, pdfLib);
  const { content } = writeDisplayListPdf(doc, list, fonts);
  return { content, bytes: await doc.save(), doc };
}

/** The content stream's problems: unbalanced q/Q or BT/ET, NaN/Infinity, exponents, text outside hex strings. */
function contentProblems(content: string): string[] {
  const out: string[] = [];
  let q = 0;
  let bt = 0;
  const bare = content.replace(/<[0-9A-Fa-f]*>/g, ' <hex> ');
  for (const tok of bare.split(/\s+/)) {
    if (tok === 'q') q++;
    else if (tok === 'Q' && --q < 0) out.push('Q without q');
    else if (tok === 'BT') bt++;
    else if (tok === 'ET' && --bt < 0) out.push('ET without BT');
  }
  if (q !== 0) out.push(`${q} q left open`);
  if (bt !== 0) out.push(`${bt} BT left open`);
  if (/NaN|Infinity|(?<![\w/-])\d+(\.\d+)?[eE][-+]?\d/.test(bare)) out.push('NaN, infinity or an exponent');
  if (/[()]/.test(bare)) out.push('a literal string');
  for (const m of content.matchAll(/(\S+) Tj/g)) if (!/^<[0-9A-F]*>$/.test(m[1])) out.push(`Tj of ${m[1]}`);
  return out;
}

test('every item kind is written as its content operators', async () => {
  const rich = 'V_{out} \\mu';
  const list: DisplayList = {
    width: 400,
    height: 300,
    items: [
      { k: 'rect', x: 0, y: 0, w: 400, h: 300, fill: '#ffffff' },
      { k: 'rect', x: 10, y: 10, w: -5, h: 20, fill: 'rgba(255, 0, 0, 0.5)', stroke: { color: '#000', width: 1, dash: [4, 2] } },
      { k: 'rect', x: 0, y: 0, w: 10, h: 10, clear: true },
      { k: 'path', xy: new Float64Array([0, 0, 10, 10, 20, 0, NaN, 5, 30, 30]), starts: [0, 2], close: true, fill: '#00ff00', stroke: { color: '#123456', width: 2 }, alpha: 0.4 },
      { k: 'path', xy: new Float64Array([0, 0, 5, 5, 6, 6, 7, 7]), segments: true, stroke: { color: 'red', width: 1 } },
      { k: 'rrect', x: 20, y: 20, w: 80, h: 40, r: 6, fill: '#ffffff', stroke: { color: '#333', width: 1 }, shadow: { color: 'rgba(0,0,0,0.3)', blur: 8, offsetY: 2 } },
      { k: 'text', text: 'Left', x: 5, y: 5, font, color: '#111', align: 'left', baseline: 'top' },
      { k: 'text', text: 'Turned', x: 50, y: 50, font: bold, color: '#222', align: 'center', baseline: 'middle', rotate: Math.PI / 2 },
      { k: 'text', text: 'A much too long label', x: 90, y: 90, font, color: '#333', align: 'right', baseline: 'bottom', maxWidth: 20 },
      { k: 'text', text: rich, x: 100, y: 100, font, color: '#444', align: 'left', baseline: 'middle', rich: true },
      { k: 'text', text: 'ΔY = 5 Ω', x: 100, y: 120, font, color: '#444', align: 'left', baseline: 'middle' },
      { k: 'markers', shape: 'circle', xy: new Float64Array([10, 10, 20, 20]), size: 3, color: '#f00' },
      { k: 'markers', shape: 'square', xy: new Float64Array([10, 10]), size: 3, color: '#f00' },
      { k: 'markers', shape: 'triangle', xy: new Float64Array([10, 10]), size: 3, color: '#f00' },
      { k: 'markers', shape: 'diamond', xy: new Float64Array([10, 10]), size: 3, color: '#f00' },
      { k: 'markers', shape: 'cross', xy: new Float64Array([10, 10]), size: 3, color: '#f00', dash: [2, 2] },
      { k: 'image', x: 0, y: 0, w: 40, h: 20, width: 2, height: 1, pixels: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 128]) },
      { k: 'clip', x: 0, y: 0, w: 50, h: 50, items: [{ k: 'rect', x: 0, y: 0, w: 100, h: 100, fill: '#00f' }] },
    ],
  };
  const { content, bytes, doc } = await write(list);
  assert.deepEqual(contentProblems(content), []);
  assert.match(content, /^q 0\.75 0 0 -0\.75 0 225 cm/, 'figure units to points, y down');
  assert.match(content, /\b5 10 5 20 re\b/, 'a negative width is normalised');
  assert.match(content, /\[4 2\] 0 d/, 'dash');
  assert.match(content, /\/GS\S* gs/, 'alpha through an ExtGState');
  assert.match(content, /\nh\nB\n/, 'closed path filled then stroked');
  assert.match(content, /0 0 m 5 5 l\n6 6 m 7 7 l\nS/, 'segments');
  assert.equal((content.match(/ c$/gm) ?? []).length >= 8, true, 'rounded corners as cubics (card and shadow)');
  assert.match(content, /BT 0 1 1 0 \S+ \S+ Tm/, 'rotated text matrix (a quarter turn clockwise on screen)');
  assert.match(content, /\d+(\.\d+)? Tz/, 'squeezed with Tz');
  assert.match(content, /-?\d+(\.\d+)? Ts/, 'rich text rise');
  assert.match(content, /\/Symbol\S* \d+(\.\d+)? Tf/, 'Greek letters in Symbol');
  assert.match(content, /\/Im\S* Do/, 'image');
  assert.match(content, /0 0 50 50 re W n/, 'clip');
  const raw = Buffer.from(bytes).toString('latin1');
  assert.match(raw, /\/SMask/, 'the image has a soft mask');
  assert.match(raw, /\/ca 0\.4/, 'fill alpha');
  const back = await pdfLib.PDFDocument.load(bytes);
  assert.equal(back.getPageCount(), 1);
  assert.deepEqual(back.getPage(0).getSize(), { width: 300, height: 225 });
  assert.equal(doc.getPageCount(), 1);
});

test('hostile text reaches the stream only as hex strings', async () => {
  const evil = ') Tj /JavaScript (app.alert(1)) Tj ET BT <41> Tj \\) \u0000\u001b😀';
  const { content, bytes } = await write({
    width: 200,
    height: 100,
    items: [
      { k: 'text', text: evil, x: 5, y: 5, font, color: '#000', align: 'left', baseline: 'top' },
      { k: 'text', text: `V_{${evil}}`, x: 5, y: 50, font, color: '#000', align: 'center', baseline: 'top', rich: true },
      { k: 'text', text: 'x', x: 5, y: 5, font, color: ') rg /JavaScript', align: 'left', baseline: 'top' },
    ],
  });
  assert.deepEqual(contentProblems(content), []);
  assert.doesNotMatch(content, /JavaScript|alert/);
  assert.doesNotMatch(Buffer.from(bytes).toString('latin1'), /JavaScript|alert/);
  await pdfLib.PDFDocument.load(bytes);
});

test('every render fixture: balanced, finite, every drawn item written, readable by pdf-lib', async () => {
  for (const fx of FIXTURES) {
    const doc = await pdfLib.PDFDocument.create();
    const fonts = new PdfFonts(doc, pdfLib);
    const { list } = exportDisplayList(fx.traces, fx.figure, fx.cursors, fx.width, fx.transparentBg ?? false, fx.isSiteDark ?? false, { measure: fonts.measure });
    const { content } = writeDisplayListPdf(doc, list, fonts);
    assert.deepEqual(contentProblems(content), [], fx.name);
    assert.ok(content.includes('Tj'), `${fx.name}: text`);
    const back = await pdfLib.PDFDocument.load(await doc.save());
    const { width, height } = back.getPage(0).getSize();
    assert.ok(Math.abs(width - fx.width * 0.75) < 0.01 && Math.abs(height - list.height * 0.75) < 0.01, `${fx.name}: page size`);
  }
});

test('the page is as large as the publication preset (E3b), its text the preset points; text is measured in the fonts the file shows', async () => {
  const fx = FIXTURES.find((f) => f.name === 'line')!;
  for (const p of EXPORT_PRESETS) {
    const L = setupLayout(presetSetup(p.id), fx.figure.aspectRatio);
    const bytes = await exportPlotPdf(fx.traces, fx.figure, fx.cursors, { widthPt: L.widthPt, heightPt: L.heightPt, ptPerUnit: L.ptPerUnit, textSize: L.textSize, lineWidth: L.lineWidth, pdfLib });
    const { width, height } = (await pdfLib.PDFDocument.load(bytes)).getPage(0).getSize();
    assert.ok(Math.abs(width - L.widthPt) < 0.01, `${p.id}: width ${width}`);
    assert.ok(Math.abs(height - L.heightPt) <= L.ptPerUnit, `${p.id}: height ${height} for ${L.heightPt}`);
  }
  const doc = await pdfLib.PDFDocument.create();
  const fonts = new PdfFonts(doc, pdfLib);
  const helv = doc.embedStandardFont(pdfLib.StandardFonts.Helvetica);
  assert.equal(fonts.measure('Hello', '500 10px "Inter Variable", sans-serif'), helv.widthOfTextAtSize('Hello', 10));
  const courier = fonts.measure('abc', '10px "JetBrains Mono", monospace');
  assert.ok(Math.abs(courier - 18) < 1e-9, 'monospace is Courier, 0.6 em');
  assert.ok(fonts.measure('µs', 'bold 10px Inter') > 0 && fonts.measure('Δ', '10px Inter') > 0);
});

test('a caption (FFT E1b): its lines are text in the PDF, at the preset\'s text size, under the X label', async () => {
  const fx = FIXTURES.find((f) => f.name === 'line')!;
  const caption = 'Single DFT, N = 65 536, fs = 1 MHz; Hann window, ENBW 1.5 bins (22.9 Hz); band 10 Hz to 500 kHz; dBFS on the tone scale.';
  const hex = (s: string) => [...s].map((c) => c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')).join('');
  for (const id of ['ieee-single', 'acs-double'] as const) {
    const L = setupLayout(presetSetup(id), fx.figure.aspectRatio);
    const doc = await pdfLib.PDFDocument.create();
    const fonts = new PdfFonts(doc, pdfLib);
    const opts = { measure: fonts.measure, textSize: L.textSize, height: L.heightU };
    const { list } = exportDisplayList(fx.traces, { ...fx.figure, caption }, fx.cursors, L.widthU, false, false, opts);
    const lines = list.items.filter((i) => i.k === 'text' && i.font.weight === '400' && i.baseline === 'top' && i.align === 'left');
    assert.ok(lines.length >= (id === 'ieee-single' ? 2 : 1), `${id}: ${lines.length} caption lines`);
    const { content } = writeDisplayListPdf(doc, list, fonts, L.ptPerUnit);
    for (const l of lines) {
      if (l.k !== 'text') continue;
      assert.ok(content.includes(`<${hex(l.text)}> Tj`), `${id}: ${l.text}`);
      assert.ok(l.font.size >= L.textSize! - 1e-9, `${id}: ${l.font.size} units`);
    }
    assert.deepEqual(contentProblems(content), [], id);
    // The X label's bottom is above the first caption line.
    const label = list.items.find((i) => i.k === 'text' && i.text === fx.figure.xLabel);
    if (label && label.k === 'text' && lines[0].k === 'text') assert.ok(label.y < lines[0].y, `${id}: label ${label.y}, caption ${lines[0].y}`);
    await pdfLib.PDFDocument.load(await doc.save());
  }
});
