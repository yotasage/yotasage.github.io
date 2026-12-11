// The FFT figure builder (U2a-2, D15; notes-S0.md §5 "The shape for U2a"): a result and the page's view → the
// plotter's FigureConfig, ResolvedTraces and CursorState for every tab, drawn by lib/plotter/scene/ (U2a-3). It
// replaced the old engine's `buildPlotSpec` (removed in U2a-3b); lib/fft/plot/figureCheck.ts holds it to fixed values.
//
// D13: the spectrum is one power array; the shown unit's array is made from it once per (spectrum, unit, scale) and
// kept in a WeakMap by the spectrum, so switching back to a unit or redrawing makes nothing. Every trace refers to the
// result's own arrays (a uniform frequency axis, no copies); the plotter's pyramid reduces them when drawn (the
// worker's reduced series of P1b are not needed). Words through `words` (D25); `theme: 'auto'` follows the site
// shade passed at draw time (P11). Framework-free; imports neither the plotter's scene (but figureLabels.ts its
// stackLabel, U7c) nor its features.

import type { AnalysisResult, CztView, SpectrumScale, SpectrumView, YAxisUnit } from '../types';
import type { CursorState, FigureConfig, PlotAnnotation, PlotMarker, RefLineItem, ResolvedTrace, ShadedSpanItem } from '../../plotter/types';
import { createBaseFigure } from '../../plotter/figureDefaults';
import { arrayAxis } from '../../plotter/traceData';
import { uniformAxis, type TimeAxis } from '../../plotter/data/timeAxis';
import { EPS_POWER } from '../dsp/spectrum';
import { harmonicName, tonePair } from '../tonePair';
import { spectrumY, spectrumYMeta, windowName } from './spectrumY';
import { DB_DECIMALS, FIGURE_GROUP, fmtDb, fmtInt } from '../format';
import { placeMarkerLabels } from './figureLabels';
import { noteAnnotations } from './figureNotes';
import { windowAtF0Trace, windowResponsePart, windowShapePart, windowedTimePart } from './figureWindow';
import {
  COMPARE_COLOURS,
  type FftView,
  type FigureOptions,
  type FigurePart,
  type FigureWords,
  ROLE,
  SLOT,
  englishWords,
  figureTrace,
  finiteRange,
  fixedMeasure,
  hLine,
  pin,
  vSpan,
} from './figureParts';

export type { FftView, FigureOptions, FigureWords, FigureWindowCompare } from './figureParts';
export { englishWords, fixedMeasure } from './figureParts';

export interface FftFigure {
  figure: FigureConfig;
  traces: ResolvedTrace[];
  cursors: CursorState;
  /** U2b-1: the figure's own ranges (Fit): X, and Y of the axis the view's `yLim` moves (the right one on Integrated noise). */
  home: { x: [number, number]; y: [number, number]; xLog: boolean };
  /** U2b-2: the view has a legend (more than one series), whether the figure draws it or the page does (`pageLegend`). */
  legend: boolean;
}

// ---- The shown spectrum, once per unit (D13) ----------------------------------------------------------------------

interface Shown {
  axis: TimeAxis;
  y: Float64Array;
  /** Over bins 1.. (the old engine's Y range leaves DC out). */
  min: number;
  max: number;
}

const SHOWN = new WeakMap<SpectrumView | CztView, Map<string, Shown>>();

/** The spectrum of `result` in `unit` on `scale` (the zoom FFT's points for a CZT result unless `dftOnly`), made once. */
export function shownSpectrum(result: AnalysisResult, unit: YAxisUnit, scale: SpectrumScale, dftOnly = false): Shown {
  const czt = !dftOnly && result.setup.estimator === 'czt' && result.cztView ? result.cztView : null;
  const src: SpectrumView | CztView = czt ?? result.spectrum;
  const key = `${unit}|${unit === 'asd' || unit === 'nsd' ? 'noise' : scale}`;
  let byKey = SHOWN.get(src);
  if (!byKey) SHOWN.set(src, (byKey = new Map()));
  const hit = byKey.get(key);
  if (hit) return hit;
  let y: Float64Array;
  let axis: TimeAxis;
  if (czt) {
    y = spectrumY(result, unit, scale).y;
    axis = arrayAxis(czt.freqs);
  } else {
    const sp = result.spectrum;
    y = new Float64Array(sp.power.length);
    levelsInto(sp, unit, scale, y);
    axis = uniformAxis(0, sp.df, y.length);
  }
  const r = finiteRange(y, 1);
  const shown: Shown = { axis, y, min: r.min, max: r.max };
  byKey.set(key, shown);
  return shown;
}

