/**
 * Statistical analysis, histogram binning, Gaussian fit, and polynomial regression
 * for the Plotter & Waveform Viewer.
 */

import { RegressionResult, StatsResult } from './types';

function quantile(sorted: ArrayLike<number>, p: number): number {
  if (sorted.length === 0) return Number.NaN;
  const idx = p * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const frac = idx - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

/**
 * Compute comprehensive waveform statistics over the full trace or an optional [xMin, xMax] window.
 */
export function computeStats(
  x: Float64Array,
  y: Float64Array,
  xMin?: number,
  xMax?: number
): StatsResult | null {
  const n = Math.min(x.length, y.length);
  // Typed arrays and a typed sort (same values, same order, several times faster than number[] and a comparator).
  const xsAll = new Float64Array(n);
  const ysAll = new Float64Array(n);
  let count = 0;

  for (let i = 0; i < n; i++) {
    const xv = x[i];
    const yv = y[i];
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
    if (xMin !== undefined && xv < xMin) continue;
    if (xMax !== undefined && xv > xMax) continue;
    xsAll[count] = xv;
    ysAll[count] = yv;
    count++;
  }
  const xs = xsAll.subarray(0, count);
  const ys = ysAll.subarray(0, count);

  if (count === 0) return null;

  let min = Infinity;
  let max = -Infinity;
  let minX = xs[0];
  let maxX = xs[0];
  let sum = 0;
  let sumSq = 0;

  for (let i = 0; i < count; i++) {
    const v = ys[i];
    if (v < min) {
      min = v;
      minX = xs[i];
    }
    if (v > max) {
      max = v;
      maxX = xs[i];
    }
    sum += v;
    sumSq += v * v;
  }

  const mean = sum / count;
  const rms = Math.sqrt(sumSq / count);

  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  for (let i = 0; i < count; i++) {
    const d = ys[i] - mean;
    const d2 = d * d;
    m2 += d2;
    m3 += d2 * d;
    m4 += d2 * d2;
  }

  const variance = count > 1 ? m2 / (count - 1) : 0;
  const popVar = m2 / count;
  const std = Math.sqrt(variance);
  const acRms = Math.sqrt(popVar);
  const peakAbs = Math.max(Math.abs(min), Math.abs(max));
  const crestFactorDb = rms > 1e-18 ? 20 * Math.log10(peakAbs / rms) : 0;

  const popStd = Math.sqrt(popVar);
  const skewness = popStd > 1e-18 ? (m3 / count) / (popStd * popStd * popStd) : 0;
  const kurtosis = popStd > 1e-18 ? (m4 / count) / (popVar * popVar) - 3 : 0;

  // Trapezoidal integral & average power
  let integral = 0;
  let energy = 0;
  for (let i = 1; i < count; i++) {
    const dx = xs[i] - xs[i - 1];
    integral += 0.5 * (ys[i] + ys[i - 1]) * dx;
    energy += 0.5 * (ys[i] * ys[i] + ys[i - 1] * ys[i - 1]) * dx;
  }
  const span = count > 1 ? xs[count - 1] - xs[0] : 0;
  const avgPower = span > 0 ? energy / span : sumSq / count;

  const sorted = ys.slice().sort();
  const median = quantile(sorted, 0.5);
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const p5 = quantile(sorted, 0.05);
  const p95 = quantile(sorted, 0.95);

  return {
    count,
    min,
    minX,
    max,
    maxX,
    peakToPeak: max - min,
    mean,
    median,
    std,
    variance,
    rms,
    acRms,
    crestFactorDb,
    skewness,
    kurtosis,
    q1,
    q3,
    iqr: q3 - q1,
    p5,
    p95,
    integral,
    avgPower,
  };
}

export interface HistogramData {
  edges: number[];
  centers: number[];
  heights: number[];
  mean: number;
  std: number;
  binWidth: number;
  totalCount: number;
}

export function computeHistogram(
  y: Float64Array,
  binsRequested: number,
  density: boolean
): HistogramData | null {
  const vals: number[] = [];
  for (let i = 0; i < y.length; i++) {
    if (Number.isFinite(y[i])) vals.push(y[i]);
  }
  if (vals.length < 2) return null;

  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (const v of vals) {
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  const mean = sum / vals.length;
  let m2 = 0;
  for (const v of vals) m2 += (v - mean) * (v - mean);
  const std = Math.sqrt(m2 / vals.length);

  const bins = Math.max(4, Math.min(120, Math.round(binsRequested)));
  const span = max > min ? max - min : 1;
  const binWidth = span / bins;
  const counts = new Array<number>(bins).fill(0);

  for (const v of vals) {
    let b = Math.floor((v - min) / binWidth);
    if (b >= bins) b = bins - 1;
    if (b < 0) b = 0;
    counts[b]++;
  }

  const edges: number[] = [];
  const centers: number[] = [];
  const heights: number[] = [];
  for (let i = 0; i <= bins; i++) edges.push(min + i * binWidth);
  for (let i = 0; i < bins; i++) {
    centers.push(min + (i + 0.5) * binWidth);
    heights.push(density ? counts[i] / (vals.length * binWidth) : counts[i]);
  }

  return {
    edges,
    centers,
    heights,
    mean,
    std,
    binWidth,
    totalCount: vals.length,
  };
}

/** Solve small dense linear system Ax = b via Gaussian elimination with partial pivoting. */
function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const av = Math.abs(M[r][col]);
      if (av > pivotVal) {
        pivotVal = av;
        pivotRow = r;
      }
    }
    if (pivotVal < 1e-18) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const div = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
    }
  }
  return M.map((row) => row[n]);
}

