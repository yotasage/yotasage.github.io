// PlotSpec builders for seeing the FFT tool's window (plan docs/plotter/fft-window.md, FW1): the Window tab's Shape and
// Response views (with a compare window and the fundamental's bins), the Time tab's windowed overlay and the
// Spectrum tab's "Window at f0" curve. buildPlotSpec in engine.ts calls these from its options.

import type { AnalysisResult, FigureStyleId, ResolvedWindowKind, WindowFacts, WindowParams } from '../types';
import type { PlotHLine, PlotMarker, PlotSeries, PlotSpan, PlotSpec, PlotTheme } from './engine';
import { generateWindow } from '../../dsp/windows';
import { RESPONSE_STEPS_PER_BIN, computeWindowFacts, factsPrototype, responseGrid } from '../../dsp/windowFacts';

export interface WindowCompare {
  kind: ResolvedWindowKind;
  params: WindowParams;
}

/** Segment windows drawn at most in the Welch time overlay (evenly picked when there are more). */
export const WELCH_MAX_DRAWN = 64;
/** Dots on the Shape view's line up to this window length. */
export const SHAPE_DOTS_MAX_N = 128;
const SHAPE_POINTS = 1024;

/** `color` mixed with `bg` (amount = share of color); hex colours only, anything else is returned as it is. */
export function mixColor(color: string, bg: string, amount: number): string {
  const parse = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : null);
  const a = parse(color);
  const b = parse(bg);
  if (!a || !b) return color;
  return `#${a.map((v, i) => Math.round(v * amount + b[i] * (1 - amount)).toString(16).padStart(2, '0')).join('')}`;
}

function fmtBins(v: number, digits = 2): string {
  return Number.isFinite(v) ? v.toFixed(digits) : '—';
}

/** Window length of the result: N, or the Welch segment length L. */
function windowLength(result: AnalysisResult): number {
  if (result.windowView) return result.windowView.length;
  const xs = result.windowMetrics.shapeX;
  return xs.length > 0 ? Math.round(xs[xs.length - 1]) + 1 : result.setup.n;
}

interface CompareData {
  shapeX: Float64Array;
  shapeY: Float64Array;
  response: { u: Float64Array; db: Float64Array };
  facts: WindowFacts;
}
const compareCache = new Map<string, CompareData>();

/** The compare window at length n (a 4 096-point prototype for its response and figures when n is longer). */
export function compareWindowData(cmp: WindowCompare, n: number): CompareData {
  const key = `${cmp.kind}|${cmp.params.kaiserBeta}|${cmp.params.chebyshevDb}|${cmp.params.gaussianSigma}|${cmp.params.tukeyAlpha}|${n}`;
  const hit = compareCache.get(key);
  if (hit) return hit;
  const m = Math.max(1, Math.min(n, SHAPE_POINTS));
  const w = generateWindow(cmp.kind, m, cmp.params);
  const shapeX = new Float64Array(m);
  for (let i = 0; i < m; i++) shapeX[i] = (i * n) / m;
  const proto = factsPrototype(cmp.kind, cmp.params, n, n === m ? w : undefined);
  const data: CompareData = {
    shapeX,
    shapeY: w,
    response: responseGrid(proto, 0),
    facts: computeWindowFacts(cmp.kind, cmp.params, n, undefined, undefined, proto),
  };
  if (compareCache.size >= 8) compareCache.delete(compareCache.keys().next().value as string);
  compareCache.set(key, data);
  return data;
}