/**
 * `plotLevel(sp, unit, scale)` (lib/fft/dsp/spectrum.ts `unitLevel`) of every bin into `out`, in one loop without a
 * call per bin (about half the time on 2^20 points). The same operations in the same order, so the values are those of
 * the old engine's arrays bit for bit: dB = 10·log10(max(ε, P)), then ((dB − c1) + c2) − c3, an absent term being 0.
 */
function levelsInto(sp: SpectrumView, unit: YAxisUnit, scale: SpectrumScale, out: Float64Array): void {
  const p = sp.power;
  const n = out.length;
  if (unit === 'asd') {
    const s = 1 / Math.sqrt(Math.max(1e-30, sp.df) * sp.gainSq);
    for (let k = 0; k < n; k++) out[k] = 20 * Math.log10(Math.max(Math.sqrt(Math.max(EPS_POWER, p[k])) * s, 1e-18));
    return;
  }
  const pfsDb = sp.pfs !== null ? 10 * Math.log10(sp.pfs) : 0;
  let c1: number;
  let c2 = sp.toneDb;
  let c3 = scale === 'noise' ? sp.toneDb : 0;
  if (unit === 'nsd') {
    c1 = pfsDb;
    c2 = 0;
    c3 = 10 * Math.log10(Math.max(1e-30, sp.df));
  } else c1 = unit === 'dBV' ? 0 : unit === 'dBm' ? 10 * Math.log10(sp.rRef) - 30 : pfsDb;
  for (let k = 0; k < n; k++) out[k] = 10 * Math.log10(Math.max(EPS_POWER, p[k])) - c1 + c2 - c3;
}

const axisX = (axis: TimeAxis, k: number): number => (axis.kind === 'uniform' ? axis.t0 + k * axis.dt : axis.values[k]);

// ---- Views ----------------------------------------------------------------------------------------------------------

