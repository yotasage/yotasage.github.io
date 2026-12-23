/**
 * Statistics and curve fits as resumable computations (P3b4): `computeStats` (stats.ts) with its sums, moments and
 * trapezoids carried across chunks and its percentiles by the sliced quickselect, and `computeScientificFit`
 * (curveFit.ts) with every pass over the samples (the regression's sums, each candidate's log-linear fit, each
 * score of the Gaussian and damped-sine searches) cut into steps. Same arithmetic in the same order, so every result
 * is bit for bit the one-step function's (unit test `sliced.test.ts`). The searches only need a candidate's RMSE, so
 * they score without writing a residual array (the one-step function allocates one per candidate).
 */

import { type FitForm, fmtNum, type ScientificFitResult } from '../curveFit';
import { evaluatePoly, polyCoeffs, polyEquation } from '../stats';
import type { CurveFitModel, RegressionResult, StatsResult } from '../types';
import { counted, prefixCopy, quantilesSl, reportProgress, scaledProgress, sliceStep, type Sl } from './sliced';

/** The finite samples inside [xMin, xMax], in steps: buffers of length n and the count kept. */
function* collectSl(x: ArrayLike<number>, y: ArrayLike<number>, xMin?: number, xMax?: number): Sl<{ xs: Float64Array; ys: Float64Array; count: number }> {
  const n = Math.min(x.length, y.length);
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const st = sliceStep();
  let count = 0;
  for (let s = 0; s < n; s += st) {
    const e = Math.min(n, s + st);
    for (let i = s; i < e; i++) {
      const xv = x[i];
      const yv = y[i];
      if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
      if (xMin !== undefined && xv < xMin) continue;
      if (xMax !== undefined && xv > xMax) continue;
      xs[count] = xv;
      ys[count] = yv;
      count++;
    }
    if (e < n) yield;
  }
  return { xs, ys, count };
}

/**
 * O3: the passes over the kept samples after the window's copy, as `counted` weighs them (steps against the steps of
 * these passes): statistics (three sums, then five quantiles' selections), and each fit model (its regression, search
 * and score passes; the exponential's 10 candidates and the Gaussian's and damped sine's 108 and 126 trial fits).
 */
export const STATS_PASSES = 9;
const FIT_PASSES: Record<CurveFitModel, number> = { poly: 7, power: 4, exp: 33, gaussian: 113, 'damped-sine': 258 };

/** `computeStats` (stats.ts) as a resumable computation. */
export function* statsSl(x: Float64Array, y: Float64Array, xMin?: number, xMax?: number): Sl<StatsResult | null> {
  // O3: the window's copy as one pass of the whole record, then the passes over what it kept.
  const n = Math.min(x.length, y.length);
  const a = 1 / (1 + STATS_PASSES);
  const c = yield* counted(collectSl(x, y, xMin, xMax), 0, a, 1, n);
  return yield* counted(statsOfSl(c), a, 1, STATS_PASSES, c.count);
}

