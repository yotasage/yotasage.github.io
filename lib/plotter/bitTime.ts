/**
 * O2d: whether a counted trace is a clock or data, and a data signal's bit time, from the edge times of the `edges`
 * job (edges.ts), framework-free (eyeUi.ts calls it; notes-O2.md "O2d"). The eye's UI is the period for a clock and
 * the bit time for NRZ data, whose rising-to-rising spans are many bit times.
 *
 * - **Clock**: at least `CLOCK_SHARE` of the rising-to-rising periods lie within `CLOCK_TOL` of their median (any duty
 *   cycle; a glitch or two do not change it). UI = the median period.
 * - **Data**: the intervals between consecutive edges (rising and falling together, in time order) are whole numbers of
 *   one bit time T. First guess: the shortest well-populated cluster of intervals (at least `CLUSTER_SHARE` of a sample
 *   of them within +25 % of its lowest member, never below `GLITCH_FLOOR` of the median interval; a glitch or two hold
 *   too small a share to count), centred by medians. Refinement: least squares of the intervals against
 *   k·T, k = round(d / T) ≥ 1, taken over intervals of at most 1, 2, 4, … 32 bits and then all, so a first guess a few
 *   % off does not miscount long runs; T = Σd / Σk over the intervals within `FIT_TOL`·T of k·T (the jitter of the
 *   inner edges cancels in the sum). Accepted when at least `FIT_SHARE` of the intervals fit and their RMS residual is
 *   at most `FIT_RMS`·T; else **irregular** (the UI falls back to the period, with the reason).
 * Limits: a code without single-bit runs (no interval of one bit) gives its shortest run as the UI; the edge lists
 * hold the first 100 000 of each direction (`EDGE_TIMES_CAP`), so a longer record is judged over its start
 * (`capped`); intervals across a gap in the record do not fit and are left out.
 */

import type { EdgeResult } from './edges';

/** A period within this fraction of the median counts as the clock's. */
export const CLOCK_TOL = 0.05;
/** The share of periods that must be the clock's. */
export const CLOCK_SHARE = 0.9;
/** The share of the sampled intervals the bit cluster must hold. */
export const CLUSTER_SHARE = 0.05;
/** Clusters below this fraction of the median interval are glitches. */
export const GLITCH_FLOOR = 0.05;
/** An interval fits when it is within this fraction of T of k·T. */
export const FIT_TOL = 0.2;
/** The share of intervals that must fit, and their largest RMS residual (fraction of T). */
export const FIT_SHARE = 0.8;
export const FIT_RMS = 0.1;
/** Intervals sampled for the first guess. */
const SAMPLE = 4096;

export type SignalKind = 'clock' | 'data' | 'irregular';

export interface SignalTiming {
  /** `clock`: UI = period; `data`: UI = bit time; `irregular`: neither fits, UI = period. */
  kind: SignalKind;
  /** The median rising-to-rising period. */
  period: number;
  /** The fitted bit time (`data` only). */
  bit: number | null;
  /** The UI to use: the bit time for data, else the period. */
  ui: number;
  /** The edges looked at (both directions). */
  edges: number;
  /** `clock`: the share of periods within `CLOCK_TOL` of the median; otherwise the share of intervals that fit. */
  share: number;
  /** The RMS residual of the fitted intervals as a fraction of the bit time (`null` without a fit). */
  rms: number | null;
  /** Why the bit time was not used (`irregular`): too few edges, or the intervals do not fall on one bit time. */
  reason: 'fewEdges' | 'noFit' | null;
  /** The edge lists were capped: only the record's start was judged. */
  capped: boolean;
}

const cache = new WeakMap<EdgeResult, SignalTiming | null>();

/** Clock or data, and the UI, of a counted trace; `null` without a complete period. Cached per result. */
export function signalTiming(edges: EdgeResult): SignalTiming | null {
  if (cache.has(edges)) return cache.get(edges) ?? null;
  const r = measure(edges);
  cache.set(edges, r);
  return r;
}

