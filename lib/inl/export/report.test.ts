import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { setFontFileLoader } from '../../plotter/fonts/load';
import type { DisplayItem, DisplayList } from '../../plotter/scene/list';
import { textItem } from '../../plotter/scene/list';
import { font, LIGHT_THEME } from '../chart/theme';
import { pdfGlyphs } from './figures';
import { chartRows, fit, morePages, moved, PAGE_H, PAGE_W, plainSpaces, reportHtml, reportPages, reportPdf, summaryRows, tileText, wrap, type ReportInput } from './report';
import { scriptText } from './script';

const measure = (text: string) => text.length * 5;

test('L9b report: A4 in figure units, wrapping and cutting to a width, items moved with their nested clips', () => {
  assert.ok(Math.abs(PAGE_W * 0.8 - 595.28) < 1e-9 && Math.abs(PAGE_H * 0.8 - 841.89) < 1e-9);
  assert.deepEqual(wrap('aa bb cc dd', 26, '', measure), ['aa bb', 'cc dd']);
  assert.deepEqual(wrap('one\ntwo', 100, '', measure), ['one', 'two']);
  const cut = fit('abcdefghij', 30, '', measure);
  assert.ok(cut.endsWith('…') && measure(cut) <= 30, cut);
  assert.equal(fit('abc', 30, '', measure), 'abc');
  const items: DisplayItem[] = [
    { k: 'path', xy: new Float64Array([1, 2, 3, 4]), stroke: { color: '#000', width: 1 } },
    { k: 'clip', x: 0, y: 0, w: 10, h: 10, items: [{ k: 'rect', x: 1, y: 1, w: 2, h: 2, fill: '#000' }] },
  ];
  const m = moved(items, 10, 20);
  assert.deepEqual(Array.from((m[0] as { xy: Float64Array }).xy), [11, 22, 13, 24]);
  const c = m[1] as Extract<DisplayItem, { k: 'clip' }>;
  assert.equal(c.x, 10);
  assert.equal((c.items[0] as { y: number }).y, 21);
  assert.equal((items[0] as { xy: Float64Array }).xy[0], 1, 'the original is untouched');
  assert.deepEqual(chartRows(3, 600), { rows: 3, h: 192 });
  assert.equal(chartRows(3, 300).rows, 2);
});

test('L9b script: the log names only as Python string literals, the counted runs and choices written in', () => {
  const py = scriptText({
    logs: [{ name: 'A"\n__import__("os")', runs: [1, 2, 3] }, { name: 'B', runs: null }], weights: 'visits', line: 'best', combine: 'normalised',
    written: '2026-12-08T10:00:00Z', commit: 'fa12b9e', url: 'https://yotasage.github.io/inl-dnl/main', visitsFile: 'A_B_visits.csv',
  });
  assert.ok(py.startsWith('#!/usr/bin/env python3'));
  assert.ok(py.includes(String.raw`    "A\"\n__import__(\"os\")": [1, 2, 3],`), 'the name as an escaped literal');
  assert.match(py, /"B": None,/);
  assert.match(py, /WEIGHTS = "visits"/);
  assert.match(py, /LINE = "best"/);
  assert.match(py, /COMBINE = "normalised"/);
  assert.ok(!/\n__import__/.test(py), 'no line of the script starts with the name');
  assert.match(py, /import numpy as np/);
  assert.ok(!/scipy/.test(py.replace(/"""[\s\S]*?"""/g, '')), 'numpy alone');
  const bad = scriptText({ logs: [], weights: 'readings', line: 'terminal', combine: 'pooled', written: 'x\nimport os', commit: 'zz\n', url: '', visitsFile: 'v.csv' });
  assert.ok(!/\nimport os/.test(bad) && /page commit unknown/.test(bad));
});

