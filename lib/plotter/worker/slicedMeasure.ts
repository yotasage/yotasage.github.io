/**
 * Waveform measurements, propagation delay and the eye diagram with its mask as resumable computations (P3b4): the
 * loops of `measurements.ts` and `evaluateEyeMask` (eyePersistence.ts) cut into steps of `sliceStep()` elements, the
 * edge search carrying its crossing lists from chunk to chunk. Same arithmetic in the same order, so every result is
 * bit for bit the one-step function's (unit test `sliced.test.ts`).
 */

import { buildEyeMaskPolygon, pointInPolygon, type EyeMaskResult } from '../eyePersistence';
import { eyeMaskInOpening, eyeOpeningSl, type EyeOpeningResult } from '../eyeOpening';
import type { FoldedEyeSegment, Samples, Times } from '../measurements';
import type { EyeConfig, EyeMetrics, WaveformMeasurements } from '../types';
import { medianUpperSl, orderStatisticsSl, progressed, reportProgress, scaledProgress, sliceStep, type Sl } from './sliced';

const tAt = (x: Times, i: number): number => (x instanceof Float64Array ? x[i] : x.t0 + i * x.dt + x.off);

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

/** `findCrossingsAt` (measurements.ts) in chunks: the crossing lists grow from chunk to chunk. */
function* crossingsAtSl(x: Float64Array, y: Float64Array, n: number, levels: number[]): Sl<{ rising: number[][]; falling: number[][] }> {
  const m = levels.length;
  const rising = levels.map(() => [] as number[]);
  const falling = levels.map(() => [] as number[]);
  const first = levels[0];
  const last = levels[m - 1];
  const st = sliceStep();
  for (let s = 1; s < n; s += st) {
    const e = Math.min(n, s + st);
    for (let i = s; i < e; i++) {
      const y0 = y[i - 1];
      const y1 = y[i];
      if (y1 > y0) {
        if (y1 < first || y0 >= last) continue;
        if (!Number.isFinite(y0) || !Number.isFinite(y1)) continue;
        for (let k = 0; k < m; k++) {
          const level = levels[k];
          if (y0 < level && y1 >= level) rising[k].push(x[i - 1] + ((level - y0) / (y1 - y0)) * (x[i] - x[i - 1]));
        }
      } else if (y1 < y0) {
        if (y0 <= first || y1 > last) continue;
        if (!Number.isFinite(y0) || !Number.isFinite(y1)) continue;
        for (let k = 0; k < m; k++) {
          const level = levels[k];
          if (y0 > level && y1 <= level) falling[k].push(x[i - 1] + ((level - y0) / (y1 - y0)) * (x[i] - x[i - 1]));
        }
      }
    }
    if (e < n) {
      reportProgress(e / n);
      yield;
    }
  }
  return { rising, falling };
}

function* isAscendingSl(a: number[]): Sl<boolean> {
  const st = sliceStep();
  for (let i = 1; i < a.length; i++) {
    if (!(a[i] >= a[i - 1])) return false;
    if (i % st === 0) yield;
  }
  return true;
}

/** `pairDelta` of `computeWaveformMeasurements`: the median time from each start to the first end after it. */
function* pairDeltaSl(starts: number[], ends: number[]): Sl<number | null> {
  const deltas: number[] = [];
  const st = sliceStep();
  let work = 0;
  if ((yield* isAscendingSl(starts)) && (yield* isAscendingSl(ends))) {
    let je = 0;
    let js = 0;
    for (const t0 of starts) {
      while (je < ends.length && !(ends[je] > t0)) je++;
      if (++work >= st) {
        work = 0;
        yield;
      }
      if (je >= ends.length) continue;
      const t1 = ends[je];
      while (js < starts.length && !(starts[js] > t0)) js++;
      if (js >= starts.length || t1 < starts[js]) deltas.push(t1 - t0);
    }
  } else {
    // An unsorted X axis: the first later end and start by a search per start (quadratic, as the one-step function).
    for (const t0 of starts) {
      let t1: number | undefined;
      for (let q = 0; q < ends.length; q++) {
        if (++work >= st) {
          work = 0;
          yield;
        }
        if (ends[q] > t0) {
          t1 = ends[q];
          break;
        }
      }
      if (t1 === undefined) continue;
      let nextStart: number | undefined;
      for (let q = 0; q < starts.length; q++) {
        if (++work >= st) {
          work = 0;
          yield;
        }
        if (starts[q] > t0) {
          nextStart = starts[q];
          break;
        }
      }
      if (nextStart === undefined || t1 < nextStart) deltas.push(t1 - t0);
    }
  }
  if (deltas.length === 0) return null;
  return yield* medianUpperSl(deltas);
}

