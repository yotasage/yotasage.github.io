// The window in use, as data for the FFT tool's Window tab and its overlays (plan docs/plotter/fft-window.md, FW1):
// Harris's figures, the exact response, where the fundamental's DFT bins fall on it, the FFT span as the transform
// sees it (x[n] w[n]) and Welch's segments. Built in runAnalysis from the window the transform already made.

import type {
  EstimatorKind,
  ResolvedWindowKind,
  ToneInfo,
  WelchSegmentsView,
  WindowParams,
  WindowSpanView,
  WindowToneView,
  WindowView,
} from '../types';
import { SPAN_MAX_POINTS, type RawSpectrum, type SpanExtremes } from '../dsp/spectrum';
import { generateWindow } from '../../dsp/windows';
import {
  RESPONSE_SPAN_BINS,
  RESPONSE_STEPS_PER_BIN,
  computeWindowFacts,
  factsPrototype,
  fitToneBin,
  overlapCorrelation,
  responseGrid,
  windowKey,
} from '../../dsp/windowFacts';

/** Samples of the Welch segment window drawn per segment. */
export const WELCH_SHAPE_POINTS = 256;

export interface WindowViewInput {
  estimator: EstimatorKind;
  kind: ResolvedWindowKind;
  params: WindowParams;
  fs: number;
  raw: RawSpectrum;
  /** The record the transform saw (non-finite samples as 0), from sample `start` of the full signal. */
  record: Float64Array;
  start: number;
  /** Time column of the full signal (after resampling), or null for i / fs, exactly as timePlot. */
  time: Float64Array | null;
  /** max |x| over the record. */
  peakAbs: number;
  tone: ToneInfo;
  detrend: 'none' | 'mean' | 'linear';
}

/** Where the fundamental's bins fall: binPos fitted with the exact response, else from the refined frequency. */
export function buildToneView(
  proto: Float64Array,
  power: ArrayLike<number>,
  peakBin: number,
  refinedBinPos: number,
  firstNullBins = NaN,
): WindowToneView | null {
  const fitted = fitToneBin(power, peakBin, proto, firstNullBins);
  const binPos = fitted ?? refinedBinPos;
  if (!Number.isFinite(binPos)) return null;
  return toneViewAt(proto, binPos, peakBin, fitted !== null);
}

/** Markers and the dense curve for a tone at fractional bin binPos (exposed for tests: delta = 0, 0.5, ...). */
export function toneViewAt(proto: Float64Array, binPos: number, peakBin: number, fitted: boolean): WindowToneView {
  const nearestBin = Math.round(binPos);
  const delta = binPos - nearestBin;
  const grid = responseGrid(proto, delta);
  const half = RESPONSE_SPAN_BINS * RESPONSE_STEPS_PER_BIN;
  const count = 2 * RESPONSE_SPAN_BINS + 1;
  const markerU = new Float64Array(count);
  const markerDb = new Float64Array(count);
  for (let k = -RESPONSE_SPAN_BINS; k <= RESPONSE_SPAN_BINS; k++) {
    const i = half + k * RESPONSE_STEPS_PER_BIN;
    markerU[k + RESPONSE_SPAN_BINS] = grid.u[i];
    markerDb[k + RESPONSE_SPAN_BINS] = grid.db[i];
  }
  return { binPos, nearestBin, delta, peakBin, fitted, markerU, markerDb, overlayU: grid.u, overlayDb: grid.db };
}

/**
 * The FFT span: the record and x[n] w[n], each min-max decimated to <= 1 800 points, w at the windowed samples.
 * `extremes` (from computeWindowedSpectrum's windowing loop) saves a pass over the record; without it one is made.
 */
export function buildSpanView(
  record: Float64Array,
  w: Float64Array,
  start: number,
  fs: number,
  time: Float64Array | null,
  peakAbs: number,
  extremes?: SpanExtremes,
): WindowSpanView {
  const n = record.length;
  const at = time ? (i: number) => time[start + i] : (i: number) => (start + i) / fs;
  const startT = n > 0 ? at(0) : 0;
  const endT = n > 0 ? at(n - 1) : 0;
  if (n <= SPAN_MAX_POINTS) {
    const t = new Float64Array(n);
    const xw = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      t[i] = at(i);
      xw[i] = record[i] * w[i];
    }
    return { startIdx: start, n, startT, endT, rawT: t, rawY: record, t, xw, w: w.slice(0, n), peakAbs, decimated: false };
  }
  const ext = extremes ?? findExtremes(record, w);
  const pts = ext.x.length;
  const rawT = new Float64Array(pts);
  const rawY = new Float64Array(pts);
  const t = new Float64Array(pts);
  const xw = new Float64Array(pts);
  const ws = new Float64Array(pts);
  for (let j = 0; j < pts; j++) {
    const i = ext.x[j];
    rawT[j] = at(i);
    rawY[j] = record[i];
    const p = ext.xw[j];
    t[j] = at(p);
    xw[j] = record[p] * w[p];
    ws[j] = w[p];
  }
  return { startIdx: start, n, startT, endT, rawT, rawY, t, xw, w: ws, peakAbs, decimated: true };
}

