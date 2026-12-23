// EXP (E1c, notes-E1c.md): the FFT's figure files as the export writes them (lib/fft/plot/figureExport.ts, through the
// plotter's exporters). Rows:
// - EXP-NONE: per FIG case and the extra views (two tones, products, CZT, notes with a moved callout, cursor A alone,
//   Kaiser, the caption, the IEEE one-column layout), no `none` cell of the plotter's parity matrix
//   (lib/plotter/scene/parity.ts) but the look-only ones (the inside legend's shadow); the cells themselves are proven
//   in lib/fft/plot/parity.test.ts.
// - EXP-TEX, EXP-PY: each case's TikZ compiles with pdflatex (pgfplots) and its matplotlib ZIP's script runs with
//   Python and writes figure.png (code-runners.mjs, copied from the plotter harness; SKIP with the reason where either
//   is missing). Files in out/exp/<case>/.
// - EXP-E31 (findings E31): a log-X spectrum of 2^19 bins (tone-coh-ideal): each of the TikZ's lowest three decades
//   has a point per plot column there (or every bin, where it has fewer bins than columns), more than ten times the
//   old index decimation over the whole array (1200 points: one per 437 bins); the script's CSV has every bin.
// - EXP-PDF (findings E29, E30): the IEEE one-column PDF read by pdf.js (pdf-read.mjs): 252 × 180 pt, no text under
//   8 pt (the title is larger), the text in embedded STIX Two (only the callouts' and badges' monospace in standard
//   Courier, √ in standard Symbol: not embedded, as the plotter's), every expected Greek letter and unit read back
//   (f₀, Δ, β, µ, Ω, √, dBFS, Hz), each axis label read whole with every rotated line inside the page (E50, fixed in
//   E1c-2: a long Y label on two lines), and no legend text squeezed under 0.9 of its width (E51, fixed in E1c-2).
//   F4 (BL341): every harmonic marker H2–H6 of the figure named, by its full callout or its short label ("H3"); with the
//   caption (a plot 80 units tall) one has no room even short, XFAIL BL347.
// - EXP-CHAR (BL707): the two-tone Products view, whose callouts name the products with subscript digits ("2f₁ − f₂"),
//   at the Default layout (standard fonts) and IEEE one column (embedded STIX Two): the TikZ has no "?" and each
//   callout's name with `\textsubscript{}` (its compile is EXP-TEX's row "two-tone products"); the PDF read by pdf.js
//   has no "?", each name reads back with plain digits ("2f1 − f2"), and each of those digits is drawn at 0.6 of the
//   callout's size, 0.15 of it under the baseline. The names are read from the SVG of the same figure, which writes
//   the characters themselves. Files in out/exp/char-<layout>/.
// Run alone: `npx tsx check.mjs --only=exp`.

import { mkdirSync, readFileSync, rmSync, statSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cpus } from 'node:os';
import { unzipSync } from 'fflate';
import * as importedExport from '../../../lib/fft/plot/figureExport.ts';
import * as importedFigure from '../../../lib/fft/plot/figure.ts';
import * as importedParity from '../../../lib/plotter/scene/parity.ts';
import * as importedPresets from '../../../lib/plotter/exportPresets.ts';
import * as importedFontLoad from '../../../lib/plotter/fonts/load.ts';
import * as importedResEn from '../../../lib/ui/i18n/fftResults.ts';
import * as importedPlotEn from '../../../lib/ui/i18n/fftPlot.ts';
import * as importedExpEn from '../../../lib/ui/i18n/fftExport.ts';
import { figCases, VIEW } from './check-fig.mjs';
import { fixture } from './fixtures/families.mjs';
import { analyse } from './check-tone.mjs';
import { readPdf } from './pdf-read.mjs';
import { findPdflatex, findPython, pool, run } from './code-runners.mjs';
import { HERE, ROOT, guard, row, unwrap } from './lib.mjs';

