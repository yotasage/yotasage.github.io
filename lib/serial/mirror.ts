// The page's mirror of one source's line store in the worker (S4b, D62): S2b's RowSource over the batches. Every kept
// line's flags are held (2 bytes a line: bookmarks and Next/Previous by flag work at once); the rows themselves (text,
// times, runs, device times) are held for the newest lines the batches bring and for the blocks the view asks for with
// `want`, at most `maxBlocks` blocks of 4096 lines, the least recently drawn dropped first. A row not held reads as
// `has(n) === false` and the view draws a placeholder until the worker's `rows` reply comes (one round trip, < 1 frame).

import type { LineRuns, RowSource } from './view/source';
import { mergeRows, rowsMemory } from './worker/rows';
import type { PartialRow, Rows, SourceBatch, SourceCounters, SourceEvent, SourceState } from './worker/protocol';

const LINES = 4096;
const utf8 = new TextDecoder('utf-8');
const EMPTY = new Uint16Array(0);
const NO_RUNS: LineRuns = { at: EMPTY, style: EMPTY };

interface Cached {
  rows: Rows;
  used: number;
}

/** A full block keeps no spare room (its text and runs grew by doubling while it filled). */
function trim(r: Rows): void {
  const t = r.start[r.count], q = r.runFirst[r.count];
  if (r.text.length > t + (t >> 4)) r.text = r.text.slice(0, t);
  if (r.runAt.length > q + (q >> 4) + 16) {
    r.runAt = r.runAt.slice(0, q);
    r.runStyle = r.runStyle.slice(0, q);
  }
}

export interface MirrorOptions {
  /** Row blocks held (default 64 = 262 144 lines, about 25 MB of 80-character lines); Infinity mirrors everything. */
  maxBlocks?: number;
  /** Asks the worker for lines [from, to) (block-aligned). */
  request?: (from: number, to: number) => void;
}

export class SourceMirror implements RowSource {
  first = 0;
  end = 0;
  version = 0;
  oldest = NaN;
  /** The open line, or null. */
  partial: PartialRow | null = null;
  state: SourceState = { kind: 'closed' };
  counters: SourceCounters | null = null;
  /** The style table (ansi.ts values): index = style id. */
  styles = { size: 1, fg: new Uint32Array(64), bg: new Uint32Array(64), attrs: new Uint16Array(64) };
  maxBlocks: number;
  request: ((from: number, to: number) => void) | null;
  /** Bumped by `reset` (a restarted worker): replies of an older generation are dropped. */
  generation = 0;

  private flagBlocks: Uint16Array[] = [];
  private flagHead = 0;
  private readonly cache = new Map<number, Cached>();
  private readonly pending = new Set<number>();
  private tick = 0;
  private lastNo = -1;
  private lastRows: Rows | null = null;

  constructor(readonly id: string, o: MirrorOptions = {}) {
    this.maxBlocks = o.maxBlocks ?? 64;
    this.request = o.request ?? null;
  }

  // --- RowSource ------------------------------------------------------------------------------------------------------

  get size(): number {
    return this.end - this.first;
  }

  get dropped(): number {
    return this.first;
  }

  private rowsOf(n: number): Rows | null {
    const no = Math.floor(n / LINES);
    if (no === this.lastNo) return this.lastRows;
    const c = this.cache.get(no);
    this.lastNo = no;
    this.lastRows = c ? c.rows : null;
    if (c) c.used = this.tick;
    return this.lastRows;
  }

  has(n: number): boolean {
    if (n < this.first || n >= this.end) return false;
    const r = this.rowsOf(n);
    return r !== null && n >= r.base && n < r.base + r.count;
  }

  text(n: number): string {
    const r = this.rowsOf(n)!;
    const i = n - r.base;
    return utf8.decode(r.text.subarray(r.start[i], r.start[i + 1] - 1));
  }

  /** UTF-8 bytes of line n (without its line end), a view: read before the next batch. */
  bytes(n: number): Uint8Array {
    const r = this.rowsOf(n)!;
    const i = n - r.base;
    return r.text.subarray(r.start[i], r.start[i + 1] - 1);
  }

  time(n: number): number {
    const r = this.rowsOf(n)!;
    return r.time[n - r.base];
  }

  endTime(n: number): number {
    const r = this.rowsOf(n)!;
    return r.time[n - r.base] + r.span[n - r.base];
  }

  deviceTime(n: number): number {
    const r = this.rowsOf(n)!;
    return r.dev ? r.dev[n - r.base] : NaN;
  }

  flags(n: number): number {
    const b = this.flagBlocks[Math.floor(n / LINES) - this.flagHead];
    return b ? b[n % LINES] : 0;
  }

  runs(n: number): LineRuns {
    const r = this.rowsOf(n)!;
    const i = n - r.base;
    const r0 = r.runFirst[i], r1 = r.runFirst[i + 1];
    return r0 === r1 ? NO_RUNS : { at: r.runAt.subarray(r0, r1), style: r.runStyle.subarray(r0, r1) };
  }

