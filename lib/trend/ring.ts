// One quantity's readings for a trend line (Instrument control's cards, C7). Framework-free. Steps C7a, C7b held the
// last minute; C7c holds a chosen length (one minute to a day) of a meter at its fastest rate, so the points are kept
// compactly: times and values in two `Float64Array`s used as a ring that grows by doubling as needed (no object per
// reading, no allocation per reading once grown), with a summary per block of 64 readings (min, max, sum, finite
// count, break) so the window's figures and the per-pixel-column min–max of a long span cost a pass over the blocks,
// not over every reading. Readings older than the length are dropped as new ones come; a length made shorter drops
// them at once and gives the memory back. A reading of NaN (over range, an output that is off) is kept: it breaks
// the line.

/** How long a trend shows until the visitor chooses (C7c: 1 to 1 440 minutes), and the pause that breaks its line. */
export const TREND_SPAN_MS = 60_000;
export const TREND_SPAN_MAX_MS = 24 * 3_600_000;
export const TREND_GAP_MS = 3_000;

const SHIFT = 6;
/** Readings per block summary. */
export const TREND_BLOCK = 1 << SHIFT;
const LOW = TREND_BLOCK - 1;
/** The smallest ring and the largest: 2^21 readings is a day at 24 a second (a meter's fastest is 5 a second). */
export const TREND_CAP_MIN = 256;
export const TREND_CAP_MAX = 1 << 21;

/** The figures of an aggregate over a run of readings (`agg`): kept in module scratch, no allocation per call. */
const A = { lo: Infinity, hi: -Infinity, sum: 0, n: 0, brk: 0 };

export class TrendRing {
  private ts: Float64Array;
  private vs: Float64Array;
  private cap: number;
  private mask: number;
  private bMin: Float64Array;
  private bMax: Float64Array;
  private bSum: Float64Array;
  private bN: Uint8Array;
  private bBrk: Uint8Array;
  private bMask: number;
  /** Sequence numbers (one per reading ever kept): the oldest held, and one past the newest. */
  private s0 = 0;
  private s1 = 0;
  private last = 0;
  private spanMs: number;
  private readonly capMax: number;

  /** `spanMs`: how long readings are kept, measured back from the newest; `capMax` (a power of two, for tests): the
   * most readings it grows to, after which the oldest is dropped for each new one. */
  constructor(spanMs = TREND_SPAN_MS, capMax = TREND_CAP_MAX) {
    this.spanMs = clampSpan(spanMs);
    this.capMax = Math.max(TREND_CAP_MIN, Math.min(TREND_CAP_MAX, capMax));
    this.cap = TREND_CAP_MIN;
    this.mask = this.cap - 1;
    this.ts = new Float64Array(this.cap);
    this.vs = new Float64Array(this.cap);
    const nb = this.cap >> SHIFT;
    this.bMask = nb - 1;
    this.bMin = new Float64Array(nb);
    this.bMax = new Float64Array(nb);
    this.bSum = new Float64Array(nb);
    this.bN = new Uint8Array(nb);
    this.bBrk = new Uint8Array(nb);
  }

  get size(): number {
    return this.s1 - this.s0;
  }

  /** The time of the newest reading (0: none). */
  get lastT(): number {
    return this.last;
  }

  get span(): number {
    return this.spanMs;
  }

  /** How many readings the ring has room for now. */
  get capacity(): number {
    return this.cap;
  }

  /** The memory held, in bytes (times, values and the block summaries). */
  get bytes(): number {
    return this.cap * 16 + (this.cap >> SHIFT) * 26;
  }

