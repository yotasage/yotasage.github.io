/**
 * N4a: align a trace on a reference by an edge (docs/plotter/notes-N4.md). Each trace's edges are found by the edge
 * counter of O2a (edges.ts `edgesSl`: levels auto from the 5 % and 95 % quantiles with a 10 % hysteresis band, or a
 * level with a band, or Schmitt levels; the edge's time is the mid-level crossing interpolated between the two samples
 * around it, so it is finer than a sample). The same rule picks the edge of both: the n-th edge (from 0) of the chosen
 * direction in the range, or the first one at or after a time; or (`match: 'nearest'`) the aligned trace's edge of
 * that direction nearest to the reference's. The shift moves the aligned trace's edge onto the reference's:
 * `shift = refTime − edgeTime`, added to its X offset. Times are the display X (offsets included).
 *
 * N4c: `all` pairs every edge in the range: the first edges (the rule above with n = 0) give a first shift s0; each
 * edge of the aligned trace is then paired with the reference edge nearest to it moved by s0, kept when they are
 * within half the reference's median period and each is the other's nearest (a missing edge on either side drops its
 * pair), and the shift is the median of the pairs' differences, with their spread (1.4826 · MAD) and the standard
 * error of the median (1.2533 · spread / √n). A first shift beyond 0.55 of the period is refused (`ambiguous`): an
 * edge one period away would fit as well, so the n-th edge rule must say which. `pairing: 'opposite'` pairs the
 * reference's edges with the aligned trace's edges of the other direction (an inverted or differential signal);
 * `'auto'` chooses it when the traces look inverted (`inverted`: the aligned trace's edge nearest to at least 75 % of
 * the reference's edges is of the other direction).
 */

import type { TimeAxis } from './data/timeAxis';
import { EDGE_TIMES_CAP, edgesSl, type EdgeLevels, type EdgeResult, type EdgeThreshold } from './edges';
import type { Samples, Times } from './measurements';
import { orderStatisticsSl, scaledProgress, sliceStep, type Sl } from './worker/sliced';

export type AlignPairing = 'same' | 'opposite';

export interface AlignEdgeParams {
  /** The reference's edge direction (the aligned trace's is the same or, with `pairing: 'opposite'`, the other). */
  edge: 'rising' | 'falling';
  /** The reference's levels, and the aligned trace's (absent: the same mode; `auto` levels are each trace's own). */
  threshold: EdgeThreshold;
  thresholdOther?: EdgeThreshold;
  /** The n-th edge (from 0) in the range, or the first at or after `after` (both ignored with `all`). */
  nth?: number;
  after?: number;
  /** 'same' (default): the same rule picks the aligned trace's edge; 'nearest': its edge nearest to the reference's. */
  match?: 'same' | 'nearest';
  /** N4c: every edge pair in the range, the median of their differences. */
  all?: boolean;
  /** N4c: the aligned trace's edges of the same direction (default) or the opposite; 'auto': opposite when `inverted`. */
  pairing?: AlignPairing | 'auto';
}

export interface AlignEdgeResult {
  shift: number | null;
  /** The pair the rule picked (with `all`: the first edges, the pairing's start). */
  refTime: number | null;
  edgeTime: number | null;
  refLevels: EdgeLevels | null;
  levels: EdgeLevels | null;
  /** Edges of the direction found in the range read, per trace (all of them, not only the listed ones). */
  refEdges: number;
  edges: number;
  /**
   * 'noRefEdge' / 'noEdge': the rule found no edge on the reference / the aligned trace; 'capped': the nearest edge lies
   * past the listed ones; 'ambiguous' (`all`): the first edges are more than 0.55 of a period apart.
   */
  reason: 'noRefEdge' | 'noEdge' | 'capped' | 'ambiguous' | null;
  /** N4c: the edge pairs the shift is the median of (1 for a single pair, 0 without a shift). */
  pairs: number;
  /** N4c (`all`, 2 pairs or more): 1.4826 · the median absolute deviation of the pair differences; the median's standard error. */
  spread: number | null;
  stdErr: number | null;
  /** N4c: the reference's median period of the direction (the aligned trace's when the reference has one edge). */
  period: number | null;
  /** N4c: the pairing used, and whether the traces look inverted (null: too few edges to tell). */
  pairing: AlignPairing;
  inverted: boolean | null;
  /** N4c: each trace's duty cycle (%) over its complete periods (edges.ts). */
  refDuty: number | null;
  duty: number | null;
}

interface Read {
  x: Times;
  y: Samples;
}

