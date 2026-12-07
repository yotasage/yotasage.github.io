/**
 * Oscilloscope measurements, cursor interpolation, propagation delay,
 * and Eye Diagram folding + opening/jitter metrics.
 */

import { orderStatistics, selectKth } from './select';
import { EyeConfig, EyeMetrics, WaveformMeasurements } from './types';

/** Linearly interpolate Y at target X on a monotonic X array. */
/**
 * Times a measurement reads (P2c): a float64 array, or an evenly sampled axis described by its start, step and offset
 * (`t0 + i·dt + off`, the times `materialX` would write), so a uniform record needs no copy of its times.
 */
export interface UniformTimes {
  readonly t0: number;
  readonly dt: number;
  readonly off: number;
  readonly length: number;
}
export type Times = Float64Array | UniformTimes;
/** Samples a measurement reads: float64 or the stored 32-bit values. */
export type Samples = ArrayLike<number>;

const tAt = (x: Times, i: number): number => (x instanceof Float64Array ? x[i] : x.t0 + i * x.dt + x.off);

export function sampleAtX(x: Float64Array, y: Float64Array, targetX: number): number {
  const n = Math.min(x.length, y.length);
  if (n === 0) return Number.NaN;
  if (targetX <= x[0]) return y[0];
  if (targetX >= x[n - 1]) return y[n - 1];

  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (x[mid] <= targetX) lo = mid;
    else hi = mid;
  }
  const x0 = x[lo];
  const x1 = x[hi];
  if (x1 === x0) return y[lo];
  const alpha = (targetX - x0) / (x1 - x0);
  return y[lo] + (y[hi] - y[lo]) * alpha;
}

/** Find linearly interpolated crossing timestamps where y crosses `level` upward or downward. */
function findCrossings(
  x: Times,
  y: Samples,
  level: number,
  direction: 'rising' | 'falling'
): number[] {
  const crossings: number[] = [];
  const n = Math.min(x.length, y.length);
  for (let i = 1; i < n; i++) {
    const y0 = y[i - 1];
    const y1 = y[i];
    if (!Number.isFinite(y0) || !Number.isFinite(y1)) continue;
    const hit =
      direction === 'rising' ? y0 < level && y1 >= level : y0 > level && y1 <= level;
    if (hit && y1 !== y0) {
      const frac = (level - y0) / (y1 - y0);
      crossings.push(tAt(x, i - 1) + frac * (tAt(x, i) - tAt(x, i - 1)));
    }
  }
  return crossings;
}

/**
 * `findCrossings` for several ascending levels in one pass (P1b): for each level, its rising and its falling
 * crossings, the same numbers in the same order as one `findCrossings` call per level and direction. A sample pair
 * that spans no level (most of them) costs two comparisons.
 */
