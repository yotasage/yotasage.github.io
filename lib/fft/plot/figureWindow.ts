// The FFT figure builder's window views (U2a-2; what the old engine's windowSpecs.ts built, FW1): the
// Window tab's Shape and Response (with a compare window and the fundamental's bins), the Time tab's windowed overlay
// and the Spectrum tab's "Window at f0" trace. Framework-free.
//
// Where the plotter has no per-trace legend switch, a pair the old engine drew as two series is one trace here: the
// ±envelope is one closed outline (+w·peak forward, −w·peak back), and the Welch segment windows are one trace, each
// segment joined to the next along zero (so a window that ends above zero shows its edges, as it is).

import type { AnalysisResult, WindowFacts } from '../types';
import type { PlotMarker, RefLineItem, ResolvedTrace, ShadedSpanItem } from '../../plotter/types';
import { arrayAxis } from '../../plotter/traceData';
import { generateWindow } from '../../dsp/windows';
import { DB_DECIMALS, FIGURE_GROUP, fmtBins, fmtDb, fmtInt, fmtSig, windowShortName } from '../format';
import { RESPONSE_STEPS_PER_BIN, computeWindowFacts, factsPrototype, responseGrid } from '../../dsp/windowFacts';
import {
  type FigureKey,
  type FigurePart,
  type FigureWindowCompare,
  type FigureWords,
  ROLE,
  SLOT,
  figureTrace,
  float64Of,
  hLine,
  pin,
  vSpan,
} from './figureParts';

/** Segment windows drawn at most in the Welch time overlay (evenly picked when there are more). */
export const WELCH_MAX_DRAWN = 64;
/** Dots on the Shape view's line up to this window length. */
export const SHAPE_DOTS_MAX_N = 128;
const SHAPE_POINTS = 1024;

