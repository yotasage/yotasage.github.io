/**
 * N7a: the spectrogram (short-time Fourier transform) of a trace over a range, as a raster the size of the view: the
 * record's samples in [lo, hi] are cut into segments of `segment` samples with `overlap`, each segment has its mean
 * removed (`detrend`), is windowed with the FFT tool's periodic windows (lib/fft/dsp/windows.ts) and transformed (a
 * power of two by an in-place radix 2 on kept tables, `fftPow2`; any other N by the FFT tool's Bluestein `fftReal`), so a
 * segment's spectrum is the FFT tool's DFT spectrum of the same samples.
 *
 * The raster is bounded by the view, never by the record: at most `cols` columns (one per segment when there are no more
 * segments than columns, else the segments are shared evenly among the columns and reduced per column by their largest
 * (`max`, a transient keeps its level) or mean (`mean`, noise reads its average) power) and `rows` rows over
 * [fMin, fMax] (linear or log), each row the largest bin whose centre is in it (a tone keeps its level) or, where a row
 * is narrower than a bin, the nearest bin. More than `perColumn` segments per column raise the hop (`hopUsed`), so a
 * 10 M-sample record with a short segment and 95 % overlap is not millions of FFTs.
 *
 * Scales: `dB` is 10·log10 of a bin's power in unit² rms read as a tone at the bin's centre (P = 2|X|²/S1², so a sine of
 * amplitude A reads 20·log10(A/√2): dBV for volts); `dBFS` the same against a full-scale sine of `fullScale` peak to
 * peak (P_FS = FS²/8, the FFT tool's convention; null: the range's own peak to peak); `psd` the power spectral density
 * in unit²/Hz (P = 2|X|²/(fs·S2), the tone power divided by the window's ENBW in Hz). DC and Nyquist bins are not doubled.
 *
 * Everything is a resumable computation (worker/sliced.ts): a step is a scan of `sliceStep()` samples, a run of segments
 * of about `16 · sliceStep()` units of work (N·log2 N per FFT, six times that for Bluestein), or `sliceStep()` raster
 * cells; `spectrogram` drains it in one call and gives the same numbers bit for bit.
 */

import { fftReal } from '../fft/dsp/fft';
import { DEFAULT_WINDOW_PARAMS, generateWindow } from '../fft/dsp/windows';
import type { ResolvedWindowKind } from '../fft/types';
import type { Samples, Times } from './measurements';
import { SPEC_MAX_COLS, SPEC_MAX_OVERLAP, SPEC_MAX_ROWS, SPEC_MAX_SEGMENT, SPEC_MIN_SEGMENT, SPEC_PER_COLUMN, SPEC_WINDOWS } from './specConfig';
import { drain, reportProgress, sliceStep, type Sl } from './worker/sliced';

export * from './specConfig';

/** Histogram bins of the auto colour range's percentiles. */
const HIST_BINS = 4096;
const EPS = 1e-30;

export type SpectrogramScale = 'dB' | 'dBFS' | 'psd';
export type SpectrogramReduce = 'max' | 'mean';

export interface SpectrogramParams {
  window: ResolvedWindowKind;
  /** Samples per segment (any N from 8 to 32768; a power of two is fastest). */
  segment: number;
  /** Overlap of neighbouring segments, 0–0.95. */
  overlap: number;
  scale: SpectrogramScale;
  /** `dBFS`: the full scale peak to peak (null: the range's own). */
  fullScale: number | null;
  /** How the segments of one column are reduced. */
  reduce: SpectrogramReduce;
  /** Remove each segment's mean before the window. */
  detrend: boolean;
  yLog: boolean;
  /** The rows' frequency span (null: 0, or one bin with `yLog`, up to fs/2). */
  fMin: number | null;
  fMax: number | null;
  /** The view's pixel columns and rows (capped at `SPEC_MAX_COLS` / `SPEC_MAX_ROWS`). */
  cols: number;
  rows: number;
  /** Segments per column at most (default `SPEC_PER_COLUMN`). */
  perColumn?: number;
}

