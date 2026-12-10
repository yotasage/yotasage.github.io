// E1c: the FFT's export parity matrix, built with the plotter's matrix (lib/plotter/scene/parity.ts, imported
// unchanged). Rows are the views the FFT tool draws (notes-E1-research.md §1.2: Spectrum in its variants, Compare, two
// tones, pinned markers with cursors, notes and moved callouts, Time plain, windowed and Welch, Harmonics, Products,
// Window shape and response with a compare window, Integrated noise linear and log; plus a row with the conditions
// caption); per row `figureFeatures` of the exported figure and per format `parityLevel`. A `none` cell fails unless
// its feature is look-only (LOOK_ONLY, with its reason). Every `full` and `approx` cell is proven in the file that
// format writes (the plotter's export job: the SVG, the PDF's page content, the TikZ document and the matplotlib script
// from its ZIP; the PNG by the display list it paints): the figure with the feature writes more of the format's drawing
// constructs than the same figure without it, and the feature's own construct where it has one (`\addplot`,
// `ycomb`, `\addlegendentry`, `.twinx()`, …), as the plotter's parity.test.ts does. The IEEE one-column look-only
// rows (callouts without room, the caption cut at 6 lines) are asserted as facts. The harness's check group `exp`
// (scripts/harness/fft/check-exp.mjs) reads the same files with pdf.js, compiles the TikZ and runs the scripts.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync, unzlibSync } from 'fflate';
import { createDefaultSetup, runAnalysis } from '../metrics/analyze';
import { DEFAULT_WINDOW_PARAMS } from '../../dsp/windows';
import type { AnalysisResult, Setup } from '../types';
import type { ResolvedTrace, TraceConfig } from '../../plotter/types';
import { exportDisplayList } from '../../plotter/scene/export';
import { walkItems } from '../../plotter/scene/display';
import type { DisplayList } from '../../plotter/scene/list';
import { exportJob } from '../../plotter/worker/exportRun';
import { presetSetup } from '../../plotter/exportPresets';
import { PARITY_FEATURES, PARITY_FORMATS, figureFeatures, parityLevel, parityNotes, type ParityFeature, type ParityFormat } from '../../plotter/scene/parity';
import { englishWords, type FftView } from './figure';
import { exportFigureOf, exportLayout, figureExportOpts, labelRoom, runSliced, type ExportFigure } from './figureExport';
import type { Words } from '../resultsWords';
import { en as resEn } from '../../ui/i18n/fftResults';
import { en as plotEn } from '../../ui/i18n/fftPlot';
import { en as expEn } from '../../ui/i18n/fftExport';

const FS = 1e6;

/** A tone at `cycles` over N with harmonics `hd` (relative amplitudes), a spur and a little noise. */
function record(name: string, n: number, cycles: number, setup: Partial<Setup> = {}, hd: number[] = [3e-3, 1e-3, 5e-4, 2e-4]): AnalysisResult {
  const x = new Float64Array(n);
  let s = 7;
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    const p = (2 * Math.PI * cycles * i) / n;
    let v = 0.9 * Math.sin(p + 0.3) + 3e-4 * Math.sin((2 * Math.PI * 2.97 * cycles * i) / n);
    hd.forEach((a, k) => (v += 0.9 * a * Math.sin((k + 2) * p + 0.1 * k)));
    x[i] = v + 1e-5 * (s / 2 ** 32 - 0.5);
  }
  return runAnalysis({ datasetName: name, signalLabel: name, unit: 'V', time: null, samples: x, cmMonitor: null, setup: createDefaultSetup({ fs: FS, n, fullScale: 2, ...setup }) });
}

/** Two tones with their 2nd- and 3rd-order products (the two-tone mode). */
function twoTone(): AnalysisResult {
  const n = 16384;
  const [b1, b2] = [1999, 2111];
  const x = new Float64Array(n);
  const tone = (b: number, a: number, ph: number) => {
    for (let i = 0; i < n; i++) x[i] += a * Math.sin((2 * Math.PI * b * i) / n + ph);
  };
  tone(b1, 0.4, 0.2);
  tone(b2, 0.4, 1.1);
  [b2 - b1, b1 + b2, 2 * b1 - b2, 2 * b2 - b1].forEach((b, j) => tone(b, 4e-4, j));
  return runAnalysis({ datasetName: 'two', signalLabel: 'two', unit: 'V', time: null, samples: x, cmMonitor: null, setup: createDefaultSetup({ fs: FS, n, fullScale: 2, twoToneMode: true }) });
}

