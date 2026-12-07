/**
 * N2a: analyses of a family of runs (a stepped dataset, `SweepInfo` in lib/waveforms/spiceSweep.ts), as resumable
 * computations for the data worker (`sliced.ts`): the envelope (min and max across runs) and a table of each run's
 * measurements against its parameter values. docs/plotter/notes-N2a.md has the rules.
 *
 * Envelope rule. Each chosen run is read in its X order (a run whose last X is below its first is read backwards; a
 * run is taken to be monotonic in X), samples with a non-finite X or Y left out. The grid is the sorted union of every
 * chosen run's X values in [lo, hi], equal values once. At a grid X a run counts when the X is within its first and
 * last X: with its own sample(s) at that X (all of them, when it has several at one X), else the straight line between
 * its last sample before and its first sample after (`y0 + (y1 − y0)·(g − x0)/(x1 − x0)`). `min`, `max` and `count`
 * (runs that counted) per grid X. When the union times the runs would pass the lookup budget (50 M, `setEnvelopeWork`) value lookups, the grid is
 * instead `floor(budget / runs)` evenly spaced X values (at least 2) from the smallest to the largest X in
 * range, with the same lookup (`uniform: true` in the result).
 */

import type { SweepRun } from '../waveforms/spiceSweep';
import type { Samples, Times } from './measurements';
import type { WaveformMeasurements } from './types';
import { reportProgress, scaledProgress, sliceStep, type Sl } from './worker/sliced';
import { measurementsSl } from './worker/slicedMeasure';

/** Value lookups (grid points × runs) above which the envelope's grid is evenly spaced. */
let envelopeWork = 50_000_000;

/** Sets the lookup budget (tests); returns the previous one. */
export function setEnvelopeWork(n: number): number {
  const was = envelopeWork;
  envelopeWork = Math.max(2, Math.floor(n));
  return was;
}

export interface Envelope {
  x: Float64Array;
  min: Float64Array;
  max: Float64Array;
  /** Runs that counted at each X. */
  count: Uint32Array;
  /** The grid is evenly spaced (the union was too large), not the runs' own X values. */
  uniform: boolean;
}

const tAt = (x: Times, i: number): number => (x instanceof Float64Array ? x[i] : x.t0 + i * x.dt + x.off);

/** The runs chosen: `include` (indices; out-of-range and repeated ones left out) or every run. */
export function chosenRuns(runs: readonly SweepRun[], include?: readonly number[] | null): number[] {
  if (!include) return runs.map((_, i) => i);
  const seen = new Set<number>();
  for (const i of include) if (Number.isInteger(i) && i >= 0 && i < runs.length) seen.add(i);
  return [...seen].sort((a, b) => a - b);
}

/** A run's samples with finite X and Y, in ascending X (read backwards when its last X is below its first). */
function* runCopy(x: Times, y: Samples, r: SweepRun, n: number): Sl<{ rx: Float64Array; ry: Float64Array }> {
  const s = Math.max(0, Math.min(n, r.start));
  const e = Math.max(s, Math.min(n, r.start + r.count));
  let first = Number.NaN;
  let last = Number.NaN;
  for (let i = s; i < e; i++) if (Number.isFinite(tAt(x, i))) { first = tAt(x, i); break; }
  for (let i = e - 1; i >= s; i--) if (Number.isFinite(tAt(x, i))) { last = tAt(x, i); break; }
  const back = last < first;
  const rx = new Float64Array(e - s);
  const ry = new Float64Array(e - s);
  let k = 0;
  const st = sliceStep();
  for (let j = 0; j < e - s; j++) {
    const i = back ? e - 1 - j : s + j;
    const xv = tAt(x, i);
    const yv = y[i];
    if (Number.isFinite(xv) && Number.isFinite(yv)) {
      rx[k] = xv;
      ry[k] = yv;
      k++;
    }
    if ((j + 1) % st === 0) yield;
  }
  return { rx: rx.subarray(0, k), ry: ry.subarray(0, k) };
}

