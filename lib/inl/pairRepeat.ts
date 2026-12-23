// The clock fit on a staircase that repeats (D19; notes-A3-pairs.md "The clock of A3/B3"; K1, BL517). Pairings whole
// runs apart match the ordinary steps alike, and how well the step sizes agree follows the phase of the meters'
// readings against the steps, not the pairing. What a run has once are its marks: the edges whose class (sign, and
// large or not) differs from the edge before, the reset of a sawtooth and the step after it, the top and bottom of a
// triangle. Their spacing is the run; matched around the header clocks they give the pairing nearest them; matched
// against the log itself they tell an offset whole runs away (the same pairing of codes) from one that pairs other codes.
// Moved out of pairs.ts with the large-step check of 2026-12-14, which marks generalise. Framework-free.
import type { ClockCandidate } from './pairTypes';
import { matchEdges, refine, type EdgeList, type Matches } from './pairVote';
import { median } from './robust';

/** A step of at least this many median steps is a large one (the reset of a sawtooth). */
export const LARGE_STEP = 3;
/** Share of the best offset's matched edges (and coinciding marks) the pairing nearest the header clocks may lack, and
 *  never half a run's worth or more (`nearSlack`), so on a log of any length a header off by whole runs cannot win. */
export const NEAR_SLACK = 1e-4;
/** Share of a log's marks that must meet marks of their class for an offset to be whole runs of the same pattern. */
const SAME_RUNS = 0.9;

/** Edges of one log as marks: per edge its class (±1 ordinary, ±2 large) when it differs from the edge before, else 0. */
export interface Marks {
  cls: Int8Array;
  n: number;
  /** The run: the median time from a mark to the next mark of its class (NaN with fewer than two such gaps). */
  period: number;
  /** Marks and edges per run (NaN without a period). */
  marksPerRun: number;
  edgesPerRun: number;
  /** The median time between two edges. */
  stepGap: number;
}

/** The class of a step: its sign, ×2 when it is a large one. */
export const classOf = (s: number) => (s > 0 ? 1 : -1) * (Math.abs(s) >= LARGE_STEP ? 2 : 1);

export function marksOf(e: EdgeList): Marks {
  const n = e.t.length;
  const cls = new Int8Array(n);
  const last = [NaN, NaN, NaN, NaN, NaN];
  const gaps: number[] = [];
  let count = 0;
  for (let i = 1; i < n; i++) {
    const c = classOf(e.s[i]);
    if (c === classOf(e.s[i - 1])) continue;
    cls[i] = c;
    count++;
    const prev = last[c + 2];
    if (Number.isFinite(prev)) gaps.push(e.t[i] - prev);
    last[c + 2] = e.t[i];
  }
  const period = gaps.length >= 2 ? median(Float64Array.from(gaps), gaps.length) : NaN;
  const span = n > 1 ? e.t[n - 1] - e.t[0] : 0;
  const runs = period > 0 && span > 0 ? span / period : NaN;
  const steps = new Float64Array(Math.max(0, n - 1));
  for (let i = 1; i < n; i++) steps[i - 1] = e.t[i] - e.t[i - 1];
  const stepGap = steps.length ? median(steps, steps.length) : NaN;
  return { cls, n: count, period, marksPerRun: count / runs, edgesPerRun: n / runs, stepGap };
}

/** The marks of one class as an edge list (step = class). */
function ofClass(e: EdgeList, m: Marks, c: number): EdgeList {
  let k = 0;
  for (let i = 0; i < m.cls.length; i++) if (m.cls[i] === c) k++;
  const t = new Float64Array(k);
  const s = new Float64Array(k).fill(c);
  k = 0;
  for (let i = 0; i < m.cls.length; i++) if (m.cls[i] === c) t[k++] = e.t[i];
  return { t, s };
}