function spectrumPart(result: AnalysisResult, view: FftView, words: FigureWords): { part: FigurePart; priority: number[] } {
  const sp = result.spectrum;
  const czt = result.setup.estimator === 'czt' && !!result.cztView;
  const scale = view.scale ?? 'tone';
  const meta = spectrumYMeta(result, view.yUnit, scale, words);
  const shown = shownSpectrum(result, view.yUnit, scale);
  const n = shown.y.length;
  const levelAt = (bin: number): number => shown.y[Math.min(n - 1, Math.max(0, bin))];
  const fAt = (k: number): number | undefined => (k < 0 || k >= n ? undefined : axisX(shown.axis, k));
  const dB = meta.unit.startsWith('dB');

  let yMax = shown.max;
  let yMin = shown.min;
  if (!Number.isFinite(yMax)) {
    yMax = 0;
    yMin = -140;
  }
  const topLim = Math.ceil((yMax + 8) / 10) * 10;
  const botLim = Math.max(topLim - 160, Math.floor((yMin - 10) / 10) * 10);
  const xMin = view.xScale === 'log' ? Math.max(fAt(1) ?? sp.df, sp.df) : (fAt(0) ?? 0);
  const xMax = fAt(n - 1) ?? sp.nyquist;

  const traces: ResolvedTrace[] = [
    figureTrace('primary', result.datasetName, shown.axis, shown.y, { color: ROLE.primary, lineWidth: 1.25, unit: meta.unit }),
  ];
  let xMaxAll = xMax;
  const others = !czt ? (view.compare ?? []) : [];
  others.forEach((other, idx) => {
    const o = shownSpectrum(other, view.yUnit, scale, true);
    const ps = other.spectrum;
    const otherMax = ps.power.length > 0 ? (ps.power.length - 1) * ps.df : ps.nyquist;
    if (otherMax > xMaxAll) xMaxAll = otherMax;
    traces.push(figureTrace(`cmp-${idx}`, other.datasetName, o.axis, o.y, { color: COMPARE_COLOURS[idx % COMPARE_COLOURS.length], lineWidth: 1.1, unit: meta.unit }));
  });
  if (view.windowAtF0 && !czt) {
    const t = windowAtF0Trace(result, levelAt, botLim, words);
    if (t) traces.push(t);
  }

  const markers: PlotMarker[] = [];
  const priority: number[] = [];
  if (view.markers && !czt && view.yUnit !== 'asd' && view.yUnit !== 'nsd') {
    // U7d: a two-tone record's tones are f1 (lower) and f2 (upper), with the IMD products marked, not harmonics of one tone.
    const pair = tonePair(result);
    if (pair) {
      markers.push(pin('f1', pair.f1.freqHz, levelAt(pair.f1.bin), 'f1', ROLE.fundamental, 'circle', 'primary'));
      markers.push(pin('f2', pair.f2.freqHz, levelAt(pair.f2.bin), 'f2', ROLE.fundamental, 'circle', 'primary'));
    } else markers.push(pin('f0', result.tone.freqHz, levelAt(result.tone.bin), 'f0', ROLE.fundamental, 'circle', 'primary'));
    const firstHarmonic = markers.length;
    if (pair) result.imTones.forEach((im, i) => markers.push(pin(`IM${i}`, im.freqHz, levelAt(im.bin), im.label, ROLE.harmonic, 'triangle', 'primary')));
    else for (const h of result.harmonics.slice(0, 7)) markers.push(pin(`H${h.order}`, h.foldedFreqHz, levelAt(h.bin), `H${h.order}`, ROLE.harmonic, 'triangle', 'primary'));
    const s = result.worstNonHarmonicSpur;
    if (s) markers.push(pin('spur', s.freqHz, levelAt(s.bin), words('fft.fig.spur'), ROLE.spur, 'diamond', 'primary'));
    // The tones first, then the worst spur, then the harmonics in order.
    for (let i = 0; i < firstHarmonic; i++) priority.push(i);
    if (s) priority.push(markers.length - 1);
  }

  const refLines: RefLineItem[] = [];
  if (!czt && view.yUnit === 'dBFS') {
    if (view.noiseFloor && sp.meanNoiseBinDbfs !== null) {
      const y = sp.meanNoiseBinDbfs + meta.floorOffsetDb;
      refLines.push(hLine('floor-mean', y, words('fft.fig.meanFloor', { level: fmtDb(y, DB_DECIMALS.note, '') }), ROLE.floor));
    }
    if (view.idealFloor && sp.idealFloorDbfs !== null && result.setup.bits) {
      const y = sp.idealFloorDbfs + meta.floorOffsetDb;
      refLines.push(hLine('floor-ideal', y, words('fft.fig.idealFloor', { bits: result.setup.bits, level: fmtDb(y, DB_DECIMALS.note, '') }), ROLE.ideal));
    }
  }

  const spans: ShadedSpanItem[] = [];
  if (result.setup.band) {
    spans.push(vSpan('band', Math.max(xMin, result.setup.band[0]), Math.min(xMax, result.setup.band[1]), words('fft.fig.band'), ROLE.band));
  }
  const dcTop = !czt && result.bins.dcEnd >= 0 ? (result.bins.dcEnd + 0.5) * sp.df : -Infinity;
  if (dcTop > xMin) spans.push(vSpan('dc', xMin, dcTop, words('fft.fig.dc'), SLOT.ink, 0.08, false));

  const isCompare = others.length > 0;
  return {
    part: {
      title: isCompare
        ? words('fft.fig.titleCompare', { count: traces.length - (traces[traces.length - 1].config.id === 'win-at-f0' ? 1 : 0) })
        : result.conditions?.estimator === 'welch'
          ? words('fft.fig.titleSpectrumWelch', { name: result.datasetName, window: windowName(result, words), count: fmtInt(result.conditions.segments, FIGURE_GROUP), len: fmtInt(result.conditions.transformN, FIGURE_GROUP) })
          : words('fft.fig.titleSpectrum', { name: result.datasetName, window: windowName(result, words), n: fmtInt(result.setup.n, FIGURE_GROUP) }),
      xLabel: words('fft.fig.xFreq'),
      yLabel: meta.label,
      xScale: view.xScale,
      xLim: [xMin, xMaxAll],
      yLim: [botLim, topLim],
      mode: 'line',
      yTickFormat: dB ? 'plain' : 'si',
      traces,
      markers,
      refLines,
      spans,
      showLegend: traces.length > 1,
      curves: traces.filter((t) => t.config.id !== 'win-at-f0'),
    },
    priority,
  };
}