function findCrossingsAt(x: Float64Array, y: Float64Array, levels: number[]): { rising: number[][]; falling: number[][] } {
  const m = levels.length;
  const rising = levels.map(() => [] as number[]);
  const falling = levels.map(() => [] as number[]);
  if (m === 0) return { rising, falling };
  const first = levels[0];
  const last = levels[m - 1];
  const n = Math.min(x.length, y.length);
  for (let i = 1; i < n; i++) {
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
  return { rising, falling };
}

/**
 * Estimate robust low (base) and high (top) levels using a bimodal histogram,
 * falling back to 5th/95th percentiles for non-bimodal waveforms (like sine waves or single steps).
 */
function estimateLevels(y: Samples): { low: number; high: number; min: number; max: number } {
  // The finite values are counted and binned in place; a typed copy is made only for the percentile fallback.
  let count = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < y.length; i++) {
    const v = y[i];
    if (!Number.isFinite(v)) continue;
    count++;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (count < 4 || max === min) {
    return { low: min, high: max, min, max };
  }

  const bins = 40;
  const counts = new Array<number>(bins).fill(0);
  const span = max - min;
  for (let i = 0; i < y.length; i++) {
    const v = y[i];
    if (!Number.isFinite(v)) continue;
    const idx = Math.min(bins - 1, Math.max(0, Math.floor(((v - min) / span) * bins)));
    counts[idx]++;
  }

  // Find peak bin in lower half and upper half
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

  const bimodalEnough = loCnt > count * 0.04 && hiCnt > count * 0.04;
  if (bimodalEnough) {
    return {
      low: min + ((loBin + 0.5) / bins) * span,
      high: min + ((hiBin + 0.5) / bins) * span,
      min,
      max,
    };
  }

  // A typed copy of the finite values, its two percentiles selected in place instead of sorting it (P1b).
  const vals = new Float64Array(count);
  for (let i = 0, j = 0; i < y.length; i++) if (Number.isFinite(y[i])) vals[j++] = y[i];
  const lowAt = Math.floor(vals.length * 0.05);
  const highAt = Math.floor(vals.length * 0.95);
  const v = orderStatistics(vals, [lowAt, highAt]);
  return { low: v.get(lowAt) as number, high: v.get(highAt) as number, min, max };
}

/** `sorted[floor(n / 2)]` of the values, by selection on a typed copy instead of a comparator sort (P1b). */
function medianUpper(values: number[]): number {
  return selectKth(Float64Array.from(values), values.length >> 1);
}

function isAscending(a: number[]): boolean {
  for (let i = 1; i < a.length; i++) if (!(a[i] >= a[i - 1])) return false;
  return true;
}

/** Measure rise/fall time, period, freq, duty, slew rate, overshoot, settling time. */
export function computeWaveformMeasurements(
  x: Times,
  y: Samples,
  xMin?: number,
  xMax?: number
): WaveformMeasurements | null {
  const n = Math.min(x.length, y.length);
  const xsAll = new Float64Array(n);
  const ysAll = new Float64Array(n);
  let kept = 0;
  for (let i = 0; i < n; i++) {
    const xi = tAt(x, i);
    if (!Number.isFinite(xi) || !Number.isFinite(y[i])) continue;
    if (xMin !== undefined && xi < xMin) continue;
    if (xMax !== undefined && xi > xMax) continue;
    xsAll[kept] = xi;
    ysAll[kept] = y[i];
    kept++;
  }
  if (kept < 4) return null;

  const fx = xsAll.subarray(0, kept);
  const fy = ysAll.subarray(0, kept);
  const { low, high, min, max } = estimateLevels(fy);
  const amp = high - low;
  if (!(amp > 1e-15)) {
    return {
      lowLevel: low,
      highLevel: high,
      amplitude: 0,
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
  }

  const l10 = low + 0.1 * amp;
  const l20 = low + 0.2 * amp;
  const l50 = low + 0.5 * amp;
  const l80 = low + 0.8 * amp;
  const l90 = low + 0.9 * amp;

  const cr = findCrossingsAt(fx, fy, [l10, l20, l50, l80, l90]);
  const [rise10, rise20, rise50, rise80, rise90] = cr.rising;
  const [fall10, fall20, fall50, fall80, fall90] = cr.falling;

  const pairDelta = (starts: number[], ends: number[]): number | null => {
    const deltas: number[] = [];
    if (isAscending(starts) && isAscending(ends)) {
      // Sorted crossings (a sorted X axis): the first later end and start by two forward pointers, the same
      // pairs as the search below in linear instead of quadratic time (100k edges took 35 s, P1a).
      let je = 0;
      let js = 0;
      for (const t0 of starts) {
        while (je < ends.length && !(ends[je] > t0)) je++;
        if (je >= ends.length) continue;
        const t1 = ends[je];
        while (js < starts.length && !(starts[js] > t0)) js++;
        if (js >= starts.length || t1 < starts[js]) deltas.push(t1 - t0);
      }
    } else for (const t0 of starts) {
      const t1 = ends.find((t) => t > t0);
      if (t1 !== undefined) {
        const nextStart = starts.find((t) => t > t0);
        if (nextStart === undefined || t1 < nextStart) {
          deltas.push(t1 - t0);
        }
      }
    }
    if (deltas.length === 0) return null;
    return medianUpper(deltas);
  };

  const riseTime1090 = pairDelta(rise10, rise90);
  const riseTime2080 = pairDelta(rise20, rise80);
  const fallTime9010 = pairDelta(fall90, fall10);
  const fallTime8020 = pairDelta(fall80, fall20);

  let period: number | null = null;
  if (rise50.length >= 2) {
    const periods: number[] = [];
    for (let i = 1; i < rise50.length; i++) periods.push(rise50[i] - rise50[i - 1]);
    period = medianUpper(periods);
  }
  const frequency = period && period > 0 ? 1 / period : null;

  const highPulseWidth = pairDelta(rise50, fall50);
  const lowPulseWidth = pairDelta(fall50, rise50);
  const dutyCyclePct =
    period && highPulseWidth && period > 0 ? (highPulseWidth / period) * 100 : null;

  const risingSlewRate = riseTime1090 && riseTime1090 > 0 ? (0.8 * amp) / riseTime1090 : null;
  const fallingSlewRate = fallTime9010 && fallTime9010 > 0 ? -(0.8 * amp) / fallTime9010 : null;

  const overshootPct = max > high ? ((max - high) / amp) * 100 : 0;
  const undershootPct = min < low ? ((low - min) / amp) * 100 : 0;

  // Settling time (2% band around final steady-state value after first 50% rising edge)
  let settlingTime: number | null = null;
  if (rise50.length >= 1) {
    const tEdge = rise50[0];
    const tailStart = Math.floor(fy.length * 0.85);
    let finalMean = 0;
    for (let i = tailStart; i < fy.length; i++) finalMean += fy[i];
    finalMean /= Math.max(1, fy.length - tailStart);
    const band = Math.max(0.02 * amp, 1e-12);
    let lastOutside = tEdge;
    for (let i = 0; i < fx.length; i++) {
      if (fx[i] < tEdge) continue;
      if (Math.abs(fy[i] - finalMean) > band) lastOutside = fx[i];
    }
    if (lastOutside > tEdge && lastOutside < fx[fx.length - 1]) {
      settlingTime = lastOutside - tEdge;
    }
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

/** Measure 50%-to-50% propagation delay t_pd from reference trace A to target trace B. */
export function computePropagationDelay(
  xA: Times,
  yA: Samples,
  xB: Times,
  yB: Samples
): { tpdRise: number | null; tpdFall: number | null } {
  const levA = estimateLevels(yA);
  const levB = estimateLevels(yB);
  const midA = 0.5 * (levA.low + levA.high);
  const midB = 0.5 * (levB.low + levB.high);

  const riseA = findCrossings(xA, yA, midA, 'rising');
  const riseB = findCrossings(xB, yB, midB, 'rising');
  const fallA = findCrossings(xA, yA, midA, 'falling');
  const fallB = findCrossings(xB, yB, midB, 'falling');

  const matchNearest = (aList: number[], bList: number[]): number | null => {
    if (aList.length === 0 || bList.length === 0) return null;
    const deltas: number[] = [];
    let bi = 0;
    const bLen = bList.length;
    for (let ai = 0; ai < aList.length; ai++) {
      const ta = aList[ai];
      while (bi + 1 < bLen && Math.abs(bList[bi + 1] - ta) <= Math.abs(bList[bi] - ta)) {
        bi++;
      }
      deltas.push(bList[bi] - ta);
    }
    if (deltas.length === 0) return null;
    return medianUpper(deltas);
  };

  return {
    tpdRise: matchNearest(riseA, riseB),
    tpdFall: matchNearest(fallA, fallB),
  };
}

export interface FoldedEyeSegment {
  x: number[];
  y: number[];
}

/** Fold a time-domain signal into overlaid Eye Diagram segments + compute eye opening & jitter metrics. */
export function computeEyeDiagram(
  x: Float64Array,
  y: Float64Array,
  cfg: EyeConfig
): { segments: FoldedEyeSegment[]; metrics: EyeMetrics | null } {
  const n = Math.min(x.length, y.length);
  const ui = cfg.uiPeriod;
  const span = Math.max(1, cfg.uiSpan) * ui;
  if (n < 16 || !(ui > 0)) return { segments: [], metrics: null };

  const segments: FoldedEyeSegment[] = [];
  let curX: number[] = [];
  let curY: number[] = [];
  let prevPhase = -1;
  const tStart = x[0] + cfg.triggerOffset;

  for (let i = 0; i < n; i++) {
    const xv = x[i];
    const yv = y[i];
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
    const rel = xv - tStart;
    if (rel < 0) continue;
    // rel ≥ 0, so its remainder is the phase (one `%`; O2e: also more exact than adding a span and taking it again).
    const phase = rel % span;
    if (prevPhase >= 0 && phase < prevPhase) {
      if (curX.length >= 2) segments.push({ x: curX, y: curY });
      curX = [];
      curY = [];
    }
    curX.push(phase);
    curY.push(yv);
    prevPhase = phase;
  }
  if (curX.length >= 2) segments.push({ x: curX, y: curY });

  if (segments.length < 2) return { segments, metrics: null };

  const levels = estimateLevels(y);
  const threshold = cfg.threshold ?? 0.5 * (levels.low + levels.high);

  // First pass: collect threshold crossings modulo 1 UI to locate actual crossing phase & jitter
  const crossingMods: number[] = [];
  for (const seg of segments) {
    for (let i = 1; i < seg.x.length; i++) {
      const y0 = seg.y[i - 1];
      const y1 = seg.y[i];
      if ((y0 < threshold && y1 >= threshold) || (y0 > threshold && y1 <= threshold)) {
        const frac = (threshold - y0) / (y1 - y0);
        const tc = seg.x[i - 1] + frac * (seg.x[i] - seg.x[i - 1]);
        const mod = ((tc % ui) + ui) % ui;
        crossingMods.push(mod);
      }
    }
  }

  let crossingPhase = 0;
  let jitterPP = 0;
  if (crossingMods.length >= 2) {
    let sinSum = 0;
    let cosSum = 0;
    for (const m of crossingMods) {
      const ang = (2 * Math.PI * m) / ui;
      sinSum += Math.sin(ang);
      cosSum += Math.cos(ang);
    }
    const meanAng = Math.atan2(sinSum, cosSum);
    crossingPhase = (((meanAng / (2 * Math.PI)) * ui) % ui + ui) % ui;

    let minDelta = Infinity;
    let maxDelta = -Infinity;
    for (const m of crossingMods) {
      let d = m - crossingPhase;
      if (d > 0.5 * ui) d -= ui;
      if (d < -0.5 * ui) d += ui;
      if (d < minDelta) minDelta = d;
      if (d > maxDelta) maxDelta = d;
    }
    jitterPP = Math.max(0, maxDelta - minDelta);
  }

  // Optimal eye sampling center is half a UI away from the crossing phase
  const eyeCenterPhase = (crossingPhase + 0.5 * ui) % ui;
  const halfWin = 0.05 * ui;
  const highs: number[] = [];
  const lows: number[] = [];

  for (const seg of segments) {
    for (let i = 0; i < seg.x.length; i++) {
      const m = seg.x[i] % ui;
      let dist = Math.abs(m - eyeCenterPhase);
      if (dist > 0.5 * ui) dist = ui - dist;
      if (dist <= halfWin) {
        const py = seg.y[i];
        if (py >= threshold) highs.push(py);
        else lows.push(py);
      }
    }
  }

  if (highs.length === 0 || lows.length === 0) {
    return { segments, metrics: null };
  }

  let highSum = 0;
  let highMin = Infinity;
  for (let i = 0; i < highs.length; i++) {
    const v = highs[i];
    highSum += v;
    if (v < highMin) highMin = v;
  }
  let lowSum = 0;
  let lowMax = -Infinity;
  for (let i = 0; i < lows.length; i++) {
    const v = lows[i];
    lowSum += v;
    if (v > lowMax) lowMax = v;
  }
  const highMean = highSum / highs.length;
  const lowMean = lowSum / lows.length;

  let highVarSum = 0;
  for (let i = 0; i < highs.length; i++) {
    const d = highs[i] - highMean;
    highVarSum += d * d;
  }
  let lowVarSum = 0;
  for (let i = 0; i < lows.length; i++) {
    const d = lows[i] - lowMean;
    lowVarSum += d * d;
  }
  const noiseStd = Math.sqrt(highVarSum / highs.length) + Math.sqrt(lowVarSum / lows.length);

  const eyeHeight = Math.max(0, highMin - lowMax);
  const nominalAmp = Math.max(1e-12, highMean - lowMean);
  const eyeOpeningPct = Math.min(100, Math.max(0, (eyeHeight / nominalAmp) * 100));

  const eyeWidth = Math.max(0, ui - jitterPP);
  const crossingPct = ((threshold - lowMean) / nominalAmp) * 100;
  const snrDb = noiseStd > 1e-15 ? 20 * Math.log10(nominalAmp / noiseStd) : 60;

  return {
    segments,
    metrics: {
      eyeHeight,
      eyeWidth,
      eyeOpeningPct,
      jitterPP,
      crossingPct,
      highMean,
      lowMean,
      snrDb,
      uiCount: segments.length,
      eyeCenterPhase,
    },
  };
}