const VIEW: FftView = { tab: 'spectrum', yUnit: 'dBFS', xScale: 'linear', xLim: null, yLim: null, markers: true, idealFloor: true, noiseFloor: true, windowView: 'shape', windowCompare: null, windowed: false, windowAtF0: false };
const BH = { kind: 'blackman-harris' as const, params: DEFAULT_WINDOW_PARAMS };

const cache = new Map<string, AnalysisResult>();
const res = (key: string, make: () => AnalysisResult) => cache.get(key) ?? (cache.set(key, make()), cache.get(key) as AnalysisResult);
const coh = () => res('coh', () => record('coh', 8192, 1009, { band: [1e3, 4e5] }));
const kaiser = () => res('kaiser', () => record('kaiser', 8192, 1009.3, { window: 'kaiser' }));
const welch = () => res('welch', () => record('welch', 65536, 8009.3, { estimator: 'welch', welchSegments: 8 }));
const czt = () => res('czt', () => record('czt', 8192, 1009, { estimator: 'czt', cztF1: 1.0e5, cztF2: 1.5e5, cztPoints: 512 }));
const nc = () => res('nc', () => record('nc', 4096, 401.37, { window: 'auto' }));
const two = () => res('two', twoTone);
/** figureExport.test.ts's spectrum for the IEEE rows: a tone with H2–H5 and a spur. */
const ieee = () => res('ieee', () => record('ieee', 4096, 401, {}, [0.011, 0.0044, 0.0022, 0.0011]));

