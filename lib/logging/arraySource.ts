// For tests: the plainest source of lines there is, so that a test of the loggers or of the LogHost needs no tool's line
// store (lib/serial/logger/anySource.test.ts compares the two, worker/host.test.ts runs a host on it).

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