/** Window tab, Shape: w[n] over the record (or one Welch segment) with coherent gain and rms lines. */
export function buildWindowShapeSpec(
  result: AnalysisResult,
  theme: PlotTheme,
  themeId: FigureStyleId,
  compare?: WindowCompare | null,
): PlotSpec {
  const wm = result.windowMetrics;
  const wv = result.windowView;
  const len = windowLength(result);
  const cg = wv ? wv.facts.coherentGain : wm.coherentGain;
  const rms = wv ? wv.facts.rmsGain : Math.sqrt(wm.s2 / Math.max(1, len));
  const series: PlotSeries[] = [
    {
      id: 'win-rect',
      label: 'Rectangular',
      x: [0, Math.max(1, len - 1)],
      y: [1, 1],
      color: mixColor(theme.fg, theme.axesBg, 0.3),
      lineWidth: 1,
    },
    { id: 'win-shape', label: `${wm.kind} w[n]`, x: wm.shapeX, y: wm.shapeY, color: theme.palette[0], lineWidth: 1.6 },
  ];
  let yMin = 0;
  let yMax = 1;
  for (const v of wm.shapeY) {
    if (v < yMin) yMin = v;
    if (v > yMax) yMax = v;
  }
  if (compare) {
    const c = compareWindowData(compare, len);
    series.push({
      id: 'win-compare',
      label: `${compare.kind} (compare)`,
      x: c.shapeX,
      y: c.shapeY,
      color: theme.palette[1],
      lineWidth: 1.4,
      dash: [6, 4],
    });
    for (const v of c.shapeY) {
      if (v < yMin) yMin = v;
      if (v > yMax) yMax = v;
    }
  }
  const markers: PlotMarker[] = [];
  if (len <= SHAPE_DOTS_MAX_N) {
    for (let i = 0; i < wm.shapeX.length; i++) {
      markers.push({ x: wm.shapeX[i], y: wm.shapeY[i], label: '', color: theme.palette[0], shape: 'circle' });
    }
  }
  const hLines: PlotHLine[] = [
    {
      y: cg,
      label: `Coherent gain ${cg.toFixed(3)} (${(20 * Math.log10(Math.max(1e-300, Math.abs(cg)))).toFixed(2)} dB)`,
      color: theme.accentFundamental,
      dash: [5, 4],
    },
    { y: rms, label: `RMS ${rms.toFixed(3)}`, color: theme.accentFloor, dash: [2, 3] },
  ];
  const welch = wv?.welch;
  const pad = 0.06 * (yMax - yMin);
  return {
    kind: 'window',
    title: welch
      ? `Window shape — ${wm.kind}, each of ${welch.count} segments (L = ${len.toLocaleString()})`
      : `Window shape — ${wm.kind} (N = ${len.toLocaleString()})`,
    xLabel: 'Sample n',
    yLabel: 'w[n]',
    xUnit: '',
    yUnit: '',
    xScale: 'linear',
    yScale: 'linear',
    xLim: [0, Math.max(1, len - 1)],
    yLim: [yMin - pad, yMax + pad],
    themeId,
    series,
    markers,
    hLines,
    vSpans: [],
    xTickFormatter: 'number',
    yTickFormatter: 'number',
    showLegend: true,
  };
}

/** Clamp dB values to at least `floor` (exporters and pgfplots dislike values far outside the axes). */
function clampDb(y: ArrayLike<number>, floor: number): Float64Array {
  const out = new Float64Array(y.length);
  for (let i = 0; i < y.length; i++) out[i] = Math.max(floor, y[i]);
  return out;
}

/**
 * Window tab, Response: |W(f)| in dB over +-16 bins with the highest sidelobe, the main lobe to the first null as a
 * shaded span, the -3 dB and -6 dB half widths as marks, and the fundamental's DFT bins (k - delta) as dots. Dots
 * below the axis floor are drawn on the floor, so every bin's place stays visible.
 */
