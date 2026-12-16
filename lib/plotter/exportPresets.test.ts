// E3b: the publication presets (exportPresets.ts): the setup's checks, edits and storage, the layout, and an IEEE
// one-column PDF measured in the file: its MediaBox 252 pt wide and its text 8 pt (Tf size times the content's `cm`).

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { strFromU8, unzipSync, unzlibSync } from 'fflate';
import {
  DEFAULT_PRESET,
  EXPORT_PRESETS,
  EXPORT_SETUP_STORAGE_KEY,
  PNG_MAX_SIDE,
  PRESET_TEXT_UNITS,
  defaultSetup,
  editSetup,
  formatSize,
  isDefaultSetup,
  loadSetup,
  normalizeSetup,
  parseSize,
  presetSetup,
  saveSetup,
  setupLayout,
} from './exportPresets';
import { zipBundle } from './exportSteps';
import { setFontFileLoader } from './fonts/load';
import { renderFixtures } from './render/renderFixtures';
import { runStepsAsync } from './scene/steps';
import { exportJob } from './worker/exportRun';
import type { ExportOpts } from './worker/protocol';

const root = process.cwd();
setFontFileLoader(async (f) => new Uint8Array(readFileSync(join(root, 'node_modules', ...f.pkg.split('/'), 'files', f.file))));
const FX = renderFixtures().find((f) => f.name === 'line') ?? renderFixtures()[0];

test('presets: the default, edits make Custom, a preset\'s own values are that preset, stored values are checked', () => {
  const d = defaultSetup();
  assert.equal(d.preset, DEFAULT_PRESET);
  assert.ok(isDefaultSetup(d));
  const ieee = presetSetup('ieee-single');
  assert.equal(ieee.widthPt, 252);
  assert.equal(ieee.textPt, 8);
  assert.equal(ieee.pubFont, 'stix');
  const wider = editSetup(ieee, { widthPt: 260 });
  assert.equal(wider.preset, 'custom');
  assert.equal(editSetup(wider, { widthPt: 252 }).preset, 'ieee-single', 'back to the preset\'s values');
  assert.equal(editSetup(ieee, { unit: 'mm' }).preset, 'ieee-single', 'the unit is not an edit');
  assert.equal(editSetup(ieee, { textPt: 1000 }).textPt, 36, 'clamped');
  assert.deepEqual(normalizeSetup('nonsense'), d);
  assert.deepEqual(normalizeSetup({ preset: 'nope', widthPt: 'x', dpi: NaN }), d);
  const odd = normalizeSetup({ preset: 'custom', widthPt: 300, heightPt: null, textPt: 9, lineWidthPt: null, pubFont: 'evil', dpi: 5000, unit: 'cm' });
  assert.equal(odd.dpi, 1200);
  assert.equal(odd.pubFont, '');
  assert.equal(odd.unit, 'in');
  assert.equal(odd.heightPt, null);
  for (const p of EXPORT_PRESETS) assert.deepEqual(normalizeSetup(JSON.parse(JSON.stringify(presetSetup(p.id)))), presetSetup(p.id), p.id);
});

test('presets: remembered in localStorage, the default by forgetting', () => {
  const store = new Map<string, string>();
  const g = globalThis as { localStorage?: unknown };
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
  try {
    saveSetup(presetSetup('nature-double'));
    assert.equal(loadSetup().preset, 'nature-double');
    saveSetup(defaultSetup());
    assert.equal(store.has(EXPORT_SETUP_STORAGE_KEY), false);
    store.set(EXPORT_SETUP_STORAGE_KEY, '{broken');
    assert.deepEqual(loadSetup(), defaultSetup());
  } finally {
    delete g.localStorage;
  }
});

test('presets: another tool\'s key keeps its setup apart from the plotter\'s (U2a-1)', () => {
  const store = new Map<string, string>();
  const g = globalThis as { localStorage?: unknown };
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
  const FFT_KEY = 'ys.fft.exportSetup.v1';
  try {
    saveSetup(presetSetup('nature-double'));
    saveSetup(presetSetup('ieee-single'), FFT_KEY);
    assert.equal(loadSetup().preset, 'nature-double');
    assert.equal(loadSetup(EXPORT_SETUP_STORAGE_KEY).preset, 'nature-double');
    assert.equal(loadSetup(FFT_KEY).preset, 'ieee-single');
    assert.deepEqual([...store.keys()].sort(), [EXPORT_SETUP_STORAGE_KEY, FFT_KEY].sort());
    // The default is forgotten under its own key only.
    saveSetup(defaultSetup(), FFT_KEY);
    assert.equal(store.has(FFT_KEY), false);
    assert.equal(loadSetup(FFT_KEY).preset, defaultSetup().preset);
    assert.equal(loadSetup().preset, 'nature-double');
  } finally {
    delete g.localStorage;
  }
});

test('presets: sizes in pt, in and mm; the layout keeps the text at the preset\'s points; the PNG stays under its side', () => {
  assert.equal(formatSize(252, 'in'), '3.5');
  assert.equal(formatSize(mmPt(90), 'mm'), '90');
  assert.equal(parseSize('3,5', 'in'), 252);
  assert.equal(parseSize('-1', 'mm'), null);
  const L = setupLayout(presetSetup('ieee-single'), 1.6);
  assert.equal(L.textSize, PRESET_TEXT_UNITS);
  assert.ok(Math.abs(L.textSize! * L.ptPerUnit - 8) < 1e-12);
  assert.ok(Math.abs(L.widthU * L.ptPerUnit - 252) < 1e-9);
  assert.equal(L.pngW, Math.round(3.5 * 600));
  const d = setupLayout(defaultSetup(), 2);
  assert.equal(d.ptPerUnit, 0.75);
  assert.equal(d.widthU, 960);
  assert.equal(d.heightU, 480);
  assert.equal(d.textSize, undefined);
  const big = setupLayout({ ...presetSetup('slide-16x9'), dpi: 1200 }, 1);
  assert.ok(big.pngW <= PNG_MAX_SIDE && big.dpi < 1200, `${big.pngW} px at ${big.dpi}`);
});

