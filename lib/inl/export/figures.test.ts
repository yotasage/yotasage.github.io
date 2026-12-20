// P6b-2 (D54): figures at an export setup. For every golden case: the Default preset's SVG and PDF equal the files of
// the code before P6b-2 (kept below as `legacy`), and the IEEE one-column SVG and PDF are 252 × 180 pt with their tick
// text at 8 pt, read back from the files. Set INL_FIG_OUT to a folder to also write every case's IEEE SVG there (the
// contact sheet of docs/inl-dnl/notes-P6b-2.md).
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { defaultSetup, presetSetup, type ExportSetup } from '../../plotter/exportPresets';
import { setFontFileLoader, type PubFontSet } from '../../plotter/fonts/load';
import { SvgPubFonts } from '../../plotter/fonts/svg';
import { PdfFonts, writeDisplayListPdf } from '../../plotter/scene/pdf';
import type { DisplayList } from '../../plotter/scene/list';
import { displayListSvg } from '../../plotter/scene/svg';
import { adcList } from '../chart/adc';
import { allanList, bitsList } from '../chart/arch';
import { compareList } from '../chart/compare';
import { auxList, driftModelList } from '../chart/driftfit';
import { overviewChart } from '../chart/overview';
import { resultsList } from '../chart/results';
import { LIGHT_THEME, type ChartTheme } from '../chart/theme';
import { goldenCases } from '../plot/goldenCases';
import { PNG_SCALE, PT_PER_UNIT, figureBlob, figureLayout, pdfGlyphs, pubFont, roughMeasure, scaleLines, widestTrace, type FigureSize, type FigureSource } from './figures';
import type { FigureInput } from './pyspec/index';
import { settlingBuilt } from './pyspec/settling';

const root = process.cwd();
setFontFileLoader(async (f) => new Uint8Array(readFileSync(join(root, 'node_modules', ...f.pkg.split('/'), 'files', f.file))));

/** A golden case's chart at `size` with `theme`, through its family's builder. */
function listOf(k: FigureInput, theme: ChartTheme, s: FigureSize): DisplayList {
  const at = <T extends object>(i: T): T => ({ ...i, theme, width: s.width, height: s.height });
  switch (k.family) {
    case 'results': return resultsList(at(k.input)).list;
    case 'adc': return adcList(at(k.input)).list;
    case 'compare': return compareList(at(k.input)).list;
    case 'bits': return bitsList(at(k.input)).list;
    case 'allan': return allanList(at(k.input)).list;
    case 'drift-model': return driftModelList(at(k.input)).list;
    case 'aux': return auxList(at(k.input)).list;
    case 'sweep': return overviewChart(at(k.input)).list;
    case 'settling': return settlingBuilt(at(k.input)).list;
    case 'stack': throw new Error('no stack among the golden cases');
  }
}

const sources = (): { name: string; src: FigureSource }[] =>
  goldenCases().map((c) => {
    const k = c.input!();
    return { name: c.name, src: { size: { width: k.input.width, height: k.input.height }, build: (th, s) => listOf(k, th, s) } };
  });

// The code before P6b-2 (lib/inl/export/figures.ts at 65047b4b): the chart at its own size, 0.8 pt a unit.
const legacySvg = (list: DisplayList, set: PubFontSet) =>
  displayListSvg(list, { measure: set.measureWith(roughMeasure), fonts: new SvgPubFonts(set), idPrefix: 'inl', sizePt: { w: list.width * 0.8, h: list.height * 0.8 } });
async function legacyPdf(list: DisplayList, set: PubFontSet, title: string): Promise<Uint8Array> {
  const lib = await import('@cantoo/pdf-lib');
  const doc = await lib.PDFDocument.create();
  doc.setTitle(title.slice(0, 200));
  doc.setCreator('INL & DNL analyser, yotasage.github.io');
  doc.setProducer('pdf-lib');
  const fonts = new PdfFonts(doc, lib, set);
  // K17 (BL279): the one change since, on purpose: a step's arrow the font lacks written as an en dash.
  writeDisplayListPdf(doc, { ...list, items: pdfGlyphs(list.items, set) }, fonts, 0.8);
  fonts.finish();
  return doc.save({ useObjectStreams: false });
}

const bytesOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
const latin1 = (b: Uint8Array) => Buffer.from(b).toString('latin1');
/** The PDF without its creation and modification times (pdf-lib stamps the clock). */
const undated = (b: Uint8Array) => latin1(b).replace(/\/(CreationDate|ModDate) \(D:[^)]*\)/g, '/$1 ()');