export function buildWindowResponseSpec(
  result: AnalysisResult,
  theme: PlotTheme,
  themeId: FigureStyleId,
  compare?: WindowCompare | null,
): PlotSpec {
  const wm = result.windowMetrics;
  const wv = result.windowView;
  const len = windowLength(result);
  const facts = wv?.facts;
  const hsl = facts && Number.isFinite(facts.highestSidelobeDb) ? facts.highestSidelobeDb : wm.highestSidelobeDb;
  const enbw = facts ? facts.enbwBins : wm.enbwBins;
  const cmp = compare ? compareWindowData(compare, len) : null;
  let lowest = hsl;
  if (cmp && Number.isFinite(cmp.facts.highestSidelobeDb)) lowest = Math.min(lowest, cmp.facts.highestSidelobeDb);
  const floor = Math.max(-240, Math.min(-140, Math.floor((lowest - 30) / 20) * 20));

  const resp = wv ? wv.response : { u: new Float64Array(0), db: new Float64Array(0) };
  const series: PlotSeries[] = [
    {
      id: 'win-freq',
      label: `${wm.kind} |W(f)|`,
      x: resp.u,
      y: clampDb(resp.db, floor - 10),
      color: theme.palette[0],
      lineWidth: 1.5,
    },
  ];
  if (cmp && compare) {
    series.push({
      id: 'win-compare',
      label: `${compare.kind} (compare, sidelobe ${fmtBins(cmp.facts.highestSidelobeDb, 1)} dB)`,
      x: cmp.response.u,
      y: clampDb(cmp.response.db, floor - 10),
      color: theme.palette[1],
      lineWidth: 1.3,
      dash: [6, 4],
    });
  }

  const vSpans: PlotSpan[] = [];
  const markers: PlotMarker[] = [];
  if (facts) {
    if (Number.isFinite(facts.firstNullBins)) {
      vSpans.push({
        x0: -facts.firstNullBins,
        x1: facts.firstNullBins,
        color: theme.bandFill,
        label: `Main lobe ±${fmtBins(facts.firstNullBins)} bins`,
      });
    }
    const mark = (u: number, y: number, label: string) => {
      if (Number.isFinite(u)) markers.push({ x: u, y, label, color: theme.accentSpur, shape: 'diamond' });
    };
    mark(facts.bw3dBBins / 2, -3, `−3 dB: ${fmtBins(facts.bw3dBBins)}`);
    mark(-facts.bw3dBBins / 2, -3, '');
    mark(-facts.bw6dBBins / 2, -6, `−6 dB: ${fmtBins(facts.bw6dBBins)}`);
    mark(facts.bw6dBBins / 2, -6, '');
  }
  const tone = wv?.tone;
  if (tone) {
    for (let i = 0; i < tone.markerU.length; i++) {
      markers.push({
        x: tone.markerU[i],
        y: Math.max(floor, tone.markerDb[i]),
        label: i === (tone.markerU.length - 1) / 2 ? 'f0 bin' : '',
        color: theme.accentFundamental,
        shape: 'circle',
      });
    }
  }

  const toneNote = tone ? `, f0 at δ = ${tone.delta >= 0 ? '+' : '−'}${Math.abs(tone.delta).toFixed(3)} bin` : '';
  return {
    kind: 'window',
    title: `Window frequency response — ${wm.kind} (ENBW = ${enbw.toFixed(3)} bins, sidelobe ${hsl.toFixed(1)} dB${toneNote})`,
    xLabel: 'Offset from carrier (bins)',
    yLabel: 'Normalized response (dB)',
    xUnit: 'bins',
    yUnit: 'dB',
    xScale: 'linear',
    yScale: 'linear',
    xLim: [-16, 16],
    yLim: [floor, 5],
    themeId,
    series,
    markers,
    hLines: [
      {
        y: hsl,
        label: `Highest sidelobe (${hsl.toFixed(1)} dB)`,
        color: theme.accentHarmonic,
        dash: [5, 4],
      },
    ],
    vSpans,
    xTickFormatter: 'number',
    yTickFormatter: 'number',
    showLegend: true,
  };
}

/**
 * Time tab, "Windowed": DFT and CZT draw x[n] w[n] over the record drawn faintly, with the envelope +-w[n] peak|x|
 * dashed, zoomed to the FFT span; Welch draws each segment's window (scaled to peak|x|) faintly over the signal,
 * at most 64 of them. Null when the result has no window view.
 */
