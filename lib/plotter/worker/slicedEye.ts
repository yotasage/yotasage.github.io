/**
 * The eye diagram with its mask and opening as resumable computations (P3b4; split from slicedMeasure.ts in O4c so the
 * page, which folds an eye for drawing through eyeFold.ts, does not load the measurements and the delay): the loops of
 * `computeEyeDiagram` (measurements.ts) and `evaluateEyeMask` (eyePersistence.ts) cut into steps of `sliceStep()`
 * elements, and the levels `estimateLevels` finds (shared with slicedMeasure.ts). Same arithmetic in the same order,
 * so every result is bit for bit the one-step function's (unit test `sliced.test.ts`).
 */

import { buildEyeMaskPolygon, pointInPolygon, type EyeMaskResult } from '../eyePersistence';
import { eyeMaskInOpening, eyeOpeningSl, type EyeOpeningResult } from '../eyeOpening';
import type { FoldedEyeSegment, Samples, Times } from '../measurements';
import type { EyeConfig, EyeMetrics } from '../types';
import { orderStatisticsSl, progressed, reportProgress, scaledProgress, sliceStep, type Sl } from './sliced';

/** A time of `x`: its float64 copy, or a uniform axis as `t0 + i·dt + off` (the arithmetic of the copy). */
export const tAt = (x: Times, i: number): number => (x instanceof Float64Array ? x[i] : x.t0 + i * x.dt + x.off);

/** `estimateLevels` (measurements.ts): bimodal histogram levels, else the 5th/95th percentiles. */
export function* estimateLevelsSl(y: Samples): Sl<{ low: number; high: number; min: number; max: number }> {
  const n = y.length;
  const st = sliceStep();
  let count = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let s = 0; s < n; s += st) {
    const e = Math.min(n, s + st);
    for (let i = s; i < e; i++) {
      const v = y[i];
      if (!Number.isFinite(v)) continue;
      count++;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    // O3: the share done by passes (min and max, the histogram, else the copy and the selection, as each costs).
    if (e < n) {
      reportProgress((0.35 * e) / n);
      yield;
    }
  }
  if (count < 4 || max === min) return { low: min, high: max, min, max };

  const bins = 40;
  const counts = new Array<number>(bins).fill(0);
  const span = max - min;
  for (let s = 0; s < n; s += st) {
    yield;
    const e = Math.min(n, s + st);
    for (let i = s; i < e; i++) {
      const v = y[i];
      if (!Number.isFinite(v)) continue;
      counts[Math.min(bins - 1, Math.max(0, Math.floor(((v - min) / span) * bins)))]++;
    }
    reportProgress(0.35 + (0.4 * e) / n);
  }
  let loBin = 0;
  let loCnt = -1;
  for (let i = 0; i < Math.floor(bins * 0.45); i++) {
    if (counts[i] > loCnt) {
      loCnt = counts[i];
      loBin = i;
    }
  }
  let hiBin = bins - 1;
  let hiCnt = -1;
  for (let i = Math.ceil(bins * 0.55); i < bins; i++) {
    if (counts[i] > hiCnt) {
      hiCnt = counts[i];
      hiBin = i;
    }
  }
  if (loCnt > count * 0.04 && hiCnt > count * 0.04) {
    return { low: min + ((loBin + 0.5) / bins) * span, high: min + ((hiBin + 0.5) / bins) * span, min, max };
  }
  const vals = new Float64Array(count);
  let j = 0;
  for (let s = 0; s < n; s += st) {
    yield;
    const e = Math.min(n, s + st);
    for (let i = s; i < e; i++) if (Number.isFinite(y[i])) vals[j++] = y[i];
    reportProgress(0.75 + (0.05 * e) / n);
  }
  const lowAt = Math.floor(vals.length * 0.05);
  const highAt = Math.floor(vals.length * 0.95);
  const v = yield* progressed(orderStatisticsSl(vals, [lowAt, highAt]), 0.8, 1, (4 * vals.length) / st);
  return { low: v.get(lowAt) as number, high: v.get(highAt) as number, min, max };
}

/**
 * The folded eye: every kept point's phase and value in two flat arrays, segment `s` being `[starts[s],
 * starts[s + 1])`. The same points in the same order as `computeEyeDiagram`'s segments, but off the JS heap: 10M
 * points as `number[]` lists made the collector pause for 20–30 ms in the middle of a job.
 */
export interface FoldedEye {
  px: Float64Array;
  py: Float64Array;
  starts: Int32Array;
  count: number;
}

/** The folded eye as `computeEyeDiagram`'s segments (tests). */
export function segmentsOf(f: FoldedEye): FoldedEyeSegment[] {
  const out: FoldedEyeSegment[] = [];
  for (let s = 0; s < f.count; s++) {
    const a = f.starts[s];
    const b = f.starts[s + 1];
    out.push({ x: Array.from(f.px.subarray(a, b)), y: Array.from(f.py.subarray(a, b)) });
  }
  return out;
}

/** Shares of `eyeDiagramSl`'s progress (O2e, `reportProgress`): the fold, the levels, the crossings; the rest is the metrics. */
const EYE_FOLD_SHARE = 0.55;
const EYE_LEVELS_SHARE = 0.75;
const EYE_CROSS_SHARE = 0.85;

