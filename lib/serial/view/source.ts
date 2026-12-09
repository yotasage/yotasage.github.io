// The rows a terminal view draws (S2b, D14, D70). Framework-free.
//
// RowSource is the read-only subset of LineStore (lib/serial/store.ts) with the same names and signatures, so the
// view reads a LineStore directly (Node tests, a store on the page) or the page's mirror of the worker's store (S4b),
// which holds only the rows asked for. Lines are numbered for the life of the store: the kept lines are
// `dropped` … `dropped + size − 1`; numbers never change when old lines are dropped.
//
// `has(n)` false for a number inside that range means "not loaded yet" (a mirror): the view draws a placeholder row
// and calls `want(from, to)` for the rows it needs. Every other reader is called only for rows with `has(n)` true.
// `version`, when present, changes whenever anything the view draws changes (lines added or dropped, flags, device
// times, loaded rows); a source without it is compared by `size` and `dropped` only (LineStore has none: D70).

import type { LineRuns } from '../store';

export type { LineRuns };

export interface RowSource {
  /** Kept lines. */
  readonly size: number;
  /** Lines dropped by the limits or Clear (= the number of the oldest kept line). */
  readonly dropped: number;
  /** Line n is kept and loaded. */
  has(n: number): boolean;
  /** The line's text (no line end). */
  text(n: number): string;
  /** PC receive time of the line's first byte (ms, D8's clock). */
  time(n: number): number;
  /** PC receive time of the line's last byte (ms). */
  endTime(n: number): number;
  /** D8's device time; NaN when none. */
  deviceTime(n: number): number;
  /** Line flags (store.ts: BOOKMARK, GAP, MARKS, PAUSED, CUT, CLEAR, SENT, NOTE, WIDE, ERROR). */
  flags(n: number): number;
  /** Style runs (views: read them before the next change). */
  runs(n: number): LineRuns;
  /** The oldest kept line's time; NaN when empty. */
  oldestTime(): number;
  /** Next kept line at/after (dir 1) or at/before (dir −1) `from` with any of `mask`; −1 if none. */
  findFlag(from: number, mask: number, dir: 1 | -1): number;
  /** Ask for rows [from, to) that are not loaded (a mirror); a no-op or absent for a full store. */
  want?(from: number, to: number): void;
  /** Change counter (optional; see above). */
  readonly version?: number;
}