/** First index of `a` (ascending) with a[i] ≥ v. */
function lowerBound(a: Float64Array, v: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >>> 1;
    if (a[m] < v) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/**
 * The envelope of the chosen runs of `y` over `x` in [lo, hi] (undefined ends: open), by the rule above. Reports its
 * share done (copies first, then the grid by the samples passed).
 */
export function* envelopeSl(x: Times, y: Samples, runs: readonly SweepRun[], include?: readonly number[] | null, lo?: number, hi?: number): Sl<Envelope> {
  const n = Math.min(x.length, y.length);
  const ids = chosenRuns(runs, include);
  const rxs: Float64Array[] = [];
  const rys: Float64Array[] = [];
  let total = 0;
  for (let k = 0; k < ids.length; k++) {
    const c = yield* runCopy(x, y, runs[ids[k]], n);
    if (c.rx.length === 0) continue;
    rxs.push(c.rx);
    rys.push(c.ry);
    total += c.rx.length;
    reportProgress((0.2 * (k + 1)) / ids.length);
  }
  const R = rxs.length;
  const a = lo ?? -Infinity;
  const b = hi ?? Infinity;
  // The union's size (an upper bound: equal X values across runs counted once each), and the range's ends.
  let union = 0;
  let xMin = Infinity;
  let xMax = -Infinity;
  const p = new Int32Array(R);
  const pEnd = new Int32Array(R);
  for (let r = 0; r < R; r++) {
    p[r] = lowerBound(rxs[r], a);
    pEnd[r] = b === Infinity ? rxs[r].length : upperBound(rxs[r], b);
    union += pEnd[r] - p[r];
    if (pEnd[r] > p[r]) {
      xMin = Math.min(xMin, rxs[r][p[r]]);
      xMax = Math.max(xMax, rxs[r][pEnd[r] - 1]);
    }
  }
  const uniform = union * R > envelopeWork;
  const cap = uniform ? Math.max(2, Math.floor(envelopeWork / Math.max(1, R))) : union;
  // Each result array is allocated in a step of its own (6M points zero-fill in about 4 ms each).
  const gx = new Float64Array(cap);
  yield;
  const gmin = new Float64Array(cap);
  yield;
  const gmax = new Float64Array(cap);
  yield;
  const gcount = new Uint32Array(cap);
  // Pointers for the lookup: the first sample ≥ the current grid X (from the start of each run, for interpolation).
  const q = new Int32Array(R);
  for (let r = 0; r < R; r++) q[r] = uniform ? 0 : p[r];
  const st = sliceStep();
  let work = 0;
  let g = 0;
  for (let k = 0; ; k++) {
    let gv: number;
    if (uniform) {
      if (k >= cap || !(xMax >= xMin)) break;
      gv = cap === 1 || k === 0 ? xMin : k === cap - 1 ? xMax : xMin + ((xMax - xMin) * k) / (cap - 1);
    } else {
      gv = Infinity;
      for (let r = 0; r < R; r++) if (p[r] < pEnd[r] && rxs[r][p[r]] < gv) gv = rxs[r][p[r]];
      if (gv === Infinity) break;
    }
    let mn = Infinity;
    let mx = -Infinity;
    let cnt = 0;
    for (let r = 0; r < R; r++) {
      const rx = rxs[r];
      const len = rx.length;
      if (!(gv >= rx[0] && gv <= rx[len - 1])) continue;
      let j = q[r];
      while (j < len && rx[j] < gv) j++;
      const ry = rys[r];
      if (rx[j] === gv) {
        while (j < len && rx[j] === gv) {
          const v = ry[j];
          if (v < mn) mn = v;
          if (v > mx) mx = v;
          j++;
        }
        q[r] = j;
      } else {
        q[r] = j;
        const x0 = rx[j - 1];
        const y0 = ry[j - 1];
        const v = y0 + ((ry[j] - y0) * (gv - x0)) / (rx[j] - x0);
        if (v < mn) mn = v;
        if (v > mx) mx = v;
      }
      cnt++;
      if (!uniform) while (p[r] < pEnd[r] && rx[p[r]] === gv) p[r]++;
    }
    gx[g] = gv;
    gmin[g] = mn;
    gmax[g] = mx;
    gcount[g] = cnt;
    g++;
    work += R;
    if (work >= st) {
      work = 0;
      reportProgress(0.2 + 0.8 * (uniform ? k / cap : g / Math.max(1, union)));
      yield;
    }
  }
  if (g === cap) return { x: gx, min: gmin, max: gmax, count: gcount, uniform };
  // Fewer points than the bound (X values shared by runs): the arrays cut to size in steps.
  return { x: yield* cut(gx, g), min: yield* cut(gmin, g), max: yield* cut(gmax, g), count: yield* cut(gcount, g), uniform };
}

/** `a.slice(0, k)` in steps. */
function* cut<A extends Float64Array | Uint32Array>(a: A, k: number): Sl<A> {
  const out = new (a.constructor as new (n: number) => A)(k);
  const st = sliceStep();
  for (let s = 0; s < k; s += st) {
    const e = Math.min(k, s + st);
    out.set(a.subarray(s, e), s);
    if (e < k) yield;
  }
  return out;
}

/** First index of `a` (ascending) with a[i] > v. */
function upperBound(a: Float64Array, v: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >>> 1;
    if (a[m] <= v) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/** One row of the measurement table: the run, its label and parameter values, and its measurements (null: too few samples). */
export interface SweepRow {
  run: number;
  label: string;
  values: number[];
  m: WaveformMeasurements | null;
}

/** The samples of run `r` as a measurement reads them: a view, never a copy (a uniform axis shifted to the run's start). */
export function runTimes(x: Times, r: SweepRun): Times {
  if (x instanceof Float64Array) return x.subarray(r.start, r.start + r.count);
  return { t0: x.t0 + r.start * x.dt, dt: x.dt, off: x.off, length: Math.max(0, Math.min(r.count, x.length - r.start)) };
}

export function runSamples(y: Samples, r: SweepRun): Samples {
  const t = y as Float64Array | Float32Array;
  if (typeof t.subarray === 'function') return t.subarray(r.start, r.start + r.count);
  return Array.prototype.slice.call(y, r.start, r.start + r.count) as number[];
}

/** `computeWaveformMeasurements` of each chosen run in [lo, hi], in run order, each share weighted by its samples. */
export function* sweepTableSl(x: Times, y: Samples, runs: readonly SweepRun[], include?: readonly number[] | null, lo?: number, hi?: number): Sl<SweepRow[]> {
  const ids = chosenRuns(runs, include);
  const total = ids.reduce((s, i) => s + runs[i].count, 0) || 1;
  const rows: SweepRow[] = [];
  let done = 0;
  for (const i of ids) {
    const r = runs[i];
    const from = done / total;
    done += r.count;
    const m = yield* scaledProgress(measurementsSl(runTimes(x, r), runSamples(y, r), lo, hi), from, done / total);
    rows.push({ run: i, label: r.label, values: r.values.slice(), m });
  }
  return rows;
}
