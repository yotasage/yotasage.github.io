/**
 * Resumable building blocks of the data worker's analysis jobs (P3b4). Each is a generator that runs the same
 * arithmetic, in the same order, as its one-step counterpart (`select.ts`, `measurements.ts`, `stats.ts`,
 * `curveFit.ts`), and yields after about `sliceStep()` elements of work, so `JobQueue` can serve frames and hover
 * between its steps. The state a loop carries between chunks is its own locals, so results are bit for bit the same.
 */

/** A resumable computation: `yield` between chunks, the result at the end. */
export type Sl<T> = Generator<void, T, void>;

/**
 * Elements per step: 2^15 keeps the heaviest loops (an exp, a cos and a sin per sample in the damped-sine fit) near
 * 1.5 ms and the light ones near 0.1 ms, so `JobQueue`'s 6 ms budget is overrun by at most one step.
 */
let step = 1 << 15;

export function sliceStep(): number {
  return step;
}

/** Sets the step (tests use tiny steps so chunk boundaries fall everywhere); returns the previous one. */
export function setSliceStep(n: number): number {
  const was = step;
  step = Math.max(1, Math.floor(n));
  return was;
}

/**
 * O2b: a job's share done (0–1). A resumable computation calls `reportProgress(f)` before a `yield` when it can tell
 * how far it is; `JobQueue` points the sink at the running job around each slice (`setProgressSink`) and the data core
 * posts `jobProgress` to the page. Without a sink (one-call drains, tests) it does nothing. Any job can report: O3's
 * site-wide indicator reads the same messages.
 */
/**
 * O3b: what a job has counted with its share, for the page's words ("rows 2.1 M of 10 M", "page items 1 200 of 4 800",
 * "12 of 40 MB"): `n` of `of` in `unit`; `sets` the datasets of an autosave restore.
 */
export interface ProgressCount {
  n: number;
  of: number;
  unit: 'bytes' | 'rows' | 'items';
  sets?: number;
}

export type ProgressSink = (f: number, count?: ProgressCount) => void;

let progressSink: ProgressSink | null = null;

export function reportProgress(f: number, count?: ProgressCount): void {
  if (progressSink) progressSink(f < 0 ? 0 : f > 1 ? 1 : f, count);
}

/** Sets where `reportProgress` goes (null: nowhere); returns the previous sink. */
export function setProgressSink(fn: ProgressSink | null): ProgressSink | null {
  const was = progressSink;
  progressSink = fn;
  return was;
}

/**
 * O2e: runs `g` (a computation that reports its own share done, 0–1) as the part [from, to] of the caller's progress:
 * around each of its steps `reportProgress` is pointed at the caller's sink, scaled. Its yields (a promise too) pass
 * through.
 */
export function* scaledProgress<T, Y>(g: Generator<Y, T, void>, from: number, to: number): Generator<Y, T, void> {
  const span = to - from;
  for (;;) {
    const outer = progressSink;
    const was = setProgressSink(outer ? (f, c) => outer(from + span * f, c) : null);
    let s: IteratorResult<Y, T>;
    try {
      s = g.next();
    } finally {
      setProgressSink(was);
    }
    if (s.done === true) {
      reportProgress(to);
      return s.value;
    }
    yield s.value as Y;
  }
}

/**
 * Runs `g`, reporting progress from `from` to `to` by its steps against `expectedSteps` (an estimate: work whose length
 * is not known in advance, such as a selection, never reports past 98 % of its share).
 */
export function* progressed<T>(g: Sl<T>, from: number, to: number, expectedSteps: number): Sl<T> {
  const span = to - from;
  const exp = Math.max(1, expectedSteps);
  let n = 0;
  for (;;) {
    const s = g.next();
    if (s.done) {
      reportProgress(to);
      return s.value;
    }
    n++;
    reportProgress(from + span * Math.min(0.98, n / exp));
    yield;
  }
}

/**
 * O3: `progressed` for a computation made of about `passes` passes over `n` elements, each a step per `per` elements
 * (`sliceStep()` by default): its share done is the steps it has taken against the steps those passes take.
 */
export function counted<T>(g: Sl<T>, from: number, to: number, passes: number, n: number, per = step): Sl<T> {
  return progressed(g, from, to, passes * Math.ceil(Math.max(1, n) / Math.max(1, per)));
}

/** `Float64Array.from(values)` in steps. */
export function* typedCopy(values: ArrayLike<number>, n = values.length): Sl<Float64Array> {
  const out = new Float64Array(n);
  const st = step;
  for (let s = 0; s < n; s += st) {
    const e = Math.min(n, s + st);
    for (let i = s; i < e; i++) out[i] = values[i];
    if (e < n) yield;
  }
  return out;
}