/**
 * `computeEyeDiagram` (measurements.ts) as a resumable computation, with the folded eye in flat arrays. O2e: on the
 * trace's own times and samples (a uniform axis as `t0 + i·dt + off`, the same arithmetic as its float64 copy, so no
 * copy is made), reporting its share done.
 */
export function* eyeDiagramSl(x: Times, y: Samples, cfg: EyeConfig): Sl<{ folded: FoldedEye; metrics: EyeMetrics | null }> {
  const n = Math.min(x.length, y.length);
  const ui = cfg.uiPeriod;
  const span = Math.max(1, cfg.uiSpan) * ui;
  if (n < 16 || !(ui > 0)) return { folded: { px: new Float64Array(0), py: new Float64Array(0), starts: new Int32Array(1), count: 0 }, metrics: null };
  const st = sliceStep();
  let work = 0;

  // A segment ends where the phase wraps; one of fewer than two points is dropped (its points are overwritten).
  const px = new Float64Array(n);
  const py = new Float64Array(n);
  let startList = new Int32Array(64);
  let count = 0;
  let w = 0;
  let segStart = 0;
  let prevPhase = -1;
  const xa = x instanceof Float64Array ? x : null;
  const t0 = xa ? 0 : (x as Exclude<Times, Float64Array>).t0;
  const dt = xa ? 0 : (x as Exclude<Times, Float64Array>).dt;
  const off = xa ? 0 : (x as Exclude<Times, Float64Array>).off;
  const tStart = tAt(x, 0) + cfg.triggerOffset;
  const close = () => {
    if (w - segStart >= 2) {
      if (count + 2 > startList.length) {
        const grown = new Int32Array(startList.length * 2);
        grown.set(startList);
        startList = grown;
      }
      startList[count++] = segStart;
      segStart = w;
    } else w = segStart;
  };
  for (let s = 0; s < n; s += st) {
    const e = Math.min(n, s + st);
    for (let i = s; i < e; i++) {
      const xv = xa ? xa[i] : t0 + i * dt + off;
      const yv = y[i];
      if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
      const rel = xv - tStart;
      if (rel < 0) continue;
      const phase = rel % span;
      if (prevPhase >= 0 && phase < prevPhase) close();
      px[w] = phase;
      py[w] = yv;
      w++;
      prevPhase = phase;
    }
    if (e < n) {
      reportProgress((EYE_FOLD_SHARE * e) / n);
      yield;
    }
  }
  close();
  startList[count] = w;
  const starts = startList.subarray(0, count + 1);
  const folded: FoldedEye = { px, py, starts, count };
  if (count < 2) return { folded, metrics: null };

  reportProgress(EYE_FOLD_SHARE);
  const levels = yield* scaledProgress(estimateLevelsSl(y), EYE_FOLD_SHARE, EYE_LEVELS_SHARE);
  const threshold = cfg.threshold ?? 0.5 * (levels.low + levels.high);
  reportProgress(EYE_LEVELS_SHARE);

  const crossingMods: number[] = [];
  for (let sg = 0; sg < count; sg++) {
    const b = starts[sg + 1];
    for (let i = starts[sg] + 1; i < b; i++) {
      const y0 = py[i - 1];
      const y1 = py[i];
      if ((y0 < threshold && y1 >= threshold) || (y0 > threshold && y1 <= threshold)) {
        const tc = px[i - 1] + ((threshold - y0) / (y1 - y0)) * (px[i] - px[i - 1]);
        crossingMods.push(((tc % ui) + ui) % ui);
      }
      if (++work >= st) {
        work = 0;
        yield;
      }
    }
  }

  reportProgress(EYE_CROSS_SHARE);
  let crossingPhase = 0;
  let jitterPP = 0;
  if (crossingMods.length >= 2) {
    let sinSum = 0;
    let cosSum = 0;
    for (let q = 0; q < crossingMods.length; q++) {
      const ang = (2 * Math.PI * crossingMods[q]) / ui;
      sinSum += Math.sin(ang);
      cosSum += Math.cos(ang);
      if (++work >= st) {
        work = 0;
        yield;
      }
    }
    const meanAng = Math.atan2(sinSum, cosSum);
    crossingPhase = ((((meanAng / (2 * Math.PI)) * ui) % ui) + ui) % ui;
    let minDelta = Infinity;
    let maxDelta = -Infinity;
    for (let q = 0; q < crossingMods.length; q++) {
      let d = crossingMods[q] - crossingPhase;
      if (d > 0.5 * ui) d -= ui;
      if (d < -0.5 * ui) d += ui;
      if (d < minDelta) minDelta = d;
      if (d > maxDelta) maxDelta = d;
      if (++work >= st) {
        work = 0;
        yield;
      }
    }
    jitterPP = Math.max(0, maxDelta - minDelta);
  }

  // The eye's top and bottom near its centre, in flat buffers too (their sums and spreads in point order).
  const eyeCenterPhase = (crossingPhase + 0.5 * ui) % ui;
  const halfWin = 0.05 * ui;
  const highs = new Float64Array(w);
  const lows = new Float64Array(w);
  let nh = 0;
  let nl = 0;
  for (let s = 0; s < w; s += st) {
    const e = Math.min(w, s + st);
    for (let i = s; i < e; i++) {
      const m = px[i] % ui;
      let dist = Math.abs(m - eyeCenterPhase);
      if (dist > 0.5 * ui) dist = ui - dist;
      if (dist <= halfWin) {
        const v = py[i];
        if (v >= threshold) highs[nh++] = v;
        else lows[nl++] = v;
      }
    }
    yield;
  }
  if (nh === 0 || nl === 0) return { folded, metrics: null };

  let highSum = 0;
  let highMin = Infinity;
  let lowSum = 0;
  let lowMax = -Infinity;
  for (let s = 0; s < nh; s += st) {
    const e = Math.min(nh, s + st);
    for (let i = s; i < e; i++) {
      const v = highs[i];
      highSum += v;
      if (v < highMin) highMin = v;
    }
    yield;
  }
  for (let s = 0; s < nl; s += st) {
    const e = Math.min(nl, s + st);
    for (let i = s; i < e; i++) {
      const v = lows[i];
      lowSum += v;
      if (v > lowMax) lowMax = v;
    }
    yield;
  }
  const highMean = highSum / nh;
  const lowMean = lowSum / nl;
  let highVarSum = 0;
  let lowVarSum = 0;
  for (let s = 0; s < nh; s += st) {
    const e = Math.min(nh, s + st);
    for (let i = s; i < e; i++) {
      const d = highs[i] - highMean;
      highVarSum += d * d;
    }
    yield;
  }
  for (let s = 0; s < nl; s += st) {
    const e = Math.min(nl, s + st);
    for (let i = s; i < e; i++) {
      const d = lows[i] - lowMean;
      lowVarSum += d * d;
    }
    yield;
  }
  const noiseStd = Math.sqrt(highVarSum / nh) + Math.sqrt(lowVarSum / nl);
  const eyeHeight = Math.max(0, highMin - lowMax);
  const nominalAmp = Math.max(1e-12, highMean - lowMean);
  const eyeOpeningPct = Math.min(100, Math.max(0, (eyeHeight / nominalAmp) * 100));
  const eyeWidth = Math.max(0, ui - jitterPP);
  const crossingPct = ((threshold - lowMean) / nominalAmp) * 100;
  const snrDb = noiseStd > 1e-15 ? 20 * Math.log10(nominalAmp / noiseStd) : 60;
  return {
    folded,
    metrics: { eyeHeight, eyeWidth, eyeOpeningPct, jitterPP, crossingPct, highMean, lowMean, snrDb, uiCount: count, eyeCenterPhase },
  };
}