function timePart(result: AnalysisResult, view: FftView, words: FigureWords): FigurePart {
  const windowed = view.windowed ? windowedTimePart(result, words) : null;
  if (windowed) return windowed;
  const tp = result.timePlot;
  const unit = result.unit === 'V' || result.unit === 'A' ? result.unit : '';
  const r = finiteRange(tp.y);
  const yMin = Number.isFinite(r.min) ? r.min : 0;
  const yMax = Number.isFinite(r.max) ? r.max : 0;
  const pad = Math.max((yMax - yMin) * 0.1, 1e-9);
  const tAxis = arrayAxis(tp.t);
  const traces = [figureTrace('signal', result.signalLabel, tAxis, tp.y, { color: ROLE.primary, lineWidth: 1.25, unit })];
  if (tp.cm) traces.push(figureTrace('cm', words('fft.fig.commonMode'), tAxis, tp.cm, { color: SLOT.orange, lineWidth: 1.1, lineStyle: 'dashed', unit }));
  const x0 = tp.t[0] ?? 0;
  const x1 = tp.t[tp.t.length - 1] ?? 1;
  return {
    title: words('fft.fig.titleTime', { name: result.signalLabel }),
    xLabel: words('fft.fig.xTime'),
    yLabel: words('fft.fig.yAmplitude', { unit: result.unit }),
    xScale: 'linear',
    xLim: [x0, x1 > x0 ? x1 : x0 + 1],
    yLim: [yMin - pad, yMax + pad],
    mode: 'line',
    yTickFormat: 'si',
    traces,
    markers: [],
    refLines: [],
    spans: [vSpan('fft-span', tp.activeStartT, tp.activeEndT, words('fft.fig.fftSpan'), ROLE.band)],
    showLegend: traces.length > 1,
  };
}

/** Harmonics: a stem per order down from 0 dBc (the plotter's bars and stems start at zero; a stem's dot marks the level). */
function harmonicsPart(result: AnalysisResult, words: FigureWords): FigurePart {
  const hs = result.harmonics;
  if (tonePair(result)) return productsPart(result, words);
  const xs = Float64Array.from(hs, (h) => h.order);
  const ys = Float64Array.from(hs, (h) => h.dbc);
  let yMin = -120;
  for (const v of ys) if (Number.isFinite(v) && v - 10 < yMin) yMin = Math.floor((v - 10) / 10) * 10;
  return {
    title: words('fft.fig.titleHarmonics', { count: hs.length }),
    xLabel: words('fft.fig.xHarmonic'),
    yLabel: words('fft.fig.yHarmonic'),
    xScale: 'linear',
    xLim: [1.5, Math.max(5.5, (xs[xs.length - 1] ?? 10) + 0.5)],
    yLim: [Math.max(-180, yMin), 0],
    mode: 'stem',
    yTickFormat: 'plain',
    traces: [figureTrace('harmonics', words('fft.fig.harmonics'), arrayAxis(xs), ys, { color: ROLE.harmonic, lineWidth: 2, marker: 'circle', markerSize: 5 })],
    markers: [],
    refLines: [],
    spans: [],
    showLegend: false,
  };
}