/** A first shift beyond this share of the period is refused with `all` (an edge a period away fits as well). */
export const AMBIGUOUS_SHARE = 0.55;
/** The share of the reference's edges whose nearest edge on the other trace is of the other direction for `inverted`. */
export const INVERTED_SHARE = 0.75;
/** The fewest edges of each direction listed for the `inverted` test when the rule needs fewer. */
export const INVERTED_TEST = 64;

const listOf = (r: EdgeResult, edge: 'rising' | 'falling') => (edge === 'rising' ? r.risingTimes : r.fallingTimes);
const opposite = (edge: 'rising' | 'falling') => (edge === 'rising' ? 'falling' : 'rising');

function pick(list: Float64Array, p: AlignEdgeParams): number | null {
  if (p.after !== undefined && !p.all) return list.length > 0 ? list[0] : null;
  const k = p.all ? 0 : Math.max(0, Math.floor(p.nth ?? 0));
  return k < list.length ? list[k] : null;
}

/** The index of the first element ≥ t. */
function lowerBound(list: Float64Array, t: number): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const m = (lo + hi) >>> 1;
    if (list[m] < t) lo = m + 1;
    else hi = m;
  }
  return lo;
}

function nearest(list: Float64Array, t: number): number | null {
  if (list.length === 0) return null;
  const lo = lowerBound(list, t);
  if (lo === 0) return list[0];
  if (lo === list.length) return list[list.length - 1];
  return t - list[lo - 1] <= list[lo] - t ? list[lo - 1] : list[lo];
}

/** The distance from t to the nearest element (Infinity for an empty list). */
function distance(list: Float64Array, t: number): number {
  const v = nearest(list, t);
  return v === null ? Infinity : Math.abs(v - t);
}

/** Whether the other trace's edge nearest to most reference edges is of the other direction (null: no edges to test). */
function* invertedSl(refList: Float64Array, same: Float64Array, other: Float64Array, capped: boolean): Sl<boolean | null> {
  if (refList.length === 0 || (same.length === 0 && other.length === 0)) return null;
  // Past the end of a capped list the nearest edge is not known: test only the reference edges before both ends.
  const end = capped ? Math.min(same.length ? same[same.length - 1] : -Infinity, other.length ? other[other.length - 1] : -Infinity) : Infinity;
  const st = sliceStep();
  let tested = 0;
  let opp = 0;
  for (let i = 0; i < refList.length; i++) {
    const t = refList[i];
    if (t > end) break;
    tested++;
    if (distance(other, t) < distance(same, t)) opp++;
    if ((i + 1) % st === 0) yield;
  }
  if (tested === 0) return null;
  return opp >= INVERTED_SHARE * tested;
}

/** The median of consecutive differences of a sorted list (null below two elements). */
function* medianStepSl(list: Float64Array): Sl<number | null> {
  const n = list.length - 1;
  if (n < 1) return null;
  const d = new Float64Array(n);
  const st = sliceStep();
  for (let i = 0; i < n; i++) {
    d[i] = list[i + 1] - list[i];
    if ((i + 1) % st === 0) yield;
  }
  return yield* medianSl(d);
}

/** The median of `a` (the mean of the two middle values when even); reorders `a`. */
function* medianSl(a: Float64Array): Sl<number> {
  const n = a.length;
  const k0 = (n - 1) >> 1;
  const k1 = n >> 1;
  const m = yield* orderStatisticsSl(a, [k0, k1]);
  return ((m.get(k0) as number) + (m.get(k1) as number)) / 2;
}

/**
 * Pairs each edge of `other` moved by `s0` with the nearest edge of `ref` within `half`, both each other's nearest;
 * returns the pairs' differences (ref − other) in order.
 */
function* pairSl(ref: Float64Array, other: Float64Array, s0: number, half: number): Sl<Float64Array> {
  const out = new Float64Array(Math.min(ref.length, other.length));
  let n = 0;
  let j = 0;
  const st = sliceStep();
  const nr = ref.length;
  const no = other.length;
  for (let i = 0; i < no; i++) {
    const t = other[i] + s0;
    while (j + 1 < nr && ref[j + 1] <= t) j++;
    let k = j;
    if (j + 1 < nr && Math.abs(ref[j + 1] - t) < Math.abs(ref[j] - t)) k = j + 1;
    const r = ref[k];
    const d = Math.abs(r - t);
    if (d <= half && !(i > 0 && Math.abs(r - (other[i - 1] + s0)) < d) && !(i + 1 < no && Math.abs(r - (other[i + 1] + s0)) < d)) out[n++] = r - other[i];
    if ((i + 1) % st === 0) yield;
  }
  return out.slice(0, n);
}

