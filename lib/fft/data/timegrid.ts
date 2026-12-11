// Time-grid classification (uniform, uniform with gaps, non-uniform, none) and linear / natural-cubic-spline
// resampling with rigorous interpolation error bounds. A3 (D14, E26): a grid coarser than the median sample step is
// low-passed first (the plotter's Kaiser design, lib/waveforms/decimate.ts), the output is capped by the byte budget
// instead of 2^20 samples (C14 says when), and a dataset's columns are resampled once per time column, method and
// rate (`uniformDataset`, cached), not on every analysis.

import { ATTEN_DB, kaiserLowpass, PASS } from '../../waveforms/decimate';
import { MAX_ARRAY_BYTES } from '../../waveforms/limits';
import type { ParsedDataset, ResampleReport, TimeGrid } from '../types';

const UNIFORM_REL_TOL = 1e-3; // 0.1% relative step spread threshold
const GAP_RATIO_MIN = 1.8;

/** Computes the median of a non-empty Float64Array copy. */
function medianOf(values: Float64Array): number {
  const sorted = Float64Array.from(values).sort();
  const mid = sorted.length >>> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : 0.5 * (sorted[mid - 1] + sorted[mid]);
}

/**
 * Classifies a time column into uniform, uniform-with-gaps, non-uniform, or none.
 */
export function analyseTimeGrid(time: Float64Array | null): TimeGrid {
  if (!time || time.length < 2) {
    return {
      kind: 'none',
      fs: null,
      dtMin: 0,
      dtMax: 0,
      dtMedian: 0,
      relSpread: 0,
      gapCount: 0,
    };
  }

  const diffs = new Float64Array(time.length - 1);
  let dtMin = Infinity;
  let dtMax = -Infinity;
  let validCount = 0;

  for (let i = 0; i < time.length - 1; i++) {
    const dt = time[i + 1] - time[i];
    if (!Number.isFinite(dt) || dt <= 0) {
      return {
        kind: 'nonuniform',
        fs: null,
        dtMin: 0,
        dtMax: 0,
        dtMedian: 0,
        relSpread: Infinity,
        gapCount: 0,
      };
    }
    diffs[i] = dt;
    if (dt < dtMin) dtMin = dt;
    if (dt > dtMax) dtMax = dt;
    validCount++;
  }

  if (validCount === 0) {
    return { kind: 'none', fs: null, dtMin: 0, dtMax: 0, dtMedian: 0, relSpread: 0, gapCount: 0 };
  }

  const dtMedian = medianOf(diffs);
  const relSpread = dtMedian > 0 ? (dtMax - dtMin) / dtMedian : Infinity;
  const fs = dtMedian > 0 ? 1 / dtMedian : null;

  if (relSpread <= UNIFORM_REL_TOL) {
    return { kind: 'uniform', fs, dtMin, dtMax, dtMedian, relSpread, gapCount: 0 };
  }

  // Distinguish uniform-with-gaps (every step is either ~dtMedian or near-integer multiple >= 2*dtMedian)
  // from genuinely variable-step transient data.
  let gapCount = 0;
  let nonGapNonUniform = 0;
  for (let i = 0; i < diffs.length; i++) {
    const ratio = diffs[i] / dtMedian;
    if (Math.abs(ratio - 1) <= UNIFORM_REL_TOL * 5) continue;
    if (ratio >= GAP_RATIO_MIN && Math.abs(ratio - Math.round(ratio)) <= 0.05) {
      gapCount++;
    } else {
      nonGapNonUniform++;
    }
  }

  if (gapCount > 0 && nonGapNonUniform === 0) {
    return { kind: 'gaps', fs, dtMin, dtMax, dtMedian, relSpread, gapCount };
  }

  return { kind: 'nonuniform', fs, dtMin, dtMax, dtMedian, relSpread, gapCount };
}

/**
 * Fits natural cubic spline second derivatives M[i] on strictly increasing knots t[0..n-1].
 */
