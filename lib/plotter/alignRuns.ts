/**
 * Reading one record at another record's X (BL752) when either is a family of runs, whose X goes back at every run
 * start: for the data exports (exportSteps.ts) and formulas across files (math.ts, worker/studioJobs.ts). A plain record
 * has one value at each X, whatever the order of the X asked for. A family has one value per run: it is read run by run
 * onto a family with the same runs, else it has no single value there (the exports write a column per run, a formula
 * says so). Beyond its ends a record holds its end values, as it always has. Records without runs go through the same
 * arithmetic as before.
 */
import type { SweepInfo } from '../waveforms/spiceSweep';
import { isNonDecreasing } from './data/timeAxis';
import { isFamily } from './sweepView';

/**
 * The smallest index i in [from, last] with `at(i + 1) >= x`, else `last`, on ascending times: near `from` it costs a few
 * reads, far from it a binary search.
 */
export function seekFrom(at: (i: number) => number, from: number, last: number, x: number): number {
  let lo = from;
  let hi = from;
  for (let step = 1; hi < last && at(hi + 1) < x; step *= 2) {
    lo = hi + 1;
    hi = Math.min(last, hi + step);
  }
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (at(mid + 1) < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** `srcY` at each of `targetX` into `out`, on the line between samples; a target that goes back is searched again. */
export function alignInto(srcX: Float64Array, srcY: Float64Array, targetX: Float64Array, out: Float64Array): void {
  const n = targetX.length;
  const m = srcX.length;
  if (m === 0) return;
  if (m === 1) {
    out.fill(srcY[0]);
    return;
  }
  let j = 0;
  // Whether the target has gone back on an ascending source (null: not yet).
  let back: boolean | null = null;
  const at = (i: number) => srcX[i];
  for (let i = 0; i < n; i++) {
    const tx = targetX[i];
    if (tx <= srcX[0]) {
      out[i] = srcY[0];
      continue;
    }
    if (tx >= srcX[m - 1]) {
      out[i] = srcY[m - 1];
      continue;
    }
    if (back) j = seekFrom(at, j, m - 2, tx);
    else while (j + 1 < m - 1 && srcX[j + 1] < tx) j++;
    let x0 = srcX[j];
    if (tx < x0 && (back ??= isNonDecreasing(srcX))) {
      j = seekFrom(at, 0, m - 2, tx);
      x0 = srcX[j];
    }
    const x1 = srcX[j + 1];
    const alpha = x1 > x0 ? (tx - x0) / (x1 - x0) : 0;
    out[i] = srcY[j] + (srcY[j + 1] - srcY[j]) * alpha;
  }
}

/** True when two families have the same runs in the same order (labels and parameter values), so run k reads run k. */
export function runsMatch(a: SweepInfo | undefined, b: SweepInfo | undefined): boolean {
  if (!isFamily(a) || !isFamily(b)) return false;
  if (a === b) return true;
  if (a.runs.length !== b.runs.length || a.params.length !== b.params.length || a.params.some((p, i) => p !== b.params[i])) return false;
  return a.runs.every((r, k) => {
    const q = b.runs[k];
    return r.label === q.label && r.values.length === q.values.length && r.values.every((v, i) => Object.is(v, q.values[i]));
  });
}

/** One record's times: how many, and each by index. */
export interface XOf {
  n: number;
  at(i: number): number;
}

/**
 * True when row i of `b` is row i of `a`: as many samples with the same ends; with families, the same runs of samples
 * with the same ends each (a plain record as long as a family has not its rows).
 */
export function sameRows(a: XOf, b: XOf, sa?: SweepInfo, sb?: SweepInfo): boolean {
  if (a.n !== b.n || a.n === 0 || a.at(0) !== b.at(0) || a.at(a.n - 1) !== b.at(b.n - 1)) return false;
  const fa = isFamily(sa);
  if (fa !== isFamily(sb)) return false;
  if (!fa || sa === sb) return true;
  const ra = sa!.runs;
  const rb = sb!.runs;
  if (ra.length !== rb.length) return false;
  for (let k = 0; k < ra.length; k++) {
    const { start, count } = ra[k];
    if (rb[k].start !== start || rb[k].count !== count) return false;
    if (count > 0 && (a.at(start) !== b.at(start) || a.at(start + count - 1) !== b.at(start + count - 1))) return false;
  }
  return true;
}

/**
 * BL758: `fn` over a formula's record of `runs`, each run on its own, as if its file were the only one open: what a
 * function carries along the record (a slope's neighbours, a sum, a window, a filter's memory, a sample rate) starts anew
 * at each run. Without runs it is `fn(x, y)` itself.
 */
export function perRun(x: Float64Array, y: Float64Array, runs: SweepInfo['runs'] | undefined, fn: (x: Float64Array, y: Float64Array) => Float64Array): Float64Array {
  if (!runs || runs.length < 2) return fn(x, y);
  const out = new Float64Array(y.length).fill(NaN);
  for (const { start, count } of runs) if (count > 0) out.set(fn(x.subarray(start, start + count), y.subarray(start, start + count)), start);
  return out;
}

/** A signal of a formula: its samples and, for a family, its runs. */
export interface AlignSignal {
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly sweep?: SweepInfo;
}

const xOf = (x: Float64Array): XOf => ({ n: x.length, at: (i) => x[i] });

/** Signal `name` on `targetX`, whose runs are `target`. Throws where the signal has no single value at each X. */
export function alignSignal(name: string, sig: AlignSignal, targetX: Float64Array, target?: SweepInfo): Float64Array {
  const { x, y, sweep } = sig;
  if (sameRows(xOf(targetX), xOf(x), target, sweep)) return y;
  const out = new Float64Array(targetX.length);
  if (!isFamily(sweep)) {
    alignInto(x, y, targetX, out);
    return out;
  }
  if (!isFamily(target) || !runsMatch(target, sweep)) {
    throw new Error(`"${name}" is a family of ${sweep.runs.length} runs, so it has no single value at each X of this formula's record. Combine it with traces of its own file, or with a family of the same runs.`);
  }
  out.fill(NaN);
  target.runs.forEach((r, k) => {
    const s = sweep.runs[k];
    if (r.count > 0 && s.count > 0) {
      alignInto(x.subarray(s.start, s.start + s.count), y.subarray(s.start, s.start + s.count), targetX.subarray(r.start, r.start + r.count), out.subarray(r.start, r.start + r.count));
    }
  });
  return out;
}