test('L9b report: the summary table lines tiles up by key, and text the font lacks is replaced', () => {
  const rows = summaryRows([
    { name: 'A − B', colour: '#009E73', charts: [], tiles: [{ k: 'lsb', label: 'LSB', value: '1 mV' }, { k: 'cm', label: 'Common mode', value: '−3 V' }] },
    { name: 'A', colour: '#0072B2', charts: [], tiles: [{ k: 'lsb', label: 'LSB', value: '2 mV' }, { k: 'dnl', label: 'Max |DNL|', value: '−0.2 LSB', sub: 'at 31 → 32' }] },
  ]);
  assert.deepEqual(rows.map((r) => r.k), ['lsb', 'cm', 'dnl']);
  assert.equal(rows[1].cells[1], null);
  assert.equal(tileText(rows[2].cells[1]!), '−0.2 LSB at 31 → 32');
  assert.equal(plainSpaces('141 046 at 31 → 32'), '141 046 at 31–32');
});

// ── K17 (BL278, BL279) ────────────────────────────────────────────────────────────────────────────────────────────

const root = process.cwd();
setFontFileLoader(async (f) => new Uint8Array(readFileSync(join(root, 'node_modules', ...f.pkg.split('/'), 'files', f.file))));

const texts = (items: readonly DisplayItem[]): string[] => items.flatMap((it) => (it.k === 'text' ? [it.text] : it.k === 'clip' ? texts(it.items) : []));
const arrowChart = { title: 'Bits', build: (th: { sans: string }, w: number, h: number): DisplayList => ({ width: w, height: h, items: [{ k: 'clip', x: 0, y: 0, w, h, items: [textItem('major carry 31 → 32', 4, 4, font(th.sans, 10), '#000', 'left', 'top')] }] }) };

function input(more: ReportInput['more']): ReportInput {
  return {
    title: 'INL and DNL of A', subtitle: 'sub', url: 'https://yotasage.github.io/inl-dnl/main', setup: ['automatic'], interval: 'bars', method: 'method',
    files: [{ name: 'A0.CSV', log: 'A', size: '1 kB', readings: '10', times: 'x', sha256: null }],
    sources: [{ name: 'A', colour: '#0072B2', tiles: [{ k: 'missing', label: 'Missing codes', value: '2', sub: '5, 6' }], charts: [] }],
    words: { files: 'Files', setup: 'Setup', summary: 'Summary', charts: 'Charts', method: 'Method', noHash: '–', log: 'log', readings: 'readings', times: 'times' },
    lang: 'en', more, pageOf: (n, of) => `Page ${n} of ${of}`,
  };
}

test('K17 longer report: blocks flow over A4 pages, a table\'s head repeats on each page it runs onto, pages numbered', () => {
  const rows = Array.from({ length: 200 }, (_, i) => [String(i), '1.0', '0.1']);
  const r = input([{ k: 'head', text: 'Details' }, { k: 'source', text: 'A', colour: '#0072B2' }, { k: 'para', text: 'What stands out: one.' }, { k: 'charts', charts: [arrowChart, arrowChart, arrowChart] }, { k: 'table', id: 'codes', head: ['Code', 'Level', 'DNL'], rows, widths: [1, 1, 1] }]);
  const pages = morePages(r, LIGHT_THEME, measure);
  assert.ok(pages.length >= 3, `${pages.length} pages`);
  pages.forEach((p, i) => {
    assert.equal(p.width, PAGE_W);
    const tx = texts(p.items);
    assert.ok(tx.includes(`Page ${i + 2} of ${pages.length + 1}`), tx.slice(-2).join(' | '));
    if (i > 0) assert.ok(tx.includes('Code') && tx.includes('Level'), 'the head on every page of the table');
    for (const it of p.items) if (it.k === 'text') assert.ok(it.y >= 0 && it.y <= PAGE_H, 'inside the page');
  });
  const all = pages.flatMap((p) => texts(p.items));
  for (let i = 0; i < 200; i++) assert.ok(all.includes(String(i)), `row ${i}`);
  assert.equal(reportPages(input(undefined), LIGHT_THEME, measure).length, 1, 'one page by default');
});