/** Marks of `a` matched to marks of `b` near `a + d` within `tol`, class to class (negated when the logs mirror). */
function matchMarks(a: EdgeList, ma: Marks, b: EdgeList, mb: Marks, d: number, tol: number, flip: number): { m: number; diff: number } {
  const diffs: number[] = [];
  for (const c of [-2, -1, 1, 2]) {
    const la = ofClass(a, ma, c);
    const lb = ofClass(b, mb, c * flip);
    if (!la.t.length || !lb.t.length) continue;
    const mt = matchEdges(la, lb, d, tol);
    for (let q = 0; q < mt.m; q++) diffs.push(lb.t[mt.ib[q]] - la.t[mt.ia[q]]);
  }
  return { m: diffs.length, diff: diffs.length ? median(Float64Array.from(diffs), diffs.length) : NaN };
}

/** Matched edge pairs that are both marks of matching class. */
export function marksMatched(ma: Marks, mb: Marks, mt: Matches, relation: 'same' | 'opposite'): number {
  const flip = relation === 'same' ? 1 : -1;
  let n = 0;
  for (let q = 0; q < mt.m; q++) {
    const c = ma.cls[mt.ia[q]];
    if (c !== 0 && mb.cls[mt.ib[q]] === c * flip) n++;
  }
  return n;
}

/** What the pairing nearest the header clocks may lack against the best: `NEAR_SLACK` of `n`, under half a run's worth. */
export function nearSlack(n: number, perRun: number): number {
  const s = Math.ceil(NEAR_SLACK * n);
  return perRun > 0 ? Math.min(s, Math.floor(Math.round(perRun) / 2)) : s;
}

/**
 * Whether `a` moved by `d` ms meets itself: at least `SAME_RUNS` of its marks that land within its span meet a mark of
 * their class within `tol` (at least two). Then two pairings `d` apart pair the same codes, whole runs apart.
 */
export function wholeRuns(a: EdgeList, ma: Marks, d: number, tol: number): boolean {
  if (!(ma.period > 0) || Math.abs(d) < ma.period / 2) return false;
  const n = a.t.length;
  let inside = 0;
  for (let i = 0; i < n; i++) if (ma.cls[i] !== 0 && a.t[i] + d >= a.t[0] - tol && a.t[i] + d <= a.t[n - 1] + tol) inside++;
  if (inside < 2) return false;
  return matchMarks(a, ma, a, ma, d, tol, 1).m >= SAME_RUNS * inside;
}

/**
 * The pairing nearest the header clocks (`dh`: other − ref), or null when it is not as good as `best`. Only the ends of
 * the logs tell offsets whole runs apart, so the marks of the two logs are matched around the header clocks, and that
 * pairing is taken when it is nearer them by more than half a run and matches as many edges and as many marks as the
 * best one (less `nearSlack`).
 */
export function nearHeader(a: EdgeList, ma: Marks, b: EdgeList, mb: Marks, best: { cand: ClockCandidate; mt: Matches }, dh: number, tol: number, iv: number): { cand: ClockCandidate; mt: Matches } | null {
  const nl = Math.min(ma.n, mb.n);
  const period = ma.period;
  if (nl < 3 || !(period > 0)) return null;
  if (!(Math.abs(best.cand.aheadMs - dh) > period / 2)) return null;
  const lm = matchMarks(a, ma, b, mb, dh, period / 2, best.cand.relation === 'same' ? 1 : -1);
  if (lm.m * 2 < nl) return null;
  const r = refine(a, b, lm.diff, 0, tol, iv);
  const c = r.cand;
  if (c.relation !== best.cand.relation || !(Math.abs(c.aheadMs - dh) < Math.abs(best.cand.aheadMs - dh) - period / 2)) return null;
  if (c.matched < best.cand.matched - nearSlack(best.cand.matched, ma.edgesPerRun)) return null;
  const lBest = marksMatched(ma, mb, best.mt, best.cand.relation);
  if (marksMatched(ma, mb, r.mt, c.relation) < lBest - nearSlack(lBest, ma.marksPerRun)) return null;
  return r;
}
