// Step E2d of docs/plotter/plan.md: the parity matrix (parity.ts) asserted cell by cell. Each feature has a figure
// with it and one without (or a mark of its own), and every `full` or `approx` cell checks that its format writes
// the feature: PNG by the export display list's drawn items (the PNG draws exactly that list), SVG by its elements,
// PDF by its content stream's painting operators and text, TikZ and matplotlib by their drawing commands and the
// feature's own construct. Every `approx` and `none` cell has its reason in English and Norwegian, and the dialog's
// notes list exactly the figure's cells that are not `full`.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as pdfLib from '@cantoo/pdf-lib';
import { exportPlotTikz, generateMatplotlibCode } from '../exportCode';
import { type RenderFixture, renderFixtures } from '../render/renderFixtures';
import type { CurveFitModel, CursorState, FigureConfig, ResolvedTrace } from '../types';
import { en, nb } from '../../ui/i18n/plotterExport';
import { type DisplayList, walkItems } from './display';
import { exportDisplayList } from './export';
import { PARITY_FEATURES, PARITY_FORMATS, type ParityFeature, type ParityFormat, featureKey, figureFeatures, parityCounts, parityLevel, parityNotes, reasonKey } from './parity';
import { PdfFonts, writeDisplayListPdf } from './pdf';
import { displayListSvg } from './svg';

interface Fx {
  traces: ResolvedTrace[];
  figure: FigureConfig;
  cursors: CursorState;
  transparentBg?: boolean;
}

interface Out {
  list: DisplayList;
  svg: string;
  pdf: string;
  tex: string;
  py: string;
}

const FIXTURES = new Map<string, RenderFixture>(renderFixtures().map((f) => [f.name, f] as const));
const fx = (name: string): Fx => {
  const f = FIXTURES.get(name);
  assert.ok(f, name);
  return { traces: f.traces, figure: f.figure, cursors: f.cursors, transparentBg: f.transparentBg };
};
const fig = (f: Fx, patch: Partial<FigureConfig>): Fx => ({ ...f, figure: { ...f.figure, ...patch } });
const cur = (f: Fx, patch: Partial<CursorState>): Fx => ({ ...f, cursors: { ...f.cursors, ...patch } });
/** The traces with `keep` deciding visibility (getters kept, nothing copied). */
const showOnly = (f: Fx, keep: (t: ResolvedTrace) => boolean): Fx => ({
  ...f,
  traces: f.traces.map((t) => {
    const c = Object.defineProperties({}, Object.getOwnPropertyDescriptors(t)) as ResolvedTrace;
    c.config = { ...t.config, visible: t.config.visible && keep(t) };
    return c;
  }),
});
const hideAll = (f: Fx) => showOnly(f, () => false);
const isBus = (t: ResolvedTrace) => t.kind === 'digital' && (t.digital?.width ?? 1) > 1;
const isBit = (t: ResolvedTrace) => t.kind === 'digital' && (t.digital?.width ?? 1) <= 1;

/** A point of the first visible analog trace at `k` of its X range, for overlay items. */
function at(f: Fx, k: number): { x: number; y: number; traceId: string } {
  const tr = f.traces.find((t) => t.config.visible && t.kind !== 'digital') ?? f.traces[0];
  const x = tr.x;
  const i = Math.round((x.length - 1) * k);
  return { x: x[i], y: tr.y[i], traceId: tr.config.id };
}

const cache = new Map<Fx, Promise<Out>>();
function render(f: Fx): Promise<Out> {
  let p = cache.get(f);
  if (!p) {
    p = (async () => {
      const { list, measure } = exportDisplayList(f.traces, f.figure, f.cursors, 960, f.transparentBg ?? false, false, { dpr: 2 });
      const svg = displayListSvg(exportDisplayList(f.traces, f.figure, f.cursors, 960, f.transparentBg ?? false, false).list, { measure });
      const doc = await pdfLib.PDFDocument.create();
      const fonts = new PdfFonts(doc, pdfLib);
      const pl = exportDisplayList(f.traces, f.figure, f.cursors, 1056, false, false, { measure: fonts.measure }).list;
      const { content } = writeDisplayListPdf(doc, pl, fonts);
      return { list, svg, pdf: content, tex: exportPlotTikz(f.traces, f.figure, f.cursors), py: generateMatplotlibCode(f.traces, f.figure, f.cursors) };
    })();
    cache.set(f, p);
  }
  return p;
}