/** Every Flate stream of a PDF, inflated. */
function streams(pdf: Uint8Array): string[] {
  const s = latin1(pdf);
  const out: string[] = [];
  const re = /\/FlateDecode[^]*?>>\s*stream\r?\n/g;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    const from = m.index + m[0].length;
    const to = s.indexOf('endstream', from);
    try {
      out.push(inflateSync(Buffer.from(s.slice(from, to), 'latin1')).toString('latin1'));
    } catch {
      // A stream that is not a page's (a font file whose end is padded): not ours to read.
    }
  }
  return out;
}

/** A PDF's page size (MediaBox) and its text sizes in points (each `Tf` under the page's `cm`). */
function pdfFacts(pdf: Uint8Array): { w: number; h: number; text: number[] } {
  const box = /\/MediaBox \[\s*(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)\s*\]/.exec(latin1(pdf));
  assert.ok(box, 'a MediaBox');
  const text: number[] = [];
  for (const c of streams(pdf)) {
    const cm = /^q ([\d.]+) 0 0 -[\d.]+ 0 [\d.]+ cm/m.exec(c);
    if (!cm) continue;
    for (const m of c.matchAll(/ ([\d.]+) Tf/g)) text.push(Number(m[1]) * Number(cm[1]));
  }
  return { w: Number(box[3]) - Number(box[1]), h: Number(box[4]) - Number(box[2]), text };
}

