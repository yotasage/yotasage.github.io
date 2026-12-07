/**
 * The data worker's job runner (P3b2; notes-P3a.md §2 "Analysis", §7 risk 1). A job is a generator that does a
 * bounded piece of work per `next()`; `slice()` runs the oldest job's steps for about `budgetMs` (6 ms; it stops before a
 * step that, judged by the job's recent steps, would end past the budget), then moves it to the back, so frames and
 * hover replies are served between slices. The judge is the longest recent step, decaying by a quarter per step
 * (P3b4): a job's steps differ where one pass ends and the next begins (a cheap tail, then a step that allocates or
 * first touches a new copy), and judging by the last step alone let such a slice run to 10–11 ms. The judge is never
 * below `reserveMs` (3 ms): the first step over a new array costs up to about 3 ms however cheap the ones before it
 * were, so a slice stops once less than that is left. `cancel` drops a job at once: it runs no further step. Results are kept in a
 * small cache by key (the key holds the dataset revision, which makes a hit exact). A step may yield a promise (E2d:
 * an export waiting for pdf-lib or a canvas's PNG encoding): the job is parked, off the queue, until it settles, then
 * queued again and `wake` is called so the owner schedules its drain.
 */

import type { Steps } from '../scene/steps';
import { setProgressSink, type ProgressCount } from './sliced';

/** An analysis job (never waits). */
export type JobGen = Generator<void, unknown, void>;

interface Running {
  job: number;
  key: string | null;
  gen: Steps<unknown>;
  done: (value: unknown) => void;
  fail: (err: unknown) => void;
  lastStepMs: number;
  /** The longest recent step, decaying by a quarter per step. */
  predictMs: number;
  /** O2b: the share done the job last reported (`reportProgress`), and the share last passed to `onProgress`. */
  progress: number;
  sentProgress: number;
  /** O3b: what the job counted with its last share (rows, items, bytes), sent with it. */
  count?: ProgressCount;
  /** O2e: runs before the others while it is queued (the frame's eye, core.ts `prepareEye`). */
  urgent: boolean;
}

/** O2b: `onProgress` hears a job's share done when it moved by this much since the last call (not for a finished job: its result follows). */
export const PROGRESS_STEP = 0.01;

export class JobQueue {
  private readonly cache = new Map<string, unknown>();
  private queue: Running[] = [];
  /** Jobs waiting for a promise they yielded. */
  private parked = new Set<Running>();
  /** Called when a parked job can run again. */
  wake: () => void = () => {};
  /** O2b: called after a slice in which the job reported progress (`reportProgress`) that moved by `PROGRESS_STEP`. */
  onProgress: (job: number, done: number, count?: ProgressCount) => void = () => {};
  /** Slices run, their longest and the steps run, for the checks. */
  slices = 0;
  maxSliceMs = 0;
  steps = 0;
  /** O3b: the harness's slow machine: ms of busy wait after every step (core.ts `slow`). */
  testStepMs = 0;
  /** O3b: the share done the last finished job had reported when it finished (not sent: its result follows), for the checks. */
  finishedProgress = 0;

  constructor(
    private readonly now: () => number,
    readonly budgetMs = 6,
    private readonly cacheSize = 32,
    readonly reserveMs = 3
  ) {}

  /** A job can run now. */
  get busy(): boolean {
    return this.queue.length > 0;
  }

  /** A job is queued or parked. */
  get pending(): boolean {
    return this.queue.length > 0 || this.parked.size > 0;
  }

  has(job: number): boolean {
    if (this.queue.some((r) => r.job === job)) return true;
    for (const r of this.parked) if (r.job === job) return true;
    return false;
  }

  /** The cached value for `key` (refreshed as most recent), or `undefined`. */
  cached(key: string): unknown {
    if (!this.cache.has(key)) return undefined;
    const v = this.cache.get(key);
    this.cache.delete(key);
    this.cache.set(key, v);
    return v;
  }

  private remember(key: string, value: unknown): void {
    this.cache.delete(key);
    this.cache.set(key, value);
    while (this.cache.size > this.cacheSize) this.cache.delete(this.cache.keys().next().value as string);
  }

  clearCache(): void {
    this.cache.clear();
  }

  /** Queues a job; an `urgent` one gets every slice while it is queued (the others wait; a parked one does not hold them). */
  start(job: number, key: string | null, gen: Steps<unknown>, done: (value: unknown) => void, fail: (err: unknown) => void, urgent = false): void {
    this.queue.push({ job, key, gen, done, fail, lastStepMs: 0, predictMs: 0, progress: 0, sentProgress: 0, urgent });
  }

  /** Drops the job; true when it was running. */
  cancel(job: number): boolean {
    const i = this.queue.findIndex((r) => r.job === job);
    let r: Running | undefined;
    if (i >= 0) [r] = this.queue.splice(i, 1);
    else {
      for (const p of this.parked) if (p.job === job) r = p;
      if (!r) return false;
      this.parked.delete(r);
    }
    try {
      r.gen.return(undefined);
    } catch {
      // A generator's finally block may throw; the job is gone either way.
    }
    return true;
  }

  /** Runs one slice of the oldest urgent job, else of the oldest job. */
  slice(): void {
    const u = this.queue.findIndex((q) => q.urgent);
    const r = u > 0 ? this.queue.splice(u, 1)[0] : this.queue.shift();
    if (!r) return;
    const t0 = this.now();
    let finished = false;
    let parked = false;
    const sinkWas = setProgressSink((f, c) => {
      r.progress = f;
      r.count = c;
    });
    try {
      for (;;) {
        const s0 = this.now();
        const step = r.gen.next();
        if (this.testStepMs > 0) for (const until = this.now() + this.testStepMs; this.now() < until; );
        const s1 = this.now();
        this.steps++;
        r.lastStepMs = s1 - s0;
        r.predictMs = Math.max(r.lastStepMs, r.predictMs * 0.75);
        if (step.done) {
          finished = true;
          this.finishedProgress = r.progress;
          if (r.key !== null) this.remember(r.key, step.value);
          r.done(step.value);
          break;
        }
        if (step.value) {
          parked = true;
          this.parked.add(r);
          const resume = () => {
            if (!this.parked.delete(r)) return; // cancelled meanwhile
            this.queue.push(r);
            this.wake();
          };
          (step.value as PromiseLike<unknown>).then(resume, resume);
          break;
        }
        if (s1 - t0 + Math.max(r.predictMs, this.reserveMs) > this.budgetMs) break;
      }
    } catch (err) {
      finished = true;
      r.fail(err);
    } finally {
      setProgressSink(sinkWas);
    }
    if (!finished && r.progress - r.sentProgress >= PROGRESS_STEP) {
      r.sentProgress = r.progress;
      this.onProgress(r.job, r.progress, r.count);
    }
    const ms = this.now() - t0;
    this.slices++;
    if (ms > this.maxSliceMs) this.maxSliceMs = ms;
    if (!finished && !parked) this.queue.push(r);
  }
}
