// Start and stop (D6, D42). A logger is armed, then starts: now, by hand, at a clock time, a duration after it was
// armed, after N lines of its sources, or at a line matching a pattern; it stops by hand, at a clock time, a duration
// after it started, after N records, or at a line matching a pattern. A pattern's own line is logged by default
// (`include` false: a start pattern starts after it, a stop pattern stops before it). Patterns see every line of the
// logger's sources, before its rule. Times are in the line clock (ms, D8); clock times are turned into it by the
// logger's clock pair, so a start "at 14:00" fires when a line or a tick reaches 14:00 by the PC's clock.

import { compilePattern, type LineTest, type PatternSpec } from './rule';

export type StartSpec =
  | { kind: 'now' }
  | { kind: 'manual' }
  | { kind: 'at'; wall: number }
  | { kind: 'after'; seconds: number }
  | { kind: 'lines'; count: number }
  | { kind: 'pattern'; pattern: PatternSpec; include?: boolean };

export type StopSpec =
  | { kind: 'manual' }
  | { kind: 'at'; wall: number }
  | { kind: 'after'; seconds: number }
  | { kind: 'lines'; count: number }
  | { kind: 'pattern'; pattern: PatternSpec; include?: boolean };

/** What a line does to the gate: nothing, start or stop with this line, or start or stop before or after it. */
export const GO_ON = 0;
/** Start: this line is the first logged. Stop: this line is the last logged. */
export const WITH_LINE = 1;
/** Start: after this line. Stop: before this line. */
export const NOT_LINE = 2;

export class Gate {
  /** Line-clock time of a timed start (armed) or stop (running); Infinity when none. */
  startDue = Infinity;
  stopDue = Infinity;
  readonly hasStopPattern: boolean;
  private readonly startTest: LineTest | null;
  private readonly stopTest: LineTest | null;
  private seen = 0;
  private records = 0;

  constructor(
    readonly start: StartSpec,
    readonly stop: StopSpec,
  ) {
    this.startTest = start.kind === 'pattern' ? compilePattern(start.pattern) : null;
    this.stopTest = stop.kind === 'pattern' ? compilePattern(stop.pattern) : null;
    this.hasStopPattern = this.stopTest !== null;
  }

  /** The logger is armed at `stamp`; true when it starts at once. `toStamp` turns a clock time into the line clock. */
  arm(stamp: number, toStamp: (wall: number) => number): boolean {
    this.seen = 0;
    this.startDue = Infinity;
    const s = this.start;
    switch (s.kind) {
      case 'now':
        return true;
      case 'at':
        this.startDue = toStamp(s.wall);
        return this.startDue <= stamp;
      case 'after':
        this.startDue = stamp + s.seconds * 1000;
        return s.seconds <= 0;
      case 'lines':
        return s.count <= 0;
      default:
        return false;
    }
  }

  /** The clock times ahead, by the clock as it is now. */
  retime(toStamp: (wall: number) => number): void {
    if (this.start.kind === 'at' && this.startDue < Infinity) this.startDue = toStamp(this.start.wall);
    if (this.stop.kind === 'at' && this.stopDue < Infinity) this.stopDue = toStamp(this.stop.wall);
  }

  /** A line while armed (before the rule). */
  startLine(text: string): number {
    const s = this.start;
    if (s.kind === 'lines') return ++this.seen >= s.count ? NOT_LINE : GO_ON;
    if (this.startTest !== null && this.startTest(text)) return (s as { include?: boolean }).include === false ? NOT_LINE : WITH_LINE;
    return GO_ON;
  }

  /** The logger started at `stamp`. */
  begin(stamp: number, toStamp: (wall: number) => number): void {
    this.startDue = Infinity;
    this.records = 0;
    const s = this.stop;
    this.stopDue = s.kind === 'at' ? toStamp(s.wall) : s.kind === 'after' ? stamp + s.seconds * 1000 : Infinity;
  }

  /** A line while running, before the rule (only when `hasStopPattern`). */
  stopLine(text: string): number {
    if (this.stopTest === null || !this.stopTest(text)) return GO_ON;
    return (this.stop as { include?: boolean }).include === false ? NOT_LINE : WITH_LINE;
  }

  /** A record was written; true when that was the last one. */
  recorded(): boolean {
    return this.stop.kind === 'lines' && ++this.records >= this.stop.count;
  }
}
