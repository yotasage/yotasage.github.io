// How fast a debug file grows, for "holds about N hours at this rate" (G9a, docs/debug-log/plan.md "Keeping faults on
// long runs": each cap shown as hours or days at the current rate). A file's growth is read from its stored bytes
// counted with what its cap removed (stored + dropped stored: a total that grows as lines are written and falls back a
// little when a closed part is compressed), sampled at most every `everyMs`, over the last `spanMs`: the rate is the
// stored bytes an hour that the cap has to hold. A part not yet compressed counts plain, so the rate errs on the safe
// side until the parts written in the span are compressed. Framework-free; times are DebugClock ms.

export interface RateOptions {
  /** The span the rate is read over (default an hour). */
  spanMs?: number;
  /** A sample at most this often (default 10 s). */
  everyMs?: number;
  /** No rate before this much of a span (default a minute). */
  minMs?: number;
}

const HOUR = 3_600_000;

export class RateMeter {
  readonly spanMs: number;
  readonly everyMs: number;
  readonly minMs: number;
  /** Samples every `everyMs` (from `head` on), and the newest total read. */
  private readonly ts: number[] = [];
  private readonly vs: number[] = [];
  private head = 0;
  private lastT = NaN;
  private lastV = 0;

  constructor(o: RateOptions = {}) {
    this.spanMs = o.spanMs ?? HOUR;
    this.everyMs = o.everyMs ?? 10_000;
    this.minMs = o.minMs ?? 60_000;
  }

  /** The file's total now (stored + dropped stored). Cheap when called more often than `everyMs`. */
  sample(t: number, total: number): void {
    this.lastT = t;
    this.lastV = total;
    const n = this.ts.length;
    if (n > this.head && t - this.ts[n - 1] < this.everyMs) return;
    this.ts.push(t);
    this.vs.push(total);
    // Keep one sample at or before the span's start, so a full span reads over all of it.
    while (this.head + 1 < this.ts.length && this.ts[this.head + 1] <= t - this.spanMs) this.head++;
    if (this.head > 1024) {
      this.ts.splice(0, this.head);
      this.vs.splice(0, this.head);
      this.head = 0;
    }
  }

  /** Stored bytes an hour from the span's start to the newest total, or null with less than `minMs` of it. A total
   * that fell over the span (compression caught up) reads as 0. */
  perHour(): number | null {
    const dt = this.spanNow();
    if (dt < this.minMs || dt <= 0) return null;
    return Math.max(0, ((this.lastV - this.vs[this.base()]) / dt) * HOUR);
  }

  /** The span the rate is read over now (ms; 0 before any sample). */
  spanNow(): number {
    return this.ts.length > this.head ? this.lastT - this.ts[this.base()] : 0;
  }

  reset(): void {
    this.ts.length = 0;
    this.vs.length = 0;
    this.head = 0;
    this.lastT = NaN;
    this.lastV = 0;
  }

  /** The newest sample at or before the span's start, else the oldest kept. */
  private base(): number {
    let i = this.head;
    const from = this.lastT - this.spanMs;
    while (i + 1 < this.ts.length && this.ts[i + 1] <= from) i++;
    return i;
  }
}

/** How long `cap` stored bytes hold at `perHour` (ms), counting what is stored now: null without a rate or with none. */
export function holdsMs(cap: number, perHour: number | null): number | null {
  if (perHour === null || !(perHour > 0)) return null;
  return (cap / perHour) * HOUR;
}
