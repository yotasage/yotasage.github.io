// The plainest source of lines there is, for a few lines at hand: the logger's preview (page/loggerPreview.ts, at most some
// thousand lines), and tests of the loggers and the LogHost, which need no tool's line store then. That a logger writes
// the same from it as from the serial monitor's store is held by lib/serial/logger/anySource.test.ts.

import type { LineSource } from './source';

/** The least a source can be: rows in an array. A line outside [first, end) is a fault of the reader. */
export class ArraySource implements LineSource {
  first = 0;
  private readonly rows: { text: string; time: number; flags: number; dev: number }[] = [];

  get end(): number {
    return this.rows.length;
  }

  add(text: string, time: number, flags: number): void {
    this.rows.push({ text, time, flags, dev: NaN });
  }

  private at(n: number): { text: string; time: number; flags: number; dev: number } {
    if (n < this.first || n >= this.rows.length) throw new RangeError(`line ${n} is outside ${this.first}–${this.rows.length}`);
    return this.rows[n];
  }

  text(n: number): string {
    return this.at(n).text;
  }

  textRange(from: number, to: number): string {
    const out: string[] = [];
    for (let n = from; n < to; n++) out.push(this.at(n).text);
    return out.join('\n');
  }

  time(n: number): number {
    return this.at(n).time;
  }

  flags(n: number): number {
    return this.at(n).flags;
  }

  deviceTime(n: number): number {
    return this.at(n).dev;
  }

  setDeviceTime(n: number, t: number): void {
    this.at(n).dev = t;
  }
}