/** The products' callouts drawn at most (U7h-2): orders 2–3 have 10, 2–5 have 28; the rest stay unnamed stems. */
const PRODUCT_CALLOUTS = 28;

/**
 * U7h-2 (D45): a two-tone record's distortion products m·f₁ + n·f₂ of orders 2…H as stems in the list's order (by
 * order, then sums before differences), each named in a callout ("2f₁ − f₂"), at dBc to the weaker tone.
 */
function productsPart(result: AnalysisResult, words: FigureWords): FigurePart {
  const hs = result.harmonics;
  const xs = Float64Array.from(hs, (_, i) => i + 1);
  const ys = Float64Array.from(hs, (h) => h.dbc);
  let yMin = -120;
  for (const v of ys) if (Number.isFinite(v) && v - 10 < yMin) yMin = Math.floor((v - 10) / 10) * 10;
  const markers: PlotMarker[] = [];
  hs.slice(0, PRODUCT_CALLOUTS).forEach((h, i) => {
    if (Number.isFinite(h.dbc)) markers.push(pin(`P${i}`, i + 1, h.dbc, harmonicName(h), ROLE.harmonic, 'circle', 'products'));
  });
  return {
    title: words('fft.fig.titleProducts', { count: hs.length, n: result.conditions.harmonics }),
    xLabel: words('fft.fig.xProduct'),
    yLabel: words('fft.fig.yHarmonic'),
    xScale: 'linear',
    xLim: [0.5, Math.max(5.5, hs.length + 0.5)],
    yLim: [Math.max(-180, yMin), 0],
    mode: 'stem',
    yTickFormat: 'plain',
    traces: [figureTrace('products', words('fft.fig.products'), arrayAxis(xs), ys, { color: ROLE.harmonic, lineWidth: 2, marker: 'circle', markerSize: 5 })],
    markers,
    refLines: [],
    spans: [],
    showLegend: false,
  };
}

/** Integrated noise: the cumulative RMS noise on the right axis over the noise density it sums (the view's unit) on the left. */
function intNoisePart(result: AnalysisResult, view: FftView, words: FigureWords): FigurePart {
  const sp = result.spectrum;
  const scale = view.scale ?? 'tone';
  const cum = sp.cumulativeNoiseRms;
  let yMax = 0;
  for (let i = 0; i < cum.length; i++) if (cum[i] > yMax) yMax = cum[i];
  const xMin = view.xScale === 'log' ? sp.df : 0;
  const axis = uniformAxis(0, sp.df, cum.length);
  const shown = shownSpectrum(result, view.yUnit, scale, true);
  const meta = spectrumYMeta({ ...result, cztView: undefined }, view.yUnit, scale, words);
  const dB = meta.unit.startsWith('dB');
  const top = Number.isFinite(shown.max) ? Math.ceil((shown.max + 8) / 10) * 10 : 0;
  const bot = Number.isFinite(shown.min) ? Math.max(top - 160, Math.floor((shown.min - 10) / 10) * 10) : -140;
  const rmsUnit = result.unit === 'V' || result.unit === 'A' ? `${result.unit}rms` : '';
  return {
    title: words('fft.fig.titleIntNoise', { unit: result.unit }),
    xLabel: words('fft.fig.xFreq'),
    yLabel: meta.label,
    yRightLabel: words('fft.fig.yIntNoise', { unit: result.unit }),
    xScale: view.xScale,
    xLim: [xMin, sp.nyquist],
    yLim: [bot, top],
    yRightLim: [0, Math.max(yMax * 1.12, 1e-12)],
    mode: 'line',
    yTickFormat: dB ? 'plain' : 'si',
    traces: [
      figureTrace('density', result.datasetName, shown.axis, shown.y, { color: SLOT.sky, lineWidth: 1, opacity: 0.55, unit: meta.unit }),
      figureTrace('intnoise', words('fft.fig.intNoise'), axis, cum, { color: ROLE.primary, lineWidth: 1.6, yAxis: 'right', unit: rmsUnit }),
    ],
    markers: [],
    refLines: [],
    spans: result.setup.band ? [vSpan('band', Math.max(xMin, result.setup.band[0]), Math.min(sp.nyquist, result.setup.band[1]), words('fft.fig.band'), ROLE.band)] : [],
    showLegend: true,
  };
}

