/**
 * K7 (BL285): the averaging-time view of a pair's differential, framework-free. The pairs stage keeps per-visit
 * statistics only, so the paired readings are made again here as pairs.ts `pairReadings` makes them (P's settled
 * readings in order, each with the nearest N reading in N's corrected time within `pairWithin` of the larger interval,
 * one to one, both kept by their selections); the series is P − N reading by reading over the longest stretch in which
 * both sides' indices go up by one (no reading missing on either side), cut to its middle `ALLAN_LIMITS.seriesMax`.
 * Per code up to `visitsPerCode` consistent paired visits with the most paired readings, codes thinned evenly over
 * `totalMax` as for a log (arch.ts `allanPlan`); each curve is arch.ts `allanOfSeries` (Allan deviation, batch means,
 * noise type, bounds) with `visit` the paired visit's index and `run` P's run.
 */
import { ALLAN_LIMITS, allanOfSeries, allanResult, type AllanCurve, type AllanOptions, type AllanResult } from './arch';
import type { PairResult, PairSide } from './pairTypes';
import { correctedTimes } from './pairs';
import { maskBits } from './selection';

export interface PairAllanSpec {
  code: number;
  /** Index into `PairResult.pairs`. */
  pair: number;
  run: number;
  /** Paired readings of the visit (its `count`, before the clipping of the pairs stage). */
  count: number;
}

/** What `pairAllanOf` needs once per pair: N's corrected times and both sides' kept readings. */
export interface PairAllanContext {
  p: PairSide;
  n: PairSide;
  pair: PairResult;
  tn: Float64Array;
  keepP: Uint8Array;
  keepN: Uint8Array;
  within: number;
}

export function pairAllanContext(p: PairSide, n: PairSide, pair: PairResult): PairAllanContext {
  const keep = (s: PairSide) => (s.mask ? maskBits(s.mask) : new Uint8Array(s.view.n).fill(1));
  const iv = Math.max(p.view.intervalMs || 0, n.view.intervalMs || 0) || 1000;
  return { p, n, pair, tn: correctedTimes(n.view, pair.clock), keepP: keep(p), keepN: keep(n), within: pair.settings.pairWithin * iv };
}

/** The series to analyse: per code its consistent paired visits with the most paired readings, bounded as a log's. */
export function pairAllanPlan(pair: PairResult): { specs: PairAllanSpec[]; midCode: number | null; thinned: number; cut: number } {
  const L = ALLAN_LIMITS;
  const byCode = new Map<number, PairAllanSpec[]>();
  for (const pc of pair.codes) {
    const list: PairAllanSpec[] = [];
    for (const i of pc.pairs) {
      const q = pair.pairs[i];
      if (!q || !q.consistent || q.count < L.seriesMin) continue;
      list.push({ code: pc.code, pair: i, run: q.pRun, count: q.count });
    }
    if (list.length) byCode.set(pc.code, list.sort((a, b) => b.count - a.count || a.pair - b.pair).slice(0, L.visitsPerCode));
  }
  const codes = [...byCode.keys()].sort((a, b) => a - b);
  let cut = 0;
  let total = 0;
  for (const c of codes) {
    for (const s of byCode.get(c)!) {
      if (s.count > L.seriesMax) cut++;
      total += Math.min(s.count, L.seriesMax);
    }
  }
  const target = codes.length ? Math.ceil((codes[0] + codes[codes.length - 1]) / 2) : 0;
  const midCode = codes.length ? codes.reduce((b, c) => (Math.abs(c - target) < Math.abs(b - target) ? c : b), codes[0]) : null;
  let keep = codes;
  if (total > L.totalMax) {
    const stride = Math.ceil(total / L.totalMax);
    keep = codes.filter((c, i) => i % stride === 0 || i === codes.length - 1 || c === midCode);
  }
  const specs: PairAllanSpec[] = [];
  for (const c of keep) specs.push(...byCode.get(c)!);
  return { specs, midCode, thinned: codes.length - keep.length, cut };
}

