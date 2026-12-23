/**
 * Scientific nonlinear & linear curve fitting:
 *   Polynomial, Exponential, Gaussian, Damped-Sine, Power-Law + residuals.
 */

import { computePolynomialRegression, evaluatePoly } from './stats';
import { CurveFitModel } from './types';

/**
 * A fit's closed form with its parameters at full precision (the code exports write it with these numbers, E2c):
 * poly y = Σ coeffs[i]·x^i; power y = a·x^b for x > 0, else 0; exp y = a·e^(b·(x − x0)) + c; gaussian
 * y = a·e^(−((x − mu)/sigma)²/2) + c; damped sine y = e^(−damp·(x − x0))·(p·cos(omega·(x − x0)) + q·sin(omega·(x − x0))) + c.
 */
export type FitForm =
  | { kind: 'poly'; coeffs: number[] }
  | { kind: 'power'; a: number; b: number }
  | { kind: 'exp'; a: number; b: number; c: number; x0: number }
  | { kind: 'gaussian'; a: number; mu: number; sigma: number; c: number }
  | { kind: 'damped-sine'; x0: number; damp: number; omega: number; p: number; q: number; c: number };

export interface ScientificFitResult {
  model: CurveFitModel;
  equation: string;
  /** The closed form (absent only on results of older callers). */
  form?: FitForm;
  r2: number;
  rmse: number;
  evaluate: (x: number) => number;
  residualsX: Float64Array;
  residualsY: Float64Array;
}

export function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return '0';
  const a = Math.abs(v);
  if (a === 0) return '0';
  if (a >= 1e4 || a < 1e-3) return v.toExponential(2);
  return Number(v.toPrecision(4)).toString();
}

function collectRange(
  x: Float64Array,
  y: Float64Array,
  xMin?: number,
  xMax?: number
): { xs: Float64Array; ys: Float64Array } {
  const n = Math.min(x.length, y.length);
  // Typed arrays filled in place (P1b) instead of number[] lists copied at the end: the same values.
  const bx = new Float64Array(n);
  const by = new Float64Array(n);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const xv = x[i];
    const yv = y[i];
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
    if (xMin !== undefined && xv < xMin) continue;
    if (xMax !== undefined && xv > xMax) continue;
    bx[k] = xv;
    by[k] = yv;
    k++;
  }
  return k === n ? { xs: bx, ys: by } : { xs: bx.slice(0, k), ys: by.slice(0, k) };
}

function scoreFit(
  xs: Float64Array,
  ys: Float64Array,
  fn: (x: number) => number
): { r2: number; rmse: number; residualsY: Float64Array } {
  const n = xs.length;
  const residualsY = new Float64Array(n);
  let mean = 0;
  for (let i = 0; i < n; i++) mean += ys[i];
  mean /= Math.max(1, n);
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    const r = ys[i] - fn(xs[i]);
    residualsY[i] = r;
    ssRes += r * r;
    const d = ys[i] - mean;
    ssTot += d * d;
  }
  return {
    r2: ssTot > 0 ? 1 - ssRes / ssTot : 1,
    rmse: Math.sqrt(ssRes / Math.max(1, n)),
    residualsY,
  };
}

function linearFit(xs: number[], ys: number[]): { slope: number; intercept: number } | null {
  const n = xs.length;
  if (n < 2) return null;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i]; sy += ys[i]; sxx += xs[i] * xs[i]; sxy += xs[i] * ys[i];
  }
  const denom = n * sxx - sx * sx;
  if (Math.abs(denom) < 1e-30) return null;
  const slope = (n * sxy - sx * sy) / denom;
  return { slope, intercept: (sy - slope * sx) / n };
}