// ---- The figure ---------------------------------------------------------------------------------------------------

/**
 * The figure, traces and (off) cursors of `result` as `view` shows it. `options.measure` and `options.plot` place the
 * marker labels (the page passes its canvas measure and the plot area; tests a fixed-width measure).
 */
export function buildFftFigure(result: AnalysisResult, view: FftView, words: FigureWords = englishWords, options: FigureOptions = {}): FftFigure {
  let part: FigurePart;
  let priority: number[] = [];
  if (view.tab === 'spectrum') ({ part, priority } = spectrumPart(result, view, words));
  else if (view.tab === 'time') part = timePart(result, view, words);
  else if (view.tab === 'harmonics') part = harmonicsPart(result, words);
  else if (view.tab === 'window') part = view.windowView === 'response' ? windowResponsePart(result, words, view.windowCompare) : windowShapePart(result, words, view.windowCompare);
  else part = intNoisePart(result, view, words);
  if (view.hidden?.length) {
    // U2b-2: hidden series stay in the traces (the page's legend lists them dimmed), drawn and read by nothing.
    const hidden = new Set(view.hidden);
    const shown = (t: ResolvedTrace) => !hidden.has(t.config.id);
    const hide = (t: ResolvedTrace): ResolvedTrace => (shown(t) ? t : { ...t, config: { ...t.config, visible: false } });
    part = { ...part, traces: part.traces.map(hide), curves: (part.curves ?? part.traces.filter((t) => t.config.yAxis === 'left')).filter(shown) };
  }
  const freqAxis = view.tab === 'spectrum' || view.tab === 'intnoise';
  if (freqAxis && view.pinned?.length) priority = addPinned(part, result, view, priority);
  const visible = part.traces.filter((t) => t.config.visible);

  const right = part.yRightLim !== undefined;
  const xLim = view.xLim ?? part.xLim;
  const yLeft = right ? part.yLim : (view.yLim ?? part.yLim);
  const yRight = right ? (view.yLim ?? part.yRightLim!) : null;
  const xUnit = /\[([^\]]+)\]/.exec(part.xLabel)?.[1] ?? '';

  // F4 (BL341): the short labels of the callouts with no room (text boxes, under the visitor's notes).
  let shortLabels: PlotAnnotation[] = [];
  if (part.markers.length > 0) {
    const units = new Map(part.traces.map((t) => [t.config.id, t.config.unit]));
    shortLabels = placeMarkerLabels(
      part.markers,
      {
        xLim,
        yLim: yLeft,
        xLog: part.xScale === 'log',
        width: options.plot?.width ?? 720,
        height: options.plot?.height ?? 380,
        xUnit,
        measure: options.measure ?? fixedMeasure,
        unitOf: (id) => (id ? (units.get(id) ?? '') : ''),
        curves: part.curves ?? part.traces.filter((t) => t.config.yAxis === 'left'),
        refLines: part.refLines,
        legend: part.showLegend ? visible.map((t) => t.config.label) : [],
        moved: freqAxis ? view.labels : undefined,
      },
      priority,
    );
  }

  const figure = createBaseFigure({
    title: part.title,
    xLabel: part.xLabel,
    yLeftLabel: part.yLabel,
    yRightLabel: part.yRightLabel ?? '',
    mode: part.mode,
    theme: 'auto',
    xScale: part.xScale,
    yLeftScale: 'linear',
    yRightScale: 'linear',
    showLegend: part.showLegend && !view.pageLegend && visible.length > 0,
    legendPos: 'upper-right',
    autoDualY: false,
    xLim,
    yLeftLim: yLeft,
    yRightLim: yRight,
    homeXLim: part.xLim,
    homeYLeftLim: part.yLim,
    xTickFormat: 'si',
    yTickFormat: part.yTickFormat,
    refLines: part.refLines,
    spans: part.spans,
    markers: part.markers,
    // U8d (D43): the visitor's notes this view shows, on the axis the view's Y range moves.
    annotations: withShort(shortLabels, noteAnnotations(view, xLim, right ? yRight! : yLeft, part.xScale === 'log')),
  });

  const [a, b] = part.xScale === 'log' && xLim[0] > 0
    ? [xLim[0] * (xLim[1] / xLim[0]) ** (1 / 3), xLim[0] * (xLim[1] / xLim[0]) ** (2 / 3)]
    : [xLim[0] + (xLim[1] - xLim[0]) / 3, xLim[0] + (2 * (xLim[1] - xLim[0])) / 3];
  const home = { x: part.xLim, y: right ? part.yRightLim! : part.yLim, xLog: part.xScale === 'log' };
  const cursors: CursorState = { enabled: false, a, b };
  if (freqAxis && view.cursors) addCursors(figure, cursors, view.cursors, result.spectrum.df);
  return { figure, traces: part.traces, cursors, home, legend: part.showLegend };
}