/** The paired readings of one paired visit: P − N, (P + N)/2 and P's index, in P's order (pairs.ts' rule). */
export function pairedReadings(ctx: PairAllanContext, k: number): { d: Float64Array; c: Float64Array; pIdx: Int32Array; nIdx: Int32Array } {
  const q = ctx.pair.pairs[k];
  const a = ctx.p.steps.visits[q.p];
  const b = ctx.n.steps.visits[q.n];
  const p = ctx.p.view;
  const nv = ctx.n.view;
  const tp = p.tMs;
  const tn = ctx.tn;
  const ps = a.settledStart;
  const pe = a.settledEnd;
  const ns = b.settledStart;
  const ne = b.settledEnd;
  const cap = pe - ps;
  const d = new Float64Array(cap);
  const c = new Float64Array(cap);
  const pIdx = new Int32Array(cap);
  const nIdx = new Int32Array(cap);
  let k2 = ns;
  let last = -1;
  let m = 0;
  for (let i = ps; i < pe; i++) {
    const t = tp[i];
    while (k2 + 1 < ne && tn[k2 + 1] <= t) k2++;
    let j = k2;
    if (j + 1 < ne && Math.abs(tn[j + 1] - t) < Math.abs(tn[j] - t)) j++;
    const dt = Math.abs(tn[j] - t);
    if (!(dt <= ctx.within) || j <= last) continue;
    last = j;
    const x = p.values[i];
    const y = nv.values[j];
    if (!ctx.keepP[i] || !ctx.keepN[j] || Number.isNaN(x) || Number.isNaN(y)) continue;
    d[m] = x - y;
    c[m] = (x + y) / 2;
    pIdx[m] = i;
    nIdx[m] = j;
    m++;
  }
  return { d: d.subarray(0, m), c: c.subarray(0, m), pIdx: pIdx.subarray(0, m), nIdx: nIdx.subarray(0, m) };
}

/** The longest stretch [from, to) of paired readings whose P and N indices both go up by one. */
export function contiguousStretch(pIdx: Int32Array, nIdx: Int32Array): [number, number] {
  let best: [number, number] = [0, Math.min(1, pIdx.length)];
  let s = 0;
  for (let i = 1; i <= pIdx.length; i++) {
    if (i === pIdx.length || pIdx[i] !== pIdx[i - 1] + 1 || nIdx[i] !== nIdx[i - 1] + 1) {
      if (i - s > best[1] - best[0]) best = [s, i];
      s = i;
    }
  }
  return best;
}

/** One paired visit's series of P − N: its longest contiguous stretch, cut to its middle `seriesMax` (null under `seriesMin`). */
export function pairSeries(ctx: PairAllanContext, spec: PairAllanSpec): { y: Float64Array; stretch: number } | null {
  const L = ALLAN_LIMITS;
  const r = pairedReadings(ctx, spec.pair);
  let [from, to] = contiguousStretch(r.pIdx, r.nIdx);
  const stretch = to - from;
  if (stretch < L.seriesMin) return null;
  if (stretch > L.seriesMax) {
    from = ((from + to) >> 1) - (L.seriesMax >> 1);
    to = from + L.seriesMax;
  }
  return { y: r.d.subarray(from, to), stretch };
}

/** One paired visit's curve of P − N (null when its contiguous stretch is under `seriesMin`). */
export function pairAllanOf(ctx: PairAllanContext, spec: PairAllanSpec, opts: AllanOptions = {}): AllanCurve | null {
  const s = pairSeries(ctx, spec);
  if (!s) return null;
  return allanOfSeries(s.y, { code: spec.code, visit: spec.pair, run: spec.run, stretch: s.stretch }, ctx.p.view.intervalMs, opts);
}

/** All of a pair's differential curves at once (tests and the harness; the core ticks per series). */
export function pairAllan(p: PairSide, n: PairSide, pair: PairResult, opts: AllanOptions = {}): AllanResult {
  const ctx = pairAllanContext(p, n, pair);
  const plan = pairAllanPlan(pair);
  const curves: AllanCurve[] = [];
  for (const s of plan.specs) {
    const c = pairAllanOf(ctx, s, opts);
    if (c) curves.push(c);
  }
  return allanResult(curves, plan);
}