const NO_EDGES = {
  riseTime1090: null,
  riseTime2080: null,
  fallTime9010: null,
  fallTime8020: null,
  period: null,
  frequency: null,
  dutyCyclePct: null,
  highPulseWidth: null,
  lowPulseWidth: null,
  risingSlewRate: null,
  fallingSlewRate: null,
  overshootPct: null,
  undershootPct: null,
  settlingTime: null,
};

/** O3: `measurementsSl`'s shares of its progress: the window copy, the levels, the crossings, the pairs, the tail mean. */
const M_COPY = 0.18;
const M_LEVELS = 0.45;
const M_CROSS = 0.78;
const M_PAIRS = 0.83;
const M_TAIL = 0.86;

/** `computeWaveformMeasurements` (measurements.ts) as a resumable computation. */
export function* measurementsSl(x: Times, y: Samples, xMin?: number, xMax?: number): Sl<WaveformMeasurements | null> {
  const n = Math.min(x.length, y.length);
  const st = sliceStep();
  const xsAll = new Float64Array(n);
  const ysAll = new Float64Array(n);
  let kept = 0;
  for (let s = 0; s < n; s += st) {
    const e = Math.min(n, s + st);
    for (let i = s; i < e; i++) {
      const xi = tAt(x, i);
      if (!Number.isFinite(xi) || !Number.isFinite(y[i])) continue;
      if (xMin !== undefined && xi < xMin) continue;
      if (xMax !== undefined && xi > xMax) continue;
      xsAll[kept] = xi;
      ysAll[kept] = y[i];
      kept++;
    }
    // O3: the share done by the parts' cost on 10M samples: the window copy, the levels, the crossings, the pairs and
    // the settling time's two passes.
    if (e < n) {
      reportProgress((M_COPY * e) / n);
      yield;
    }
  }
  if (kept < 4) return null;
  const fx = xsAll.subarray(0, kept);
  const fy = ysAll.subarray(0, kept);
  const { low, high, min, max } = yield* scaledProgress(estimateLevelsSl(fy), M_COPY, M_LEVELS);
  const amp = high - low;
  if (!(amp > 1e-15)) return { lowLevel: low, highLevel: high, amplitude: 0, ...NO_EDGES };

  const cr = yield* scaledProgress(crossingsAtSl(fx, fy, kept, [low + 0.1 * amp, low + 0.2 * amp, low + 0.5 * amp, low + 0.8 * amp, low + 0.9 * amp]), M_LEVELS, M_CROSS);
  const [rise10, rise20, rise50, rise80, rise90] = cr.rising;
  const [fall10, fall20, fall50, fall80, fall90] = cr.falling;

  const riseTime1090 = yield* pairDeltaSl(rise10, rise90);
  const riseTime2080 = yield* pairDeltaSl(rise20, rise80);
  const fallTime9010 = yield* pairDeltaSl(fall90, fall10);
  const fallTime8020 = yield* pairDeltaSl(fall80, fall20);

  let period: number | null = null;
  if (rise50.length >= 2) {
    const periods = new Float64Array(rise50.length - 1);
    for (let i = 1; i < rise50.length; i++) periods[i - 1] = rise50[i] - rise50[i - 1];
    yield;
    period = yield* medianUpperSl(periods);
  }
  const frequency = period && period > 0 ? 1 / period : null;
  const highPulseWidth = yield* pairDeltaSl(rise50, fall50);
  const lowPulseWidth = yield* pairDeltaSl(fall50, rise50);
  const dutyCyclePct = period && highPulseWidth && period > 0 ? (highPulseWidth / period) * 100 : null;
  const risingSlewRate = riseTime1090 && riseTime1090 > 0 ? (0.8 * amp) / riseTime1090 : null;
  const fallingSlewRate = fallTime9010 && fallTime9010 > 0 ? -(0.8 * amp) / fallTime9010 : null;
  const overshootPct = max > high ? ((max - high) / amp) * 100 : 0;
  const undershootPct = min < low ? ((low - min) / amp) * 100 : 0;

  let settlingTime: number | null = null;
  if (rise50.length >= 1) {
    const tEdge = rise50[0];
    const tailStart = Math.floor(kept * 0.85);
    let finalMean = 0;
    reportProgress(M_PAIRS);
    for (let s = tailStart; s < kept; s += st) {
      const e = Math.min(kept, s + st);
      for (let i = s; i < e; i++) finalMean += fy[i];
      reportProgress(M_PAIRS + ((M_TAIL - M_PAIRS) * (e - tailStart)) / (kept - tailStart));
      yield;
    }
    finalMean /= Math.max(1, kept - tailStart);
    const band = Math.max(0.02 * amp, 1e-12);
    let lastOutside = tEdge;
    for (let s = 0; s < kept; s += st) {
      const e = Math.min(kept, s + st);
      for (let i = s; i < e; i++) {
        if (fx[i] < tEdge) continue;
        if (Math.abs(fy[i] - finalMean) > band) lastOutside = fx[i];
      }
      if (e < kept) {
        reportProgress(M_TAIL + ((1 - M_TAIL) * e) / kept);
        yield;
      }
    }
    if (lastOutside > tEdge && lastOutside < fx[kept - 1]) settlingTime = lastOutside - tEdge;
  }

  return {
    lowLevel: low,
    highLevel: high,
    amplitude: amp,
    riseTime1090,
    riseTime2080,
    fallTime9010,
    fallTime8020,
    period,
    frequency,
    dutyCyclePct,
    highPulseWidth,
    lowPulseWidth,
    risingSlewRate,
    fallingSlewRate,
    overshootPct,
    undershootPct,
    settlingTime,
  };
}