function measure(edges: EdgeResult): SignalTiming | null {
  const period = edges.period?.median;
  if (period === undefined || !(period > 0)) return null;
  const R = edges.risingTimes;
  const F = edges.fallingTimes;
  const capped = edges.timesCapped;
  // Clock: the rising-to-rising periods cluster at their median.
  let inTol = 0;
  let total = 0;
  for (let i = 1; i < R.length; i++) {
    const p = R[i] - R[i - 1];
    if (!(p > 0)) continue;
    total++;
    if (Math.abs(p - period) <= CLOCK_TOL * period) inTol++;
  }
  const clockShare = total > 0 ? inTol / total : 0;
  const base = { period, capped, edges: R.length + F.length };
  if (total === 0 || clockShare >= CLOCK_SHARE) return { ...base, kind: 'clock', bit: null, ui: period, share: clockShare, rms: null, reason: null };
  const irregular = (reason: 'fewEdges' | 'noFit', share: number, rms: number | null): SignalTiming => ({ ...base, kind: 'irregular', bit: null, ui: period, share, rms, reason });

  // The edges in time order (each list is in order; with capped lists, up to where both are complete).
  const end = capped && R.length > 0 && F.length > 0 ? Math.min(R[R.length - 1], F[F.length - 1]) : Infinity;
  const e = new Float64Array(R.length + F.length);
  let n = 0;
  for (let i = 0, j = 0; i < R.length || j < F.length; ) {
    const t = j >= F.length || (i < R.length && R[i] <= F[j]) ? R[i++] : F[j++];
    if (!(t <= end)) break;
    e[n++] = t;
  }
  const m = n - 1;
  if (m < 8) return irregular('fewEdges', 0, null);
  const d = new Float64Array(m);
  for (let i = 0; i < m; i++) d[i] = e[i + 1] - e[i];

  // First guess: the shortest well-populated cluster of a sample of the intervals.
  const stride = Math.max(1, Math.floor(m / SAMPLE));
  const s = new Float64Array(Math.ceil(m / stride));
  let k0 = 0;
  for (let i = 0; i < m && k0 < s.length; i += stride) if (d[i] > 0) s[k0++] = d[i];
  const S = s.subarray(0, k0).sort();
  if (S.length < 8) return irregular('fewEdges', 0, null);
  const floor = GLITCH_FLOOR * S[S.length >> 1];
  const minPop = Math.max(3, Math.ceil(CLUSTER_SHARE * S.length));
  let v = NaN;
  for (let i = 0, j = 0; i < S.length; i++) {
    if (S[i] < floor) continue;
    if (j < i) j = i;
    while (j < S.length && S[j] <= 1.25 * S[i]) j++;
    if (j - i >= minPop) {
      v = median(S, S[i], 1.25 * S[i]);
      break;
    }
  }
  if (!(v > 0)) return irregular('noFit', 0, null);
  for (let it = 0; it < 2; it++) v = median(S, 0.8 * v, 1.2 * v) || v;

  // Refinement: k·T over ever longer runs, then over all.
  let T = v;
  for (const K of [1, 2, 4, 8, 16, 32, Infinity]) {
    let sd = 0;
    let sk = 0;
    for (let i = 0; i < m; i++) {
      const k = Math.round(d[i] / T);
      if (k < 1 || k > K || Math.abs(d[i] - k * T) > FIT_TOL * T) continue;
      sd += d[i];
      sk += k;
    }
    if (sk > 0) T = sd / sk;
  }
  // The final fit: its share and residual.
  let fit = 0;
  let ss = 0;
  for (let i = 0; i < m; i++) {
    const k = Math.round(d[i] / T);
    const r = d[i] - k * T;
    if (k < 1 || Math.abs(r) > FIT_TOL * T) continue;
    fit++;
    ss += r * r;
  }
  const share = fit / m;
  const rms = fit > 0 ? Math.sqrt(ss / fit) / T : null;
  if (share < FIT_SHARE || rms === null || rms > FIT_RMS) return irregular('noFit', share, rms);
  return { ...base, kind: 'data', bit: T, ui: T, share, rms, reason: null };
}

/** The median of the sorted `S`'s members in [lo, hi] (0 when none). */
function median(S: Float64Array, lo: number, hi: number): number {
  let a = 0;
  let b = S.length;
  while (a < b) {
    const c = (a + b) >> 1;
    if (S[c] < lo) a = c + 1;
    else b = c;
  }
  let z = a;
  while (z < S.length && S[z] <= hi) z++;
  if (z === a) return 0;
  return S[(a + z - 1) >> 1];
}