export const SPECTROGRAM_DEFAULTS: Readonly<SpectrogramParams> = Object.freeze({
  window: 'hann',
  segment: 1024,
  overlap: 0.5,
  scale: 'dB',
  fullScale: null,
  reduce: 'max',
  detrend: true,
  yLog: false,
  fMin: null,
  fMax: null,
  cols: 800,
  rows: 400,
  perColumn: SPEC_PER_COLUMN,
});

export type SpectrogramReason = 'tooShort' | 'unsorted' | 'noRate';

export interface SpectrogramResult {
  /** Raster size; `values[r * cols + c]` is row r (r = 0 at `fMin`) of column c (c = 0 at `tStart`), dB; NaN: no segment. */
  cols: number;
  rows: number;
  values: Float32Array;
  /** The raster spans [tStart, tEnd] evenly (X units of the trace) and [fMin, fMax] (linear or log). */
  tStart: number;
  tEnd: number;
  fMin: number;
  fMax: number;
  yLog: boolean;
  /** Sample rate (1 / the mean step over the range), bin width, segment length used, requested and used hop. */
  fs: number;
  df: number;
  segment: number;
  hop: number;
  hopUsed: number;
  /** Segments that fit at the requested hop, segments computed (at `hopUsed`), segments per column (at most). */
  segments: number;
  used: number;
  perColumn: number;
  window: ResolvedWindowKind;
  /** Equivalent noise bandwidth of the window, bins. */
  enbwBins: number;
  scale: SpectrogramScale;
  reduce: SpectrogramReduce;
  /** `dBFS`: the full scale used (peak to peak). */
  fullScale: number | null;
  /** The range's samples are evenly spaced (within 10⁻³ of a step); an uneven axis is read as if it were even. */
  uniform: boolean;
  /** The colour range from the 5th and 99.9th percentiles of the finite cells; the largest cell. */
  auto: { lo: number; hi: number };
  peak: number;
  reason: SpectrogramReason | null;
}

const isFloat = (x: Times): x is Float64Array => x instanceof Float64Array;

export function timeAt(x: Times, i: number): number {
  return isFloat(x) ? x[i] : x.t0 + i * x.dt + x.off;
}

/** First index with time ≥ v (n when none), times ascending. */
function lowerBound(x: Times, n: number, v: number): number {
  if (!isFloat(x)) {
    if (!(x.dt > 0)) return 0;
    const i = Math.ceil((v - x.t0 - x.off) / x.dt - 1e-9);
    return Math.max(0, Math.min(n, i));
  }
  let a = 0;
  let b = n;
  while (a < b) {
    const m = (a + b) >>> 1;
    if (x[m] < v) a = m + 1;
    else b = m;
  }
  return a;
}

/** The first and last sample index in [lo, hi] (undefined or non-finite: the record's end), times ascending. */
export function indexRange(x: Times, n: number, lo: number | undefined, hi: number | undefined): [number, number] {
  return [lo === undefined || !Number.isFinite(lo) ? 0 : lowerBound(x, n, lo), hi === undefined || !Number.isFinite(hi) ? n - 1 : upperIndex(x, n, hi)];
}

/** Last index with time ≤ v (−1 when none), times ascending. */
function upperIndex(x: Times, n: number, v: number): number {
  if (!isFloat(x)) {
    if (!(x.dt > 0)) return n - 1;
    const i = Math.floor((v - x.t0 - x.off) / x.dt + 1e-9);
    return Math.max(-1, Math.min(n - 1, i));
  }
  let a = 0;
  let b = n;
  while (a < b) {
    const m = (a + b) >>> 1;
    if (x[m] <= v) a = m + 1;
    else b = m;
  }
  return a - 1;
}

function emptyResult(p: SpectrogramParams, reason: SpectrogramReason, fs = 0): SpectrogramResult {
  return {
    cols: 0,
    rows: 0,
    values: new Float32Array(0),
    tStart: 0,
    tEnd: 0,
    fMin: 0,
    fMax: 0,
    yLog: p.yLog,
    fs,
    df: 0,
    segment: 0,
    hop: 0,
    hopUsed: 0,
    segments: 0,
    used: 0,
    perColumn: 0,
    window: p.window,
    enbwBins: 0,
    scale: p.scale,
    reduce: p.reduce,
    fullScale: null,
    uniform: true,
    auto: { lo: 0, hi: 0 },
    peak: Number.NaN,
    reason,
  };
}