/** F4: the short labels first (drawn under the notes), the notes' array itself when there are none. */
const withShort = (short: PlotAnnotation[], notes: PlotAnnotation[]): PlotAnnotation[] => (short.length > 0 ? [...short, ...notes] : notes);

/**
 * U3c: the visitor's pinned markers on the analysed spectrum's bins, at its level in the view's unit and scale (on the
 * Integrated noise view the density's), drawn in their own look (a square in the ink slot) with their label always
 * shown. Their labels are placed after the tones' and before the spur's and the harmonics' (the new priority).
 */
function addPinned(part: FigurePart, result: AnalysisResult, view: FftView, priority: number[]): number[] {
  const shown = shownSpectrum(result, view.yUnit, view.scale ?? 'tone', true);
  const n = shown.y.length;
  const czt = result.setup.estimator === 'czt' && !!result.cztView;
  const traceId = view.tab === 'intnoise' ? 'density' : czt ? null : 'primary';
  const df = result.spectrum.df;
  const markers = [...part.markers];
  const first = markers.length;
  for (const m of view.pinned ?? []) {
    if (!(m.bin >= 0 && m.bin < n)) continue;
    markers.push({ ...pin(`pin-${m.id}`, m.bin * df, shown.y[m.bin], m.label, SLOT.ink, 'square', traceId), showLabel: true });
  }
  part.markers = markers;
  const pins: number[] = [];
  for (let i = first; i < markers.length; i++) pins.push(i);
  const tones = priority.filter((i) => /^f[012]$/.test(markers[i].id));
  return [...tones, ...pins, ...priority.filter((i) => !tones.includes(i))];
}

/**
 * U3c: cursors A and B in the figure (exports only): both placed are the plotter's A and B with the band between them
 * shaded (a span that follows them) and their badges under the plot; one alone is a line of its own in the export
 * look's cursor colour.
 */
function addCursors(figure: FigureConfig, cursors: CursorState, c: NonNullable<FftView['cursors']>, df: number): void {
  if (c.a === undefined && c.b === undefined) return;
  figure.exportShowCursors = true;
  if (c.a !== undefined && c.b !== undefined) {
    const fa = c.a * df;
    const fb = c.b * df;
    Object.assign(cursors, { enabled: true, a: fa, b: fb, aLabel: 'A', bLabel: 'B' });
    figure.spans = [
      ...figure.spans,
      { id: 'cursor-band', orientation: 'v', min: Math.min(fa, fb), max: Math.max(fa, fb), label: '', color: '', subplot: 0, opacity: 0.12, followCursors: true, showLabel: false },
    ];
    return;
  }
  const w = c.a !== undefined ? 'a' : 'b';
  const k = (w === 'a' ? c.a : c.b) as number;
  cursors.extraCursors = [{ id: `cursor-${w}`, orientation: 'v', value: k * df, label: w.toUpperCase(), color: c.colours?.[w] ?? (w === 'a' ? SLOT.vermillion : SLOT.blue) }];
}