/** The caption's words (as the dialog's `t`). */
const DICT: Record<string, string> = { ...resEn, ...plotEn, ...expEn };
const capWords: Words = (key, params) => (DICT[key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => String(params?.[k] ?? `{${k}}`));

/** A view the FFT tool draws: its name in the matrix, the result and the view. */
interface Case {
  name: string;
  result: () => AnalysisResult;
  view: Partial<FftView>;
  caption?: boolean;
}

/** The rows: every view of notes-E1-research.md §1.2 in its variants (there is no spectrogram and no theory figure). */
export const CASES: Case[] = [
  { name: 'Spectrum (DFT, band, floors, callouts)', result: coh, view: {} },
  { name: 'Spectrum log X, Window at f0', result: coh, view: { xScale: 'log', windowAtF0: true } },
  { name: 'Spectrum dBV, noise scale', result: coh, view: { yUnit: 'dBV', scale: 'noise' } },
  { name: 'Spectrum dBm (50 Ω)', result: coh, view: { yUnit: 'dBm' } },
  { name: 'Spectrum ASD (V/√Hz)', result: coh, view: { yUnit: 'asd' } },
  { name: 'Spectrum NSD, Auto window', result: nc, view: { yUnit: 'nsd' } },
  { name: 'Spectrum Kaiser β', result: kaiser, view: {} },
  { name: 'Spectrum Welch', result: welch, view: {} },
  { name: 'Spectrum CZT zoom', result: czt, view: {} },
  { name: 'Compare (3 overlays)', result: coh, view: { compare: [] } },
  { name: 'Compare log X dBV', result: coh, view: { compare: [], xScale: 'log', yUnit: 'dBV' } },
  { name: 'Spectrum two tones (IM products)', result: two, view: {} },
  { name: 'Spectrum pinned + A/B', result: coh, view: { pinned: [{ id: 'm1', bin: 2018, label: 'M1' }, { id: 'm2', bin: 3027, label: 'probe' }], cursors: { a: 900, b: 1100 } } },
  { name: 'Spectrum cursor A alone', result: coh, view: { cursors: { a: 900 } } },
  {
    name: 'Spectrum notes + moved callout',
    result: coh,
    view: {
      notes: [
        { id: 'n1', kind: 'textbox', tab: 'spectrum', x: 2.5e5, y: -40, text: 'Δf = 1 bin, f₀ µV Ω', unit: 'dBFS', scale: 'tone' },
        { id: 'n2', kind: 'arrow', tab: 'spectrum', x: 3e5, y: -70, x2: 3.5e5, y2: -30, text: 'spur', unit: 'dBFS', scale: 'tone' },
      ],
      labels: { f0: [30, -40] },
    },
  },
  { name: 'Time', result: coh, view: { tab: 'time' } },
  { name: 'Time windowed (x·w, ±w)', result: coh, view: { tab: 'time', windowed: true } },
  { name: 'Time Welch segment windows', result: welch, view: { tab: 'time', windowed: true } },
  { name: 'Harmonics', result: coh, view: { tab: 'harmonics' } },
  { name: 'Products (two tones)', result: two, view: { tab: 'harmonics' } },
  { name: 'Window shape', result: nc, view: { tab: 'window', windowView: 'shape' } },
  { name: 'Window shape + compare', result: nc, view: { tab: 'window', windowView: 'shape', windowCompare: BH } },
  { name: 'Window response + compare', result: nc, view: { tab: 'window', windowView: 'response', windowCompare: BH } },
  { name: 'Integrated noise', result: coh, view: { tab: 'intnoise' } },
  { name: 'Integrated noise log X, pinned', result: welch, view: { tab: 'intnoise', xScale: 'log', pinned: [{ id: 'm1', bin: 900, label: 'M1' }] } },
  { name: 'Spectrum with the caption', result: coh, view: {}, caption: true },
];

/** The exported figure of a case (Default setup; Compare overlays the other two results). */
export function caseFigure(c: Case): ExportFigure {
  const view: FftView = { ...VIEW, ...c.view, ...(c.view.compare ? { compare: [kaiser(), nc()] } : {}) };
  return exportFigureOf(c.result(), view, englishWords, 'auto', undefined, c.caption ? { caption: capWords } : {});
}

/**
 * Look-only features: a `none` cell of these is a look the format leaves out, never information the view draws
 * (notes-E1-research.md §7.4). Each with its reason, as notes-E1c.md lists them.
 */
export const LOOK_ONLY: Partial<Record<ParityFeature, string>> = {
  shadows: 'the inside legend\'s drop shadow: TikZ and matplotlib draw the legend box without it (PDF as translucent offset copies)',
  transparent: 'a transparent background is the Export dialog\'s option (E1d); PDF, TikZ and matplotlib keep the paper colour, and the FFT\'s files are opaque until then',
};

// --- the files ---------------------------------------------------------------------------------------------------

interface Out {
  list: DisplayList;
  svg: string;
  pdf: string;
  tex: string;
  py: string;
}

/** The PDF's page content: the inflated stream with the page's `cm` (fonts and images left out). */
function pdfPage(bytes: Uint8Array): string {
  const raw = strFromU8(bytes, true);
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  let page = '';
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    let t: string;
    try {
      t = strFromU8(unzlibSync(bytes.subarray(start, end)), true);
    } catch {
      t = raw.slice(start, end);
    }
    if (/ cm\b/.test(t) && t.length > page.length) page = t;
  }
  return page;
}

const files = new Map<ExportFigure, Promise<Out>>();
/** The files the export job writes for `fig` (as the menu and the dialog's Default setup do). */
function render(fig: ExportFigure): Promise<Out> {
  let p = files.get(fig);
  if (!p) {
    p = (async () => {
      const o = { ...figureExportOpts(fig), name: 'x' };
      const job = (fmt: 'svg' | 'pdf' | 'tikz' | 'zip') => runSliced(exportJob(fig.traces, fig.figure, fig.cursors, fmt, o));
      const zip = unzipSync((await job('zip')).bytes ?? new Uint8Array());
      const script = Object.keys(zip).find((k) => k.endsWith('.py'));
      return {
        list: exportDisplayList(fig.traces, fig.figure, fig.cursors, o.widthPx, false, false, { height: o.heightPx, xUnit: o.xUnit, dpr: 2 }).list,
        svg: (await job('svg')).text ?? '',
        pdf: pdfPage((await job('pdf')).bytes ?? new Uint8Array()),
        tex: (await job('tikz')).text ?? '',
        py: script ? strFromU8(zip[script]) : '',
      };
    })();
    files.set(fig, p);
  }
  return p;
}

