// The last minute of one quantity's readings, for a trend line (Instrument control's cards, C7). Framework-free: a
// ring of times and values in typed arrays, newest first by index `k`, so a minute at ten readings a second costs no
// allocation per reading. A reading of NaN (over range, an output that is off) is kept: it leaves a gap in the line.

/** How long a trend shows, and the pause between readings that breaks its line. */
export const TREND_SPAN_MS = 60_000;
export const TREND_GAP_MS = 3_000;

export class TrendRing {
  private readonly ts: Float64Array;
  private readonly vs: Float64Array;
  private readonly cap: number;
  private head = 0;
  private n = 0;
  private last = 0;

  /** `cap` readings at most (1 200: a minute at 20 a second). */
  constructor(cap = 1200) {
    this.cap = cap;
    this.ts = new Float64Array(cap);
    this.vs = new Float64Array(cap);
  }

  get size(): number {
    return this.n;
  }

  /** The time of the newest reading (0: none). */
  get lastT(): number {
    return this.last;
  }

  /** A reading by the time it was made (Unix ms). The same reading again, or an older one, is not kept. */
  push(t: number, v: number): boolean {
    if (!(t > this.last)) return false;
    this.last = t;
    this.ts[this.head] = t;
    this.vs[this.head] = v;
    this.head = this.head + 1 === this.cap ? 0 : this.head + 1;
    if (this.n < this.cap) this.n++;
    return true;
  }

  private at(k: number): number {
    const i = this.head - 1 - k;
    return i < 0 ? i + this.cap : i;
  }

  /** The `k`-th newest reading's time and value (k = 0: the newest). */
  t(k: number): number {
    return this.ts[this.at(k)];
  }

  v(k: number): number {
    return this.vs[this.at(k)];
  }

  /** How many of the newest readings were made at or after `start`. */
  within(start: number): number {
    let k = 0;
    while (k < this.n && this.ts[this.at(k)] >= start) k++;
    return k;
  }

  /** The lowest and highest finite value made at or after `start` into `out` [min, max]; false (and NaN) when none. */
  range(start: number, out: Float64Array | number[]): boolean {
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k < this.n; k++) {
      const i = this.at(k);
      if (this.ts[i] < start) break;
      const v = this.vs[i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (lo > hi) {
      out[0] = NaN;
      out[1] = NaN;
      return false;
    }
    out[0] = lo;
    out[1] = hi;
    return true;
  }

  clear(): void {
    this.head = 0;
    this.n = 0;
    this.last = 0;
  }
}
