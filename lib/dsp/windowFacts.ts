// Harris (1978) figures of a window, evaluated on the exact DTFT of the real window (or of a 4 096-point window of
// the same kind when the real one is longer): coherent gain, ENBW, -3 dB and -6 dB widths, scalloping loss,
// worst-case processing loss, highest sidelobe, first null and overlap correlation. Framework-free.

import { czt, fftReal, nextPow2 } from './fft';
import { generateWindow, paramOf, type WindowKind, type WindowParams } from './windows';

/**
 * Harris's (1978) figures for a window at the length used (N, or the Welch segment length L). Coherent gain, rms and
 * ENBW come from the real window; the frequency figures from it when the length is at most 4 096, else from a
 * 4 096-point window of the same kind and parameters (protoN). Widths in DFT bins of that length; NaN when not found.
 */
export interface WindowFacts {
  n: number;
  protoN: number;
  /** Mean of w: the share of a tone's amplitude kept (S1 / N). */
  coherentGain: number;
  coherentGainDb: number;
  /** Root mean square of w, sqrt(S2 / N). */
  rmsGain: number;
  enbwBins: number;
  /** Full width at -3.0 dB and -6.0 dB of the main lobe. */
  bw3dBBins: number;
  bw6dBBins: number;
  /** Loss of a tone halfway between two bins, -20 log10 |W(0.5)| / |W(0)| (dB, positive). */
  scallopLossDb: number;
  /** 10 log10 ENBW + scalloping loss (dB). */
  worstCaseLossDb: number;
  highestSidelobeDb: number;
  /** Where the highest sidelobe peaks (bins from the centre). */
  highestSidelobeBins: number;
  /** Main-lobe half width: distance to the first null (bins). */
  firstNullBins: number;
  /** Overlap correlation (Harris eq. 19) at 50 % and 75 % overlap, as fractions 0..1. */
  overlap50: number;
  overlap75: number;
}

const TWO_PI = 2 * Math.PI;
/** Longest window the frequency figures are evaluated on; a longer window is replaced by one of this length. */
export const FACTS_PROTO_MAX = 4096;
/** Response curves: +-16 bins in steps of 1/16 bin (513 points). */
export const RESPONSE_SPAN_BINS = 16;
export const RESPONSE_STEPS_PER_BIN = 16;
/** Floor of dB values computed here (|W| = 0 would be -Infinity). */
export const RESPONSE_FLOOR_DB = -400;

/** |W(u)| = |sum_n w[n] e^(-j 2 pi u n / M)| at a fractional bin offset u (bins of M = w.length). */
export function dtftMag(w: ArrayLike<number>, u: number): number {
  const m = w.length;
  const theta = (-TWO_PI * u) / m;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  let re = 0;
  let im = 0;
  // Phasor recurrence, re-anchored with an exact cos/sin every 64 samples so rounding cannot drift.
  for (let n0 = 0; n0 < m; n0 += 64) {
    const a = theta * n0;
    let pr = Math.cos(a);
    let pi = Math.sin(a);
    const end = Math.min(m, n0 + 64);
    for (let n = n0; n < end; n++) {
      const v = w[n];
      re += v * pr;
      im += v * pi;
      const t = pr * c - pi * s;
      pi = pr * s + pi * c;
      pr = t;
    }
  }
  return Math.hypot(re, im);
}

function sumOf(w: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < w.length; i++) s += w[i];
  return s;
}

function toDb(ratio: number): number {
  return ratio > 0 ? Math.max(RESPONSE_FLOOR_DB, 20 * Math.log10(ratio)) : RESPONSE_FLOOR_DB;
}

/** Exact window response in dB at fractional bin offsets, normalised to 0 dB at u = 0. */
export function windowResponseDb(w: ArrayLike<number>, offsetsInBins: ArrayLike<number>): Float64Array {
  const norm = Math.abs(sumOf(w)) || 1;
  const out = new Float64Array(offsetsInBins.length);
  for (let i = 0; i < offsetsInBins.length; i++) out[i] = toDb(dtftMag(w, offsetsInBins[i]) / norm);
  return out;
}

/**
 * The response on the uniform grid u = m/16 - delta, m = -256..256 (0 dB at u = 0), by one chirp-z transform
 * (a few FFTs of 8 192 points for a 4 096-point window); the 33 points on whole bins (every 16th) are evaluated
 * directly so a coherent tone's nulls are exact.
 */