// --- the proofs (the plotter's parity.test.ts constructs) --------------------------------------------------------

const drawn = (l: DisplayList) => [...walkItems(l.items)].filter((it) => it.k !== 'clip').length;
const texts = (l: DisplayList) => [...walkItems(l.items)].flatMap((it) => (it.k === 'text' ? [it.text] : []));
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
const svgElems = (s: string) => count(s, /<(rect|path|text|image|line|polyline|polygon|circle) /g);
const pdfOps = (s: string) => count(s.replace(/<[0-9A-Fa-f]*>/g, ' '), /(?<=\s|^)(B|B\*|b|f|f\*|F|S|s|Tj|TJ|Do)(?=\s|$)/g);
const texDraws = (s: string) => count(s, /\\(addplot|draw|fill|filldraw|node|path|addlegendentry)\b/g);
const pyDraws = (s: string) => count(s, /\.(plot|step|fill|fill_between|scatter|vlines|hlines|bar|text|axvline|axhline|axvspan|axhspan|imshow|add_collection|broken_barh|annotate|hist|legend|twinx|set_title|set_yscale|set_xscale|add_patch)\(/g);
type Check = (w: Out, b: Out) => boolean;
const MORE: Record<ParityFormat, Check> = {
  png: (w, b) => drawn(w.list) > drawn(b.list),
  svg: (w, b) => svgElems(w.svg) > svgElems(b.svg),
  pdf: (w, b) => pdfOps(w.pdf) > pdfOps(b.pdf),
  tikz: (w, b) => texDraws(w.tex) > texDraws(b.tex),
  python: (w, b) => pyDraws(w.py) > pyDraws(b.py),
};
const lit = (p: string) => new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
const tex = (p: string): Check => (w, b) => count(w.tex, lit(p)) > count(b.tex, lit(p));
const py = (p: string): Check => (w, b) => count(w.py, lit(p)) > count(b.py, lit(p));
const svgTexts = (svg: string) => (svg.match(/>[^<>]+</g) ?? []).join('|');
const pdfTexts = (pdf: string) => (pdf.match(/<[0-9A-Fa-f]+> Tj/g) ?? []).join('|');

const fig = (e: ExportFigure, patch: Partial<ExportFigure['figure']>): ExportFigure => ({ ...e, figure: { ...e.figure, ...patch } });
const retrace = (t: ResolvedTrace, cfg: Partial<TraceConfig>): ResolvedTrace => Object.assign(Object.defineProperties({}, Object.getOwnPropertyDescriptors(t)) as ResolvedTrace, { config: { ...t.config, ...cfg } });
const hide = (e: ExportFigure, drop: (t: ResolvedTrace) => boolean): ExportFigure => ({ ...e, traces: e.traces.map((t) => (drop(t) ? retrace(t, { visible: false }) : t)) });

interface Proof {
  /** The same figure without the feature (none: the checks need no base). */
  base?: (e: ExportFigure) => ExportFigure;
  /** Checks of their own, else `MORE` (and `marks` for TikZ and Python as well). */
  own?: Partial<Record<ParityFormat, Check>>;
  marks?: Partial<Record<'tikz' | 'python', Check>>;
}

const PROOF: Partial<Record<ParityFeature, Proof>> = {
  line: { base: (e) => hide(e, () => true), marks: { tikz: tex('\\addplot'), python: py('.plot(') } },
  stem: { base: (e) => hide(e, () => true), marks: { tikz: tex('ycomb'), python: py('.vlines(') } },
  spans: { base: (e) => fig(e, { spans: [] }) },
  refLines: { base: (e) => fig(e, { refLines: [] }) },
  markers: { base: (e) => fig(e, { markers: [] }) },
  textBoxes: { base: (e) => fig(e, { annotations: e.figure.annotations.filter((a) => a.kind !== 'textbox') }) },
  arrows: { base: (e) => fig(e, { annotations: e.figure.annotations.filter((a) => a.kind !== 'arrow') }), marks: { tikz: tex('-{Stealth['), python: py('arrowstyle="-|>"') } },
  abCursors: { base: (e) => ({ ...e, cursors: { ...e.cursors, enabled: false } }), marks: { tikz: tex('{A}'), python: py('"A"') } },
  extraCursors: { base: (e) => ({ ...e, cursors: { ...e.cursors, extraCursors: [] } }), marks: { tikz: tex('{A}'), python: py('"A"') } },
  legendInside: { base: (e) => fig(e, { showLegend: false }), marks: { tikz: tex('\\addlegendentry{'), python: py('.legend(') } },
  legendOutside: { base: (e) => fig(e, { showLegend: false }), marks: { tikz: tex('legend columns=-1'), python: py('fig.legend(') } },
  // The title's words in every format (without it the plot grows taller and may get more ticks, so no count).
  title: {
    base: (e) => fig(e, { title: '' }),
    own: {
      png: (w) => texts(w.list).includes(FIG.get(w)?.title ?? '\0'),
      svg: (w) => w.svg.includes(`>${esc(FIG.get(w)?.title ?? '\0')}<`),
      pdf: (w) => pdfHas(w.pdf, FIG.get(w)?.title ?? '\0'),
      // The title is a node over the axes in TikZ and a fig.text in the script.
      tikz: tex('\\node['),
      python: py('fig.text('),
    },
  },
  // The caption's first words in every format, and its block in the code formats.
  caption: {
    base: (e) => fig(e, { caption: undefined }),
    own: {
      png: (w, b) => MORE.png(w, b) && texts(w.list).some((t) => t.startsWith(capStart(w))),
      svg: (w) => w.svg.includes(`>${esc(capStart(w))}`),
      pdf: (w) => pdfHas(w.pdf, capStart(w)),
    },
    marks: { tikz: tex('% Caption'), python: py('# Caption') },
  },
  logAxes: {
    base: (e) => fig(e, { xScale: 'linear', yLeftScale: 'linear', yRightScale: 'linear' }),
    // The tick labels change (decades): the texts each format writes differ.
    own: { png: (w, b) => texts(w.list).join('|') !== texts(b.list).join('|'), svg: (w, b) => svgTexts(w.svg) !== svgTexts(b.svg), pdf: (w, b) => pdfTexts(w.pdf) !== pdfTexts(b.pdf), tikz: tex('xmode=log'), python: py('.set_xscale("log")') },
  },
  twinAxes: { base: (e) => fig(hide(e, (t) => t.config.yAxis === 'right'), { autoDualY: false }), marks: { tikz: tex('axis y line*=right'), python: py('.twinx()') } },
  // The X label as drawn (its unit with the SI prefix the scene picks, `Frequency [kHz]`) in every format; with a
  // prefix the code formats print their ticks in it (`scaled x ticks=false`, matplotlib's `si(…)` formatter).
  siLabels: {
    own: {
      png: (w) => drawnX(w) !== '',
      svg: (w) => drawnX(w) !== '' && w.svg.includes(`>${esc(drawnX(w))}<`),
      pdf: (w) => drawnX(w) !== '' && pdfHas(w.pdf, drawnX(w)),
      tikz: (w) => drawnX(w) !== '' && w.tex.includes(`xlabel={${texUnit(drawnX(w))}}`) && (!prefixed(w) || w.tex.includes('scaled x ticks=false')),
      python: (w) => drawnX(w) !== '' && w.py.includes(`set_xlabel("${drawnX(w)}"`) && (!prefixed(w) || w.py.includes('.xaxis.set_major_formatter(si(')),
    },
  },
  fonts: {
    own: {
      png: (w) => [...walkItems(w.list.items)].some((it) => it.k === 'text' && /DejaVu Sans|Inter/.test(it.font.family)),
      svg: (w) => /font-family="[^"]*(DejaVu Sans|Inter)/.test(w.svg),
      pdf: (w) => / Tf\b/.test(w.pdf),
      tikz: (w) => w.tex.includes('\\documentclass') && /\\fontsize\{|font=/.test(w.tex),
      python: (w) => /family=|font\.family|fontfamily/.test(w.py),
    },
  },
  shadows: {
    base: (e) => fig(e, { legendPos: 'outside-top' }),
    own: { png: (w) => [...walkItems(w.list.items)].some((it) => it.k === 'rrect' && !!it.shadow), svg: (w) => w.svg.includes('<feDropShadow'), pdf: (w, b) => count(w.pdf, / gs\b/g) > count(b.pdf, / gs\b/g) },
  },
};

/** The figure each output was written from (for the checks that read its words). */
const FIG = new WeakMap<Out, ExportFigure['figure']>();
/** The X label as the PNG draws it: the figure's label with the unit the scene prefixed (`[Hz]` → `[kHz]`). */
function drawnX(w: Out): string {
  const label = FIG.get(w)?.xLabel ?? '';
  const name = label.replace(/\s*\[[^\]]*\]\s*$/, '');
  return texts(w.list).find((t) => t === label || (t.startsWith(`${name} [`) && t.endsWith(']'))) ?? '';
}
const prefixed = (w: Out) => drawnX(w) !== (FIG.get(w)?.xLabel ?? '');
/** The caption's first words (its first line starts with them in every format). */
const capStart = (w: Out) => (FIG.get(w)?.caption ?? '\0').slice(0, 16);
/** WinAnsi codes pdf-lib writes for the typographic characters the FFT's words use. */
const WIN: Record<string, number> = { '—': 0x97, '–': 0x96, '’': 0x92, '…': 0x85, '•': 0x95 };
/** Whether the page content shows `s`: its longest run the standard font writes (Greek and maths go to Symbol). */
function pdfHas(pdf: string, s: string): boolean {
  const run = s.split(/[^\x20-\x7e\xa0-\xff—–’…•]+/).sort((a, b) => b.length - a.length)[0] ?? '';
  return run.trim() !== '' && pdf.includes([...run].map((c) => (WIN[c] ?? c.charCodeAt(0)).toString(16).toUpperCase().padStart(2, '0')).join(''));
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** The X label as TikZ writes it (µ as `\ensuremath{\mu}`). */
const texUnit = (label: string) => label.replace(/µ/g, '\\ensuremath{\\mu}');

export interface Cell {
  feature: ParityFeature;
  format: ParityFormat;
  level: 'full' | 'approx' | 'none';
  /** proven: the file has the feature; look: a look-only none; fail: why it failed. */
  status: 'proven' | 'look' | string;
}

/** Every cell of a case: its level and whether the file proves it. */
export async function caseCells(c: Case): Promise<Cell[]> {
  const e = caseFigure(c);
  const feats = figureFeatures(e.figure, e.traces, e.cursors, false);
  const w = await render(e);
  FIG.set(w, e.figure);
  const out: Cell[] = [];
  for (const feature of PARITY_FEATURES) {
    if (!feats.has(feature)) continue;
    const proof = PROOF[feature];
    const b = proof?.base ? await render(proof.base(e)) : w;
    for (const format of PARITY_FORMATS) {
      const level = parityLevel(feature, format);
      if (level === 'none') {
        out.push({ feature, format, level, status: LOOK_ONLY[feature] ? 'look' : 'a none cell of a feature the view draws' });
        continue;
      }
      if (!proof) {
        out.push({ feature, format, level, status: 'no proof for this feature' });
        continue;
      }
      const own = proof.own?.[format];
      const mark = format === 'tikz' || format === 'python' ? proof.marks?.[format] : undefined;
      const ok = own ? own(w, b) : MORE[format](w, b) && (mark ? mark(w, b) : true);
      out.push({ feature, format, level, status: ok ? 'proven' : 'the feature\'s mark is missing in the file' });
    }
  }
  return out;
}

describe('the FFT export parity matrix (E1c)', () => {
  it('every view the tool draws: no none cell but look-only ones, every full and approx cell proven in its file', async () => {
    const failures: string[] = [];
    const seen = new Set<ParityFeature>();
    for (const c of CASES) {
      for (const cell of await caseCells(c)) {
        seen.add(cell.feature);
        if (cell.status !== 'proven' && cell.status !== 'look') failures.push(`${c.name}: ${cell.feature} × ${cell.format} (${cell.level}): ${cell.status}`);
      }
    }
    assert.deepEqual(failures, []);
    // The views draw these features (a feature newly drawn or no longer drawn changes the matrix in notes-E1c.md).
    assert.deepEqual([...seen].sort(), ['abCursors', 'arrows', 'caption', 'extraCursors', 'fonts', 'legendInside', 'line', 'logAxes', 'markers', 'refLines', 'shadows', 'siLabels', 'spans', 'stem', 'textBoxes', 'title', 'twinAxes'].sort());
  });

  it('the dialog\'s notes for every view: only the approx cells and the look-only none cells', () => {
    for (const c of CASES) {
      const e = caseFigure(c);
      const feats = figureFeatures(e.figure, e.traces, e.cursors, false);
      for (const format of PARITY_FORMATS) {
        for (const n of parityNotes(format, feats)) assert.ok(n.level === 'approx' || LOOK_ONLY[n.feature], `${c.name} × ${format}: ${n.feature} ${n.level}`);
      }
      assert.deepEqual(parityNotes('png', feats), [], `${c.name}: PNG is the reference`);
    }
    // Look-only reasons exist only for none cells.
    for (const f of Object.keys(LOOK_ONLY) as ParityFeature[]) assert.ok(PARITY_FORMATS.some((fm) => parityLevel(f, fm) === 'none'), f);
    // A transparent background (the dialog's option) is a feature of its own, look-only.
    const e = caseFigure(CASES[0]);
    assert.ok(figureFeatures(e.figure, e.traces, e.cursors, true).has('transparent'));
  });

  it('the caption row: full in every format, from exportFigureOf(…, { caption: t })', async () => {
    const c = CASES.find((x) => x.caption) as Case;
    const cells = (await caseCells(c)).filter((x) => x.feature === 'caption');
    assert.deepEqual(cells.map((x) => `${x.format}:${x.level}:${x.status}`), PARITY_FORMATS.map((f) => `${f}:full:proven`));
  });

  it('look-only at IEEE one column: callouts without room keep their pins and are named short (F4); the caption is cut at 6 lines with "…"', () => {
    const setup = presetSetup('ieee-single');
    const L = exportLayout(setup);
    const e = exportFigureOf(ieee(), VIEW, englishWords, 'auto', L);
    const wide = exportFigureOf(ieee(), VIEW, englishWords, 'auto');
    const placed = (x: ExportFigure) => x.figure.markers.filter((m) => m.showLabel !== false && Number.isFinite(m.labelDx) && Number.isFinite(m.labelDy)).length;
    // F4 (BL341): the callouts without room are named by their short form (text boxes), so none is left out here.
    const room = labelRoom(e.figure);
    assert.ok(placed(wide) >= 4 && placed(e) < placed(wide) && room.short > 0 && room.out === 0, `${placed(e)} of ${placed(wide)} callouts placed, ${room.short} short, ${room.out} left out`);
    // The pins of the callouts without room are drawn (the markers stay in the figure every format draws).
    assert.equal(e.figure.markers.length, wide.figure.markers.length);
    const capped = exportFigureOf(ieee(), VIEW, englishWords, 'auto', L, { caption: capWords });
    const o = figureExportOpts(capped, setup);
    const list = exportDisplayList(capped.traces, capped.figure, capped.cursors, o.widthPx, false, false, { height: o.heightPx, textSize: o.textSize, lineWidth: o.lineWidth, xUnit: o.xUnit }).list;
    const lines = texts(list).filter((t) => (capped.figure.caption ?? '').replace(/\s+/g, ' ').includes(t.replace(/…$/, '').trim().slice(0, 12)) && t.length > 12);
    assert.equal(lines.length, 6, lines.join(' / '));
    assert.ok(lines[5].endsWith('…'), lines[5]);
  });
});
