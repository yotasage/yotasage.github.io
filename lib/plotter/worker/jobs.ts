/**
 * The data worker's job runner (P3b2; notes-P3a.md §2 "Analysis", §7 risk 1). A job is a generator that does a
 * bounded piece of work per `next()`; `slice()` runs the oldest job's steps for about `budgetMs` (6 ms; it stops before a
 * step that, judged by the last one, would end past the budget), then moves it to the back, so frames and hover
 * replies are served between slices. `cancel` drops a job at once: it runs no further step. Results are kept in a
 * small cache by key (the key holds the dataset revision, which makes a hit exact).
 */

export type JobGen = Generator<void, unknown, void>;

interface Running {
  job: number;
  key: string | null;
  gen: JobGen;
  done: (value: unknown) => void;
  fail: (err: unknown) => void;
  lastStepMs: number;
}

export class JobQueue {
  private readonly cache = new Map<string, unknown>();
  private queue: Running[] = [];
  /** Slices run, their longest and the steps run, for the checks. */
  slices = 0;
  maxSliceMs = 0;
  steps = 0;

  constructor(
    private readonly now: () => number,
    readonly budgetMs = 6,
    private readonly cacheSize = 32
  ) {}

  get busy(): boolean {
    return this.queue.length > 0;
  }

  has(job: number): boolean {
    return this.queue.some((r) => r.job === job);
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

  start(job: number, key: string | null, gen: JobGen, done: (value: unknown) => void, fail: (err: unknown) => void): void {
    this.queue.push({ job, key, gen, done, fail, lastStepMs: 0 });
  }

  /** Drops the job; true when it was running. */
  cancel(job: number): boolean {
    const i = this.queue.findIndex((r) => r.job === job);
    if (i < 0) return false;
    const [r] = this.queue.splice(i, 1);
    try {
      r.gen.return(undefined);
    } catch {
      // A generator's finally block may throw; the job is gone either way.
    }
    return true;
  }

  /** Runs one slice of the oldest job. */
  slice(): void {
    const r = this.queue.shift();
    if (!r) return;
    const t0 = this.now();
    let finished = false;
    try {
      for (;;) {
        const s0 = this.now();
        const step = r.gen.next();
        const s1 = this.now();
        this.steps++;
        r.lastStepMs = s1 - s0;
        if (step.done) {
          finished = true;
          if (r.key !== null) this.remember(r.key, step.value);
          r.done(step.value);
          break;
        }
        if (s1 - t0 + r.lastStepMs > this.budgetMs) break;
      }
    } catch (err) {
      finished = true;
      r.fail(err);
    }
    const ms = this.now() - t0;
    this.slices++;
    if (ms > this.maxSliceMs) this.maxSliceMs = ms;
    if (!finished) this.queue.push(r);
  }
}