function buildNaturalCubicSpline(t: Float64Array, y: Float64Array): Float64Array {
  const n = t.length;
  const m = new Float64Array(n);
  if (n < 3) return m;

  const h = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) h[i] = t[i + 1] - t[i];

  // Solve tridiagonal system for interior second derivatives m[1..n-2]
  const diag = new Float64Array(n);
  const rhs = new Float64Array(n);
  const upper = new Float64Array(n);
  const lower = new Float64Array(n);

  for (let i = 1; i < n - 1; i++) {
    lower[i] = h[i - 1];
    diag[i] = 2 * (h[i - 1] + h[i]);
    upper[i] = h[i];
    rhs[i] = 6 * ((y[i + 1] - y[i]) / h[i] - (y[i] - y[i - 1]) / h[i - 1]);
  }

  // Thomas algorithm forward sweep
  for (let i = 2; i < n - 1; i++) {
    const factor = lower[i] / (diag[i - 1] || 1e-30);
    diag[i] -= factor * upper[i - 1];
    rhs[i] -= factor * rhs[i - 1];
  }

  // Back substitution
  m[n - 2] = rhs[n - 2] / (diag[n - 2] || 1e-30);
  for (let i = n - 3; i >= 1; i--) {
    m[i] = (rhs[i] - upper[i] * m[i + 1]) / (diag[i] || 1e-30);
  }
  return m;
}

/** The most samples a resampled record may have: the byte budget over the time, the signal, the CM monitor and one spare column. */
export const RESAMPLE_MAX_SAMPLES = Math.floor(MAX_ARRAY_BYTES / (8 * 4));
/** The largest oversampling of the anti-alias stage (its fine grid is `factor` × the target rate). */
export const ANTI_ALIAS_MAX_FACTOR = 64;
/** Outputs per block of the anti-alias stage (its fine-grid buffer holds one block). */
const AA_BLOCK = 4096;

const gridCache = new WeakMap<Float64Array, TimeGrid>();

/** `analyseTimeGrid`, kept per time array (its median sorts every step once). */
export function timeGridOf(time: Float64Array | null): TimeGrid {
  if (!time) return analyseTimeGrid(null);
  let g = gridCache.get(time);
  if (!g) {
    g = analyseTimeGrid(time);
    gridCache.set(time, g);
  }
  return g;
}

/** The grid `timeGridOf` already worked out for `time`, if it did (no scan). */
export function knownTimeGrid(time: Float64Array): TimeGrid | undefined {
  return gridCache.get(time);
}