/** The window's one name (P7). */
const wn = (kind: string, words: FigureWords): string => windowShortName(kind, null, (k) => words(k as FigureKey));
const unitOf = (r: AnalysisResult): string => (r.unit === 'V' || r.unit === 'A' ? r.unit : '');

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
export function compareWindowData(cmp: FigureWindowCompare, n: number): CompareData {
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

/** Window tab, Shape: w[n] over the record (or one Welch segment) with the coherent gain and rms lines. */
export function windowShapePart(result: AnalysisResult, words: FigureWords, compare: FigureWindowCompare | null): FigurePart {
  const wm = result.windowMetrics;
  const wv = result.windowView;
  const len = windowLength(result);
  const cg = wv ? wv.facts.coherentGain : wm.coherentGain;
  const rms = wv ? wv.facts.rmsGain : Math.sqrt(wm.s2 / Math.max(1, len));
  const last = Math.max(1, len - 1);
  const traces: ResolvedTrace[] = [
    figureTrace('win-rect', words('fft.fig.rectangular'), arrayAxis(Float64Array.of(0, last)), Float64Array.of(1, 1), { color: SLOT.ink, lineWidth: 1, opacity: 0.4 }),
    figureTrace('win-shape', words('fft.fig.shape', { window: wn(wm.kind, words) }), arrayAxis(float64Of(wm.shapeX)), float64Of(wm.shapeY), {
      color: ROLE.primary,
      lineWidth: 1.6,
      marker: len <= SHAPE_DOTS_MAX_N ? 'circle' : 'none',
      markerSize: 3.5,
    }),
  ];
  let yMin = 0;
  let yMax = 1;
  for (const v of wm.shapeY) {
    if (v < yMin) yMin = v;
    if (v > yMax) yMax = v;
  }
  if (compare) {
    const c = compareWindowData(compare, len);
    traces.push(figureTrace('win-compare', words('fft.fig.compare', { window: wn(compare.kind, words) }), arrayAxis(c.shapeX), c.shapeY, { color: ROLE.second, lineWidth: 1.4, lineStyle: 'dashed' }));
    for (const v of c.shapeY) {
      if (v < yMin) yMin = v;
      if (v > yMax) yMax = v;
    }
  }
  const refLines: RefLineItem[] = [
    hLine('coherent-gain', cg, words('fft.fig.coherentGain', { gain: fmtSig(cg, 4), db: fmtDb(20 * Math.log10(Math.max(1e-300, Math.abs(cg))), DB_DECIMALS.level, '') }), ROLE.fundamental),
    hLine('rms-gain', rms, words('fft.fig.rms', { rms: fmtSig(rms, 4) }), ROLE.floor),
  ];
  const welch = wv?.welch;
  const pad = 0.06 * (yMax - yMin);
  return {
    title: welch
      ? words('fft.fig.titleShapeWelch', { window: wn(wm.kind, words), count: welch.count, n: fmtInt(len, FIGURE_GROUP) })
      : words('fft.fig.titleShape', { window: wn(wm.kind, words), n: fmtInt(len, FIGURE_GROUP) }),
    xLabel: words('fft.fig.xSample'),
    yLabel: words('fft.fig.yShape'),
    xScale: 'linear',
    xLim: [0, last],
    yLim: [yMin - pad, yMax + pad],
    mode: 'line',
    yTickFormat: 'plain',
    traces,
    markers: [],
    refLines,
    spans: [],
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
 * Window tab, Response: |W(f)| in dB over ±16 bins with the highest sidelobe, the main lobe to the first null as a
 * shaded span, the −3 dB and −6 dB half widths as marks, and the fundamental's DFT bins (k − δ) as dots (below the
 * axis floor drawn on the floor, so every bin's place stays visible; only the middle one labelled).
 */
export function windowResponsePart(result: AnalysisResult, words: FigureWords, compare: FigureWindowCompare | null): FigurePart {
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
  const traces: ResolvedTrace[] = [
    figureTrace('win-freq', words('fft.fig.response', { window: wn(wm.kind, words) }), arrayAxis(resp.u), clampDb(resp.db, floor - 10), { color: ROLE.primary, lineWidth: 1.5 }),
  ];
  if (cmp && compare) {
    traces.push(
      figureTrace(
        'win-compare',
        words('fft.fig.responseCompare', { window: wn(compare.kind, words), sidelobe: fmtDb(cmp.facts.highestSidelobeDb, DB_DECIMALS.note, '') }),
        arrayAxis(cmp.response.u),
        clampDb(cmp.response.db, floor - 10),
        { color: ROLE.second, lineWidth: 1.3, lineStyle: 'dashed' },
      ),
    );
  }

  const spans: ShadedSpanItem[] = [];
  const markers: PlotMarker[] = [];
  if (facts) {
    if (Number.isFinite(facts.firstNullBins)) {
      spans.push(vSpan('main-lobe', -facts.firstNullBins, facts.firstNullBins, words('fft.fig.mainLobe', { bins: fmtBins(facts.firstNullBins) }), ROLE.band));
    }
    const mark = (id: string, u: number, y: number, label: string) => {
      if (Number.isFinite(u)) markers.push(pin(id, u, y, label, ROLE.spur, 'diamond', 'win-freq'));
    };
    mark('bw3-hi', facts.bw3dBBins / 2, -3, words('fft.fig.bw3', { bins: fmtBins(facts.bw3dBBins) }));
    mark('bw3-lo', -facts.bw3dBBins / 2, -3, '');
    mark('bw6-lo', -facts.bw6dBBins / 2, -6, words('fft.fig.bw6', { bins: fmtBins(facts.bw6dBBins) }));
    mark('bw6-hi', facts.bw6dBBins / 2, -6, '');
  }
  const tone = wv?.tone;
  if (tone) {
    const mid = (tone.markerU.length - 1) / 2;
    for (let i = 0; i < tone.markerU.length; i++) {
      markers.push(pin(`bin-${i}`, tone.markerU[i], Math.max(floor, tone.markerDb[i]), i === mid ? words('fft.fig.f0Bin') : '', ROLE.fundamental, 'circle', 'win-freq'));
    }
  }
  const toneNote = tone ? words('fft.fig.toneAt', { delta: `${tone.delta >= 0 ? '+' : '-'}${fmtSig(Math.abs(tone.delta), 3)}` }) : '';
  return {
    title: words('fft.fig.titleResponse', { window: wn(wm.kind, words), enbw: fmtBins(enbw), sidelobe: fmtDb(hsl, DB_DECIMALS.note, ''), tone: toneNote }),
    xLabel: words('fft.fig.xBins'),
    yLabel: words('fft.fig.yResponse'),
    xScale: 'linear',
    xLim: [-16, 16],
    yLim: [floor, 5],
    mode: 'line',
    yTickFormat: 'plain',
    traces,
    markers,
    refLines: [hLine('sidelobe', hsl, words('fft.fig.sidelobe', { sidelobe: fmtDb(hsl, DB_DECIMALS.note, '') }), ROLE.harmonic)],
    spans,
    showLegend: true,
    curves: traces,
  };
}

/**
 * Time tab, Windowed: DFT and CZT draw x[n]·w[n] over the record drawn faintly, with the envelope ±w[n]·peak|x|
 * dashed, on the FFT span; Welch draws each segment's window (scaled to peak|x|) faintly over the signal, at most 64.
 * Null when the result has no window view.
 */
export function windowedTimePart(result: AnalysisResult, words: FigureWords): FigurePart | null {
  const wv = result.windowView;
  if (!wv || (!wv.span && !wv.welch)) return null;
  const unit = unitOf(result);
  const traces: ResolvedTrace[] = [];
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
    const m = s.w.length;
    // The envelope as one closed outline: +w·peak forward, then −w·peak back.
    const ex = new Float64Array(2 * m);
    const ey = new Float64Array(2 * m);
    for (let i = 0; i < m; i++) {
      ex[i] = s.t[i];
      ey[i] = s.w[i] * peak;
      ex[2 * m - 1 - i] = s.t[i];
      ey[2 * m - 1 - i] = -(s.w[i] * peak);
    }
    traces.push(
      figureTrace('signal-raw', words('fft.fig.asRecorded', { name: result.signalLabel }), arrayAxis(s.rawT), s.rawY, { color: ROLE.primary, lineWidth: 1, opacity: 0.35, unit }),
      figureTrace('signal-windowed', words('fft.fig.windowedSignal'), arrayAxis(s.t), s.xw, { color: ROLE.primary, lineWidth: 1.25, unit }),
      figureTrace('win-env', words('fft.fig.envelope', { window: wn(wv.kind, words) }), arrayAxis(ex), ey, { color: ROLE.second, lineWidth: 1.1, lineStyle: 'dashed', unit }),
    );
    range(s.rawY);
    range([peak, -peak]);
    title = words('fft.fig.titleWindowed', { name: result.signalLabel, window: wn(wv.kind, words), n: fmtInt(s.n, FIGURE_GROUP) });
    xLim = [s.startT, s.endT > s.startT ? s.endT : s.startT + 1 / Math.max(1e-300, wv.fs)];
  } else {
    const ws = wv.welch!;
    const tp = result.timePlot;
    traces.push(figureTrace('signal', result.signalLabel, arrayAxis(tp.t), tp.y, { color: ROLE.primary, lineWidth: 1.1, unit }));
    range(tp.y);
    const drawn = Math.min(ws.count, WELCH_MAX_DRAWN);
    const L = ws.shapeU.length;
    // Every drawn segment in one trace, each joined to the next along zero.
    const sx = new Float64Array(drawn * L + 2 * Math.max(0, drawn - 1));
    const sy = new Float64Array(sx.length);
    let k = 0;
    for (let j = 0; j < drawn; j++) {
      const i = drawn === ws.count ? j : Math.round((j * (ws.count - 1)) / Math.max(1, drawn - 1));
      const t0 = ws.startT[i];
      const t1 = ws.endT[i];
      if (j > 0) {
        sx[k] = sx[k - 1];
        sy[k++] = 0;
        sx[k] = t0 + ws.shapeU[0] * (t1 - t0);
        sy[k++] = 0;
      }
      for (let q = 0; q < L; q++) {
        sx[k] = t0 + ws.shapeU[q] * (t1 - t0);
        sy[k++] = ws.shapeW[q] * ws.peakAbs;
      }
    }
    const label = drawn < ws.count ? words('fft.fig.segmentsOf', { drawn, count: ws.count }) : words('fft.fig.segments', { count: ws.count });
    traces.push(figureTrace('segments', label, arrayAxis(sx), sy, { color: ROLE.second, lineWidth: 1, opacity: 0.45, unit }));
    range([ws.peakAbs]);
    const pct = Math.round(100 * ws.overlap);
    const p = { count: ws.count, len: fmtInt(ws.segLen, FIGURE_GROUP), pct, drawn };
    title = drawn < ws.count ? words('fft.fig.titleWelchOf', p) : words('fft.fig.titleWelch', p);
    xLim = [tp.activeStartT, tp.activeEndT > tp.activeStartT ? tp.activeEndT : tp.activeStartT + 1];
  }
  if (!Number.isFinite(yMin)) {
    yMin = -1;
    yMax = 1;
  }
  const pad = Math.max((yMax - yMin) * 0.1, 1e-9);
  return {
    title,
    xLabel: words('fft.fig.xTime'),
    yLabel: words('fft.fig.yAmplitude', { unit: result.unit }),
    xScale: 'linear',
    xLim,
    yLim: [yMin - pad, yMax + pad],
    mode: 'line',
    yTickFormat: 'si',
    traces,
    markers: [],
    refLines: [],
    spans: [],
    showLegend: true,
  };
}

/**
 * Spectrum tab, "Window at f0": |W(f − f_tone)| over ±16 bins around the fundamental, placed so its value at the peak
 * bin equals the peak bin's plotted level (every Y unit of the spectrum is a dB of power per bin, so the response in dB
 * is added), not below `yFloor` − 10. Null for CZT or without a tone.
 */
export function windowAtF0Trace(result: AnalysisResult, levelAt: (bin: number) => number, yFloor: number, words: FigureWords): ResolvedTrace | null {
  const wv = result.windowView;
  const tone = wv?.tone;
  if (!wv || !tone || wv.estimator === 'czt') return null;
  const half = (tone.overlayU.length - 1) / 2;
  const iPeak = half + RESPONSE_STEPS_PER_BIN * (tone.peakBin - tone.nearestBin);
  if (iPeak < 0 || iPeak >= tone.overlayU.length || tone.peakBin >= result.spectrum.power.length) return null;
  const offset = levelAt(tone.peakBin) - tone.overlayDb[iPeak];
  if (!Number.isFinite(offset)) return null;
  const nyq = wv.fs / 2;
  const xs = new Float64Array(tone.overlayU.length);
  const ys = new Float64Array(tone.overlayU.length);
  let n = 0;
  for (let i = 0; i < tone.overlayU.length; i++) {
    const f = (tone.nearestBin + (i - half) / RESPONSE_STEPS_PER_BIN) * wv.binHz;
    if (f < 0 || f > nyq) continue;
    xs[n] = f;
    ys[n++] = Math.max(yFloor - 10, tone.overlayDb[i] + offset);
  }
  return figureTrace('win-at-f0', words('fft.fig.winAtF0', { window: wn(wv.kind, words) }), arrayAxis(xs.subarray(0, n)), ys.subarray(0, n), {
    color: ROLE.fundamental,
    lineWidth: 1.2,
    lineStyle: 'dashed',
  });
}