  oldestTime(): number {
    return this.size > 0 ? this.oldest : NaN;
  }

  findFlag(from: number, mask: number, dir: 1 | -1): number {
    const fb = this.flagBlocks, head = this.flagHead;
    if (dir > 0) {
      for (let n = Math.max(from, this.first); n < this.end; ) {
        const no = Math.floor(n / LINES), b = fb[no - head], base = no * LINES, top = Math.min(LINES, this.end - base);
        for (let i = n - base; i < top; i++) if (b[i] & mask) return base + i;
        n = base + LINES;
      }
    } else {
      for (let n = Math.min(from, this.end - 1); n >= this.first; ) {
        const no = Math.floor(n / LINES), b = fb[no - head], base = no * LINES, lo = Math.max(0, this.first - base);
        for (let i = n - base; i >= lo; i--) if (b[i] & mask) return base + i;
        n = base - 1;
      }
    }
    return -1;
  }

  want(from: number, to: number): void {
    from = Math.max(from, this.first);
    to = Math.min(to, this.end);
    if (to <= from || !this.request) return;
    for (let no = Math.floor(from / LINES), last = Math.floor((to - 1) / LINES); no <= last; no++) {
      const base = no * LINES;
      const a = Math.max(from, base), b = Math.min(to, base + LINES);
      const c = this.cache.get(no);
      if (c && a >= c.rows.base && b <= c.rows.base + c.rows.count) {
        c.used = this.tick;
        continue;
      }
      if (this.pending.has(no)) continue;
      this.pending.add(no);
      this.request(Math.max(base, this.first), Math.min(base + LINES, this.end));
    }
  }

  // --- the page's own changes ---------------------------------------------------------------------------------------

  /** Sets or clears flag bits locally (the client also tells the worker). */
  setFlags(n: number, mask: number, on: boolean): void {
    if (n < this.first || n >= this.end) return;
    const b = this.flagBlocks[Math.floor(n / LINES) - this.flagHead];
    const i = n % LINES;
    b[i] = on ? b[i] | mask : b[i] & ~mask;
    this.version++;
  }

  /** Memory held by rows and flags (bytes). */
  memory(): number {
    let m = this.flagBlocks.length * LINES * 2;
    for (const c of this.cache.values()) m += rowsMemory(c.rows);
    return m;
  }

  get cachedBlocks(): number {
    return this.cache.size;
  }

  /** Forgets everything (a restarted worker numbers lines from 0 again). */
  reset(): void {
    this.first = this.end = 0;
    this.flagBlocks = [];
    this.flagHead = 0;
    this.cache.clear();
    this.pending.clear();
    this.partial = null;
    this.oldest = NaN;
    this.styles = { size: 1, fg: new Uint32Array(64), bg: new Uint32Array(64), attrs: new Uint16Array(64) };
    this.lastNo = -1;
    this.lastRows = null;
    this.generation++;
    this.version++;
  }

  // --- batches and replies ---------------------------------------------------------------------------------------------

  /** Applies the source's share of a batch; returns its events. */
  apply(b: SourceBatch): SourceEvent[] | undefined {
    this.tick++;
    this.setRange(b.first, b.end);
    this.oldest = b.oldest;
    if (b.flags) this.putFlags(b.flags.from, b.flags.data);
    if (b.rows) this.putRows(b.rows, true);
    if (b.partial !== undefined) this.partial = b.partial;
    if (b.styles) this.putStyles(b.styles);
    if (b.state) this.state = b.state;
    this.counters = b.counters;
    this.evict();
    this.version++;
    return b.events;
  }

  /** A `rows` reply to a request for lines from `asked`. */
  applyRows(asked: number, rows: Rows | null, first: number): void {
    this.pending.delete(Math.floor(asked / LINES));
    if (first > this.first) this.setRange(first, this.end);
    if (rows && rows.count > 0) {
      this.putRows(rows, false);
      this.evict();
    }
    this.version++;
  }

  private setRange(first: number, end: number): void {
    if (first > this.first) {
      this.first = first;
      const headNo = Math.floor(first / LINES);
      if (headNo > this.flagHead) {
        this.flagBlocks.splice(0, Math.min(headNo - this.flagHead, this.flagBlocks.length));
        this.flagHead = headNo;
      }
      for (const no of this.cache.keys()) if ((no + 1) * LINES <= first) this.cache.delete(no);
      for (const no of this.pending) if ((no + 1) * LINES <= first) this.pending.delete(no);
      this.lastNo = -1;
    }
    if (end > this.end) this.end = end;
    if (this.end < this.first) this.end = this.first;
    const need = this.end > 0 ? Math.floor((this.end - 1) / LINES) + 1 - this.flagHead : 0;
    while (this.flagBlocks.length < need) this.flagBlocks.push(new Uint16Array(LINES));
  }

