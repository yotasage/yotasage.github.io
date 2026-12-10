// A copy that reaches lines the page does not hold (S5c1, D14, D141). Framework-free.
//
// The terminal's selection is over the store's line numbers, so it may span lines the page mirror never fetched or
// dropped again (it holds at most 64 blocks of 4096 lines). `copyLong` writes the selection block by block with
// RangeCopy (copy.ts): a block the mirror holds is read from it; any other is asked for with `fetch` (the worker's
// `rows`, SerialClient.rowsFor), a few blocks ahead, kept in `HeldRows` beside the mirror only until it is written, then
// let go. It hands the main thread back every ~12 ms (`pause`), reports its share, and stops when `cancelled()` says
// so. A filtered view's rows are passed as `rows`: only the lines it shows are written, and only blocks holding one
// are fetched.

import type { Rows } from '../worker/protocol';
import { RangeCopy, type CopyOptions, type CopyResult, type Range } from './copy';
import type { RowList } from './select';
import type { LineRuns, RowSource } from './source';

const LINES = 4096;
const AHEAD = 4;
const utf8 = new TextDecoder('utf-8');
const EMPTY = new Uint16Array(0);
const NO_RUNS: LineRuns = { at: EMPTY, style: EMPTY };

/** A RowSource over `base` (the mirror: its counts, flags and the rows it holds) and blocks fetched for a copy. */
export class HeldRows implements RowSource {
  private readonly blocks = new Map<number, Rows>();

  constructor(readonly base: RowSource) {}

  get size(): number {
    return this.base.size;
  }
  get dropped(): number {
    return this.base.dropped;
  }

  put(no: number, r: Rows | null): void {
    if (r && r.count > 0) this.blocks.set(no, r);
  }
  forget(no: number): void {
    this.blocks.delete(no);
  }
  holds(no: number): boolean {
    return this.blocks.has(no);
  }
  get heldBlocks(): number {
    return this.blocks.size;
  }

  private row(n: number): Rows | null {
    const r = this.blocks.get(Math.floor(n / LINES));
    return r && n >= r.base && n < r.base + r.count ? r : null;
  }

  has(n: number): boolean {
    return this.base.has(n) || this.row(n) !== null;
  }
  text(n: number): string {
    if (this.base.has(n)) return this.base.text(n);
    const r = this.row(n)!, i = n - r.base;
    return utf8.decode(r.text.subarray(r.start[i], r.start[i + 1] - 1));
  }
  time(n: number): number {
    if (this.base.has(n)) return this.base.time(n);
    const r = this.row(n)!;
    return r.time[n - r.base];
  }
  endTime(n: number): number {
    if (this.base.has(n)) return this.base.endTime(n);
    const r = this.row(n)!, i = n - r.base;
    return r.time[i] + r.span[i];
  }
  deviceTime(n: number): number {
    if (this.base.has(n)) return this.base.deviceTime(n);
    const r = this.row(n)!;
    return r.dev ? r.dev[n - r.base] : NaN;
  }
  flags(n: number): number {
    if (this.base.has(n)) return this.base.flags(n);
    const r = this.row(n);
    return r ? r.flags[n - r.base] : n >= this.base.dropped ? this.base.flags(n) : 0;
  }
  runs(n: number): LineRuns {
    if (this.base.has(n)) return this.base.runs(n);
    const r = this.row(n)!, i = n - r.base;
    const r0 = r.runFirst[i], r1 = r.runFirst[i + 1];
    return r0 === r1 ? NO_RUNS : { at: r.runAt.subarray(r0, r1), style: r.runStyle.subarray(r0, r1) };
  }
  oldestTime(): number {
    return this.base.oldestTime();
  }
  findFlag(from: number, mask: number, dir: 1 | -1): number {
    return this.base.findFlag(from, mask, dir);
  }
}

export interface CopyLongHooks {
  /** Share done (0–1) with the lines dealt with and their total. */
  progress?: (done: number, lines: number, total: number) => void;
  /** True to stop (the copy then resolves null). */
  cancelled?: () => boolean;
  /** Hands the thread back (default: a zero-delay timeout). */
  pause?: () => Promise<void>;
  /** Milliseconds of work between pauses (default 12). */
  slice?: number;
  now?: () => number;
}

export interface CopyLongResult extends CopyResult {
  /** Lines the store dropped before they were copied. */
  lost: number;
  /** Blocks fetched for the copy. */
  fetched: number;
}

/** Does `src` hold lines [a, b] (one block's part)? The mirror's blocks are contiguous, so the two ends tell. */
export function holdsSpan(src: RowSource, a: number, b: number): boolean {
  return src.has(a) && src.has(b);
}

/**
 * The text of range `r` over `src` (a page mirror), fetching the blocks it does not hold with `fetch(from, to)`.
 * Gives the same text as copyRange over the whole store (copyLong.test.ts).
 */
export async function copyLong(
  src: RowSource, r: Range, o: CopyOptions, rows: RowList | undefined,
  fetch: (from: number, to: number) => Promise<Rows | null>, hooks: CopyLongHooks = {},
): Promise<CopyLongResult | null> {
  const held = new HeldRows(src);
  const job = new RangeCopy(held, r, o, rows);
  const now = hooks.now ?? (() => performance.now());
  const pause = hooks.pause ?? (() => new Promise<void>((res) => setTimeout(res, 0)));
  const slice = hooks.slice ?? 12;
  const pending = new Map<number, Promise<void>>();
  let fetched = 0;

  /** The first line of block `no` the copy writes, or −1. */
  const firstIn = (no: number): number => {
    const a = Math.max(no * LINES, job.lo), b = Math.min(no * LINES + LINES - 1, job.hi);
    if (a > b) return -1;
    if (!rows) return a;
    const i = rows.lowerBound(a);
    return i < rows.length && rows.at(i) <= b ? rows.at(i) : -1;
  };
  const want = (no: number): void => {
    if (pending.has(no) || held.holds(no)) return;
    const a = firstIn(no);
    if (a < 0) return;
    const b = Math.min(no * LINES + LINES - 1, job.hi);
    if (holdsSpan(src, a, b)) return;
    fetched++;
    const from = Math.max(no * LINES, src.dropped);
    pending.set(no, fetch(from, no * LINES + LINES).then((rr) => held.put(no, rr), () => undefined));
  };

  let t = now(), last = -1;
  for (let n = job.nextLine(); n >= 0; n = job.nextLine()) {
    if (hooks.cancelled?.()) return null;
    const no = Math.floor(n / LINES);
    for (let k = 0, m = no; k < AHEAD && m * LINES <= job.hi; m++) {
      if (firstIn(m) < 0) continue;
      want(m);
      k++;
    }
    const p = pending.get(no);
    if (p) {
      await p;
      pending.delete(no);
      if (hooks.cancelled?.()) return null;
    }
    job.step(no * LINES + LINES - 1);
    // The block before stays until this one is written: a delta time and a gap read the line before.
    if (last !== no && last >= 0) held.forget(last);
    last = no;
    hooks.progress?.(job.total ? job.done / job.total : 1, job.done, job.total);
    if (now() - t >= slice) {
      await pause();
      t = now();
    }
  }
  // A cancel or an error leaves no fetch to wait for: the replies are dropped with `held`.
  return { ...job.result(), fetched };
}