const mmPt = (v: number) => (v * 72) / 25.4;

/** The page's MediaBox and every text size in points (Tf size times the `cm` scale) of a one-page PDF from exportJob. */
function pdfSizes(bytes: Uint8Array): { box: number[]; sizes: number[]; fonts: string[]; shown: number } {
  const raw = strFromU8(bytes, true);
  const box = (/\/MediaBox\s*\[\s*([^\]]+)\]/.exec(raw)?.[1] ?? '').trim().split(/\s+/).map(Number);
  const fonts: string[] = [];
  const sizes: number[] = [];
  let shown = 0;
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    let text: string;
    try {
      text = strFromU8(unzlibSync(bytes.subarray(start, end)), true);
    } catch {
      continue;
    }
    const cm = /q ([\d.]+) 0 0 -([\d.]+) 0 [\d.]+ cm/.exec(text);
    if (!cm || !text.includes(' Tf')) continue;
    const k = Number(cm[1]);
    for (const t of text.matchAll(/\/(\S+) ([\d.]+) Tf/g)) {
      fonts.push(t[1]);
      sizes.push(Number(t[2]) * k);
    }
    shown += text.match(/ Tj\b/g)?.length ?? 0;
  }
  return { box, sizes, fonts, shown };
}

test('IEEE one column: the PDF is 3.5 in (252 pt) wide and its text 8 pt, in STIX Two Text embedded', async () => {
  const s = presetSetup('ieee-single');
  const L = setupLayout(s, FX.figure.aspectRatio);
  const o: ExportOpts = { isSiteDark: false, transparentBg: false, pubFont: s.pubFont, widthPx: L.widthU, heightPx: L.heightU, ptPerUnit: L.ptPerUnit, textSize: L.textSize, lineWidth: L.lineWidth };
  // CP3: the plot's own small labels too (a reference line, a span, a marker caption, the cursors' pills and badges).
  const fig = {
    ...FX.figure,
    title: 'Ringing step',
    exportShowCursors: true,
    spans: [{ id: 's1', orientation: 'v' as const, min: 0, max: 1, label: 'gate', color: '#10b981', subplot: 0 }],
    refLines: [{ id: 'r1', orientation: 'h' as const, value: 0.5, label: 'VDD = 3.3 V', color: '', subplot: 0, yAxis: 'left' as const }],
    markers: [{ id: 'm1', x: 1, y: 0.5, traceId: null, label: 'peak', color: '#f00', subplot: 0, yAxis: 'left' as const }],
  };
  const out = await runStepsAsync(exportJob(FX.traces, fig, { ...FX.cursors, enabled: true }, 'pdf', o));
  const { box, sizes, fonts, shown } = pdfSizes(out.bytes!);
  assert.ok(Math.abs(box[2] - box[0] - 252) < 0.01, `MediaBox ${box.join(' ')}`);
  assert.ok(Math.abs(box[3] - box[1] - 180) < 0.01, `MediaBox ${box.join(' ')}`);
  assert.ok(sizes.length >= 1 && shown >= 8, `${sizes.length} Tf, ${shown} Tj`);
  // CP3: ticks, axis labels, legend and the plot's own small labels (reference lines, spans, markers, cursors) are
  // all 8 pt, never below: IEEE asks for 8 pt at least. Only the title is larger (12 units in a narrow figure: 8.73 pt).
  const shownSizes = [...new Set(sizes.map((v) => v.toFixed(3)))];
  assert.ok(sizes.some((v) => Math.abs(v - 8) < 0.005), `no 8 pt text: ${shownSizes.join(', ')}`);
  assert.deepEqual(sizes.filter((v) => Math.abs(v - 8) > 0.005 && Math.abs(v - (8 * 12) / 11) > 0.005), [], `text sizes ${shownSizes.join(', ')}`);
  // The content's font resources (pdf-lib names them after the font; fonts.test.ts checks the embedded programs).
  assert.ok(fonts.some((f) => /^STIXTwoText-Regular/.test(f)), fonts.join(', '));
  assert.ok(fonts.some((f) => /^Courier/.test(f)), `the cursor readouts keep the mono face: ${fonts.join(', ')}`);
  const plain = pdfSizes((await runStepsAsync(exportJob(FX.traces, { ...FX.figure, title: '' }, { ...FX.cursors, enabled: false }, 'pdf', o))).bytes!);
  assert.ok(!plain.fonts.some((f) => /^Courier/.test(f)), `ticks in the publication font, not Courier: ${plain.fonts.join(', ')}`);

  const svg = await runStepsAsync(exportJob(FX.traces, FX.figure, FX.cursors, 'svg', o));
  assert.match(svg.text!, /<svg [^>]*width="252pt" height="180pt"/);
});

test('the publication bundle writes the given files instead of the matplotlib bundle\'s SVG', () => {
  const zip = zipBundle(FX.traces, FX.figure, FX.cursors, 'fig', [
    { name: 'fig.pdf', bytes: new Uint8Array([37, 80, 68, 70]), stored: true },
    { name: 'fig.tex', bytes: new Uint8Array([92]) },
  ]);
  const files = unzipSync(zip);
  assert.deepEqual(Object.keys(files).sort(), ['fig.pdf', 'fig.py', 'fig.tex', 'fig_data.csv']);
  assert.deepEqual([...files['fig.pdf']], [37, 80, 68, 70]);
});