export function responseGrid(w: Float64Array, delta: number): { u: Float64Array; db: Float64Array } {
  const half = RESPONSE_SPAN_BINS * RESPONSE_STEPS_PER_BIN;
  const pts = 2 * half + 1;
  const m = w.length;
  const zoom = czt(w, m, -RESPONSE_SPAN_BINS - delta, RESPONSE_SPAN_BINS - delta, pts);
  const norm = Math.abs(sumOf(w)) || 1;
  const u = new Float64Array(pts);
  const db = new Float64Array(pts);
  for (let i = 0; i < pts; i++) {
    u[i] = (i - half) / RESPONSE_STEPS_PER_BIN - delta;
    if ((i - half) % RESPONSE_STEPS_PER_BIN === 0) {
      db[i] = toDb(dtftMag(w, u[i]) / norm);
    } else {
      db[i] = toDb(Math.hypot(zoom.re[i], zoom.im[i]) / norm);
    }
  }
  return { u, db };
}

/** Harris eq. (19): sum_n w[n] w[n + s] / sum_n w[n]^2 with the shift s = round((1 - r) M) for overlap fraction r. */
export function overlapCorrelation(w: ArrayLike<number>, overlap: number): number {
  const m = w.length;
  const r = Math.max(0, Math.min(1, overlap));
  const shift = Math.round((1 - r) * m);
  let num = 0;
  let den = 0;
  for (let i = 0; i < m; i++) {
    den += w[i] * w[i];
    if (i + shift < m) num += w[i] * w[i + shift];
  }
  return den > 0 ? num / den : 0;
}

/** A window of the same kind for the frequency figures: the real one when short enough, else 4 096 points. */
export function factsPrototype(
  kind: WindowKind,
  params: WindowParams,
  n: number,
  w?: Float64Array,
): Float64Array {
  if (w && w.length === n && n <= FACTS_PROTO_MAX) return w;
  return generateWindow(kind, Math.max(1, Math.min(n, FACTS_PROTO_MAX)), params);
}

/** Golden-section search for the extremum of |W| on [a, b] (sign = 1 maximum, -1 minimum). */
function goldenExtremum(w: Float64Array, a: number, b: number, sign: 1 | -1, iters = 32): { u: number; mag: number } {
  const g = (Math.sqrt(5) - 1) / 2;
  let x1 = b - g * (b - a);
  let x2 = a + g * (b - a);
  let f1 = sign * dtftMag(w, x1);
  let f2 = sign * dtftMag(w, x2);
  for (let i = 0; i < iters; i++) {
    if (f1 > f2) {
      b = x2;
      x2 = x1;
      f2 = f1;
      x1 = b - g * (b - a);
      f1 = sign * dtftMag(w, x1);
    } else {
      a = x1;
      x1 = x2;
      f1 = f2;
      x2 = a + g * (b - a);
      f2 = sign * dtftMag(w, x2);
    }
  }
  const u = f1 > f2 ? x1 : x2;
  return { u, mag: Math.max(f1, f2) * sign };
}