  /** A reading by the time it was made (Unix ms). The same reading again, or an older one, is not kept. */
  push(t: number, v: number): boolean {
    if (!(t > this.last)) return false;
    const prevT = this.last;
    const had = this.s1 > this.s0;
    this.last = t;
    // Readings older than the length go first (from the oldest), then the ring grows if it is still full.
    const cut = t - this.spanMs;
    while (this.s0 < this.s1 && this.ts[this.s0 & this.mask] < cut) this.s0++;
    if (this.s1 - this.s0 === this.cap) {
      if (this.cap < this.capMax) this.resize(this.cap * 2);
      else this.s0++;
    }
    const s = this.s1++;
    this.ts[s & this.mask] = t;
    this.vs[s & this.mask] = v;
    const b = (s >> SHIFT) & this.bMask;
    if ((s & LOW) === 0) {
      this.bMin[b] = Infinity;
      this.bMax[b] = -Infinity;
      this.bSum[b] = 0;
      this.bN[b] = 0;
      this.bBrk[b] = 0;
    }
    if (v === v) {
      if (v < this.bMin[b]) this.bMin[b] = v;
      if (v > this.bMax[b]) this.bMax[b] = v;
      this.bSum[b] += v;
      this.bN[b]++;
    } else this.bBrk[b] = 1;
    if (had) {
      const pv = this.vs[(s - 1) & this.mask];
      if (t - prevT > TREND_GAP_MS || pv !== pv) this.bBrk[b] = 1;
    }
    return true;
  }

  /** A new length: a shorter one drops the older readings at once and gives back the room it no longer needs. */
  setSpan(ms: number): void {
    const span = clampSpan(ms);
    if (span === this.spanMs) return;
    this.spanMs = span;
    if (this.s1 === this.s0) return;
    const cut = this.last - span;
    while (this.s0 < this.s1 && this.ts[this.s0 & this.mask] < cut) this.s0++;
    const n = this.s1 - this.s0;
    let want = TREND_CAP_MIN;
    while (want < n * 2) want *= 2;
    if (want < this.cap) this.resize(want);
  }

  /** Moves the held readings and their blocks to rings of `cap` (a power of two that holds them). */
  private resize(cap: number): void {
    const mask = cap - 1;
    const ts = new Float64Array(cap);
    const vs = new Float64Array(cap);
    for (let s = this.s0; s < this.s1; s++) {
      ts[s & mask] = this.ts[s & this.mask];
      vs[s & mask] = this.vs[s & this.mask];
    }
    const nb = cap >> SHIFT;
    const bMask = nb - 1;
    const bMin = new Float64Array(nb);
    const bMax = new Float64Array(nb);
    const bSum = new Float64Array(nb);
    const bN = new Uint8Array(nb);
    const bBrk = new Uint8Array(nb);
    // Every block with a reading held (a partly dropped one is never read as a whole, see `agg`).
    if (this.s1 > this.s0) {
      for (let b = this.s0 >> SHIFT; b <= (this.s1 - 1) >> SHIFT; b++) {
        const o = b & this.bMask;
        const n = b & bMask;
        bMin[n] = this.bMin[o];
        bMax[n] = this.bMax[o];
        bSum[n] = this.bSum[o];
        bN[n] = this.bN[o];
        bBrk[n] = this.bBrk[o];
      }
    }
    this.ts = ts;
    this.vs = vs;
    this.cap = cap;
    this.mask = mask;
    this.bMin = bMin;
    this.bMax = bMax;
    this.bSum = bSum;
    this.bN = bN;
    this.bBrk = bBrk;
    this.bMask = bMask;
  }

  private at(k: number): number {
    return (this.s1 - 1 - k) & this.mask;
  }

  /** The `k`-th newest reading's time and value (k = 0: the newest). */
  t(k: number): number {
    return this.ts[this.at(k)];
  }

  v(k: number): number {
    return this.vs[this.at(k)];
  }