/** The same buckets as computeWindowedSpectrum's windowing loop, for a record that came without them. */
function findExtremes(record: Float64Array, w: Float64Array): SpanExtremes {
  const n = record.length;
  const buckets = SPAN_MAX_POINTS >> 1;
  const x = new Int32Array(2 * buckets);
  const xwI = new Int32Array(2 * buckets);
  for (let b = 0; b < buckets; b++) {
    const lo = Math.floor((b * n) / buckets);
    const hi = Math.floor(((b + 1) * n) / buckets);
    let a0 = lo;
    let a1 = lo;
    let p0 = lo;
    let p1 = lo;
    for (let i = lo + 1; i < hi; i++) {
      const v = record[i];
      if (v < record[a0]) a0 = i;
      else if (v > record[a1]) a1 = i;
      const p = v * w[i];
      if (p < record[p0] * w[p0]) p0 = i;
      else if (p > record[p1] * w[p1]) p1 = i;
    }
    x[2 * b] = Math.min(a0, a1);
    x[2 * b + 1] = Math.max(a0, a1);
    xwI[2 * b] = Math.min(p0, p1);
    xwI[2 * b + 1] = Math.max(p0, p1);
  }
  return { buckets, x, xw: xwI };
}

/** Welch's segments over the record, as computeWelchSpectrum's loop makes them. */
export function buildWelchView(
  recordLength: number,
  segLen: number,
  hop: number,
  w: Float64Array,
  start: number,
  fs: number,
  time: Float64Array | null,
  peakAbs: number,
  detrend: 'none' | 'mean' | 'linear',
): WelchSegmentsView {
  const at = time ? (i: number) => time[i] : (i: number) => i / fs;
  const starts: number[] = [];
  for (let s = 0; s + segLen <= recordLength; s += hop) starts.push(s);
  const count = starts.length;
  const startIdx = new Float64Array(count);
  const startT = new Float64Array(count);
  const endT = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    startIdx[i] = start + starts[i];
    startT[i] = at(start + starts[i]);
    endT[i] = at(start + starts[i] + segLen - 1);
  }
  const pts = Math.max(1, Math.min(segLen, WELCH_SHAPE_POINTS));
  const shapeU = new Float64Array(pts);
  const shapeW = new Float64Array(pts);
  for (let j = 0; j < pts; j++) {
    const idx = segLen <= WELCH_SHAPE_POINTS ? j : Math.round((j * (segLen - 1)) / (pts - 1));
    shapeU[j] = segLen > 1 ? idx / (segLen - 1) : 0;
    shapeW[j] = w[idx];
  }
  return {
    segLen,
    hop,
    overlap: 1 - hop / segLen,
    count,
    startIdx,
    startT,
    endT,
    shapeU,
    shapeW,
    peakAbs,
    detrend,
  };
}

const responseCache = new Map<string, { u: Float64Array; db: Float64Array }>();

/** The response at u = -16..16 bins of a window made by generateWindow, kept for the last few windows. */
function cachedResponse(kind: ResolvedWindowKind, params: WindowParams, proto: Float64Array) {
  const key = windowKey(kind, params, proto.length);
  let r = responseCache.get(key);
  if (!r) {
    r = responseGrid(proto, 0);
    if (responseCache.size >= 8) responseCache.delete(responseCache.keys().next().value as string);
    responseCache.set(key, r);
  }
  return r;
}

export function buildWindowView(input: WindowViewInput): WindowView {
  const { estimator, kind, params, fs, raw, record, start, time, peakAbs, tone, detrend } = input;
  const welch = estimator === 'welch' && raw.welch ? raw.welch : null;
  const length = welch ? welch.segLen : record.length;
  const w = raw.window && raw.window.length === length ? raw.window : generateWindow(kind, length, params);
  const binHz = fs / length;
  const proto = factsPrototype(kind, params, length, w);
  const sums = { s1: raw.windowMetrics.s1, s2: raw.windowMetrics.s2 };
  const facts = computeWindowFacts(kind, params, length, w, sums, proto);
  return {
    kind,
    params: { ...params },
    estimator,
    length,
    fs,
    binHz,
    facts,
    enbwHz: facts.enbwBins * binHz,
    overlapInUse: welch ? overlapCorrelation(proto, 1 - welch.hop / welch.segLen) : null,
    response: cachedResponse(kind, params, proto),
    tone: buildToneView(proto, raw.power, tone.bin, tone.refinedFreqHz / binHz, facts.firstNullBins),
    span: welch ? null : buildSpanView(record, w, start, fs, time, peakAbs, raw.spanExtremes),
    welch: welch
      ? buildWelchView(record.length, welch.segLen, welch.hop, w, start, fs, time, peakAbs, detrend)
      : null,
  };
}