function fmtCoeff(v: number): string {
  const abs = Math.abs(v);
  if (abs === 0) return '0';
  if (abs >= 1e4 || abs < 1e-3) return v.toExponential(3);
  return String(Number(v.toPrecision(4)));
}

/**
 * Compute ordinary least-squares polynomial regression (degree 1, 2, or 3).
 * Uses shifted & scaled X internally for numerical stability, then converts back.
 */
export function computePolynomialRegression(
  x: Float64Array,
  y: Float64Array,
  degree: 1 | 2 | 3,
  xMin?: number,
  xMax?: number
): RegressionResult | null {
  const xs: number[] = [];
  const ys: number[] = [];
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) continue;
    if (xMin !== undefined && x[i] < xMin) continue;
    if (xMax !== undefined && x[i] > xMax) continue;
    xs.push(x[i]);
    ys.push(y[i]);
  }
  const m = xs.length;
  const p = degree + 1;
  if (m < p + 1) return null;

  // Center and scale u = (x - mx) / sx
  let mx = 0;
  let my = 0;
  for (let i = 0; i < m; i++) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= m;
  my /= m;

  let sx = 0;
  for (let i = 0; i < m; i++) sx += (xs[i] - mx) * (xs[i] - mx);
  sx = Math.sqrt(sx / m);
  if (!(sx > 1e-18)) return null;

  const sums = new Array<number>(2 * degree + 1).fill(0);
  const rhs = new Array<number>(p).fill(0);

  for (let i = 0; i < m; i++) {
    const u = (xs[i] - mx) / sx;
    let uk = 1;
    for (let k = 0; k <= 2 * degree; k++) {
      sums[k] += uk;
      if (k < p) rhs[k] += uk * ys[i];
      uk *= u;
    }
  }

  const A: number[][] = Array.from({ length: p }, (_, r) =>
    Array.from({ length: p }, (_, c) => sums[r + c])
  );
  const uCoeffs = solveLinearSystem(A, rhs);
  if (!uCoeffs) return null;

  // Convert polynomial in u = (x - mx)/sx back to polynomial in x
  const coeffs = new Array<number>(p).fill(0);
  const binom = (nVal: number, kVal: number): number => {
    let res = 1;
    for (let i = 1; i <= kVal; i++) res = (res * (nVal - i + 1)) / i;
    return res;
  };
  for (let k = 0; k < p; k++) {
    const scale = uCoeffs[k] / Math.pow(sx, k);
    for (let j = 0; j <= k; j++) {
      coeffs[j] += scale * binom(k, j) * Math.pow(-mx, k - j);
    }
  }

  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < m; i++) {
    const pred = evaluatePoly(coeffs, xs[i]);
    const err = ys[i] - pred;
    ssRes += err * err;
    const d = ys[i] - my;
    ssTot += d * d;
  }
  const r2 = ssTot > 1e-18 ? Math.max(0, 1 - ssRes / ssTot) : 1;
  const rmse = Math.sqrt(ssRes / m);

  // Format readable equation highest degree first
  const parts: string[] = [];
  for (let k: number = degree; k >= 0; k--) {
    const c = coeffs[k];
    const sign = parts.length === 0 ? (c < 0 ? '-' : '') : c < 0 ? ' - ' : ' + ';
    const mag = fmtCoeff(Math.abs(c));
    const term = k === 0 ? mag : k === 1 ? `${mag}·x` : `${mag}·x^${k}`;
    parts.push(`${sign}${term}`);
  }

  return {
    degree,
    coeffs,
    r2,
    rmse,
    equation: `y = ${parts.join('')}`,
  };
}

export function evaluatePoly(coeffs: number[], x: number): number {
  let acc = 0;
  for (let i = coeffs.length - 1; i >= 0; i--) {
    acc = acc * x + coeffs[i];
  }
  return acc;
}