/** An SVG's size in points and its text sizes in points (each `<g font-size>` times points per viewBox unit). */
function svgFacts(svg: string): { w: number; h: number; text: number[] } {
  const head = /<svg [^>]*width="([\d.]+)pt" height="([\d.]+)pt" viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  assert.ok(head, 'an SVG sized in points');
  const k = Number(head[1]) / Number(head[3]);
  const text = [...svg.matchAll(/<g font-family="[^"]*" font-size="([\d.]+)"/g)].map((m) => Number(m[1]) * k);
  return { w: Number(head[1]), h: Number(head[2]), text };
}

const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

test('figureLayout: the Default is today\'s export; IEEE one column is 252 × 180 pt at 0.8 pt a unit, 600 dpi; the PNG at most 8192 px', () => {
  const own = { width: 760, height: 440 };
  for (const s of [null, defaultSetup()]) {
    const d = figureLayout(s, own);
    assert.deepEqual([d.widthU, d.heightU, d.ptPerUnit, d.pngScale, d.pngW, d.pngH, d.lineWidth, d.font], [760, 440, PT_PER_UNIT, PNG_SCALE, 1520, 880, undefined, 'stix']);
  }
  const i = figureLayout(presetSetup('ieee-single'), own);
  assert.ok(near(i.widthU * i.ptPerUnit, 252) && near(i.heightU * i.ptPerUnit, 180), 'IEEE one column 252 × 180 pt');
  assert.equal(i.ptPerUnit, 0.8);
  assert.equal(i.lineWidth, 1.25, 'the widest trace 1 pt');
  assert.deepEqual([i.dpi, i.pngW, i.pngH], [600, 2100, 1500]);
  assert.equal(figureLayout(presetSetup('thesis-a4'), own).font, 'cmu');
  assert.equal(figureLayout(presetSetup('slide-16x9'), own).ptPerUnit, 1.8);
  const big: ExportSetup = { ...presetSetup('ieee-double'), dpi: 1200 };
  const b = figureLayout(big, own);
  assert.ok(b.pngW <= 8192 && b.pngH <= 8192 && b.dpi < 1200, `capped at 8192 px (${b.pngW} × ${b.pngH} at ${b.dpi} dpi)`);
  // Without a text size the chart is scaled to the setup's width; without a height it keeps its aspect.
  const free = figureLayout({ ...presetSetup('custom'), widthPt: 380, heightPt: null, textPt: null, lineWidthPt: null }, own);
  assert.ok(near(free.widthU, 760) && near(free.heightU, 440) && near(free.ptPerUnit, 0.5));
});

test('scaleLines: every stroke times the factor; widestTrace reads only the plot areas\' paths', () => {
  const list: DisplayList = {
    width: 10, height: 10, items: [
      { k: 'rect', x: 0, y: 0, w: 1, h: 1, stroke: { color: '#000', width: 3 } },
      { k: 'clip', x: 0, y: 0, w: 5, h: 5, items: [{ k: 'path', xy: new Float64Array([0, 0, 1, 1]), stroke: { color: '#000', width: 2 } }] },
    ],
  };
  assert.equal(widestTrace(list.items), 2);
  const s = scaleLines(list.items, 0.5);
  assert.equal(s[0].k === 'rect' && s[0].stroke!.width, 1.5);
  assert.equal(s[1].k === 'clip' && s[1].items[0].k === 'path' && s[1].items[0].stroke!.width, 1);
  assert.equal(list.items[0].k === 'rect' && list.items[0].stroke!.width, 3, 'the input list is left as it was');
});

test('every golden case: the Default\'s SVG and PDF equal the code before P6b-2; IEEE one column is 252 × 180 pt with 8 pt ticks', async () => {
  const set = await pubFont();
  const th = { ...LIGHT_THEME, sans: set.css, mono: set.css };
  const ieee = presetSetup('ieee-single');
  const out = process.env.INL_FIG_OUT;
  if (out) mkdirSync(out, { recursive: true });
  let n = 0;
  let texts = 0;
  for (const { name, src } of sources()) {
    const own = src.build(th, src.size);
    assert.equal(await (await figureBlob(src, 'svg', name)).text(), legacySvg(own, set), `${name}: the Default SVG`);
    assert.equal(await (await figureBlob(src, 'svg', name, defaultSetup())).text(), legacySvg(own, set), `${name}: the Default preset's SVG`);
    const pdfNew = undated(await bytesOf(await figureBlob(src, 'pdf', name, defaultSetup())));
    assert.ok(pdfNew === undated(await legacyPdf(own, set, name)), `${name}: the Default PDF`);

    const svg = await (await figureBlob(src, 'svg', name, ieee)).text();
    const sf = svgFacts(svg);
    assert.ok(near(sf.w, 252, 1e-3) && near(sf.h, 180, 1e-3), `${name}: SVG ${sf.w} × ${sf.h} pt`);
    const pf = pdfFacts(await bytesOf(await figureBlob(src, 'pdf', name, ieee)));
    assert.ok(near(pf.w, 252, 1e-3) && near(pf.h, 180, 1e-3), `${name}: PDF ${pf.w} × ${pf.h} pt`);
    for (const [f, t] of [[sf, 'SVG'], [pf, 'PDF']] as const) {
      // The ticks are 10 units, 8 pt; only the drift model's run names are smaller (9.5 units). The writers name a
      // size only where it changes, so a size is seen, not counted.
      assert.ok(f.text.some((x) => near(x, 8, 1e-3)), `${name}: the ${t} has 8 pt text (${[...new Set(f.text)].join(', ')})`);
      const min = Math.min(...f.text);
      assert.ok(min >= 7.6 - 1e-3, `${name}: the ${t}'s smallest text is ${min} pt`);
      texts += f.text.length;
    }
    if (out) {
      writeFileSync(join(out, `${name}.svg`), svg);
      mkdirSync(join(out, 'default'), { recursive: true });
      writeFileSync(join(out, 'default', `${name}.svg`), legacySvg(own, set));
    }
    n++;
  }
  assert.ok(n >= 29, `${n} cases`);
  // The thesis preset draws in CMU Serif (STIX after it for what CMU lacks), at 1 pt a unit: 10 pt ticks.
  const first = sources()[0];
  const thesis = await (await figureBlob(first.src, 'svg', first.name, presetSetup('thesis-a4'))).text();
  assert.match(thesis, /font-family="[^"]*CMU Serif/, 'the thesis SVG in CMU Serif');
  assert.ok(svgFacts(thesis).text.some((x) => near(x, 10, 1e-3)), 'the thesis ticks at 10 pt');
  console.log(`figures: ${n} cases, Default SVG and PDF equal; IEEE SVG and PDF 252 × 180 pt, ${texts} text sizes read back, 8 pt ticks, none under 7.6 pt`);
});

test('K17 (BL279): a carry chart\'s PDF in STIX Two Text has no arrow left to the reader\'s Symbol font, and embeds every font', async () => {
  const c = sources().find((q) => q.name === 'dnl-owner-carries');
  assert.ok(c, 'the golden case with carry marks');
  const pdf = Buffer.from(await bytesOf(await figureBlob(c!.src, 'pdf', 'carries'))).toString('latin1');
  assert.ok(!/\/BaseFont\s*\/Symbol/.test(pdf), 'no Symbol font');
  const fonts = [...pdf.matchAll(/\/BaseFont\s*\/([A-Za-z0-9+_-]+)/g)].map((m) => m[1]);
  assert.ok(fonts.length > 0 && fonts.every((f) => /^[A-Z]{6}\+STIX/.test(f)), fonts.join(', '));
});