const X = unwrap(importedExport);
const F = unwrap(importedFigure);
const P = unwrap(importedParity);
const PRE = unwrap(importedPresets);
unwrap(importedFontLoad).setFontFileLoader(async (f) => new Uint8Array(readFileSync(join(ROOT, 'node_modules', ...f.pkg.split('/'), 'files', f.file))));
const OUT = join(HERE, 'out', 'exp');

/** Look-only features: a `none` cell of these is a look, not information (notes-E1c.md). */
const LOOK_ONLY = { shadows: 'the inside legend\'s drop shadow', transparent: 'the dialog\'s transparent background' };

/** The caption's words (as the Export dialog's `t`). */
const DICT = { ...unwrap(importedResEn).en, ...unwrap(importedPlotEn).en, ...unwrap(importedExpEn).en };
const capWords = (key, params) => (DICT[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(params?.[k] ?? `{${k}}`));

const cache = new Map();
function result(name, over = {}) {
  const key = `${name}|${JSON.stringify(over)}`;
  if (!cache.has(key)) cache.set(key, analyse(fixture(name), over));
  return cache.get(key);
}

/** A visitor's notes on the tone-harm spectrum: a text box with Greek and a unit prefix, an arrow. */
const NOTES = [
  { id: 'n1', kind: 'textbox', tab: 'spectrum', x: 2.5e5, y: -40, text: 'Δf = 1 bin, f₀ ± 5 µV, 50 Ω', unit: 'dBFS', scale: 'tone' },
  { id: 'n2', kind: 'arrow', tab: 'spectrum', x: 3e5, y: -70, x2: 3.5e5, y2: -30, text: 'spur', unit: 'dBFS', scale: 'tone' },
];
const IEEE = PRE.presetSetup('ieee-single');

/** The cases: figCases() and the views it leaves out: [name, result, view changes, { caption?, setup? }]. */
function cases() {
  return [
    ...figCases().map(([name, make, over]) => [name, make, over, {}]),
    ['two-tone spec', () => result('two-tone'), {}, {}],
    ['two-tone products', () => result('two-tone'), { tab: 'harmonics' }, {}],
    ['coh12 czt', () => result('tone-coh-12', { estimator: 'czt', cztF1: 1e5, cztF2: 1.5e5, cztPoints: 512 }), {}, {}],
    ['harm notes+moved', () => result('tone-harm'), { notes: NOTES, labels: { f0: [30, -40] } }, {}],
    ['harm cursor A', () => result('tone-harm'), { cursors: { a: 1900 } }, {}],
    ['harm kaiser', () => result('tone-harm', { window: 'kaiser' }), {}, {}],
    ['harm caption', () => result('tone-harm'), {}, { caption: true }],
    ['harm IEEE caption', () => result('tone-harm'), { windowAtF0: true, notes: NOTES }, { caption: true, setup: IEEE }],
  ];
}

function figureOf(make, over, opt) {
  return X.exportFigureOf(make(), { ...VIEW, ...over }, F.englishWords, 'auto', opt.setup ? X.exportLayout(opt.setup) : undefined, opt.caption ? { caption: capWords } : {});
}

const fileBytes = async (fig, fmt, setup) => new Uint8Array(await (await X.runSliced(X.figureFileSteps(fig, fmt, 'figure', setup))).blob.arrayBuffer());
const dirOf = (name) => join(OUT, name.replace(/[^a-z0-9+_-]/gi, '_'));

export async function runExpChecks() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const list = cases();

  // EXP-NONE, and each case's TikZ and matplotlib files.
  const built = [];
  for (const [name, make, over, opt] of list) {
    await guard('EXP-NONE', name, async () => {
      const fig = figureOf(make, over, opt);
      const feats = P.figureFeatures(fig.figure, fig.traces, fig.cursors, false);
      const none = [];
      const looks = [];
      for (const fmt of P.PARITY_FORMATS) for (const n of P.parityNotes(fmt, feats)) if (n.level === 'none') (LOOK_ONLY[n.feature] ? looks : none).push(`${n.feature}×${fmt}`);
      row({ budget: 'EXP-NONE', fixture: name, value: feats.size, ok: none.length === 0, detail: `${feats.size} features; ${none.length ? `none: ${none.join(', ')}` : 'no none cell'}${looks.length ? `; look-only: ${looks.join(', ')}` : ''}` });
      const dir = dirOf(name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'figure.tex'), await fileBytes(fig, 'tikz', opt.setup));
      const zip = unzipSync(await fileBytes(fig, 'mpl', opt.setup));
      for (const [k, v] of Object.entries(zip)) writeFileSync(join(dir, k), v);
      const script = Object.keys(zip).find((k) => k.endsWith('.py'));
      built.push({ name, dir, script, texKb: statSync(join(dir, 'figure.tex')).size / 1024 });
    });
  }

  const py = findPython();
  const tex = findPdflatex();
  if (!py) row({ budget: 'EXP-PY', fixture: 'matplotlib scripts run', status: 'SKIP', detail: 'no Python with matplotlib, pandas and numpy found (set FFT_PYTHON)' });
  if (!tex) row({ budget: 'EXP-TEX', fixture: 'TikZ documents compile', status: 'SKIP', detail: 'no pdflatex found (set FFT_PDFLATEX)' });
  else if (!tex.pgfplots) row({ budget: 'EXP-TEX', fixture: 'TikZ documents compile', status: 'SKIP', detail: 'pdflatex has no pgfplots' });
  const pyEnv = { ...process.env, MPLBACKEND: 'Agg' };
  const jobs = [];
  for (const b of built) {
    if (tex?.pgfplots) jobs.push(async () => {
      const r = await run(tex.cmd, ['-no-shell-escape', '-interaction=nonstopmode', '-halt-on-error', 'figure.tex'], b.dir, process.env, 300_000);
      const log = existsSync(join(b.dir, 'figure.log')) ? readFileSync(join(b.dir, 'figure.log'), 'latin1') : r.out;
      const err = /^! .*$/m.exec(log)?.[0];
      const ok = r.status === 0 && existsSync(join(b.dir, 'figure.pdf')) && !err;
      row({ budget: 'EXP-TEX', fixture: b.name, value: b.texKb, ok, detail: ok ? 'kB; compiles' : `exit ${r.status}: ${err ?? r.out.trim().split('\n').slice(-2).join(' | ')}` });
    });
    if (py) jobs.push(async () => {
      if (!b.script) return row({ budget: 'EXP-PY', fixture: b.name, ok: false, detail: 'no script in the ZIP' });
      const png = join(b.dir, 'figure.png');
      const r = await run(py.cmd, ['-E', '-P', b.script], b.dir, pyEnv, 300_000);
      writeFileSync(join(b.dir, 'python.log'), r.out);
      const ok = r.status === 0 && existsSync(png) && statSync(png).size > 1000;
      row({ budget: 'EXP-PY', fixture: b.name, ok, detail: ok ? `runs, writes figure.png (matplotlib ${py.version})` : `exit ${r.status}: ${r.out.trim().split('\n').slice(-3).join(' | ')}` });
    });
  }
  await pool(jobs, Math.max(2, Math.min(6, cpus().length - 1)), (j) => j());

  // EXP-E31: the lowest decade of a log-X spectrum of 2^19 bins in the TikZ.
  await guard('EXP-E31', 'ideal1M log X', async () => {
    const r = result('tone-coh-ideal');
    const fig = X.exportFigureOf(r, { ...VIEW, xScale: 'log' }, F.englishWords, 'auto');
    const doc = new TextDecoder().decode(await fileBytes(fig, 'tikz'));
    const xmin = Number(/xmin=([-\d.e+]+)/.exec(doc)?.[1]);
    const xmax = Number(/xmax=([-\d.e+]+)/.exec(doc)?.[1]);
    // The plot's columns: the TikZ reduces each series to one column per figure unit of the plot's width (tikz.ts,
    // 0.75 pt per unit); the first axis's width says how many.
    const columns = Number(/\bwidth=([\d.]+)pt/.exec(doc)?.[1]) / 0.75;
    const plots = [...doc.matchAll(/\\addplot\[([^\]]*)\] coordinates \{([^}]*)\}/g)].map((m) => [...m[2].matchAll(/\(([-\d.e+]+),/g)].map((p) => Number(p[1])));
    const main = plots.sort((a, b) => b.length - a.length)[0] ?? [];
    const df = r.spectrum.df;
    const bins = r.spectrum.freqs.length;
    const decades = Math.log10(xmax / xmin);
    const oldStep = Math.ceil(bins / 1200);
    // The lowest three decades, each: the TikZ points there against its bins and its share of the columns (every bin
    // where it has fewer bins than columns); the old index decimation put one point per `oldStep` bins.
    const parts = [];
    let ok = main.length > 0 && Number.isFinite(columns);
    let oldAll = 0;
    let lowAll = 0;
    for (let k = 0; k < 3; k++) {
      const a = xmin * 10 ** k;
      const b = a * 10;
      const pts = main.filter((x) => x >= a && x < b).length;
      const nb = Math.max(0, Math.ceil(b / df) - Math.ceil(a / df));
      const cols = columns / decades;
      const want = Math.min(nb, cols);
      ok &&= pts >= 0.9 * want;
      oldAll += Math.floor(nb / oldStep);
      lowAll += pts;
      parts.push(`[${a.toPrecision(3)}, ${b.toPrecision(3)}) Hz: ${pts} points, ${nb} bins, ${cols.toFixed(0)} columns`);
    }
    ok &&= lowAll > 10 * Math.max(1, oldAll);
    row({ budget: 'EXP-E31', fixture: 'ideal1M log X lowest decades', value: lowAll, truth: oldAll, ok, detail: `TikZ points in the lowest three decades (truth: the old index decimation's, 1 per ${oldStep} bins); ${parts.join('; ')}; ${bins} bins over ${decades.toFixed(2)} decades, ${columns.toFixed(0)} columns, ${main.length} points in all` });
    // matplotlib plots every point from the CSV (approx in TikZ by design: parity.ts `line` × tikz).
    const zip = unzipSync(await fileBytes(fig, 'mpl'));
    const csv = Object.entries(zip).find(([k]) => k.endsWith('.csv'))?.[1];
    const lines = csv ? new TextDecoder().decode(csv).split('\n').filter((l) => l.trim()).length - 1 : 0;
    row({ budget: 'EXP-E31', fixture: 'ideal1M matplotlib CSV', value: lines, truth: bins, ok: lines >= bins, detail: 'rows in the script\'s CSV: every bin' });
  });

  // EXP-CHAR (BL707): subscript digits in the TikZ and the PDF of the two-tone Products view.
  const SUBS = '₀₁₂₃₄₅₆₇₈₉';
  for (const [layout, setup] of [['default', undefined], ['ieee', IEEE]]) {
    await guard('EXP-CHAR', `two-tone products ${layout}`, async () => {
      const fig = figureOf(() => result('two-tone'), { tab: 'harmonics' }, { setup });
      // The names of the callouts the figure shows, as the SVG of the same figure writes them (the characters
      // themselves): each text with a subscript digit, up to its coordinates.
      const svg = new TextDecoder().decode(await fileBytes(fig, 'svg', setup));
      const names = [...new Set([...svg.matchAll(/>([^<>]*[₀-₉][^<>]*)</g)].map((m) => m[1].replace(/\s*\([^)]*\)\s*$/, '').trim()))];
      const dir = join(OUT, `char-${layout}`);
      mkdirSync(dir, { recursive: true });
      const texBytes = await fileBytes(fig, 'tikz', setup);
      const pdfBytes = await fileBytes(fig, 'pdf', setup);
      writeFileSync(join(dir, 'figure.tex'), texBytes);
      writeFileSync(join(dir, 'figure.pdf'), pdfBytes);
      const tex = new TextDecoder().decode(texBytes);
      const asTex = (l) => l.replace(/[₀-₉]+/g, (d) => `\\textsubscript{${[...d].map((c) => SUBS.indexOf(c)).join('')}}`).replace(/−/g, '\\ensuremath{-}');
      const texMissing = names.filter((l) => !tex.includes(asTex(l)));
      const texQ = (tex.match(/\?/g) ?? []).length;
      row({ budget: 'EXP-CHAR', fixture: `two-tone products ${layout}: TikZ`, value: names.length - texMissing.length, truth: names.length, ok: names.length >= 4 && texMissing.length === 0 && texQ === 0, detail: `callout names with subscripts written as \\textsubscript{} (${names.join(', ')}); ${texQ} "?" in the file${texMissing.length ? `; not found: ${texMissing.map(asTex).join(', ')}` : ''}` });
      const pdf = await readPdf(pdfBytes);
      const bare = (t) => t.replace(/\s+/g, '');
      const plain = bare(pdf.items.map((it) => it.str).join(''));
      const asPlain = (l) => bare(l.replace(/[₀-₉]/g, (c) => String(SUBS.indexOf(c))));
      const pdfMissing = names.filter((l) => !plain.includes(asPlain(l)));
      const pdfQ = pdf.items.filter((it) => it.str.includes('?')).length;
      row({ budget: 'EXP-CHAR', fixture: `two-tone products ${layout}: PDF text`, value: names.length - pdfMissing.length, truth: names.length, ok: names.length >= 4 && pdfMissing.length === 0 && pdfQ === 0, detail: `callout names read back with plain digits (${names.map(asPlain).join(', ')}); ${pdfQ} texts with "?"${pdfMissing.length ? `; not read back: ${pdfMissing.map(asPlain).join(', ')}` : ''}` });
      // Each lowered digit: the text item right after an item ending in "f" on the same line, in the same font.
      const lowered = [];
      for (let i = 1; i < pdf.items.length; i++) {
        const a = pdf.items[i - 1];
        const b = pdf.items[i];
        if (/f$/.test(a.str) && /^\d$/.test(b.str) && a.font === b.font && Math.abs(b.x - (a.x + a.width)) < 0.5) lowered.push({ scale: b.size / a.size, drop: (a.y - b.y) / a.size });
      }
      const want = names.reduce((n, l) => n + [...l].filter((c) => SUBS.includes(c)).length, 0);
      const worst = lowered.reduce((m, d) => Math.max(m, Math.abs(d.scale - 0.6), Math.abs(d.drop - 0.15)), 0);
      row({ budget: 'EXP-CHAR', fixture: `two-tone products ${layout}: PDF subscripts lowered`, value: lowered.length, truth: want, ok: lowered.length >= want && worst < 0.01, detail: `digits after an "f" drawn at 0.6 of its size and 0.15 of it lower (worst difference ${worst.toFixed(4)}); fonts: ${[...new Set(pdf.fonts.map((f) => f.name.replace(/^[A-Z]{6}\+/, '')))].join(', ')}` });
    });
  }

  // EXP-PDF: the IEEE one-column PDF read by pdf.js.
  const pdfCases = [
    ['harm f0w notes', () => result('tone-harm'), { windowAtF0: true, notes: NOTES }, ['dBFS', 'kHz', 'f₀', 'Δ', 'µ', 'Ω', '±']],
    ['harm ASD', () => result('tone-harm'), { yUnit: 'asd' }, ['√Hz', 'kHz']],
    ['harm dBm', () => result('tone-harm'), { yUnit: 'dBm' }, ['dBm', '50 Ω', 'kHz']],
    ['harm kaiser', () => result('tone-harm', { window: 'kaiser' }), {}, ['Kaiser β', 'dBFS', 'kHz']],
    ['harm caption', () => result('tone-harm'), {}, ['dBFS', 'kHz', 'Single DFT', 'Hz']],
    ['harm pinned+AB', () => result('tone-harm'), { pinned: [{ id: 'm1', bin: 4022, label: 'M1' }], cursors: { a: 1900, b: 2200 } }, ['M1', 'kHz']],
    ['welch1M int log', () => result('noise-white-1M', { estimator: 'welch', welchSegments: 16 }), { tab: 'intnoise', xScale: 'log' }, ['Hz']],
    ['nc resp +BH', () => result('tone-nc-0.25-96'), { tab: 'window', windowView: 'response', windowCompare: { kind: 'blackman-harris', params: unwrap(await import('../../../lib/dsp/windows.ts')).DEFAULT_WINDOW_PARAMS } }, ['dB']],
    ['harm harmonics', () => result('tone-harm'), { tab: 'harmonics' }, ['dBc']],
    ['harm time w', () => result('tone-harm'), { tab: 'time', windowed: true }, ['·', '±']],
  ];
  const cut = [];
  const squeeze = { s: Infinity, str: '', n: 0 };
  const rest = { s: Infinity, str: '', n: 0 };
  for (const [name, make, over, expect] of pdfCases) {
    await guard('EXP-PDF', name, async () => {
      const fig = figureOf(make, over, { setup: IEEE, caption: name === 'harm caption' });
      const pdf = await readPdf(await fileBytes(fig, 'pdf', IEEE));
      const small = pdf.items.filter((it) => it.size < 8 - 0.01);
      const min = Math.min(...pdf.items.map((it) => it.size));
      const sizeOk = Math.abs(pdf.w - 252) < 0.01 && Math.abs(pdf.h - 180) < 0.01 && small.length === 0;
      row({ budget: 'EXP-PDF', fixture: `${name}: 8 pt floor`, value: min, truth: 8, ok: sizeOk, detail: `pt, smallest of ${pdf.items.length} texts; page ${pdf.w.toFixed(1)} × ${pdf.h.toFixed(1)} pt${small.length ? `; under 8 pt: ${small.map((it) => `"${it.str}" ${it.size.toFixed(2)}`).join(', ')}` : ''}` });
      const plain = pdf.items.map((it) => it.str).join('');
      const spaced = pdf.items.map((it) => it.str).join(' ');
      const missing = expect.filter((s) => !plain.includes(s) && !spaced.includes(s));
      row({ budget: 'EXP-PDF', fixture: `${name}: strings`, value: expect.length - missing.length, truth: expect.length, ok: missing.length === 0, detail: missing.length ? `not read back: ${missing.join(', ')}` : `read back: ${expect.join(' ')}` });
      // F4 (BL341): every harmonic marker H2–H6 of the figure named in the PDF, its full callout or its short label.
      const harm = fig.figure.markers.map((m) => m.id).filter((id) => /^H[2-6]$/.test(id));
      if (harm.length > 0) {
        const texts = pdf.items.map((it) => it.str.trim());
        const unnamed = harm.filter((id) => !texts.some((t) => t === id || t.startsWith(`${id} (`)));
        // With the caption the plot is 80 units tall at 3.5 in: one harmonic has no room even short (BL347).
        row({ budget: 'EXP-PDF', fixture: `${name}: H2–H6 named`, value: harm.length - unnamed.length, truth: harm.length, ok: unnamed.length === 0, xfail: name === 'harm caption' ? 'BL347' : '', detail: unnamed.length ? `not named: ${unnamed.join(', ')}` : `named: ${harm.join(', ')} (full or short)` });
      }
      const stix = pdf.fonts.filter((f) => /STIXTwo/.test(f.name));
      const other = pdf.fonts.filter((f) => !/STIXTwo/.test(f.name));
      const fontOk = stix.length > 0 && stix.every((f) => f.embedded) && other.every((f) => /^(Courier|Symbol)/.test(f.name.replace(/^[A-Z]{6}\+/, '')));
      row({ budget: 'EXP-PDF', fixture: `${name}: fonts`, value: pdf.fonts.length, ok: fontOk, detail: `${stix.length} STIX Two faces embedded; standard (not embedded): ${[...new Set(other.map((f) => f.name))].join(', ') || 'none'}` });
      for (const label of [fig.figure.xLabel, fig.figure.yLeftLabel, fig.figure.yRightLabel].filter(Boolean)) {
        const name0 = label.replace(/\s*\[[^\]]*\]\s*$/, '');
        // A label on two lines reads back without the space between them (pdf.js joins the lines' items), and a √ in
        // the Symbol font is an item of its own: compared without spaces too (E1c-2).
        const bare = (t) => t.replace(/\s+/g, '');
        if (!plain.replace(/\s+/g, ' ').includes(name0.replace(/\s+/g, ' ')) && !spaced.includes(name0) && !bare(plain).includes(bare(name0))) cut.push(`${name}: "${label}"`);
      }
      // E50 (E1c-2): every rotated text (the Y labels, on one line or two) inside the page, its glyphs' box from
      // 0.25 em under the baseline to 0.8 em over it, and none cut with "…".
      for (const it of pdf.items.filter((i) => Math.abs(i.dy) > 0.5)) {
        const ux = -it.dy;
        const uy = it.dx;
        const ends = [[it.x, it.y], [it.x + it.dx * it.width, it.y + it.dy * it.width]];
        const box = ends.flatMap(([x, y]) => [[x + ux * 0.8 * it.size, y + uy * 0.8 * it.size], [x - ux * 0.25 * it.size, y - uy * 0.25 * it.size]]);
        const out = box.some(([x, y]) => x < -0.5 || y < -0.5 || x > pdf.w + 0.5 || y > pdf.h + 0.5);
        if (out || it.str.includes('…')) cut.push(`${name}: "${it.str}" ${out ? 'past the page' : 'cut with …'}`);
      }
      // E51 (E1c-2): the legend's entries (any text of a visible trace's label) against everything else.
      const names = fig.traces.filter((t) => t.config.visible).map((t) => t.config.label);
      for (const it of pdf.items) {
        const entry = it.str.trim().length > 1 && names.some((l) => l.includes(it.str.trim()));
        const into = entry ? squeeze : rest;
        into.n++;
        if (it.hScale < into.s) Object.assign(into, { s: it.hScale, str: `${name}: "${it.str}"` });
      }
    });
  }
  row({ budget: 'EXP-PDF', fixture: 'IEEE axis labels whole', value: cut.length, truth: 0, ok: cut.length === 0, detail: cut.length ? `cut or past the page: ${cut.join('; ')}` : 'every axis label read whole, every rotated line inside the page and none cut with "…" (E50)' });
  // E51 (E1c-2): the legend's box grows to the plot's width less 20 and a longer entry wraps onto more rows
  // (lib/plotter/interaction.ts computeLegendBox), so its `maxWidth` squeezes by at most about 10 %. Other text (a
  // long title) is the plotter's title rule, listed for reference.
  row({ budget: 'EXP-PDF', fixture: 'IEEE legend squeeze', value: squeeze.s, truth: 0.9, ok: squeeze.n > 0 && squeeze.s >= 0.9, detail: `the narrowest of ${squeeze.n} legend texts, its width over its natural width (1: not squeezed): ${squeeze.str}; the narrowest of ${rest.n} other texts ${rest.s.toFixed(2)} ${rest.str}` });
}
