// What the loggers read, as types only: a run of numbered lines (the serial monitor's LineStore is one) and, for the
// throttle, the values of the line just read (a Capture is one).

/** Lines numbered from 0 for the life of the source; a number never changes when old lines are dropped. */
export interface LineSource {
  /** The oldest line kept, and one past the newest. */
  readonly first: number;
  readonly end: number;
  text(n: number): string;
  /** The texts of lines [from, to) joined with '\n'; no line holds a raw LF or CR. */
  textRange(from: number, to: number): string;
  /** When line `n` was received (ms on the line clock, D8). */
  time(n: number): number;
  /** The line's flags (lineFlags.ts). */
  flags(n: number): number;
  /** The device time of line `n` in seconds, NaN when it has none. */
  deviceTime(n: number): number;
  setDeviceTime(n: number, t: number): void;
}

/** The values of the line just read, by column (what `throttle.ts` compares): '' and NaN where the line gave none. */
export interface LineValues {
  readonly columns: readonly { readonly name: string }[];
  readonly texts: readonly string[];
  readonly nums: Float64Array;
}