/** The rising and falling crossings of one level (two `findCrossings` calls of measurements.ts) in one chunked pass. */
function* crossingsSl(x: Times, y: Samples, level: number): Sl<{ rise: number[]; fall: number[] }> {
  const rise: number[] = [];
  const fall: number[] = [];
  const n = Math.min(x.length, y.length);
  const st = sliceStep();
  for (let s = 1; s < n; s += st) {
    const e = Math.min(n, s + st);
    for (let i = s; i < e; i++) {
      const y0 = y[i - 1];
      const y1 = y[i];
      if (!Number.isFinite(y0) || !Number.isFinite(y1)) continue;
      // y1 !== y0 holds whenever either test passes.
      if (y0 < level && y1 >= level) rise.push(tAt(x, i - 1) + ((level - y0) / (y1 - y0)) * (tAt(x, i) - tAt(x, i - 1)));
      else if (y0 > level && y1 <= level) fall.push(tAt(x, i - 1) + ((level - y0) / (y1 - y0)) * (tAt(x, i) - tAt(x, i - 1)));
    }
    if (e < n) {
      reportProgress(e / n);
      yield;
    }
  }
  return { rise, fall };
}

function* matchNearestSl(aList: number[], bList: number[]): Sl<number | null> {
  if (aList.length === 0 || bList.length === 0) return null;
  const deltas = new Float64Array(aList.length);
  const st = sliceStep();
  let bi = 0;
  let work = 0;
  const bLen = bList.length;
  for (let ai = 0; ai < aList.length; ai++) {
    const ta = aList[ai];
    while (bi + 1 < bLen && Math.abs(bList[bi + 1] - ta) <= Math.abs(bList[bi] - ta)) bi++;
    deltas[ai] = bList[bi] - ta;
    if (++work >= st) {
      work = 0;
      yield;
    }
  }
  return yield* medianUpperSl(deltas);
}

/** `computePropagationDelay` (measurements.ts) as a resumable computation. */
export function* delaySl(xA: Times, yA: Samples, xB: Times, yB: Samples): Sl<{ tpdRise: number | null; tpdFall: number | null }> {
  // O3: the share done by each trace's samples (levels, then crossings), the matching last.
  const na = yA.length;
  const nb = yB.length;
  const all = Math.max(1, 2 * (na + nb));
  const at = (k: number) => (0.97 * k) / all;
  const levA = yield* scaledProgress(estimateLevelsSl(yA), 0, at(na));
  const levB = yield* scaledProgress(estimateLevelsSl(yB), at(na), at(na + nb));
  const a = yield* scaledProgress(crossingsSl(xA, yA, 0.5 * (levA.low + levA.high)), at(na + nb), at(2 * na + nb));
  const b = yield* scaledProgress(crossingsSl(xB, yB, 0.5 * (levB.low + levB.high)), at(2 * na + nb), 0.97);
  return { tpdRise: yield* matchNearestSl(a.rise, b.rise), tpdFall: yield* scaledProgress(matchNearestSl(a.fall, b.fall), 0.985, 1) };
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