/** The last index `seg` in [0, n − 2] with t[seg] < tk (0 when none). */
function segmentAt(t: Float64Array, n: number, tk: number): number {
  let lo = 0;
  let hi = n - 2;
  if (hi <= 0 || !(t[1] < tk)) return 0;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (t[mid] < tk) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Writes the interpolant at t0 + k·step for k in [k0, k0 + count) into out[o …]: linear, or the natural cubic spline
 * with second derivatives `m`; times outside [t[0], t[n − 1]] hold the end values (the anti-alias filter's edges).
 */
function interpolate(t: Float64Array, y: Float64Array, m: Float64Array | null, nIn: number, t0: number, step: number, k0: number, count: number, out: Float64Array, o: number): void {
  const first = t[0];
  const last = t[nIn - 1];
  let seg = segmentAt(t, nIn, t0 + k0 * step);
  for (let i = 0; i < count; i++) {
    const tj = t0 + (k0 + i) * step;
    if (tj < first) {
      out[o + i] = y[0];
      continue;
    }
    if (tj > last) {
      out[o + i] = y[nIn - 1];
      continue;
    }
    while (seg < nIn - 2 && t[seg + 1] < tj) seg++;
    const x0 = t[seg];
    const x1 = t[seg + 1];
    const h = x1 - x0;
    if (h <= 0) {
      out[o + i] = y[seg];
      continue;
    }
    const a = (x1 - tj) / h;
    const b = (tj - x0) / h;
    if (m) {
      const h2Over6 = (h * h) / 6;
      out[o + i] = a * y[seg] + b * y[seg + 1] + ((a * a * a - a) * m[seg] + (b * b * b - b) * m[seg + 1]) * h2Over6;
    } else {
      out[o + i] = a * y[seg] + b * y[seg + 1];
    }
  }
}

/** The anti-alias stage's oversampling for a target rate against the median step: 1 (none) when not coarser. */
export function antiAliasFactor(targetFs: number, dtMedian: number): number {
  if (!(dtMedian > 0) || !(targetFs > 0)) return 1;
  const ratio = 1 / (dtMedian * targetFs);
  if (ratio <= 1 + 1e-3) return 1;
  return Math.min(ANTI_ALIAS_MAX_FACTOR, Math.max(2, Math.ceil(ratio - 1e-9)));
}

/**
 * Resamples a non-uniformly sampled signal (t, y) onto a uniform grid at targetFs using linear or natural cubic
 * spline interpolation, and estimates a worst-case interpolation error bound (metrics.md §6). When the grid is
 * coarser than the median step `dtMedian` (D14), the interpolant is taken on a grid `factor` times finer and passed
 * through a linear-phase Kaiser low-pass (passband to `PASS`·fs/2, `ATTEN_DB` from fs/2: nothing folds under the new
 * Nyquist frequency) before every `factor`-th sample is kept. At most `maxSamples` are made (`wantedSamples` says how
 * many the span asks for).
 */
export function resampleSignal(
  t: Float64Array,
  y: Float64Array,
  method: 'linear' | 'cubic',
  targetFs: number,
  maxSamples = RESAMPLE_MAX_SAMPLES,
  dtMedian?: number,
): { tUniform: Float64Array; yUniform: Float64Array; report: ResampleReport } {
  const nIn = Math.min(t.length, y.length);
  if (nIn < 2 || !Number.isFinite(targetFs) || targetFs <= 0) {
    return {
      tUniform: t,
      yUniform: y,
      report: {
        applied: false,
        method,
        targetFs: targetFs || 1,
        errorBoundRms: 0,
        errorBoundDbBelowSig: -Infinity,
        originalSamples: nIn,
        resampledSamples: nIn,
        wantedSamples: nIn,
        antiAlias: null,
      },
    };
  }

  const t0 = t[0];
  const duration = t[nIn - 1] - t0;
  const dt = 1 / targetFs;
  const wanted = Math.max(2, Math.floor(duration * targetFs) + 1);
  const nOut = Math.max(2, Math.min(maxSamples, wanted));

  const tUniform = new Float64Array(nOut);
  const yUniform = new Float64Array(nOut);
  const tIn = t.length === nIn ? t : t.subarray(0, nIn);
  const yIn = y.length === nIn ? y : y.subarray(0, nIn);
  const m = method === 'cubic' ? buildNaturalCubicSpline(tIn, yIn) : null;

  // Compute max local step h and numerical derivative estimates for error bound
  let maxH = 0;
  let sigSq = 0;
  for (let i = 0; i < nIn; i++) {
    sigSq += y[i] * y[i];
    if (i < nIn - 1) {
      const hi = t[i + 1] - t[i];
      if (hi > maxH) maxH = hi;
    }
  }
  const sigRms = Math.sqrt(sigSq / nIn) || 1;

  // Estimate max |x''| (for linear) and max |x''''| (for cubic) via divided differences
  let maxD2 = 0;
  let maxD4 = 0;
  const d2Arr = new Float64Array(nIn);
  for (let i = 1; i < nIn - 1; i++) {
    const h0 = t[i] - t[i - 1];
    const h1 = t[i + 1] - t[i];
    if (h0 > 0 && h1 > 0) {
      const slope0 = (y[i] - y[i - 1]) / h0;
      const slope1 = (y[i + 1] - y[i]) / h1;
      const d2 = (2 * (slope1 - slope0)) / (h0 + h1);
      d2Arr[i] = d2;
      if (Math.abs(d2) > maxD2) maxD2 = Math.abs(d2);
    }
  }
  if (method === 'cubic') {
    for (let i = 2; i < nIn - 2; i++) {
      const h0 = t[i] - t[i - 1];
      const h1 = t[i + 1] - t[i];
      if (h0 > 0 && h1 > 0) {
        const s0 = (d2Arr[i] - d2Arr[i - 1]) / h0;
        const s1 = (d2Arr[i + 1] - d2Arr[i]) / h1;
        const d4 = (2 * (s1 - s0)) / (h0 + h1);
        if (Math.abs(d4) > maxD4) maxD4 = Math.abs(d4);
      }
    }
  }

  for (let j = 0; j < nOut; j++) tUniform[j] = t0 + j * dt;
  const factor = antiAliasFactor(targetFs, dtMedian ?? timeGridOf(t).dtMedian);
  let antiAlias: ResampleReport['antiAlias'] = null;
  if (factor === 1) {
    interpolate(t, y, m, nIn, t0, dt, 0, nOut, yUniform, 0);
  } else {
    // D14: the interpolant on a grid `factor` times finer, low-passed, every `factor`-th sample kept (output j at
    // fine index j·factor: the filter is centred, so there is no delay). One block of outputs at a time.
    const h = kaiserLowpass((PASS * 0.5) / factor, 0.5 / factor, ATTEN_DB);
    const taps = h.length;
    const half = (taps - 1) >> 1;
    const fine = new Float64Array((AA_BLOCK - 1) * factor + taps);
    for (let jb = 0; jb < nOut; jb += AA_BLOCK) {
      const jEnd = Math.min(nOut, jb + AA_BLOCK);
      interpolate(t, y, m, nIn, t0, dt / factor, jb * factor - half, (jEnd - 1 - jb) * factor + taps, fine, 0);
      for (let j = jb; j < jEnd; j++) {
        const base = (j - jb) * factor;
        let acc = 0;
        for (let i = 0; i < taps; i++) acc += h[i] * fine[base + i];
        yUniform[j] = acc;
      }
    }
    antiAlias = { factor, taps, passHz: (PASS * targetFs) / 2, stopHz: targetFs / 2, attenDb: ATTEN_DB };
  }

  // Theoretical error bounds (metrics.md §6):
  //   Linear: max|x''| * h^2 / 8
  //   Cubic:  (5/384) * max|x''''| * h^4
  const errorBoundPeak = method === 'cubic' ? (5 / 384) * maxD4 * Math.pow(maxH, 4) : (maxD2 * maxH * maxH) / 8;
  const errorBoundRms = errorBoundPeak / Math.SQRT2;
  const errorBoundDbBelowSig = errorBoundRms > 1e-30 ? 20 * Math.log10(errorBoundRms / sigRms) : -200;

  return {
    tUniform,
    yUniform,
    report: {
      applied: true,
      method,
      targetFs,
      errorBoundRms,
      errorBoundDbBelowSig,
      originalSamples: nIn,
      resampledSamples: nOut,
      wantedSamples: wanted,
      antiAlias,
    },
  };
}

interface UniformEntry {
  key: string;
  time: Float64Array | null;
  cols: Map<number, { values: Float64Array; report: ResampleReport }>;
}

const uniformCache = new WeakMap<ParsedDataset, UniformEntry>();

/**
 * D14: the dataset with its time column and the columns `cols` on one uniform grid at `targetFs`, each column
 * resampled once per dataset, time column, method and rate (kept until another rate or method is asked for); the
 * report is the worst error bound of the columns asked for.
 */
export function uniformDataset(
  ds: ParsedDataset,
  timeCol: number,
  cols: readonly number[],
  method: 'linear' | 'cubic',
  targetFs: number,
): { dataset: ParsedDataset; report: ResampleReport } {
  const key = `${timeCol}|${method}|${targetFs}`;
  let e = uniformCache.get(ds);
  if (!e || e.key !== key) {
    e = { key, time: null, cols: new Map() };
    uniformCache.set(ds, e);
  }
  const t = ds.data[timeCol];
  const grid = timeGridOf(t);
  let report: ResampleReport | null = null;
  for (const c of cols) {
    let r = e.cols.get(c);
    if (!r) {
      const res = resampleSignal(t, ds.data[c], method, targetFs, RESAMPLE_MAX_SAMPLES, grid.dtMedian);
      if (!e.time) e.time = res.tUniform;
      r = { values: res.yUniform, report: res.report };
      e.cols.set(c, r);
    }
    if (!report || r.report.errorBoundDbBelowSig > report.errorBoundDbBelowSig) report = r.report;
  }
  const time = e.time;
  if (!report || !time) throw new Error('uniformDataset needs at least one column');
  const entry = e;
  const data = ds.data.map((d, i) => (i === timeCol ? time : (entry.cols.get(i)?.values ?? d)));
  return { dataset: { ...ds, data, rows: time.length }, report };
}
