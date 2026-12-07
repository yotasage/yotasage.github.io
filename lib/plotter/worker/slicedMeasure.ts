/**
 * Waveform measurements and propagation delay as resumable computations (P3b4): the loops of `measurements.ts` cut
 * into steps of `sliceStep()` elements, the edge search carrying its crossing lists from chunk to chunk. Same
 * arithmetic in the same order, so every result is bit for bit the one-step function's (unit test `sliced.test.ts`).
 * The eye diagram, its mask and the levels are in slicedEye.ts (O4c).
 */

import type { Samples, Times } from '../measurements';
import type { WaveformMeasurements } from '../types';
import { medianUpperSl, reportProgress, scaledProgress, sliceStep, type Sl } from './sliced';
import { estimateLevelsSl, tAt } from './slicedEye';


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
