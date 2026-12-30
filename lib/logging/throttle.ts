// Throttling (D6, D41): which of the lines a logger takes are written. Every condition set must hold: at most one
// record per `every` seconds (with a tolerance of 2 % of the interval, at most 50 ms, so a device that prints exactly
// on the interval with a little USB jitter is not skipped every other time), only when a value changed (all columns,
// or the ones named; a logger without captures compares the line's text), and every `nth` line. The state moves on
// only when a record is written, except the nth count, which counts every line that reaches it.

import type { LineValues } from './source';

export interface ThrottleSpec {
  /** Seconds: at most one record per interval. */
  every?: number;
  /** Only when a value changed: true for every column, or the columns named. */
  onChange?: boolean | readonly string[];
  /** Every nth line (1: every line). */
  nth?: number;
}

export function throttleActive(spec: ThrottleSpec | undefined): boolean {
  return !!spec && ((spec.every ?? 0) > 0 || !!spec.onChange || (spec.nth ?? 1) > 1);
}

export class Throttle {
  private readonly interval: number;
  private readonly tolerance: number;
  private readonly nth: number;
  private readonly change: boolean;
  private readonly watch: Int32Array | null;
  private count = 0;
  private last = -Infinity;
  private first = true;
  private lastTexts: string[] = [];
  private lastNums = new Float64Array(0);
  private lastLine = '';
  /** Lines held back. */
  held = 0;

  constructor(spec: ThrottleSpec, private readonly capture: LineValues | null) {
    this.interval = (spec.every ?? 0) * 1000;
    this.tolerance = Math.min(this.interval * 0.02, 50);
    this.nth = Math.max(1, Math.floor(spec.nth ?? 1));
    this.change = !!spec.onChange;
    if (this.change && capture) {
      const names = Array.isArray(spec.onChange) ? (spec.onChange as readonly string[]) : capture.columns.map((c) => c.name);
      const idx = names.map((n) => capture.columns.findIndex((c) => c.name === n)).filter((i) => i >= 0);
      this.watch = Int32Array.from(idx);
      this.lastTexts = idx.map(() => '');
      this.lastNums = new Float64Array(idx.length);
    } else this.watch = null;
  }

  /** Forget the past (a logger starts again). */
  reset(): void {
    this.count = 0;
    this.last = -Infinity;
    this.first = true;
  }

  /** Should the line at time `t` (ms), whose captures are in `capture`, be written? */
  pass(t: number, text: string): boolean {
    if (this.nth > 1 && this.count++ % this.nth !== 0) return this.hold();
    if (this.interval > 0 && t - this.last < this.interval - this.tolerance) return this.hold();
    if (this.change) {
      const w = this.watch;
      const cap = this.capture;
      if (w && cap) {
        let same = !this.first;
        for (let k = 0; k < w.length && same; k++) {
          const i = w[k];
          const a = cap.nums[i];
          const b = this.lastNums[k];
          same = a === a || b === b ? a === b : cap.texts[i] === this.lastTexts[k];
        }
        if (same) return this.hold();
        for (let k = 0; k < w.length; k++) {
          this.lastTexts[k] = cap.texts[w[k]];
          this.lastNums[k] = cap.nums[w[k]];
        }
      } else {
        if (!this.first && text === this.lastLine) return this.hold();
        this.lastLine = text;
      }
    }
    this.first = false;
    this.last = t;
    return true;
  }

  private hold(): false {
    this.held++;
    return false;
  }
}