/**
 * N4c: whether two traces' stored time axes are the same (the same start, step and length, within a millionth of a
 * step; or the same stored times), before any X offset. One capture gives that, and so do two captures at one scope
 * setting (BL237): the job says `oneCapture` only for two channels of one dataset (worker/analysis.ts).
 */
export function sameTimeAxis(a: TimeAxis | undefined, b: TimeAxis | undefined): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.kind === 'uniform' && b.kind === 'uniform') {
    const dt = Math.abs(a.dt);
    return a.n === b.n && dt > 0 && Math.abs(a.dt - b.dt) <= 1e-9 * dt && Math.abs(a.t0 - b.t0) <= 1e-6 * dt;
  }
  if (a.kind === 'samples' && b.kind === 'samples') {
    const x = a.values;
    const y = b.values;
    const n = x.length;
    if (x === y) return true;
    return n === y.length && n > 0 && x[0] === y[0] && x[n >> 1] === y[n >> 1] && x[n - 1] === y[n - 1];
  }
  return false;
}

/** The edge alignment over [lo, hi] (open ends: the whole record); reports its share done (two edge scans, then the pairs). */
export function* alignEdgeSl(ref: Read, other: Read, p: AlignEdgeParams, lo?: number, hi?: number): Sl<AlignEdgeResult> {
  const all = p.all === true;
  const from = !all && p.after !== undefined && Number.isFinite(p.after) ? Math.max(lo ?? -Infinity, p.after) : lo;
  const nth = Math.max(0, Math.floor(p.nth ?? 0));
  // The rule needs the first nth + 1 edges; at least `INVERTED_TEST` are listed so `inverted` reads more than one edge.
  const capRule = all ? EDGE_TIMES_CAP : Math.max(INVERTED_TEST, p.after !== undefined ? 1 : Math.min(EDGE_TIMES_CAP, nth + 1));
  const r = yield* scaledProgress(edgesSl(ref.x, ref.y, { threshold: p.threshold, xMin: from, xMax: hi, cap: capRule }), 0, 0.45);
  const near = p.match === 'nearest';
  const o = yield* scaledProgress(
    edgesSl(other.x, other.y, near || all ? { threshold: p.thresholdOther ?? p.threshold, xMin: lo, xMax: hi, cap: EDGE_TIMES_CAP } : { threshold: p.thresholdOther ?? p.threshold, xMin: from, xMax: hi, cap: capRule }),
    0.45,
    0.9
  );
  const refList = listOf(r, p.edge);
  const inverted = yield* invertedSl(refList, listOf(o, p.edge), listOf(o, opposite(p.edge)), o.timesCapped);
  const pairing: AlignPairing = p.pairing === 'opposite' || (p.pairing === 'auto' && inverted === true) ? 'opposite' : 'same';
  const oEdge = pairing === 'opposite' ? opposite(p.edge) : p.edge;
  const oList = listOf(o, oEdge);
  const count = (e: EdgeResult, edge: 'rising' | 'falling') => (edge === 'rising' ? e.rising : e.falling);
  const out: AlignEdgeResult = {
    shift: null, refTime: null, edgeTime: null, refLevels: r.levels, levels: o.levels, refEdges: count(r, p.edge), edges: count(o, oEdge), reason: null,
    pairs: 0, spread: null, stdErr: null, period: null, pairing, inverted, refDuty: r.dutyCyclePct, duty: o.dutyCyclePct,
  };
  const rt = pick(refList, p);
  if (rt === null) return { ...out, reason: 'noRefEdge' };
  out.refTime = rt;
  let et: number | null;
  if (near) {
    if (o.timesCapped && oList.length > 0 && oList[oList.length - 1] < rt) return { ...out, reason: 'capped' };
    et = nearest(oList, rt);
  } else et = pick(oList, p);
  if (et === null) return { ...out, reason: 'noEdge' };
  out.edgeTime = et;
  const s0 = rt - et;
  if (!all) return { ...out, shift: s0, pairs: 1 };
  const period = (yield* medianStepSl(refList)) ?? (yield* medianStepSl(oList));
  out.period = period;
  if (period !== null && Math.abs(s0) > AMBIGUOUS_SHARE * period) return { ...out, reason: 'ambiguous' };
  const d = yield* pairSl(refList, oList, s0, period !== null ? period / 2 : Infinity);
  const n = d.length;
  if (n === 0) return { ...out, shift: s0, pairs: 1 };
  const shift = yield* medianSl(d);
  if (n < 2) return { ...out, shift, pairs: n };
  for (let i = 0; i < n; i++) d[i] = Math.abs(d[i] - shift);
  const spread = 1.4826 * (yield* medianSl(d));
  return { ...out, shift, pairs: n, spread, stdErr: (1.2533 * spread) / Math.sqrt(n) };
}