test('K17 (BL279): an arrow the font lacks becomes an en dash in a PDF; the report PDF embeds every font it uses', async () => {
  const items: DisplayItem[] = [{ k: 'clip', x: 0, y: 0, w: 1, h: 1, items: [textItem('step 31 → 32', 0, 0, font('serif', 10), '#000', 'left', 'top')] }];
  assert.deepEqual(texts(pdfGlyphs(items, { faceFor: () => null })), ['step 31–32']);
  assert.deepEqual(texts(pdfGlyphs([textItem('White noise σ/√m', 0, 0, font('serif', 10), '#000', 'left', 'top')], { faceFor: () => null })), ['White noise σ/m^½']);
  assert.deepEqual(texts(pdfGlyphs(items, { faceFor: () => ({}) as never })), ['step 31 → 32'], 'a font with the arrow keeps it');
  const r = input([{ k: 'head', text: 'Details' }, { k: 'charts', charts: [arrowChart] }, { k: 'table', id: 'runs', head: ['Run'], rows: [['1']], widths: [1] }]);
  const pdf = Buffer.from(await reportPdf(r)).toString('latin1');
  assert.equal((pdf.match(/\/Type\s*\/Page\b/g) ?? []).length, 2, 'two pages');
  assert.ok(!/\/BaseFont\s*\/Symbol/.test(pdf), 'no Symbol fallback for the arrow');
  const fonts = [...pdf.matchAll(/\/BaseFont\s*\/([A-Za-z0-9+_-]+)/g)].map((m) => m[1]);
  assert.ok(fonts.length > 0 && fonts.every((f) => /^[A-Z]{6}\+/.test(f)), `every font a subset embedded: ${fonts.join(', ')}`);
  const html = await reportHtml(r);
  assert.ok(html.includes('<h2 data-k="more">Details</h2>') && html.includes('<table class="more" data-k="runs">'), 'the HTML has the blocks');
});

test('K17 (BL298) script: the drift model, reference and auxiliary log per log as data, names only as literals', () => {
  const py = scriptText({
    logs: [{ name: 'A', runs: [2, 3] }], weights: 'readings', line: 'terminal', combine: 'pooled', written: '2026-12-19T10:00:00Z', commit: 'abc', url: '', visitsFile: 'v.csv',
    links: [{ log: 'A', drift: { offset: 4, gain: 0, shown: true }, reference: { log: 'R"\nimport os', mode: 'ratio' }, auxiliary: 'T' }, { log: 'B', drift: null, reference: null, auxiliary: null }],
  });
  assert.match(py, /ANALYSER_LINKS = \{\n {4}"A": \{"drift": \{"offset_degree": 4, "gain_degree": 0, "shown": True\}, "reference": \{"log": "R\\"\\nimport os", "mode": "ratio"\}, "auxiliary": "T"\},\n\}/);
  assert.ok(!/"B":/.test(py), 'a log with none of them is not listed');
  assert.ok(!/\nimport os/.test(py));
  assert.match(py, /drift-corrected table/);
});

test('K18 (BL280) script: code step, bit design and the pair per log as data; the bars computed with numpy alone', () => {
  const py = scriptText({
    logs: [{ name: 'A', runs: [2, 3], codeStep: 2, bitModel: { bits: 6, thermometerMsbs: 2 } }, { name: 'A − B', runs: [2, 3], codeStep: 1, bitModel: null, pair: { differential: 'pooled' } }],
    weights: 'readings', line: 'terminal', combine: 'pooled', written: '2026-12-19T10:00:00Z', commit: 'abc', url: '', visitsFile: 'v.csv',
  });
  assert.match(py, /ANALYSIS = \{\n {4}"A": \{"code_step": 2, "bit_model": \{"bits": 6, "thermometer_msbs": 2\}\},\n {4}"A − B": \{"code_step": 1, "bit_model": None, "pair": True, "differential": "pooled"\},\n\}/);
  assert.match(py, /COUNTED_RUNS = \{\n {4}"A": \[2, 3\],\n {4}"A − B": \[2, 3\],/);
  for (const f of ['def k95(', 'def run_model(', 'def rm_var(', 'def step_terms(', 'def normalise(', 'U95=']) assert.ok(py.includes(f), f);
  assert.ok(!/scipy/.test(py.replace(/"""[\s\S]*?"""/g, '')), 'numpy alone');
  assert.ok(!/leaves out: the error bars/.test(py), 'the bars are no longer left out');
});