/** `a.slice(0, k)` in steps. */
export function* prefixCopy(a: Float64Array, k: number): Sl<Float64Array> {
  const out = new Float64Array(k);
  const st = step;
  for (let s = 0; s < k; s += st) {
    const e = Math.min(k, s + st);
    out.set(a.subarray(s, e), s);
    if (e < k) yield;
  }
  return out;
}

/** Where a Hoare partition stopped: its two indices and the part of the loop body it was in. */
interface Partition {
  i: number;
  j: number;
  /** 0: the loop test, 1: the scan from the left, 2: the scan from the right, then the swap. */
  phase: 0 | 1 | 2;
}

/**
 * Runs `selectKth`'s partition loop (`while (i <= j) { scan i; scan j; swap }`) for at most about `work` elements,
 * counting inside the scans too (after earlier selections a range is partly ordered and one scan can cross millions
 * of elements), and stops exactly where the loop was, to go on with the next call. True when the loop has ended.
 * A plain function, not a generator: its scans run as fast as `selectKth`'s.
 */
function partitionSome(a: Float64Array, pivot: number, p: Partition, work: number): boolean {
  let { i, j, phase } = p;
  let w = work;
  for (;;) {
    if (phase === 0) {
      if (!(i <= j)) break;
      phase = 1;
    }
    if (phase === 1) {
      const i0 = i;
      const lim = i + w;
      while (i < lim && a[i] < pivot) i++;
      w -= i - i0;
      if (a[i] < pivot) break;
      phase = 2;
    }
    const j0 = j;
    const lim = j - w;
    while (j > lim && a[j] > pivot) j--;
    w -= j0 - j;
    if (a[j] > pivot) break;
    if (i <= j) {
      const t = a[i];
      a[i] = a[j];
      a[j] = t;
      i++;
      j--;
    }
    phase = 0;
    if (--w <= 0) break;
  }
  p.i = i;
  p.j = j;
  p.phase = phase;
  return phase === 0 && !(i <= j);
}

/**
 * `selectKth` (select.ts) as a resumable computation: the same median-of-three Hoare partitions in the same order,
 * so `a` ends up in the same order and the same value is returned. The partition yields after about a step of
 * elements scanned, also inside a scan. The typed sort that finishes a short range, or one that stopped shrinking (an adversarial order,
 * which needs about 2·log2 n bad pivots in a row), is one step, as in the one-step function.
 */
export function* selectKthSl(a: Float64Array, k: number, lo = 0, hi = a.length - 1): Sl<number> {
  let budget = 2 * Math.ceil(Math.log2(hi - lo + 2)) + 8;
  const st = step;
  while (hi > lo) {
    if (hi - lo < 24 || budget-- <= 0) {
      a.subarray(lo, hi + 1).sort();
      return a[k];
    }
    const x = a[lo];
    const y = a[(lo + hi) >>> 1];
    const z = a[hi];
    const pivot = x < y ? (y < z ? y : x < z ? z : x) : x < z ? x : y < z ? z : y;
    const p: Partition = { i: lo, j: hi, phase: 0 };
    while (!partitionSome(a, pivot, p, st)) yield;
    const { i, j } = p;
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else return a[k];
  }
  return a[k];
}

/** `orderStatistics` (select.ts) as a resumable computation. */
export function* orderStatisticsSl(a: Float64Array, indices: number[]): Sl<Map<number, number>> {
  const out = new Map<number, number>();
  const ks = [...new Set(indices)].filter((k) => k >= 0 && k < a.length).sort((p, q) => p - q);
  let lo = 0;
  for (const k of ks) {
    out.set(k, yield* selectKthSl(a, k, lo, a.length - 1));
    lo = k + 1;
  }
  return out;
}

/** `quantiles` (select.ts) as a resumable computation; reorders `a`. */
export function* quantilesSl(a: Float64Array, ps: number[]): Sl<number[]> {
  if (a.length === 0) return ps.map(() => Number.NaN);
  const idx: number[] = [];
  for (const p of ps) {
    const at = p * (a.length - 1);
    idx.push(Math.floor(at), Math.ceil(at));
  }
  const v = yield* orderStatisticsSl(a, idx);
  return ps.map((p) => {
    const at = p * (a.length - 1);
    const lo = Math.floor(at);
    const hi = Math.ceil(at);
    const vl = v.get(lo) as number;
    if (lo === hi) return vl;
    const frac = at - lo;
    return vl * (1 - frac) + (v.get(hi) as number) * frac;
  });
}

/** `medianUpper` (measurements.ts): `sorted[floor(n / 2)]` of the values. */
export function* medianUpperSl(values: ArrayLike<number>, n = values.length): Sl<number> {
  const a = yield* typedCopy(values, n);
  return yield* selectKthSl(a, n >> 1);
}

/** Runs a resumable computation to its end in one call (the one-step form of an `Sl`). */
export function drain<T>(g: Sl<T>): T {
  for (;;) {
    const s = g.next();
    if (s.done) return s.value;
  }
}