/** The measured opening of the folded eye (eyeOpening.ts; O2a). */
export function eyeOpeningOf(f: FoldedEye, eye: EyeConfig, metrics: EyeMetrics | null): Sl<EyeOpeningResult> {
  return eyeOpeningSl(f.px, f.py, f.starts[f.count], f.count, eye, metrics);
}

/**
 * `evaluateEyeMask` (eyePersistence.ts) over the folded eye, as a resumable computation. With `mask.place:
 * 'opening'` the mask goes in the measured opening (`opening`, else measured here).
 */
export function* eyeMaskSl(f: FoldedEye, eye: EyeConfig, metrics: EyeMetrics | null, opening?: EyeOpeningResult): Sl<EyeMaskResult | null> {
  if (!eye.mask?.enabled) return null;
  let polygon: Array<[number, number]>;
  let placed: Pick<EyeMaskResult, 'opening' | 'reason'> | null = null;
  if (eye.mask.place === 'opening') {
    const o = opening ?? (yield* scaledProgress(eyeOpeningOf(f, eye, metrics), 0, 0));
    if (!o.opening) return { polygon: [], violationCount: 0, totalSamples: f.starts[f.count], passed: false, opening: null, reason: o.reason };
    polygon = eyeMaskInOpening(eye, o.opening);
    placed = { opening: o.opening, reason: null };
  } else {
    if (!metrics) return null;
    polygon = buildEyeMaskPolygon(eye, metrics);
  }
  let violations = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [vx, vy] of polygon) {
    if (vx < minX) minX = vx;
    if (vx > maxX) maxX = vx;
    if (vy < minY) minY = vy;
    if (vy > maxY) maxY = vy;
  }
  const { px, py } = f;
  const total = f.starts[f.count];
  const st = sliceStep();
  for (let s = 0; s < total; s += st) {
    const e = Math.min(total, s + st);
    for (let i = s; i < e; i++) {
      const x = px[i];
      const y = py[i];
      if (x < minX || x > maxX || y < minY || y > maxY) continue;
      if (pointInPolygon(x, y, polygon)) violations++;
    }
    if (e < total) {
      reportProgress(e / total);
      yield;
    }
  }
  const result: EyeMaskResult = { polygon, violationCount: violations, totalSamples: total, passed: violations === 0 };
  return placed ? { ...result, ...placed } : result;
}