export function buildWindowedTimeSpec(result: AnalysisResult, theme: PlotTheme, themeId: FigureStyleId): PlotSpec | null {
  const wv = result.windowView;
  if (!wv || (!wv.span && !wv.welch)) return null;
  const series: PlotSeries[] = [];
  let title: string;
  let xLim: [number, number];
  let yMin = Infinity;
  let yMax = -Infinity;
  const range = (y: ArrayLike<number>) => {
    for (let i = 0; i < y.length; i++) {
      const v = y[i];
      if (!Number.isFinite(v)) continue;
      if (v < yMin) yMin = v;
      if (v > yMax) yMax = v;
    }
  };

  if (wv.span) {
    const s = wv.span;
    const peak = s.peakAbs;
    const envUp = new Float64Array(s.w.length);
    const envDown = new Float64Array(s.w.length);
    for (let i = 0; i < s.w.length; i++) {
      envUp[i] = s.w[i] * peak;
      envDown[i] = -envUp[i];
    }
    series.push(
      {
        id: 'signal-raw',
        label: `${result.signalLabel} (as recorded)`,
        x: s.rawT,
        y: s.rawY,
        color: mixColor(theme.palette[0], theme.axesBg, 0.3),
        lineWidth: 1,
      },
      { id: 'signal-windowed', label: 'x[n]·w[n] (what the FFT sees)', x: s.t, y: s.xw, color: theme.palette[0], lineWidth: 1.25 },
      { id: 'win-env', label: `±w[n]·peak|x| (${wv.kind})`, x: s.t, y: envUp, color: theme.palette[1], lineWidth: 1.1, dash: [5, 4] },
      { id: 'win-env-neg', label: '', x: s.t, y: envDown, color: theme.palette[1], lineWidth: 1.1, dash: [5, 4], legend: false },
    );
    range(s.rawY);
    range([peak, -peak]);
    title = `Time domain — ${result.signalLabel}, ${wv.kind} window (N = ${s.n.toLocaleString()})`;
    xLim = [s.startT, s.endT > s.startT ? s.endT : s.startT + 1 / Math.max(1e-300, wv.fs)];
  } else {
    const ws = wv.welch!;
    const tp = result.timePlot;
    series.push({ id: 'signal', label: result.signalLabel, x: tp.t, y: tp.y, color: theme.palette[0], lineWidth: 1.1 });
    range(tp.y);
    const drawn = Math.min(ws.count, WELCH_MAX_DRAWN);
    const segColor = mixColor(theme.palette[1], theme.axesBg, 0.6);
    for (let j = 0; j < drawn; j++) {
      const i = drawn === ws.count ? j : Math.round((j * (ws.count - 1)) / Math.max(1, drawn - 1));
      const t0 = ws.startT[i];
      const t1 = ws.endT[i];
      const x = new Float64Array(ws.shapeU.length);
      const y = new Float64Array(ws.shapeU.length);
      for (let k = 0; k < x.length; k++) {
        x[k] = t0 + ws.shapeU[k] * (t1 - t0);
        y[k] = ws.shapeW[k] * ws.peakAbs;
      }
      series.push({
        id: `seg-${i}`,
        label: drawn < ws.count ? `Segment windows (${drawn} of ${ws.count})` : `Segment windows (${ws.count})`,
        x,
        y,
        color: segColor,
        lineWidth: 1,
        legend: j === 0,
      });
    }
    range([ws.peakAbs]);
    const pct = Math.round(100 * ws.overlap);
    title = `Welch — ${ws.count} segments of ${ws.segLen.toLocaleString()} samples, ${pct} % overlap${drawn < ws.count ? ` (showing ${drawn} of ${ws.count})` : ''}`;
    xLim = [tp.activeStartT, tp.activeEndT > tp.activeStartT ? tp.activeEndT : tp.activeStartT + 1];
  }
  if (!Number.isFinite(yMin)) {
    yMin = -1;
    yMax = 1;
  }
  const pad = Math.max((yMax - yMin) * 0.1, 1e-9);
  return {
    kind: 'time',
    title,
    xLabel: 'Time (s)',
    yLabel: `Amplitude (${result.unit})`,
    xUnit: 's',
    yUnit: result.unit,
    xScale: 'linear',
    yScale: 'linear',
    xLim,
    yLim: [yMin - pad, yMax + pad],
    themeId,
    series,
    markers: [],
    hLines: [],
    vSpans: [],
    xTickFormatter: 'si-s',
    yTickFormatter: 'number',
    showLegend: true,
  };
}

/**
 * Spectrum tab, "Window at f0": |W(f - f_tone)| over +-16 bins around the fundamental, placed so its value at the
 * peak bin equals the peak bin's plotted level. Every y unit of the spectrum plot is a dB of power per bin (dBFS,
 * dBV, dBm, NSD, and ASD drawn as 20 log10), so the response in dB is added. Null for CZT or without a tone.
 */
export function windowAtF0Series(
  result: AnalysisResult,
  levelAt: (bin: number) => number,
  theme: PlotTheme,
  yFloor: number,
): PlotSeries | null {
  const wv = result.windowView;
  const tone = wv?.tone;
  if (!wv || !tone || wv.estimator === 'czt') return null;
  const half = (tone.overlayU.length - 1) / 2;
  const iPeak = half + RESPONSE_STEPS_PER_BIN * (tone.peakBin - tone.nearestBin);
  if (iPeak < 0 || iPeak >= tone.overlayU.length || tone.peakBin >= result.spectrum.power.length) return null;
  const offset = levelAt(tone.peakBin) - tone.overlayDb[iPeak];
  if (!Number.isFinite(offset)) return null;
  const nyq = wv.fs / 2;
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < tone.overlayU.length; i++) {
    const f = (tone.nearestBin + (i - half) / RESPONSE_STEPS_PER_BIN) * wv.binHz;
    if (f < 0 || f > nyq) continue;
    x.push(f);
    y.push(Math.max(yFloor - 10, tone.overlayDb[i] + offset));
  }
  return { id: 'win-at-f0', label: `Window at f0 (${wv.kind})`, x, y, color: theme.accentFundamental, lineWidth: 1.2, dash: [5, 3] };
}
