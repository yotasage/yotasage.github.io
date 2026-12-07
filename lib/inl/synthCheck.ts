/**
 * The steps stage against a synthetic log's truth (step L2's "done when"; used by the unit tests and the harness).
 * Framework-free.
 */
import type { SynthLogTruth } from './synth';
import type { LogView, StepsResult } from './types';

export interface StepsTruthReport {
  /** Truth edges in the view: a visit at another level that starts right after a visit (or its transitional reading), neither flagged. */
  truthEdges: number;
  /** Truth edges with a detected edge within one reading, and the view indices of those without. */
  within1: number;
  missed: number[];
  /** Detected edges inside a truth visit (two readings or more from its ends): false edges. */
  falseEdges: number[];
  /** Detected visits matched to a truth visit (both ends within two readings), and those whose mean is within 3 SE of the noise-free mean. */
  matched: number;
  within3se: number;
  worstZ: number;
}

/** Compares detected edges and visit means with the truth (`view` from `synthView` of the same truth). */
export function stepsAgainstTruth(r: StepsResult, truth: SynthLogTruth, view: LogView): StepsTruthReport {
  const from = truth.loggedFrom;
  const n = view.n;
  const edges = r.edges.map((e) => e.at);
  const nearest = (i: number): number => {
    let lo = 0;
    let hi = edges.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (edges[m] < i) lo = m + 1;
      else hi = m;
    }
    let d = Infinity;
    if (lo < edges.length) d = Math.min(d, Math.abs(edges[lo] - i));
    if (lo > 0) d = Math.min(d, Math.abs(edges[lo - 1] - i));
    return d;
  };
  const tv = truth.visits;
  const truthStarts: number[] = [];
  for (let k = 1; k < tv.length; k++) {
    const prev = tv[k - 1];
    const s = tv[k].start - from;
    if (s < 1 || s >= n || prev.end - from < 1 || Math.abs(prev.levelV - tv[k].levelV) < 1e-9) continue;
    // An edge between flagged readings is a domain boundary under the default selection, not an edge.
    if (view.flags[s] || view.flags[s - 1]) continue;
    if (prev.end === tv[k].start || (prev.end === tv[k].start - 1 && truth.transitional[tv[k].start - 1])) truthStarts.push(s);
  }
  const missed: number[] = [];
  for (const s of truthStarts) if (nearest(s) > 1) missed.push(s);
  const tsSorted = truthStarts.slice().sort((a, b) => a - b);
  const nearTruth = (e: number) => {
    for (const s of tsSorted) if (Math.abs(s - e) <= 2) return true;
    return false;
  };
  const falseEdges: number[] = [];
  let k = 0;
  for (const e of edges) {
    const g = e + from;
    while (k < tv.length && tv[k].end <= g) k++;
    if (k < tv.length && g >= tv[k].start + 2 && g < tv[k].end - 2 && !nearTruth(e)) falseEdges.push(e);
  }
  let matched = 0;
  let within3se = 0;
  let worstZ = 0;
  let q = 0;
  for (const v of r.visits) {
    if (!(v.n > 2) || !(v.se > 0)) continue;
    const mid = ((v.settledStart + v.settledEnd) >> 1) + from;
    while (q < tv.length && tv[q].end <= mid) q++;
    const t = tv[q];
    if (!t || t.start > mid || Math.abs(t.start - from - v.start) > 2 || Math.abs(t.end - from - v.end) > 2) continue;
    let sum = 0;
    let m = 0;
    for (let i = v.settledStart; i < v.settledEnd; i++) {
      if (view.flags[i]) continue;
      sum += truth.clean[i + from];
      m++;
    }
    if (!m) continue;
    matched++;
    const z = Math.abs(v.mean - sum / m) / v.se;
    if (z <= 3) within3se++;
    if (z > worstZ) worstZ = z;
  }
  return { truthEdges: truthStarts.length, within1: truthStarts.length - missed.length, missed, falseEdges, matched, within3se, worstZ };
}