/** The rows' bin ranges [b0[r], b1[r]] over [fLo, fHi] (`log`: log spaced), for `nb` bins of width `df`. */
export function rowBins(rows: number, fLo: number, fHi: number, log: boolean, df: number, nb: number): { b0: Int32Array; b1: Int32Array } {
  const b0 = new Int32Array(rows);
  const b1 = new Int32Array(rows);
  const edge = (r: number): number => (log ? fLo * Math.pow(fHi / fLo, r / rows) : fLo + ((fHi - fLo) * r) / rows);
  for (let r = 0; r < rows; r++) {
    const e0 = edge(r);
    const e1 = edge(r + 1);
    let a = Math.ceil(e0 / df - 1e-9);
    let b = r === rows - 1 ? Math.floor(e1 / df + 1e-9) : Math.ceil(e1 / df - 1e-9) - 1;
    if (b < a) {
      const centre = log ? Math.sqrt(e0 * e1) : (e0 + e1) / 2;
      a = b = Math.round(centre / df);
    }
    b0[r] = Math.max(0, Math.min(nb - 1, a));
    b1[r] = Math.max(b0[r], Math.min(nb - 1, b));
  }
  return { b0, b1 };
}

export interface FftPlan {
  cos: Float64Array;
  sin: Float64Array;
  rev: Int32Array;
}

const plans = new Map<number, FftPlan>();

/** Exact twiddles (no recurrence) and the bit-reversal permutation of a power-of-two size, kept per size. */
export function fftPlan(n: number): FftPlan {
  let p = plans.get(n);
  if (p) return p;
  const half = n >>> 1;
  const cos = new Float64Array(half);
  const sin = new Float64Array(half);
  for (let k = 0; k < half; k++) {
    cos[k] = Math.cos((2 * Math.PI * k) / n);
    sin[k] = Math.sin((2 * Math.PI * k) / n);
  }
  const rev = new Int32Array(n);
  const bits = Math.round(Math.log2(n));
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >>> b) & 1) << (bits - 1 - b);
    rev[i] = r;
  }
  p = { cos, sin, rev };
  if (plans.size > 8) plans.clear();
  plans.set(n, p);
  return p;
}

/** Forward complex FFT in place (e^(−2πi·jk/n)), iterative radix 2. */
export function fftPow2(re: Float64Array, im: Float64Array, p: FftPlan): void {
  const n = re.length;
  const { cos, sin, rev } = p;
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (i < j) {
      const a = re[i];
      re[i] = re[j];
      re[j] = a;
      const b = im[i];
      im[i] = im[j];
      im[j] = b;
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >>> 1;
    const stride = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * stride];
        const wi = -sin[k * stride];
        const ev = start + k;
        const od = ev + half;
        const xr = wr * re[od] - wi * im[od];
        const xi = wr * im[od] + wi * re[od];
        re[od] = re[ev] - xr;
        im[od] = im[ev] - xi;
        re[ev] += xr;
        im[ev] += xi;
      }
    }
  }
}

/** Clean parameters (sizes and spans clamped). */
export function specParams(p: Partial<SpectrogramParams>): SpectrogramParams {
  const d = SPECTROGRAM_DEFAULTS;
  const num = (v: unknown, def: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : def);
  return {
    window: p.window ?? d.window,
    segment: Math.max(SPEC_MIN_SEGMENT, Math.min(SPEC_MAX_SEGMENT, Math.round(num(p.segment, d.segment)))),
    overlap: Math.max(0, Math.min(SPEC_MAX_OVERLAP, num(p.overlap, d.overlap))),
    scale: p.scale ?? d.scale,
    fullScale: typeof p.fullScale === 'number' && p.fullScale > 0 ? p.fullScale : null,
    reduce: p.reduce ?? d.reduce,
    detrend: p.detrend ?? d.detrend,
    yLog: !!p.yLog,
    fMin: typeof p.fMin === 'number' && Number.isFinite(p.fMin) ? p.fMin : null,
    fMax: typeof p.fMax === 'number' && Number.isFinite(p.fMax) ? p.fMax : null,
    cols: Math.max(1, Math.min(SPEC_MAX_COLS, Math.round(num(p.cols, d.cols)))),
    rows: Math.max(1, Math.min(SPEC_MAX_ROWS, Math.round(num(p.rows, d.rows)))),
    perColumn: Math.max(1, Math.round(num(p.perColumn, SPEC_PER_COLUMN))),
  };
}

