/**
 * N4a: align a trace on a reference by an edge (docs/plotter/notes-N4.md). Each trace's edges are found by the edge
 * counter of O2a (edges.ts `edgesSl`: levels auto from the 5 % and 95 % quantiles with a 10 % hysteresis band, or a
 * level with a band, or Schmitt levels; the edge's time is the mid-level crossing interpolated between the two samples
 * around it, so it is finer than a sample). The same rule picks the edge of both: the n-th edge (from 0) of the chosen
 * direction in the range, or the first one at or after a time; or (`match: 'nearest'`) the aligned trace's edge of
 * that direction nearest to the reference's. The shift moves the aligned trace's edge onto the reference's:
 * `shift = refTime − edgeTime`, added to its X offset. Times are the display X (offsets included).
 */

import { EDGE_TIMES_CAP, edgesSl, type EdgeLevels, type EdgeResult, type EdgeThreshold } from './edges';
import type { Samples, Times } from './measurements';
import { scaledProgress, type Sl } from './worker/sliced';

export interface AlignEdgeParams {
  edge: 'rising' | 'falling';
  /** The reference's levels, and the aligned trace's (absent: the same mode; `auto` levels are each trace's own). */
  threshold: EdgeThreshold;
  thresholdOther?: EdgeThreshold;
  /** The n-th edge (from 0) in the range, or the first at or after `after`. */
  nth?: number;
  after?: number;
  /** 'same' (default): the same rule picks the aligned trace's edge; 'nearest': its edge nearest to the reference's. */
  match?: 'same' | 'nearest';
}

export interface AlignEdgeResult {
  shift: number | null;
  refTime: number | null;
  edgeTime: number | null;
  refLevels: EdgeLevels | null;
  levels: EdgeLevels | null;
  /** Edges of the direction found in the range read, per trace (all of them, not only the listed ones). */
  refEdges: number;
  edges: number;
  /** 'noRefEdge' / 'noEdge': the rule found no edge on the reference / the aligned trace; 'capped': the nearest edge lies past the listed ones. */
  reason: 'noRefEdge' | 'noEdge' | 'capped' | null;
}

interface Read {
  x: Times;
  y: Samples;
}

function pick(r: EdgeResult, edge: 'rising' | 'falling', p: AlignEdgeParams): number | null {
  const list = edge === 'rising' ? r.risingTimes : r.fallingTimes;
  if (p.after !== undefined) return list.length > 0 ? list[0] : null;
  const k = Math.max(0, Math.floor(p.nth ?? 0));
  return k < list.length ? list[k] : null;
}

function nearest(list: Float64Array, t: number): number | null {
  if (list.length === 0) return null;
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const m = (lo + hi) >>> 1;
    if (list[m] < t) lo = m + 1;
    else hi = m;
  }
  if (lo === 0) return list[0];
  if (lo === list.length) return list[list.length - 1];
  return t - list[lo - 1] <= list[lo] - t ? list[lo - 1] : list[lo];
}

/** The edge alignment over [lo, hi] (open ends: the whole record); reports its share done (two edge scans). */
export function* alignEdgeSl(ref: Read, other: Read, p: AlignEdgeParams, lo?: number, hi?: number): Sl<AlignEdgeResult> {
  const from = p.after !== undefined && Number.isFinite(p.after) ? Math.max(lo ?? -Infinity, p.after) : lo;
  const nth = Math.max(0, Math.floor(p.nth ?? 0));
  const capRule = p.after !== undefined ? 1 : Math.min(EDGE_TIMES_CAP, nth + 1);
  const r = yield* scaledProgress(edgesSl(ref.x, ref.y, { threshold: p.threshold, xMin: from, xMax: hi, cap: capRule }), 0, 0.5);
  const near = p.match === 'nearest';
  const o = yield* scaledProgress(
    edgesSl(other.x, other.y, near ? { threshold: p.thresholdOther ?? p.threshold, xMin: lo, xMax: hi, cap: EDGE_TIMES_CAP } : { threshold: p.thresholdOther ?? p.threshold, xMin: from, xMax: hi, cap: capRule }),
    0.5,
    1
  );
  const count = (e: EdgeResult) => (p.edge === 'rising' ? e.rising : e.falling);
  const out: AlignEdgeResult = { shift: null, refTime: null, edgeTime: null, refLevels: r.levels, levels: o.levels, refEdges: count(r), edges: count(o), reason: null };
  const rt = pick(r, p.edge, p);
  if (rt === null) return { ...out, reason: 'noRefEdge' };
  out.refTime = rt;
  let et: number | null;
  if (near) {
    const list = p.edge === 'rising' ? o.risingTimes : o.fallingTimes;
    if (o.timesCapped && list.length > 0 && list[list.length - 1] < rt) return { ...out, reason: 'capped' };
    et = nearest(list, rt);
  } else et = pick(o, p.edge, p);
  if (et === null) return { ...out, reason: 'noEdge' };
  return { ...out, edgeTime: et, shift: rt - et };
}