  /** The sequence number of the first reading made at or after `start` (`s1` when none): a binary search. */
  private seqAt(start: number): number {
    let lo = this.s0;
    let hi = this.s1;
    while (lo < hi) {
      const mid = lo + Math.floor((hi - lo) / 2);
      if (this.ts[mid & this.mask] < start) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** How many of the newest readings were made at or after `start`. */
  within(start: number): number {
    return this.s1 - this.seqAt(start);
  }

  /** Whether the line breaks just before reading `s`: a pause over 3 s, or a NaN, since the one before. */
  private breaksAt(s: number): boolean {
    if (s <= this.s0) return false;
    const m = this.mask;
    const pv = this.vs[(s - 1) & m];
    return this.ts[s & m] - this.ts[(s - 1) & m] > TREND_GAP_MS || pv !== pv;
  }

  /** min, max, sum and count of the finite values of readings `a` to `e` (sequence numbers, `e` not included) into
   * `A`, and whether the line breaks in them (a NaN, or a pause over 3 s between two of them). Whole blocks from their
   * summaries, the ends reading by reading. */
  private agg(a: number, e: number): void {
    let lo = Infinity;
    let hi = -Infinity;
    let sum = 0;
    let n = 0;
    let brk = 0;
    let s = a;
    const vs = this.vs;
    const m = this.mask;
    while (s < e) {
      if ((s & LOW) === 0 && s + TREND_BLOCK <= e) {
        const b = (s >> SHIFT) & this.bMask;
        if (this.bN[b] > 0) {
          if (this.bMin[b] < lo) lo = this.bMin[b];
          if (this.bMax[b] > hi) hi = this.bMax[b];
          sum += this.bSum[b];
          n += this.bN[b];
        }
        // A block's break counts its first reading's pause from the one before: that one is in the run unless the
        // block starts it, so the first block's own first pause is looked at alone.
        if (this.bBrk[b] !== 0) {
          if (s > a) brk = 1;
          else if (this.bN[b] < TREND_BLOCK) brk = 1;
          else for (let q = s + 1; q < s + TREND_BLOCK; q++) if (this.breaksAt(q)) { brk = 1; break; }
        }
        s += TREND_BLOCK;
        continue;
      }
      const v = vs[s & m];
      if (v === v) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
        sum += v;
        n++;
      } else brk = 1;
      if (s > a && this.breaksAt(s)) brk = 1;
      s++;
    }
    A.lo = lo;
    A.hi = hi;
    A.sum = sum;
    A.n = n;
    A.brk = brk;
  }

  /** The lowest and highest finite value made at or after `start` into `out` [min, max]; false (and NaN) when none. */
  range(start: number, out: Float64Array | number[]): boolean {
    this.agg(this.seqAt(start), this.s1);
    if (A.n === 0) {
      out[0] = NaN;
      out[1] = NaN;
      return false;
    }
    out[0] = A.lo;
    out[1] = A.hi;
    return true;
  }

  /**
   * The figures of the readings made at or after `start` (step C7b, the Detailed card) into `out`: [0] the readings
   * (NaN ones too: a reading over range is still a reading), [1] the finite ones, [2] min, [3] max, [4] mean of the
   * finite ones (NaN when none), [5] the rate in readings a second over the time they span (NaN under two readings).
   * From the block summaries: a day of readings costs a pass over its blocks.
   */
  stats(start: number, out: Float64Array | number[]): void {
    const a = this.seqAt(start);
    const n = this.s1 - a;
    this.agg(a, this.s1);
    const f = A.n;
    out[0] = n;
    out[1] = f;
    out[2] = f > 0 ? A.lo : NaN;
    out[3] = f > 0 ? A.hi : NaN;
    out[4] = f > 0 ? A.sum / f : NaN;
    const first = n > 0 ? this.ts[a & this.mask] : 0;
    out[5] = n > 1 && this.last > first ? ((n - 1) * 1000) / (this.last - first) : NaN;
  }

  /**
   * The window from `start` to `end` cut into `cols` columns of equal time (one per pixel of a long span's plot): per
   * column the lowest and highest finite value and the first and last finite value (NaN in all four when it has
   * none), and whether the line breaks in it or just before its first reading (`brk`, 1). Returns how many readings
   * the window holds. One pass from the window's first reading: a block of 64 that falls inside one column is taken
   * from its summary, the others reading by reading.
   */
  columns(start: number, end: number, cols: number, lo: Float64Array, hi: Float64Array, first: Float64Array, last: Float64Array, brk: Uint8Array): number {
    const a0 = this.seqAt(start);
    const w = (end - start) / cols;
    const m = this.mask;
    const ts = this.ts;
    const vs = this.vs;
    const s1 = this.s1;
    const s0 = this.s0;
    const bMin = this.bMin;
    const bMax = this.bMax;
    const bN = this.bN;
    const bBrk = this.bBrk;
    const bMask = this.bMask;
    let c = 0;
    let edge = cols > 1 ? start + w : Infinity;
    let cLo = Infinity;
    let cHi = -Infinity;
    let cFirst = NaN;
    let cLast = NaN;
    let cBrk = 0;
    let any = false;
    let prevT = a0 > s0 ? ts[(a0 - 1) & m] : NaN;
    let prevV = a0 > s0 ? vs[(a0 - 1) & m] : 0;
    let s = a0;
    while (s < s1) {
      const t = ts[s & m];
      if (t >= edge) {
        // Close this column (and any empty ones after it) up to the one this reading falls in.
        lo[c] = any ? cLo : NaN;
        hi[c] = any ? cHi : NaN;
        first[c] = cFirst;
        last[c] = cLast;
        brk[c] = cBrk;
        c++;
        while (c < cols - 1 && t >= start + (c + 1) * w) {
          lo[c] = hi[c] = first[c] = last[c] = NaN;
          brk[c] = 0;
          c++;
        }
        edge = c < cols - 1 ? start + (c + 1) * w : Infinity;
        cLo = Infinity;
        cHi = -Infinity;
        cFirst = cLast = NaN;
        cBrk = 0;
        any = false;
      }
      if ((s & LOW) === 0 && s + TREND_BLOCK <= s1 && ts[(s + LOW) & m] < edge) {
        // A whole block in this column: its summary, and its first and last finite readings.
        const b = (s >> SHIFT) & bMask;
        if (bBrk[b] !== 0) {
          if (s > s0 || bN[b] < TREND_BLOCK) cBrk = 1;
          else for (let q = s + 1; q < s + TREND_BLOCK; q++) if (this.breaksAt(q)) { cBrk = 1; break; }
        }
        if (bN[b] > 0) {
          if (bMin[b] < cLo) cLo = bMin[b];
          if (bMax[b] > cHi) cHi = bMax[b];
          if (!any) {
            let q = s;
            while (vs[q & m] !== vs[q & m]) q++;
            cFirst = vs[q & m];
          }
          let q = s + LOW;
          while (vs[q & m] !== vs[q & m]) q--;
          cLast = vs[q & m];
          any = true;
        }
        prevT = ts[(s + LOW) & m];
        prevV = vs[(s + LOW) & m];
        s += TREND_BLOCK;
        continue;
      }
      const v = vs[s & m];
      if (v === v) {
        if (v < cLo) cLo = v;
        if (v > cHi) cHi = v;
        if (!any) cFirst = v;
        cLast = v;
        any = true;
      } else cBrk = 1;
      if (prevT === prevT && (t - prevT > TREND_GAP_MS || prevV !== prevV)) cBrk = 1;
      prevT = t;
      prevV = v;
      s++;
    }
    lo[c] = any ? cLo : NaN;
    hi[c] = any ? cHi : NaN;
    first[c] = cFirst;
    last[c] = cLast;
    brk[c] = cBrk;
    for (c++; c < cols; c++) {
      lo[c] = hi[c] = first[c] = last[c] = NaN;
      brk[c] = 0;
    }
    return s1 - a0;
  }

  /** Every reading dropped and the room given back. */
  clear(): void {
    this.s0 = 0;
    this.s1 = 0;
    this.last = 0;
    if (this.cap > TREND_CAP_MIN) this.resize(TREND_CAP_MIN);
  }
}

function clampSpan(ms: number): number {
  return ms === ms && ms >= TREND_SPAN_MS ? Math.min(ms, TREND_SPAN_MAX_MS) : TREND_SPAN_MS;
}