/** The spectrogram of samples `y` at times `x` over [lo, hi] (undefined: the record's ends), in steps. */
export function* spectrogramSl(x: Times, y: Samples, lo: number | undefined, hi: number | undefined, params: Partial<SpectrogramParams>): Sl<SpectrogramResult> {
  const p = specParams(params);
  const n = Math.min(x.length, y.length);
  const [i0, i1] = indexRange(x, n, lo, hi);
  const m = i1 - i0 + 1;
  if (m < SPEC_MIN_SEGMENT) return emptyResult(p, 'tooShort');
  const st = sliceStep();

  // Pass 1: peak to peak, evenness and order of the times.
  const t0 = timeAt(x, i0);
  const dt = (timeAt(x, i1) - t0) / (m - 1);
  if (!(dt > 0) || !Number.isFinite(dt)) return emptyResult(p, 'noRate');
  let yMin = Infinity;
  let yMax = -Infinity;
  let maxDev = 0;
  let sorted = true;
  const xf = isFloat(x) ? x : null;
  // Progress: the scan, the segments, the raster's two passes, by their measured costs.
  const segUnits = (len: number): number => len * Math.log2(Math.max(2, len)) * ((len & (len - 1)) === 0 ? 1 : 6) + 3 * len;
  for (let s = i0; s <= i1; s += st) {
    const e = Math.min(i1 + 1, s + st);
    for (let i = s; i < e; i++) {
      const v = y[i];
      if (v < yMin) yMin = v;
      if (v > yMax) yMax = v;
    }
    if (xf) {
      for (let i = Math.max(s, i0 + 1); i < e; i++) {
        if (xf[i] < xf[i - 1]) sorted = false;
        const dev = Math.abs(xf[i] - (t0 + (i - i0) * dt));
        if (dev > maxDev) maxDev = dev;
      }
    }
    if (e <= i1) {
      reportProgress(0.1 * ((e - i0) / m));
      yield;
    }
  }
  if (!sorted) return emptyResult(p, 'unsorted');

  const fs = 1 / dt;
  const N = Math.min(p.segment, m);
  const H = Math.max(1, Math.round(N * (1 - p.overlap)));
  const S = Math.floor((m - N) / H) + 1;
  const perCol = p.perColumn ?? SPEC_PER_COLUMN;
  let Hu = H;
  if (S > p.cols * perCol) {
    const most = p.cols * perCol;
    Hu = most > 1 ? Math.ceil((m - N) / (most - 1)) : Math.max(1, m - N + 1);
  }
  const Su = Math.floor((m - N) / Hu) + 1;
  const C = Math.min(p.cols, Su);
  const nb = (N >>> 1) + 1;
  const even = (N & 1) === 0;
  const df = fs / N;
  let fLo = p.fMin ?? (p.yLog ? df : 0);
  let fHi = p.fMax ?? fs / 2;
  if (p.yLog && !(fLo > 0)) fLo = df;
  fHi = Math.min(fHi, fs / 2);
  if (!(fHi > fLo)) {
    fLo = p.yLog ? df : 0;
    fHi = fs / 2;
  }
  const R = p.rows;
  const { b0, b1 } = rowBins(R, fLo, fHi, p.yLog, df, nb);

  const w = generateWindow(p.window, N, DEFAULT_WINDOW_PARAMS);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < N; i++) {
    s1 += w[i];
    s2 += w[i] * w[i];
  }
  const enbwBins = s1 !== 0 ? (N * s2) / (s1 * s1) : 1;
  // Power per |X|²: interior bins doubled (one-sided), DC and an even N's Nyquist not.
  const full = p.scale === 'psd' ? 2 / (fs * s2) : 2 / (s1 * s1);
  const half = full / 2;
  const fullScale = p.scale === 'dBFS' ? (p.fullScale ?? (yMax > yMin ? yMax - yMin : 1)) : null;
  const dbOffset = fullScale !== null ? -10 * Math.log10((fullScale * fullScale) / 8) : 0;
  yield;

  const cells = R * C;
  const acc = new Float64Array(cells);
  const cnt = new Uint32Array(C);
  const buf = new Float64Array(N);
  // A power of two: an in-place transform on kept tables and buffers (no allocation per segment, so no collector pauses
  // in a step); any other N: the FFT tool's Bluestein `fftReal`.
  const plan = (N & (N - 1)) === 0 && N >= 2 ? fftPlan(N) : null;
  const bim = plan ? new Float64Array(N) : null;
  const pw = new Float64Array(nb);
  const mean = p.reduce === 'mean';
  yield;
  const unitsPerStep = 16 * st;
  const perSeg = segUnits(N) + R;
  let units = 0;
  for (let s = 0; s < Su; s++) {
    const base = i0 + s * Hu;
    let mu = 0;
    if (p.detrend) {
      let k = 0;
      for (let i = 0; i < N; i++) {
        const v = y[base + i];
        if (Number.isFinite(v)) {
          mu += v;
          k++;
        }
      }
      mu = k > 0 ? mu / k : 0;
    }
    for (let i = 0; i < N; i++) {
      const v = y[base + i];
      buf[i] = Number.isFinite(v) ? (v - mu) * w[i] : 0;
    }
    let re: Float64Array = buf;
    let im: Float64Array = bim as Float64Array;
    if (plan) {
      im.fill(0);
      fftPow2(buf, im, plan);
    } else ({ re, im } = fftReal(buf));
    for (let k = 0; k < nb; k++) pw[k] = (re[k] * re[k] + im[k] * im[k]) * (k === 0 || (even && k === nb - 1) ? half : full);
    const c = C === Su ? s : Math.min(C - 1, Math.floor(((s + 0.5) * C) / Su));
    cnt[c]++;
    for (let r = 0; r < R; r++) {
      let v = 0;
      for (let k = b0[r], e = b1[r]; k <= e; k++) if (pw[k] > v) v = pw[k];
      const j = r * C + c;
      if (mean) acc[j] += v;
      else if (v > acc[j]) acc[j] = v;
    }
    units += perSeg;
    if (units >= unitsPerStep && s < Su - 1) {
      units = 0;
      reportProgress(0.1 + 0.85 * ((s + 1) / Su));
      yield;
    }
  }
  yield;

  // The raster in dB, then its histogram for the colour range.
  const values = new Float32Array(cells);
  let vMin = Infinity;
  let vMax = -Infinity;
  for (let s = 0; s < cells; s += st) {
    const e = Math.min(cells, s + st);
    for (let j = s; j < e; j++) {
      const c = j % C;
      const k = cnt[c];
      if (k === 0) {
        values[j] = Number.NaN;
        continue;
      }
      const v = mean ? acc[j] / k : acc[j];
      const db = 10 * Math.log10(v > EPS ? v : EPS) + dbOffset;
      values[j] = db;
      const f = values[j];
      if (f < vMin) vMin = f;
      if (f > vMax) vMax = f;
    }
    if (e < cells) {
      reportProgress(0.95 + 0.03 * (e / cells));
      yield;
    }
  }
  const auto = { lo: vMin, hi: vMax };
  if (vMax > vMin) {
    const hist = new Float64Array(HIST_BINS);
    const scale = HIST_BINS / (vMax - vMin);
    let finite = 0;
    for (let s = 0; s < cells; s += st) {
      const e = Math.min(cells, s + st);
      for (let j = s; j < e; j++) {
        const v = values[j];
        if (v !== v) continue;
        hist[Math.min(HIST_BINS - 1, Math.floor((v - vMin) * scale))]++;
        finite++;
      }
      if (e < cells) {
        reportProgress(0.98 + 0.02 * (e / cells));
        yield;
      }
    }
    const at = (q: number): number => {
      const want = q * finite;
      let sum = 0;
      for (let b = 0; b < HIST_BINS; b++) {
        const h = hist[b];
        if (sum + h >= want && h > 0) return vMin + (b + (want - sum) / h) / scale;
        sum += h;
      }
      return vMax;
    };
    auto.lo = at(0.05);
    auto.hi = Math.min(vMax, at(0.999));
    if (!(auto.hi - auto.lo >= 1)) {
      auto.hi = vMax;
      auto.lo = Math.min(auto.lo, vMax - 1);
    }
  } else if (Number.isFinite(vMax)) {
    auto.lo = vMax - 1;
  } else {
    auto.lo = auto.hi = 0;
  }

  const tStart = t0 + ((N - 1) / 2) * dt - (Hu * dt) / 2;
  return {
    cols: C,
    rows: R,
    values,
    tStart,
    tEnd: tStart + Su * Hu * dt,
    fMin: fLo,
    fMax: fHi,
    yLog: p.yLog,
    fs,
    df,
    segment: N,
    hop: H,
    hopUsed: Hu,
    segments: S,
    used: Su,
    perColumn: Math.ceil(Su / C),
    window: p.window,
    enbwBins,
    scale: p.scale,
    reduce: p.reduce,
    fullScale,
    uniform: xf ? maxDev <= 1e-3 * dt : true,
    auto,
    peak: Number.isFinite(vMax) ? vMax : Number.NaN,
    reason: null,
  };
}