/** Bisection for |W(u)| / |W(0)| = level on [lo, hi], where it is above at lo and below at hi. */
function bisectLevel(w: Float64Array, norm: number, level: number, lo: number, hi: number, iters = 36): number {
  for (let i = 0; i < iters; i++) {
    const mid = 0.5 * (lo + hi);
    if (dtftMag(w, mid) / norm > level) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/** The figures that depend only on the window's shape (not on its sums at the real length). */
interface ShapeFigures {
  protoN: number;
  bw3dBBins: number;
  bw6dBBins: number;
  scallopLossDb: number;
  highestSidelobeDb: number;
  highestSidelobeBins: number;
  firstNullBins: number;
  overlap50: number;
  overlap75: number;
}

function shapeFigures(proto: Float64Array): ShapeFigures {
  const m = proto.length;
  const norm = Math.abs(sumOf(proto)) || 1;
  // Grid of |W| / |W(0)| at <= 1/32 bin over u = 0..M/2 from one zero-padded real FFT. E46: 1/8 bin missed Kaiser's
  // first null from beta ~ 14, where the nulls at sqrt(k^2 + (beta/pi)^2) crowd together (4.567 and 4.885 bins at
  // beta 14, 9.601 and 9.756 at beta 30): the search landed on the second null and took the first sidelobe for main lobe.
  const p = Math.max(64, nextPow2(32 * m));
  const padded = new Float64Array(p);
  padded.set(proto);
  const spec = fftReal(padded);
  const gridLen = spec.re.length;
  const step = m / p;
  const mags = new Float64Array(gridLen);
  for (let k = 0; k < gridLen; k++) mags[k] = Math.hypot(spec.re[k], spec.im[k]) / norm;

  // First null: the first local minimum below -6 dB (flat-top passband ripple is not a null).
  let nullK = -1;
  for (let k = 1; k < gridLen - 1; k++) {
    if (mags[k] <= mags[k - 1] && mags[k] <= mags[k + 1] && mags[k] < 0.5) {
      nullK = k;
      break;
    }
  }
  let firstNullBins = NaN;
  if (nullK > 0) {
    firstNullBins = goldenExtremum(proto, (nullK - 1) * step, (nullK + 1) * step, -1).u;
  }

  // Highest sidelobe: the largest local maxima beyond the first null, the best three refined on the exact DTFT.
  let highestSidelobeDb = NaN;
  let highestSidelobeBins = NaN;
  if (nullK > 0) {
    const peaks: number[] = [];
    for (let k = nullK + 1; k < gridLen - 1; k++) {
      if (mags[k] >= mags[k - 1] && mags[k] >= mags[k + 1] && mags[k] > 0) peaks.push(k);
    }
    peaks.sort((a, b) => mags[b] - mags[a]);
    let best = -1;
    for (const k of peaks.slice(0, 3)) {
      const r = goldenExtremum(proto, (k - 1) * step, Math.min(m / 2, (k + 1) * step), 1);
      if (r.mag > best) {
        best = r.mag;
        highestSidelobeBins = r.u;
      }
    }
    if (best > 0) highestSidelobeDb = toDb(best / norm);
  }

  // -3 dB and -6 dB full widths: bracket on the grid, then bisection on the exact DTFT.
  const width = (levelDb: number): number => {
    const level = Math.pow(10, levelDb / 20);
    const kEnd = nullK > 0 ? nullK : gridLen - 1;
    for (let k = 1; k <= kEnd; k++) {
      if (mags[k] <= level) return 2 * bisectLevel(proto, norm, level, (k - 1) * step, k * step);
    }
    return NaN;
  };
  const bw3dBBins = width(-3);
  const bw6dBBins = width(-6);

  const scallopLossDb = -20 * Math.log10(Math.max(1e-300, dtftMag(proto, 0.5) / norm));

  return {
    protoN: m,
    bw3dBBins,
    bw6dBBins,
    scallopLossDb,
    highestSidelobeDb,
    highestSidelobeBins,
    firstNullBins,
    overlap50: overlapCorrelation(proto, 0.5),
    overlap75: overlapCorrelation(proto, 0.75),
  };
}

/** Key of a window made by generateWindow(kind, length, params): the same key always means the same samples. */
export function windowKey(kind: WindowKind, params: WindowParams, length: number): string {
  // P1b: only the parameter that shapes this kind, so a fixed window's figures are found whatever the others are.
  return `${kind}|${paramOf(kind, params)}|${length}`;
}

const shapeCache = new Map<string, ShapeFigures>();

/**
 * Harris's figures for a window of length n. Pass the real window `w` (length n) when it exists: its sums give
 * coherent gain, rms and ENBW exactly (or pass `sums` from WindowMetrics to skip the pass), and when n <= 4 096 it is
 * also the window the frequency figures use. Otherwise a 4 096-point window of the same kind is made (or pass the
 * one factsPrototype made as `prototype`). The frequency figures are kept for the last few windows (by kind,
 * parameters and prototype length), so a new analysis with the same window does not evaluate them again.
 */
export function computeWindowFacts(
  kind: WindowKind,
  params: WindowParams,
  n: number,
  w?: Float64Array,
  sums?: { s1: number; s2: number },
  prototype?: Float64Array,
): WindowFacts {
  const proto = prototype ?? factsPrototype(kind, params, n, w);
  const key = windowKey(kind, params, proto.length);
  let fig = shapeCache.get(key);
  if (!fig) {
    fig = shapeFigures(proto);
    // A few numbers each: room for every fixed window the analysis worker works out ahead (P1b) and the tunable ones.
    if (shapeCache.size >= 24) shapeCache.delete(shapeCache.keys().next().value as string);
    shapeCache.set(key, fig);
  }

  let s1: number;
  let s2: number;
  let len: number;
  if (sums) {
    ({ s1, s2 } = sums);
    len = n;
  } else {
    const src = w && w.length === n ? w : proto;
    s1 = 0;
    s2 = 0;
    for (let i = 0; i < src.length; i++) {
      s1 += src[i];
      s2 += src[i] * src[i];
    }
    len = src.length;
  }
  const coherentGain = len > 0 ? s1 / len : 1;
  const enbwBins = s1 !== 0 ? (len * s2) / (s1 * s1) : NaN;

  return {
    n,
    ...fig,
    coherentGain,
    coherentGainDb: 20 * Math.log10(Math.max(1e-300, Math.abs(coherentGain))),
    rmsGain: len > 0 ? Math.sqrt(s2 / len) : 1,
    enbwBins,
    worstCaseLossDb: 10 * Math.log10(enbwBins) + fig.scallopLossDb,
  };
}

/**
 * The tone's position in bins fitted with the exact response. Usually from the peak bin and its larger neighbour:
 * |W(k0 + 1 - b)| / |W(k0 - b)| = sqrt(P[k0 + 1] / P[k0]) solved for b by bisection. When the main lobe is too flat
 * for that ratio to move (a flat-top), b and the amplitude are fitted by least squares to the bin magnitudes across
 * the main lobe instead. Null when the peak is at an edge of the spectrum.
 */
export function fitToneBin(power: ArrayLike<number>, k0: number, proto: Float64Array, firstNullBins = NaN): number | null {
  if (!(k0 >= 1 && k0 < power.length - 1)) return null;
  const p0 = power[k0];
  const pl = power[k0 - 1];
  const pr = power[k0 + 1];
  if (!(p0 > 0) || !(pl >= 0) || !(pr >= 0)) return null;
  const right = pr >= pl;
  const target = Math.sqrt((right ? pr : pl) / p0);
  const ratio = (d: number) => dtftMag(proto, 1 - d) / Math.max(1e-300, dtftMag(proto, d));
  const g0 = ratio(0);
  if (!(1 - g0 > 0.05)) return fitToneBinLsq(power, k0, proto, firstNullBins);
  let d: number;
  if (target <= g0) d = 0;
  else if (target >= 1) d = 0.5;
  else {
    let lo = 0;
    let hi = 0.5;
    for (let i = 0; i < 36; i++) {
      const mid = 0.5 * (lo + hi);
      if (ratio(mid) < target) lo = mid;
      else hi = mid;
    }
    d = 0.5 * (lo + hi);
  }
  return k0 + (right ? d : -d);
}

/** Least-squares fit of b in [k0 - 0.5, k0 + 0.5] to sqrt(P[k]) = A |W(k - b)| over the main lobe's bins. */
function fitToneBinLsq(power: ArrayLike<number>, k0: number, proto: Float64Array, firstNullBins: number): number | null {
  const h = Number.isFinite(firstNullBins) ? Math.max(1, Math.floor(firstNullBins - 0.5)) : 3;
  const lo = Math.max(0, k0 - h);
  const hi = Math.min(power.length - 1, k0 + h);
  const mags: number[] = [];
  for (let k = lo; k <= hi; k++) mags.push(Math.sqrt(Math.max(0, power[k])));
  const cost = (b: number) => {
    let mr = 0;
    let rr = 0;
    const r: number[] = [];
    for (let k = lo; k <= hi; k++) {
      const v = dtftMag(proto, k - b);
      r.push(v);
      mr += mags[k - lo] * v;
      rr += v * v;
    }
    const amp = rr > 0 ? mr / rr : 0;
    let e = 0;
    for (let i = 0; i < r.length; i++) e += (mags[i] - amp * r[i]) ** 2;
    return e;
  };
  // Golden-section search for the minimum
  const g = (Math.sqrt(5) - 1) / 2;
  let a = k0 - 0.5;
  let b = k0 + 0.5;
  let x1 = b - g * (b - a);
  let x2 = a + g * (b - a);
  let f1 = cost(x1);
  let f2 = cost(x2);
  for (let i = 0; i < 40; i++) {
    if (f1 < f2) {
      b = x2;
      x2 = x1;
      f2 = f1;
      x1 = b - g * (b - a);
      f1 = cost(x1);
    } else {
      a = x1;
      x1 = x2;
      f1 = f2;
      x2 = a + g * (b - a);
      f2 = cost(x2);
    }
  }
  const best = f1 < f2 ? x1 : x2;
  return Number.isFinite(best) ? best : null;
}