// --- structural counts per format ------------------------------------------------------------------------------
const drawn = (l: DisplayList) => {
  let n = 0;
  for (const it of walkItems(l.items)) if (it.k !== 'clip') n++;
  return n;
};
const texts = (l: DisplayList) => {
  const out: string[] = [];
  for (const it of walkItems(l.items)) if (it.k === 'text') out.push(it.text);
  return out;
};
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
const svgElems = (s: string) => count(s, /<(rect|path|text|image|line|polyline|polygon|circle) /g);
const pdfOps = (s: string) => count(s.replace(/<[0-9A-Fa-f]*>/g, ' '), /(?<=\s|^)(B|B\*|b|f|f\*|F|S|s|Tj|TJ|Do)(?=\s|$)/g);
const texDraws = (s: string) => count(s, /\\(addplot|draw|fill|filldraw|node|path|addlegendentry)\b/g);
const pyDraws = (s: string) => count(s, /\.(plot|step|fill|fill_between|scatter|vlines|hlines|bar|text|axvline|axhline|axvspan|axhspan|imshow|add_collection|broken_barh|annotate|hist|legend|twinx|set_title|set_yscale|set_xscale|add_patch)\(/g);
const MORE: Record<ParityFormat, (w: Out, b: Out) => boolean> = {
  png: (w, b) => drawn(w.list) > drawn(b.list),
  svg: (w, b) => svgElems(w.svg) > svgElems(b.svg),
  pdf: (w, b) => pdfOps(w.pdf) > pdfOps(b.pdf),
  tikz: (w, b) => texDraws(w.tex) > texDraws(b.tex),
  python: (w, b) => pyDraws(w.py) > pyDraws(b.py),
};
/** Hex of a Latin-1 string as pdf-lib's WinAnsi encoding writes it. */
const winHex = (s: string) => [...s].map((c) => c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')).join('');
const more = (s: (o: Out) => string, re: RegExp) => (w: Out, b: Out) => count(s(w), re) > count(s(b), re);
const lit = (p: string) => new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
const tex = (p: string) => more((o) => o.tex, lit(p));
const py = (p: string) => more((o) => o.py, lit(p));

type Check = (w: Out, b: Out) => boolean;
interface Row {
  with: () => Fx;
  base: () => Fx;
  /** Checks of their own, else `MORE` (the format draws more for the figure with the feature); code marks are
   *  checked as well as `MORE`. */
  own?: Partial<Record<ParityFormat, Check>>;
  marks?: Partial<Record<'tikz' | 'python', Check>>;
}

const series = (name: string, t: string, p: string): Row => ({ with: () => fx(name), base: () => hideAll(fx(name)), marks: { tikz: tex(t), python: py(p) } });
const fit = (model: CurveFitModel, name: string, traceIndex: number, mark: string): Row => {
  const make = (enabled: boolean) => () => {
    const f = fx(name);
    return fig(f, { regression: { enabled, traceId: f.traces[traceIndex].config.id, degree: 2, model } });
  };
  return { with: make(true), base: make(false), marks: { tikz: tex(`% ${model} fit`), python: (w, b) => py('def fit_model(X):')(w, b) && w.py.includes(mark) } };
};
const overlay = (patch: (f: Fx) => Fx, t: string, p: string): Row => ({ with: () => patch(fx('line')), base: () => fx('line'), marks: { tikz: tex(t), python: py(p) } });
const textOf = (o: Out) => texts(o.list).join('\n');
const CAPTION = 'Single DFT, N = 65 536, fs = 1 MHz; Hann window, ENBW 1.5 bins (22.9 Hz); band 10 Hz to 500 kHz; dBFS on the tone scale.';
const svgTexts = (svg: string) => (svg.match(/>[^<>]+</g) ?? []).join('|');
const pdfTexts = (pdf: string) => (pdf.match(/<[0-9A-F]+> Tj/g) ?? []).join('|');

/** The RLC traces in Eye mode, folded every quarter of their record; `two`: V(out) FF in a second lane. */
function eyeLanes(two: boolean): Fx {
  const f = fx('histogram-counts');
  const tr = f.traces.find((t) => t.config.id === 'tr_tt')!;
  const ui = (tr.x[tr.x.length - 1] - tr.x[0]) / 4;
  const eye = { ...f.figure.eye, traceId: 'tr_tt', uiPeriod: ui, uiSpan: 1, triggerOffset: 0, uiFrom: 'visitor' as const, renderStyle: 'persistence' as const };
  return fig(f, { mode: 'eye', eye: two ? { ...eye, lanes: [{ traceId: 'tr_ff', uiPeriod: ui / 2, uiSpan: 1, triggerOffset: 0, uiFrom: 'visitor' as const }] } : eye });
}

const ROWS: Record<ParityFeature, Row> = {
  line: series('line', '\\addplot', '.plot('),
  step: series('step', 'const plot', 'drawstyle="steps-post"'),
  bar: series('bar', 'ybar', '.bar(xs'),
  scatter: series('scatter', 'only marks', '.scatter(x, y_'),
  stem: series('stem', 'ycomb', '.vlines(xs, 0, ys'),
  area: series('area', '\\closedcycle', '.fill_between(x, y_'),
  digital: { with: () => showOnly(fx('digital'), (t) => !isBus(t)), base: () => showOnly(fx('digital'), (t) => !isBus(t) && !isBit(t)), marks: { tikz: tex('y dir=reverse'), python: py('.step(np.array(') } },
  bus: { with: () => showOnly(fx('digital'), (t) => !isBit(t)), base: () => showOnly(fx('digital'), (t) => !isBit(t) && !isBus(t)), marks: { tikz: tex('\\filldraw['), python: py('PolyCollection([') } },
  xy: { with: () => fx('xy'), base: () => hideAll(fx('xy')), marks: { tikz: tex('\\addplot'), python: more((o) => o.py, /\.plot\(y_\d, y_\d/g) } },
  histogram: { with: () => fx('histogram'), base: () => hideAll(fx('histogram')), marks: { tikz: tex('ybar interval'), python: (w, b) => py('.hist(vals')(w, b) && w.py.includes('np.exp(-0.5 * ((xg -') } },
  eye: {
    with: () => {
      const f = fx('eye');
      return fig(f, { eye: { ...f.figure.eye, mask: { enabled: true, marginX: 0.2, marginY: 0.2 } } });
    },
    base: () => hideAll(fx('eye')),
    own: { png: (w) => [...walkItems(w.list.items)].some((it) => it.k === 'image') && /MASK (PASS|FAIL)/.test(textOf(w)), svg: (w) => w.svg.includes('href="data:image/png;base64,') && /MASK (PASS|FAIL)/.test(w.svg), pdf: (w, b) => count(w.pdf, / Do /g) > count(b.pdf, / Do /g) },
    marks: { tikz: tex('colormap={eye}'), python: (w, b) => py('np.histogram2d(')(w, b) && w.py.includes('MASK ') },
  },
  spectrogram: { with: () => fig(fx('line'), { mode: 'spectrogram', spectrogram: { window: 'hann', segment: 32, overlap: 0.5, scale: 'dB', fullScale: null, reduce: 'max', palette: 'magma', range: null } }), base: () => hideAll(fig(fx('line'), { mode: 'spectrogram' })), marks: { tikz: tex('colormap={spec}'), python: py('.pcolormesh(ts, fq[keep]') } },
  eyeUniform: { with: () => fx('eye-uniform'), base: () => hideAll(fx('eye-uniform')), marks: { tikz: tex('\\addplot'), python: py('LineCollection(segs') } },
  // N5: two more traces on the shared bins (each its translucent bars, outline, mean and ±σ) against one.
  histogramMulti: {
    with: () => {
      const f = fx('histogram-counts');
      return fig(f, { histogram: { ...f.figure.histogram, traceId: 'tr_tt', moreTraceIds: ['tr_ff', 'tr_ss'] } });
    },
    base: () => {
      const f = fx('histogram-counts');
      return fig(f, { histogram: { ...f.figure.histogram, traceId: 'tr_tt' } });
    },
    marks: { tikz: tex('% Histograms of 3 traces on shared bins'), python: (w, b) => py('histtype="step"')(w, b) && w.py.includes('vals.std(ddof=1)') },
  },
  // N5: a second eye lane (its own axes, fold, UI) against one.
  eyeMulti: {
    with: () => eyeLanes(true),
    base: () => eyeLanes(false),
    // The legend lists the lanes' traces only (fewer entries than one lane of every trace), so TikZ is checked by its
    // persistence plots: one per lane.
    own: { tikz: (w, b) => tex('colormap={eye}')(w, b) && tex('\\begin{axis}')(w, b) },
    marks: { python: (w, b) => py('fig.add_axes(')(w, b) && w.py.includes("# this lane's own X range") },
  },
  miniFft: { with: () => fx('mini-fft'), base: () => fig(fx('mini-fft'), { miniFft: { enabled: false, window: 'full' } }), marks: { tikz: tex('FFT Peak'), python: py('fx, fy = np.array(') } },
  fills: {
    with: () => fx('fill-between'),
    base: () => {
      const f = fx('fill-between');
      return { ...f, traces: f.traces.map((t) => (t.config.fillBetweenTraceId ? Object.assign(Object.defineProperties({}, Object.getOwnPropertyDescriptors(t)) as ResolvedTrace, { config: { ...t.config, fillBetweenTraceId: null } }) : t)) };
    },
    marks: { tikz: tex(' --cycle;'), python: py('.fill(np.array(') },
  },
  fitPoly: fit('poly', 'fit-poly', 0, 'np.polyval('),
  fitExp: fit('exp', 'fit-exp', 0, 'np.exp('),
  fitGaussian: fit('gaussian', 'fit-poly', 0, 'np.exp(-0.5'),
  fitDampedSine: fit('damped-sine', 'fit-damped-sine-residuals', 1, 'np.cos('),
  fitPower: fit('power', 'fit-exp', 0, '**'),
  residuals: {
    with: () => fx('fit-damped-sine-residuals'),
    base: () => {
      const f = fx('fit-damped-sine-residuals');
      return fig(f, { regression: { ...f.figure.regression, showResiduals: false } });
    },
    marks: { tikz: tex('draw opacity=0.5'), python: py('vlines(rx[::k], fit_model(rx[::k])') },
  },
  decoders: { with: () => fx('decoders'), base: () => fig(fx('decoders'), { decoders: [] }), marks: { tikz: tex('rounded corners=2.25pt] (axis cs:'), python: py('.broken_barh([') } },
  spans: overlay((f) => fig(f, { spans: [...f.figure.spans, { id: 's1', orientation: 'v', min: at(f, 0.3).x, max: at(f, 0.5).x, label: 'Gate', color: '#059669', subplot: 0, opacity: 0.2, showLabel: true }] }), 'Gate', '"Gate"'),
  refLines: overlay((f) => fig(f, { refLines: [...f.figure.refLines, { id: 'r1', orientation: 'h', value: at(f, 0.5).y, label: 'Limit', color: '#dc2626', subplot: 0, yAxis: 'left' }] }), 'Limit', '"Limit"'),
  abCursors: overlay((f) => cur(fig(f, { exportShowCursors: true }), { enabled: true, a: at(f, 0.2).x, b: at(f, 0.8).x }), '{A}', '"A"'),
  yCursors: overlay((f) => cur(f, { yEnabled: true }), 'Y1=', '"Y1='),
  extraCursors: overlay((f) => cur(f, { extraCursors: [{ id: 'c3', orientation: 'v', value: at(f, 0.55).x, label: 'C3', color: '#0891b2' }] }), '{C3}', '"C3"'),
  markers: overlay((f) => fig(f, { markers: [...f.figure.markers, { id: 'm1', ...at(f, 0.3), label: 'Peak', color: '#dc2626', subplot: 0, yAxis: 'left' }] }), 'Peak', '"Peak"'),
  textBoxes: overlay((f) => fig(f, { annotations: [...f.figure.annotations, { id: 't1', kind: 'textbox', ...at(f, 0.45), text: 'Boxed', color: '#2563eb', bgColor: '#fef3c7', textAlign: 'center', padding: 10, borderWidth: 2, subplot: 0, yAxis: 'left' }] }), 'Boxed', '"Boxed"'),
  arrows: overlay((f) => fig(f, { annotations: [...f.figure.annotations, { id: 'a1', kind: 'arrow', ...at(f, 0.62), x2: at(f, 0.72).x, y2: at(f, 0.72).y, text: 'Pointer', color: '#059669', subplot: 0, yAxis: 'left' }] }), '-{Stealth[', 'arrowstyle="-|>"'),
  legendInside: { with: () => fig(fx('line'), { showLegend: true, legendPos: 'upper-right' }), base: () => fig(fx('line'), { showLegend: false }), marks: { tikz: tex('\\addlegendentry{'), python: py('.legend(') } },
  legendOutside: { with: () => fx('line-zoomed'), base: () => fig(fx('line-zoomed'), { showLegend: false }), marks: { tikz: tex('legend columns=-1'), python: py('fig.legend(') } },
  title: { with: () => fig(fx('line'), { title: 'Step response' }), base: () => fig(fx('line'), { title: '' }), own: { png: (w) => texts(w.list).includes('Step response'), svg: (w) => w.svg.includes('>Step response<'), pdf: (w) => w.pdf.includes(`<${winHex('Step response')}> Tj`) }, marks: { tikz: tex('Step response'), python: py('"Step response"') } },
  // FFT E1b: the caption's lines in every format (scene/caption.ts); the base has none, so it draws nothing more.
  caption: {
    with: () => fig(fx('line'), { caption: CAPTION }),
    base: () => fx('line'),
    own: {
      png: (w, b) => drawn(w.list) > drawn(b.list) && texts(w.list).some((t) => t.startsWith('Single DFT')),
      svg: (w) => w.svg.includes('>Single DFT'),
      pdf: (w) => w.pdf.includes(`<${winHex('Single DFT')}`),
    },
    marks: { tikz: tex('% Caption'), python: py('# Caption') },
  },
  logAxes: {
    with: () => fx('line-log'),
    base: () => fig(fx('line-log'), { xScale: 'linear', yLeftScale: 'linear', yRightScale: 'linear' }),
    // The tick labels change (powers of ten): the texts each format writes differ.
    own: { png: (w, b) => textOf(w) !== textOf(b), svg: (w, b) => svgTexts(w.svg) !== svgTexts(b.svg), pdf: (w, b) => pdfTexts(w.pdf) !== pdfTexts(b.pdf), tikz: tex('ymode=log'), python: py('.set_yscale("log")') },
  },
  twinAxes: { with: () => fx('line-stacked-dual'), base: () => showOnly(fig(fx('line-stacked-dual'), { autoDualY: false }), (t) => t.config.yAxis !== 'right'), marks: { tikz: tex('axis y line*=right'), python: py('.twinx()') } },
  siLabels: {
    with: () => fx('line'),
    base: () => fx('line'),
    own: { png: (w) => textOf(w).includes('µs'), svg: (w) => w.svg.includes('µs'), pdf: (w) => w.pdf.includes(winHex('µs')), tikz: (w) => w.tex.includes('\\ensuremath{\\mu}s') && w.tex.includes('scaled x ticks=false'), python: (w) => /set_major_formatter\(si\(-6\)\)/.test(w.py) && w.py.includes('[µs]') },
  },
  transparent: {
    with: () => ({ ...fx('line'), transparentBg: true }),
    base: () => fx('line'),
    own: {
      png: (w, b) => [...walkItems(w.list.items)].some((it) => it.k === 'rect' && it.clear) && ![...walkItems(b.list.items)].some((it) => it.k === 'rect' && it.clear),
      svg: (w, b) => count(w.svg, /<rect /g) < count(b.svg, /<rect /g),
    },
  },
  shadows: {
    with: () => fig(fx('line'), { showLegend: true, legendPos: 'upper-right' }),
    base: () => fig(fx('line'), { showLegend: true, legendPos: 'outside-top' }),
    own: { png: (w) => [...walkItems(w.list.items)].some((it) => it.k === 'rrect' && !!it.shadow), svg: (w) => w.svg.includes('<feDropShadow'), pdf: (w, b) => count(w.pdf, / gs\b/g) > count(b.pdf, / gs\b/g) },
  },
  fonts: {
    with: () => fx('line'),
    base: () => fx('line'),
    own: {
      png: (w) => [...walkItems(w.list.items)].some((it) => it.k === 'text' && /DejaVu Sans|Inter/.test(it.font.family)),
      svg: (w) => /font-family="[^"]*(DejaVu Sans|Inter)/.test(w.svg),
      pdf: (w) => / Tf\b/.test(w.pdf),
      tikz: (w) => w.tex.includes('\\documentclass') && /\\fontsize\{|font=/.test(w.tex),
      python: (w) => /family=|font\.family|fontfamily/.test(w.py),
    },
  },
  unicode: {
    with: () => fig(fx('line'), { title: 'Ω 漢字' }),
    base: () => fig(fx('line'), { title: '' }),
    own: { png: (w) => textOf(w).includes('漢字'), svg: (w) => w.svg.includes('漢字'), pdf: (w, b) => MORE.pdf(w, b) && w.pdf.includes('3F3F'), tikz: (w) => w.tex.includes('\\ensuremath{\\Omega}') && w.tex.includes('??'), python: (w) => w.py.includes('漢字') },
  },
};

test('every feature × format cell is asserted: full and approx cells write the feature, other cells have a reason', async () => {
  const failures: string[] = [];
  for (const feature of PARITY_FEATURES) {
    const row = ROWS[feature];
    const w = await render(row.with());
    const b = await render(row.base());
    for (const format of PARITY_FORMATS) {
      const level = parityLevel(feature, format);
      if (level !== 'full') {
        const key = reasonKey(format, feature) as keyof typeof en;
        if (!en[key] || !nb[key]) failures.push(`${feature} × ${format}: ${level} without a reason`);
      }
      if (level === 'none') continue;
      const own = row.own?.[format];
      const mark = format === 'tikz' || format === 'python' ? row.marks?.[format] : undefined;
      const ok = own ? own(w, b) : MORE[format](w, b) && (mark ? mark(w, b) : true);
      if (!ok) failures.push(`${feature} × ${format} (${level}): the feature's mark is missing`);
    }
    if (!en[featureKey(feature) as keyof typeof en] || !nb[featureKey(feature) as keyof typeof en]) failures.push(`${feature}: no name`);
  }
  assert.deepEqual(failures, []);
  // No reason without a cell (a stale text).
  for (const k of Object.keys(en)) {
    const m = /^plotter\.export\.why\.(\w+)\.(\w+)$/.exec(k);
    if (m) assert.notEqual(parityLevel(m[2] as ParityFeature, m[1] as ParityFormat), 'full', `${k} has no cell`);
  }
});

test('the matrix counts and the dialog notes follow the figure', () => {
  const c = parityCounts();
  for (const f of PARITY_FORMATS) assert.equal(c[f].full + c[f].approx + c[f].none, PARITY_FEATURES.length);
  assert.equal(c.png.approx + c.png.none, 0, 'PNG is the reference');
  const line = fx('line');
  const feats = figureFeatures(line.figure, line.traces, line.cursors, false);
  assert.ok(feats.has('line') && feats.has('fonts') && !feats.has('eye'));
  assert.deepEqual(
    parityNotes('tikz', feats).map((n) => n.feature),
    PARITY_FEATURES.filter((f) => feats.has(f) && parityLevel(f, 'tikz') !== 'full')
  );
  assert.deepEqual(parityNotes('png', feats), []);
  const t = figureFeatures(fig(line, { title: 'Ω 漢字' }).figure, line.traces, line.cursors, true);
  assert.ok(t.has('unicode') && t.has('transparent') && t.has('title'));
  // FFT E1b: a caption is a feature (with its characters); a blank one is none.
  const capF = figureFeatures(fig(line, { caption: 'Window ENBW 1.5 bins, 漢字' }).figure, line.traces, line.cursors, false);
  assert.ok(capF.has('caption') && capF.has('unicode'));
  assert.ok(!figureFeatures(fig(line, { caption: '  ' }).figure, line.traces, line.cursors, false).has('caption'));
  assert.deepEqual(
    parityNotes('pdf', t).map((n) => `${n.feature}:${n.level}`),
    PARITY_FEATURES.filter((f) => t.has(f) && parityLevel(f, 'pdf') !== 'full').map((f) => `${f}:${parityLevel(f, 'pdf')}`)
  );
  assert.ok(parityNotes('pdf', t).some((n) => n.feature === 'transparent' && n.level === 'none'));
  const eye = fx('eye');
  assert.ok(figureFeatures(eye.figure, eye.traces, eye.cursors, false).has('eye'));
  const dig = fx('digital');
  const df = figureFeatures(dig.figure, dig.traces, dig.cursors, false);
  assert.ok(df.has('digital') && df.has('bus'));
});