/** `spectrogramSl` in one call (the same numbers). */
export function spectrogram(x: Times, y: Samples, lo: number | undefined, hi: number | undefined, params: Partial<SpectrogramParams>): SpectrogramResult {
  return drain(spectrogramSl(x, y, lo, hi, params));
}

/** Frequency of raster row edge `r` (0 … rows). */
export function rowEdgeFreq(res: Pick<SpectrogramResult, 'fMin' | 'fMax' | 'rows' | 'yLog'>, r: number): number {
  return res.yLog ? res.fMin * Math.pow(res.fMax / res.fMin, r / res.rows) : res.fMin + ((res.fMax - res.fMin) * r) / res.rows;
}

/** The row whose band holds frequency f (−1 outside). */
export function rowOfFreq(res: Pick<SpectrogramResult, 'fMin' | 'fMax' | 'rows' | 'yLog'>, f: number): number {
  const u = res.yLog ? Math.log(f / res.fMin) / Math.log(res.fMax / res.fMin) : (f - res.fMin) / (res.fMax - res.fMin);
  if (!(u >= 0 && u <= 1)) return -1;
  return Math.min(res.rows - 1, Math.floor(u * res.rows));
}

/** A request's `params.spectrogram` checked (the data core's request check): the fields it may hold, or null. */
export function checkSpecParams(v: unknown): Partial<SpectrogramParams> | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const out: Partial<SpectrogramParams> = {};
  const finite = (k: string): boolean => o[k] === undefined || (typeof o[k] === 'number' && Number.isFinite(o[k] as number));
  const nullable = (k: string): boolean => o[k] === null || finite(k);
  if (o.window !== undefined) {
    if (!SPEC_WINDOWS.includes(o.window as ResolvedWindowKind)) return null;
    out.window = o.window as ResolvedWindowKind;
  }
  for (const k of ['segment', 'overlap', 'cols', 'rows', 'perColumn'] as const) {
    if (!finite(k)) return null;
    if (o[k] !== undefined) out[k] = o[k] as number;
  }
  for (const k of ['fullScale', 'fMin', 'fMax'] as const) {
    if (!nullable(k)) return null;
    if (o[k] !== undefined) out[k] = o[k] as number | null;
  }
  if (o.scale !== undefined) {
    if (o.scale !== 'dB' && o.scale !== 'dBFS' && o.scale !== 'psd') return null;
    out.scale = o.scale;
  }
  if (o.reduce !== undefined) {
    if (o.reduce !== 'max' && o.reduce !== 'mean') return null;
    out.reduce = o.reduce;
  }
  for (const k of ['detrend', 'yLog'] as const) {
    if (o[k] === undefined) continue;
    if (typeof o[k] !== 'boolean') return null;
    out[k] = o[k] as boolean;
  }
  return out;
}