export function computeScientificFit(
  x: Float64Array,
  y: Float64Array,
  model: CurveFitModel,
  degree: 1 | 2 | 3 = 1,
  xMin?: number,
  xMax?: number
): ScientificFitResult | null {
  const { xs, ys } = collectRange(x, y, xMin, xMax);
  const n = xs.length;
  if (n < 4) return null;

  if (model === 'poly') {
    const reg = computePolynomialRegression(xs, ys, degree);
    if (!reg) return null;
    const evaluate = (xv: number) => evaluatePoly(reg.coeffs, xv);
    const { residualsY } = scoreFit(xs, ys, evaluate);
    return { model: 'poly', equation: reg.equation, form: { kind: 'poly', coeffs: reg.coeffs.slice() }, r2: reg.r2, rmse: reg.rmse, evaluate, residualsX: xs, residualsY };
  }

  if (model === 'power') {
    const lx: number[] = [];
    const ly: number[] = [];
    for (let i = 0; i < n; i++) {
      if (xs[i] > 0 && ys[i] > 0) {
        lx.push(Math.log(xs[i]));
        ly.push(Math.log(ys[i]));
      }
    }
    const lin = linearFit(lx, ly);
    if (!lin) return null;
    const a = Math.exp(lin.intercept);
    const b = lin.slope;
    const evaluate = (xv: number) => (xv > 0 ? a * Math.pow(xv, b) : 0);
    const { r2, rmse, residualsY } = scoreFit(xs, ys, evaluate);
    return { model: 'power', equation: `y = ${fmtNum(a)} · x^(${fmtNum(b)})`, form: { kind: 'power', a, b }, r2, rmse, evaluate, residualsX: xs, residualsY };
  }

  if (model === 'exp') {
    const x0 = xs[0];
    let yMin = Infinity;
    let yMax = -Infinity;
    for (let i = 0; i < n; i++) {
      if (ys[i] < yMin) yMin = ys[i];
      if (ys[i] > yMax) yMax = ys[i];
    }
    const span = Math.max(yMax - yMin, 1e-12);
    const tailAvg = (ys[n - 1] + ys[Math.max(0, n - 2)] + ys[Math.max(0, n - 3)]) / 3;
    const candidates = [yMin - span * 0.02, yMin - span * 0.1, tailAvg, 0, yMax + span * 0.02];
    let best: { a: number; b: number; c: number; rmse: number } | null = null;
    for (const c of candidates) {
      for (const sign of [1, -1]) {
        const tx: number[] = [];
        const ly: number[] = [];
        for (let i = 0; i < n; i++) {
          const shifted = sign * (ys[i] - c);
          if (shifted > span * 1e-4) {
            tx.push(xs[i] - x0);
            ly.push(Math.log(shifted));
          }
        }
        if (tx.length < Math.max(3, n * 0.4)) continue;
        const lin = linearFit(tx, ly);
        if (!lin) continue;
        const a = sign * Math.exp(lin.intercept);
        const b = lin.slope;
        const s = scoreFit(xs, ys, (xv) => a * Math.exp(b * (xv - x0)) + c);
        if (!best || s.rmse < best.rmse) best = { a, b, c, rmse: s.rmse };
      }
    }
    if (!best) return null;
    const { a, b, c } = best;
    const evaluate = (xv: number) => a * Math.exp(b * (xv - x0)) + c;
    const { r2, rmse, residualsY } = scoreFit(xs, ys, evaluate);
    return {
      model: 'exp',
      form: { kind: 'exp', a, b, c, x0 },
      equation: `y = ${fmtNum(a)}·exp(${fmtNum(b)}·Δx) ${c >= 0 ? '+' : '−'} ${fmtNum(Math.abs(c))}`,
      r2, rmse, evaluate, residualsX: xs, residualsY,
    };
  }

  if (model === 'gaussian') {
    let yMin = Infinity;
    let yMax = -Infinity;
    let maxIdx = 0;
    for (let i = 0; i < n; i++) {
      if (ys[i] < yMin) yMin = ys[i];
      if (ys[i] > yMax) { yMax = ys[i]; maxIdx = i; }
    }
    const c = yMin;
    const a = yMax - c;
    const mu = xs[maxIdx];
    const halfLevel = c + 0.5 * a;
    let leftX = xs[0];
    let rightX = xs[n - 1];
    for (let i = maxIdx; i >= 0; i--) { if (ys[i] <= halfLevel) { leftX = xs[i]; break; } }
    for (let i = maxIdx; i < n; i++) { if (ys[i] <= halfLevel) { rightX = xs[i]; break; } }
    const fwhm = Math.max((xs[n - 1] - xs[0]) * 0.02, rightX - leftX);
    let bestMu = mu;
    // BL509: without a spread in x the width is 0 and the model 0/0 at the peak (every score NaN, so no step of the
    // search was ever taken, and a NaN among the residuals); the narrowest width the search allows instead.
    let bestSig = fwhm / 2.35482 || 1e-18;
    let bestRmse = scoreFit(xs, ys, (xv) => a * Math.exp(-0.5 * ((xv - bestMu) / bestSig) ** 2) + c).rmse;
    for (let iter = 0; iter < 12; iter++) {
      const step = bestSig * 0.25 * Math.pow(0.7, iter);
      for (const dm of [-step, 0, step]) {
        for (const ds of [-step, 0, step]) {
          const ns = Math.max(1e-18, bestSig + ds);
          const nm = bestMu + dm;
          const r = scoreFit(xs, ys, (xv) => a * Math.exp(-0.5 * ((xv - nm) / ns) ** 2) + c).rmse;
          if (r < bestRmse) { bestRmse = r; bestMu = nm; bestSig = ns; }
        }
      }
    }
    const evaluate = (xv: number) => a * Math.exp(-0.5 * ((xv - bestMu) / bestSig) ** 2) + c;
    const { r2, rmse, residualsY } = scoreFit(xs, ys, evaluate);
    return {
      model: 'gaussian',
      form: { kind: 'gaussian', a, mu: bestMu, sigma: bestSig, c },
      equation: `y = ${fmtNum(a)}·exp(-(x−${fmtNum(bestMu)})²/(2·${fmtNum(bestSig)}²)) + ${fmtNum(c)}`,
      r2, rmse, evaluate, residualsX: xs, residualsY,
    };
  }

  // Damped sine
  const x0 = xs[0];
  const tailStart = Math.floor(n * 0.85);
  let c = 0;
  for (let i = tailStart; i < n; i++) c += ys[i];
  c /= Math.max(1, n - tailStart);

  const crossings: number[] = [];
  for (let i = 1; i < n; i++) {
    const a0 = ys[i - 1] - c;
    const a1 = ys[i] - c;
    if ((a0 <= 0 && a1 > 0) || (a0 >= 0 && a1 < 0)) {
      const f = Math.abs(a1 - a0) > 1e-18 ? -a0 / (a1 - a0) : 0.5;
      crossings.push(xs[i - 1] + f * (xs[i] - xs[i - 1]));
    }
  }
  const spanX = Math.max(xs[n - 1] - x0, 1e-18);
  let bestW = crossings.length >= 2
    ? (Math.PI * (crossings.length - 1)) / Math.max(1e-18, crossings[crossings.length - 1] - crossings[0])
    : (2 * Math.PI) / spanX;
  let bestD = 1.5 / spanX;

  const solveLinearSinCos = (omega: number, damp: number) => {
    let scc = 0, sss = 0, scs = 0, scy = 0, ssy = 0;
    for (let i = 0; i < n; i++) {
      const t = xs[i] - x0;
      const env = Math.exp(-damp * t);
      const cc = env * Math.cos(omega * t);
      const ss = env * Math.sin(omega * t);
      const dy = ys[i] - c;
      scc += cc * cc; sss += ss * ss; scs += cc * ss; scy += cc * dy; ssy += ss * dy;
    }
    const det = scc * sss - scs * scs;
    if (Math.abs(det) < 1e-30) return { p: 0, q: 0 };
    return { p: (sss * scy - scs * ssy) / det, q: (scc * ssy - scs * scy) / det };
  };

  let bestPQ = solveLinearSinCos(bestW, bestD);
  const evalDamped = (omega: number, damp: number, p: number, q: number) => (xv: number) => {
    const t = xv - x0;
    return Math.exp(-damp * t) * (p * Math.cos(omega * t) + q * Math.sin(omega * t)) + c;
  };
  let bestRmse = scoreFit(xs, ys, evalDamped(bestW, bestD, bestPQ.p, bestPQ.q)).rmse;

  for (let iter = 0; iter < 14; iter++) {
    const dw = bestW * 0.25 * Math.pow(0.72, iter);
    const dd = Math.max(0.2 / spanX, Math.abs(bestD)) * 0.4 * Math.pow(0.72, iter);
    for (const sw of [-dw, 0, dw]) {
      for (const sd of [-dd, 0, dd]) {
        const nw = Math.max(1e-9, bestW + sw);
        const nd = Math.max(0, bestD + sd);
        const pq = solveLinearSinCos(nw, nd);
        const r = scoreFit(xs, ys, evalDamped(nw, nd, pq.p, pq.q)).rmse;
        if (r < bestRmse) { bestRmse = r; bestW = nw; bestD = nd; bestPQ = pq; }
      }
    }
  }

  const amp = Math.hypot(bestPQ.p, bestPQ.q);
  const phi = Math.atan2(bestPQ.p, bestPQ.q);
  const evaluate = evalDamped(bestW, bestD, bestPQ.p, bestPQ.q);
  const { r2, rmse, residualsY } = scoreFit(xs, ys, evaluate);
  return {
    model: 'damped-sine',
    form: { kind: 'damped-sine', x0, damp: bestD, omega: bestW, p: bestPQ.p, q: bestPQ.q, c },
    equation: `y = ${fmtNum(amp)}·e^(-${fmtNum(bestD)}Δx)·sin(${fmtNum(bestW)}Δx ${phi >= 0 ? '+' : '−'} ${fmtNum(Math.abs(phi))}) + ${fmtNum(c)}`,
    r2, rmse, evaluate, residualsX: xs, residualsY,
  };
}