function* statsOfSl(c: { xs: Float64Array; ys: Float64Array; count: number }): Sl<StatsResult | null> {
  const count = c.count;
  if (count === 0) return null;
  const xs = c.xs.subarray(0, count);
  const ys = c.ys.subarray(0, count);
  const st = sliceStep();

  let min = Infinity;
  let max = -Infinity;
  let minX = xs[0];
  let maxX = xs[0];
  let sum = 0;
  let sumSq = 0;
  for (let s = 0; s < count; s += st) {
    yield;
    const e = Math.min(count, s + st);
    for (let i = s; i < e; i++) {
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
  }
  const mean = sum / count;
  const rms = Math.sqrt(sumSq / count);

  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  for (let s = 0; s < count; s += st) {
    yield;
    const e = Math.min(count, s + st);
    for (let i = s; i < e; i++) {
      const d = ys[i] - mean;
      const d2 = d * d;
      m2 += d2;
      m3 += d2 * d;
      m4 += d2 * d2;
    }
  }
  const variance = count > 1 ? m2 / (count - 1) : 0;
  const popVar = m2 / count;
  const std = Math.sqrt(variance);
  const acRms = Math.sqrt(popVar);
  const peakAbs = Math.max(Math.abs(min), Math.abs(max));
  const crestFactorDb = rms > 1e-18 ? 20 * Math.log10(peakAbs / rms) : 0;
  const popStd = Math.sqrt(popVar);
  const skewness = popStd > 1e-18 ? m3 / count / (popStd * popStd * popStd) : 0;
  const kurtosis = popStd > 1e-18 ? m4 / count / (popVar * popVar) - 3 : 0;

  let integral = 0;
  let energy = 0;
  for (let s = 1; s < count; s += st) {
    yield;
    const e = Math.min(count, s + st);
    for (let i = s; i < e; i++) {
      const dx = xs[i] - xs[i - 1];
      integral += 0.5 * (ys[i] + ys[i - 1]) * dx;
      energy += 0.5 * (ys[i] * ys[i] + ys[i - 1] * ys[i - 1]) * dx;
    }
  }
  const span = count > 1 ? xs[count - 1] - xs[0] : 0;
  const avgPower = span > 0 ? energy / span : sumSq / count;

  const [median, q1, q3, p5, p95] = yield* quantilesSl(ys, [0.5, 0.25, 0.75, 0.05, 0.95]);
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

/** `computePolynomialRegression` (stats.ts, without a window) as a resumable computation. */
export function* polyRegressionSl(x: Float64Array, y: Float64Array, degree: 1 | 2 | 3): Sl<RegressionResult | null> {
  const c = yield* collectSl(x, y);
  const m = c.count;
  const xs = c.xs;
  const ys = c.ys;
  const p = degree + 1;
  if (m < p + 1) return null;
  const st = sliceStep();
  let mx = 0;
  let my = 0;
  for (let s = 0; s < m; s += st) {
    yield;
    const e = Math.min(m, s + st);
    for (let i = s; i < e; i++) {
      mx += xs[i];
      my += ys[i];
    }
  }
  mx /= m;
  my /= m;
  let sx = 0;
  for (let s = 0; s < m; s += st) {
    yield;
    const e = Math.min(m, s + st);
    for (let i = s; i < e; i++) sx += (xs[i] - mx) * (xs[i] - mx);
  }
  sx = Math.sqrt(sx / m);
  if (!(sx > 1e-18)) return null;

  const sums = new Array<number>(2 * degree + 1).fill(0);
  const rhs = new Array<number>(p).fill(0);
  for (let s = 0; s < m; s += st) {
    yield;
    const e = Math.min(m, s + st);
    for (let i = s; i < e; i++) {
      const u = (xs[i] - mx) / sx;
      let uk = 1;
      for (let k = 0; k <= 2 * degree; k++) {
        sums[k] += uk;
        if (k < p) rhs[k] += uk * ys[i];
        uk *= u;
      }
    }
  }
  const coeffs = polyCoeffs(degree, sums, rhs, mx, sx);
  if (!coeffs) return null;

  let ssRes = 0;
  let ssTot = 0;
  for (let s = 0; s < m; s += st) {
    yield;
    const e = Math.min(m, s + st);
    for (let i = s; i < e; i++) {
      const err = ys[i] - evaluatePoly(coeffs, xs[i]);
      ssRes += err * err;
      const d = ys[i] - my;
      ssTot += d * d;
    }
  }
  const r2 = ssTot > 1e-18 ? Math.max(0, 1 - ssRes / ssTot) : 1;
  return { degree, coeffs, r2, rmse: Math.sqrt(ssRes / m), equation: polyEquation(coeffs, degree) };
}

/** The mean of `ys` (`scoreFit`'s first pass). */
function* meanSl(ys: Float64Array): Sl<number> {
  const n = ys.length;
  const st = sliceStep();
  let mean = 0;
  for (let s = 0; s < n; s += st) {
    yield;
    const e = Math.min(n, s + st);
    for (let i = s; i < e; i++) mean += ys[i];
  }
  return mean / Math.max(1, n);
}

/** `scoreFit` (curveFit.ts) as a resumable computation, with its residuals. */
function* scoreSl(xs: Float64Array, ys: Float64Array, fn: (x: number) => number): Sl<{ r2: number; rmse: number; residualsY: Float64Array }> {
  const n = xs.length;
  const residualsY = new Float64Array(n);
  const mean = yield* meanSl(ys);
  const st = sliceStep();
  let ssRes = 0;
  let ssTot = 0;
  for (let s = 0; s < n; s += st) {
    yield;
    const e = Math.min(n, s + st);
    for (let i = s; i < e; i++) {
      const r = ys[i] - fn(xs[i]);
      residualsY[i] = r;
      ssRes += r * r;
      const d = ys[i] - mean;
      ssTot += d * d;
    }
  }
  return { r2: ssTot > 0 ? 1 - ssRes / ssTot : 1, rmse: Math.sqrt(ssRes / Math.max(1, n)), residualsY };
}

/** `scoreFit(...).rmse`: the same sum of squared residuals, without keeping them. */
function* rmseSl(xs: Float64Array, ys: Float64Array, fn: (x: number) => number): Sl<number> {
  const n = xs.length;
  const st = sliceStep();
  let ssRes = 0;
  for (let s = 0; s < n; s += st) {
    yield;
    const e = Math.min(n, s + st);
    for (let i = s; i < e; i++) {
      const r = ys[i] - fn(xs[i]);
      ssRes += r * r;
    }
  }
  return Math.sqrt(ssRes / Math.max(1, n));
}

/** `linearFit` (curveFit.ts) over the first `n` entries. */
function* linearFitSl(xs: Float64Array, ys: Float64Array, n: number): Sl<{ slope: number; intercept: number } | null> {
  if (n < 2) return null;
  const st = sliceStep();
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (let s = 0; s < n; s += st) {
    yield;
    const e = Math.min(n, s + st);
    for (let i = s; i < e; i++) {
      sx += xs[i];
      sy += ys[i];
      sxx += xs[i] * xs[i];
      sxy += xs[i] * ys[i];
    }
  }
  const denom = n * sxx - sx * sx;
  if (Math.abs(denom) < 1e-30) return null;
  const slope = (n * sxy - sx * sy) / denom;
  return { slope, intercept: (sy - slope * sx) / n };
}

/** `computeScientificFit` (curveFit.ts) as a resumable computation. */
export function* scientificFitSl(
  x: Float64Array,
  y: Float64Array,
  model: CurveFitModel,
  degree: 1 | 2 | 3 = 1,
  xMin?: number,
  xMax?: number
): Sl<ScientificFitResult | null> {
  // O3: the window's copy as one pass of the whole record, then the model's passes over what it kept.
  const passes = FIT_PASSES[model] ?? FIT_PASSES.poly;
  const a = 1 / (1 + passes);
  const c = yield* counted(collectSl(x, y, xMin, xMax), 0, a, 1, Math.min(x.length, y.length));
  const n = c.count;
  const xs = n === c.xs.length ? c.xs : yield* prefixCopy(c.xs, n);
  const ys = n === c.ys.length ? c.ys : yield* prefixCopy(c.ys, n);
  if (n < 4) return null;
  // The exponential skips the trial fits of candidates that keep too few samples, so it reports its own position.
  const g = fitOfSl(xs, ys, n, model, degree);
  return yield* (model === 'exp' ? scaledProgress(g, a, 1) : counted(g, a, 1, passes, n));
}

function* fitOfSl(xs: Float64Array, ys: Float64Array, n: number, model: CurveFitModel, degree: 1 | 2 | 3): Sl<ScientificFitResult | null> {
  const st = sliceStep();
  const fit = (
    name: CurveFitModel,
    equation: string,
    evaluate: (x: number) => number,
    s: { r2: number; rmse: number; residualsY: Float64Array },
    form: FitForm
  ): ScientificFitResult => ({
    model: name,
    equation,
    form,
    r2: s.r2,
    rmse: s.rmse,
    evaluate,
    residualsX: xs,
    residualsY: s.residualsY,
  });

  if (model === 'poly') {
    const reg = yield* polyRegressionSl(xs, ys, degree);
    if (!reg) return null;
    const evaluate = (xv: number) => evaluatePoly(reg.coeffs, xv);
    const { residualsY } = yield* scoreSl(xs, ys, evaluate);
    return { model: 'poly', equation: reg.equation, form: { kind: 'poly', coeffs: reg.coeffs.slice() }, r2: reg.r2, rmse: reg.rmse, evaluate, residualsX: xs, residualsY };
  }

  if (model === 'power') {
    const lx = new Float64Array(n);
    const ly = new Float64Array(n);
    let k = 0;
    for (let s = 0; s < n; s += st) {
      yield;
      const e = Math.min(n, s + st);
      for (let i = s; i < e; i++) {
        if (xs[i] > 0 && ys[i] > 0) {
          lx[k] = Math.log(xs[i]);
          ly[k] = Math.log(ys[i]);
          k++;
        }
      }
    }
    const lin = yield* linearFitSl(lx, ly, k);
    if (!lin) return null;
    const a = Math.exp(lin.intercept);
    const b = lin.slope;
    const evaluate = (xv: number) => (xv > 0 ? a * Math.pow(xv, b) : 0);
    return fit('power', `y = ${fmtNum(a)} · x^(${fmtNum(b)})`, evaluate, yield* scoreSl(xs, ys, evaluate), { kind: 'power', a, b });
  }

  if (model === 'exp') {
    const x0 = xs[0];
    let yMin = Infinity;
    let yMax = -Infinity;
    const P = FIT_PASSES.exp;
    for (let s = 0; s < n; s += st) {
      yield;
      const e = Math.min(n, s + st);
      for (let i = s; i < e; i++) {
        if (ys[i] < yMin) yMin = ys[i];
        if (ys[i] > yMax) yMax = ys[i];
      }
      reportProgress(e / n / P);
    }
    const span = Math.max(yMax - yMin, 1e-12);
    const tailAvg = (ys[n - 1] + ys[Math.max(0, n - 2)] + ys[Math.max(0, n - 3)]) / 3;
    const candidates = [yMin - span * 0.02, yMin - span * 0.1, tailAvg, 0, yMax + span * 0.02];
    const tx = new Float64Array(n);
    const ly = new Float64Array(n);
    let best: { a: number; b: number; c: number; rmse: number } | null = null;
    let trial = 0;
    for (const cc of candidates) {
      for (const sign of [1, -1]) {
        // O3: each candidate is three passes of the 33 (its transform, line and RMSE), skipped or not.
        const at = 1 + 3 * trial++;
        let k = 0;
        for (let s = 0; s < n; s += st) {
          reportProgress((at + s / n) / P);
          yield;
          const e = Math.min(n, s + st);
          for (let i = s; i < e; i++) {
            const shifted = sign * (ys[i] - cc);
            if (shifted > span * 1e-4) {
              tx[k] = xs[i] - x0;
              ly[k] = Math.log(shifted);
              k++;
            }
          }
        }
        if (k < Math.max(3, n * 0.4)) continue;
        reportProgress((at + 1) / P);
        const lin = yield* linearFitSl(tx, ly, k);
        if (!lin) continue;
        const a = sign * Math.exp(lin.intercept);
        const b = lin.slope;
        reportProgress((at + 2) / P);
        const rmse = yield* rmseSl(xs, ys, (xv) => a * Math.exp(b * (xv - x0)) + cc);
        reportProgress((at + 3) / P);
        if (!best || rmse < best.rmse) best = { a, b, c: cc, rmse };
      }
    }
    if (!best) return null;
    const { a, b, c: cb } = best;
    const evaluate = (xv: number) => a * Math.exp(b * (xv - x0)) + cb;
    return fit('exp', `y = ${fmtNum(a)}·exp(${fmtNum(b)}·Δx) ${cb >= 0 ? '+' : '−'} ${fmtNum(Math.abs(cb))}`, evaluate, yield* scoreSl(xs, ys, evaluate), { kind: 'exp', a, b, c: cb, x0 });
  }

  if (model === 'gaussian') {
    let yMin = Infinity;
    let yMax = -Infinity;
    let maxIdx = 0;
    for (let s = 0; s < n; s += st) {
      yield;
      const e = Math.min(n, s + st);
      for (let i = s; i < e; i++) {
        if (ys[i] < yMin) yMin = ys[i];
        if (ys[i] > yMax) {
          yMax = ys[i];
          maxIdx = i;
        }
      }
    }
    const cg = yMin;
    const a = yMax - cg;
    const mu = xs[maxIdx];
    const halfLevel = cg + 0.5 * a;
    let leftX = xs[0];
    let rightX = xs[n - 1];
    let work = 0;
    for (let i = maxIdx; i >= 0; i--) {
      if (ys[i] <= halfLevel) {
        leftX = xs[i];
        break;
      }
      if (++work >= st) {
        work = 0;
        yield;
      }
    }
    for (let i = maxIdx; i < n; i++) {
      if (ys[i] <= halfLevel) {
        rightX = xs[i];
        break;
      }
      if (++work >= st) {
        work = 0;
        yield;
      }
    }
    const fwhm = Math.max((xs[n - 1] - xs[0]) * 0.02, rightX - leftX);
    let bestMu = mu;
    // BL509: no width of 0, as curveFit.ts.
    let bestSig = fwhm / 2.35482 || 1e-18;
    const gauss = (m0: number, s0: number) => (xv: number) => a * Math.exp(-0.5 * ((xv - m0) / s0) ** 2) + cg;
    let bestRmse = yield* rmseSl(xs, ys, gauss(bestMu, bestSig));
    for (let iter = 0; iter < 12; iter++) {
      const stepSize = bestSig * 0.25 * Math.pow(0.7, iter);
      for (const dm of [-stepSize, 0, stepSize]) {
        for (const ds of [-stepSize, 0, stepSize]) {
          const ns = Math.max(1e-18, bestSig + ds);
          const nm = bestMu + dm;
          const r = yield* rmseSl(xs, ys, gauss(nm, ns));
          if (r < bestRmse) {
            bestRmse = r;
            bestMu = nm;
            bestSig = ns;
          }
        }
      }
    }
    const evaluate = gauss(bestMu, bestSig);
    return fit('gaussian', `y = ${fmtNum(a)}·exp(-(x−${fmtNum(bestMu)})²/(2·${fmtNum(bestSig)}²)) + ${fmtNum(cg)}`, evaluate, yield* scoreSl(xs, ys, evaluate), { kind: 'gaussian', a, mu: bestMu, sigma: bestSig, c: cg });
  }

  // Damped sine
  const x0 = xs[0];
  const tailStart = Math.floor(n * 0.85);
  let cd = 0;
  for (let s = tailStart; s < n; s += st) {
    yield;
    const e = Math.min(n, s + st);
    for (let i = s; i < e; i++) cd += ys[i];
  }
  cd /= Math.max(1, n - tailStart);
  const crossings: number[] = [];
  for (let s = 1; s < n; s += st) {
    yield;
    const e = Math.min(n, s + st);
    for (let i = s; i < e; i++) {
      const a0 = ys[i - 1] - cd;
      const a1 = ys[i] - cd;
      if ((a0 <= 0 && a1 > 0) || (a0 >= 0 && a1 < 0)) {
        const f = Math.abs(a1 - a0) > 1e-18 ? -a0 / (a1 - a0) : 0.5;
        crossings.push(xs[i - 1] + f * (xs[i] - xs[i - 1]));
      }
    }
  }
  const spanX = Math.max(xs[n - 1] - x0, 1e-18);
  let bestW =
    crossings.length >= 2
      ? (Math.PI * (crossings.length - 1)) / Math.max(1e-18, crossings[crossings.length - 1] - crossings[0])
      : (2 * Math.PI) / spanX;
  let bestD = 1.5 / spanX;

  function* solveLinearSinCos(omega: number, damp: number): Sl<{ p: number; q: number }> {
    let scc = 0;
    let sss = 0;
    let scs = 0;
    let scy = 0;
    let ssy = 0;
    for (let s = 0; s < n; s += st) {
      yield;
      const e = Math.min(n, s + st);
      for (let i = s; i < e; i++) {
        const t = xs[i] - x0;
        const env = Math.exp(-damp * t);
        const cc = env * Math.cos(omega * t);
        const ss = env * Math.sin(omega * t);
        const dy = ys[i] - cd;
        scc += cc * cc;
        sss += ss * ss;
        scs += cc * ss;
        scy += cc * dy;
        ssy += ss * dy;
      }
    }
    const det = scc * sss - scs * scs;
    if (Math.abs(det) < 1e-30) return { p: 0, q: 0 };
    return { p: (sss * scy - scs * ssy) / det, q: (scc * ssy - scs * scy) / det };
  }
  const evalDamped = (omega: number, damp: number, p: number, q: number) => (xv: number) => {
    const t = xv - x0;
    return Math.exp(-damp * t) * (p * Math.cos(omega * t) + q * Math.sin(omega * t)) + cd;
  };

  let bestPQ = yield* solveLinearSinCos(bestW, bestD);
  let bestRmse = yield* rmseSl(xs, ys, evalDamped(bestW, bestD, bestPQ.p, bestPQ.q));
  for (let iter = 0; iter < 14; iter++) {
    const dw = bestW * 0.25 * Math.pow(0.72, iter);
    const dd = Math.max(0.2 / spanX, Math.abs(bestD)) * 0.4 * Math.pow(0.72, iter);
    for (const sw of [-dw, 0, dw]) {
      for (const sd of [-dd, 0, dd]) {
        const nw = Math.max(1e-9, bestW + sw);
        const nd = Math.max(0, bestD + sd);
        const pq = yield* solveLinearSinCos(nw, nd);
        const r = yield* rmseSl(xs, ys, evalDamped(nw, nd, pq.p, pq.q));
        if (r < bestRmse) {
          bestRmse = r;
          bestW = nw;
          bestD = nd;
          bestPQ = pq;
        }
      }
    }
  }
  const amp = Math.hypot(bestPQ.p, bestPQ.q);
  const phi = Math.atan2(bestPQ.p, bestPQ.q);
  const evaluate = evalDamped(bestW, bestD, bestPQ.p, bestPQ.q);
  return fit(
    'damped-sine',
    `y = ${fmtNum(amp)}·e^(-${fmtNum(bestD)}Δx)·sin(${fmtNum(bestW)}Δx ${phi >= 0 ? '+' : '−'} ${fmtNum(Math.abs(phi))}) + ${fmtNum(cd)}`,
    evaluate,
    yield* scoreSl(xs, ys, evaluate),
    { kind: 'damped-sine', x0, damp: bestD, omega: bestW, p: bestPQ.p, q: bestPQ.q, c: cd }
  );
}