  private putFlags(from: number, data: Uint16Array): void {
    for (let k = 0; k < data.length; ) {
      const n = from + k;
      if (n < this.first) {
        k += this.first - n;
        continue;
      }
      const no = Math.floor(n / LINES), i = n - no * LINES, m = Math.min(LINES - i, data.length - k);
      const blk = this.flagBlocks[no - this.flagHead];
      if (blk) blk.set(data.subarray(k, k + m), i);
      k += m;
    }
  }

  private putRows(r: Rows, withFlags: boolean): void {
    if (withFlags) this.putFlags(r.base, r.flags);
    const to = r.base + r.count;
    for (let n = Math.max(r.base, this.first); n < to; ) {
      const no = Math.floor(n / LINES), top = Math.min(to, (no + 1) * LINES);
      const c = this.cache.get(no);
      const merged = mergeRows(c ? c.rows : null, r, n, top, LINES);
      if (merged.count === LINES || top === (no + 1) * LINES) trim(merged);
      if (c) {
        c.rows = merged;
        c.used = this.tick;
      } else this.cache.set(no, { rows: merged, used: this.tick });
      n = top;
    }
    this.lastNo = -1;
  }

  private putStyles(s: NonNullable<SourceBatch['styles']>): void {
    const st = this.styles;
    const size = s.from + s.fg.length;
    if (size > st.fg.length) {
      const cap = Math.max(size, st.fg.length * 2);
      const fg = new Uint32Array(cap), bg = new Uint32Array(cap), at = new Uint16Array(cap);
      fg.set(st.fg);
      bg.set(st.bg);
      at.set(st.attrs);
      st.fg = fg;
      st.bg = bg;
      st.attrs = at;
    }
    st.fg.set(s.fg, s.from);
    st.bg.set(s.bg, s.from);
    st.attrs.set(s.attrs, s.from);
    st.size = Math.max(st.size, size);
  }

  private evict(): void {
    const over = this.cache.size - this.maxBlocks;
    if (over <= 0) return;
    const tail = Math.floor((this.end - 1) / LINES);
    const list = [...this.cache].filter(([no]) => no !== tail).sort((a, b) => a[1].used - b[1].used);
    for (let i = 0; i < over && i < list.length; i++) this.cache.delete(list[i][0]);
    this.lastNo = -1;
  }
}

/** The values of one logger for the strip (D26): the latest and a short history per column for a sparkline. */
export class ValueTrack {
  columns: string[] = [];
  texts: string[] = [];
  nums: number[] = [];
  time = NaN;
  /** BL624 (D728): each column's newest text that was not empty ('' when none yet), and its time (NaN then). */
  last: string[] = [];
  lastTimes: number[] = [];
  /** History ring: `times[i]` and `values[i * columns.length + c]`, `count` valid, newest at `(head − 1) mod cap`. */
  times: Float64Array;
  values: Float64Array = new Float64Array(0);
  head = 0;
  count = 0;

  constructor(readonly capacity = 512) {
    this.times = new Float64Array(capacity);
  }

  /** A record. `last` and `lastTimes` are the worker's (a batch brings only its newest record, so a value an earlier
   * line of the batch gave is in them alone); without them they are kept here from the records pushed. */
  push(time: number, columns: string[], texts: string[], nums: number[], last?: string[], lastTimes?: number[]): void {
    if (columns.length !== this.columns.length || columns.some((c, i) => c !== this.columns[i])) {
      this.columns = columns;
      this.values = new Float64Array(this.capacity * columns.length);
      this.head = this.count = 0;
      this.last = columns.map(() => '');
      this.lastTimes = columns.map(() => NaN);
    }
    this.texts = texts;
    this.nums = nums;
    this.time = time;
    if (last && lastTimes) {
      this.last = last;
      this.lastTimes = lastTimes;
    } else {
      for (let c = 0; c < texts.length; c++) {
        if (texts[c] === '' || texts[c] === undefined) continue;
        this.last[c] = texts[c];
        this.lastTimes[c] = time;
      }
    }
    const k = columns.length, h = this.head;
    this.times[h] = time;
    for (let c = 0; c < k; c++) this.values[h * k + c] = nums[c] ?? NaN;
    this.head = (h + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }

  /** Column `c`'s history, oldest first, as [times, values]. */
  series(c: number): [Float64Array, Float64Array] {
    const n = this.count, k = this.columns.length, cap = this.capacity;
    const t = new Float64Array(n), v = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const j = (this.head - n + i + cap) % cap;
      t[i] = this.times[j];
      v[i] = this.values[j * k + c];
    }
    return [t, v];
  }
}

/**
 * BL624 (D728): `best` becomes column `column` of `track`'s newest text that was not empty when that is newer than
 * what `best` holds (several tracks may feed one value: a tile's watch and loggers of the port).
 */
export function newerText(best: { time: number; text: string }, track: ValueTrack | undefined, column: string): void {
  const i = track ? track.columns.indexOf(column) : -1;
  if (!track || i < 0) return;
  const t = track.lastTimes[i];
  const text = track.last[i];
  if (text === '' || text === undefined || !(t >= best.time)) return;
  best.time = t;
  best.text = text;
}
