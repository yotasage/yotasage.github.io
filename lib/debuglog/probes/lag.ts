// Event-loop lag (category `lag`): a heartbeat timer every 100 ms in the thread it runs in (the page or the worker;
// `source` names it). A tick more than 50 ms late gives a line at the time it was due (so the hold-up began at most
// one period before the line's time) with how late it came: a 4.3 s hold-up is one line of about 4300 ms. Each
// minute (at the first tick past it) a line counts the ticks over 50, 250 and 1000 ms and the worst; the last, part
// of a minute, at stop. In a hidden page the browser holds timers to once a second (more after 5 minutes), so while
// `hidden()` is true only ticks later than `hiddenLateMs` get a line of their own; the minute lines count them all.

import type { DebugProbe, DebugRecorder } from '../host';

export interface LagOptions {
  /** `page` or `worker`. */
  source: string;
  periodMs?: number;
  lateMs?: number;
  minuteMs?: number;
  /** The page's visibility (`document.visibilityState === 'hidden'`); none in a worker. */
  hidden?: () => boolean;
  /** A tick in a hidden page gets its own line past this (default 1100 ms). */
  hiddenLateMs?: number;
}

export class LagProbe implements DebugProbe {
  readonly category = 'lag' as const;
  readonly name = 'lag';
  private readonly source: string;
  private readonly periodMs: number;
  private readonly lateMs: number;
  private readonly minuteMs: number;
  private readonly hidden: (() => boolean) | null;
  private readonly hiddenLateMs: number;
  private rec: DebugRecorder | null = null;
  private cancel: (() => void) | null = null;
  private due = 0;
  private minuteFrom = 0;
  private ticks = 0;
  private over = [0, 0, 0];
  private worst = 0;

  constructor(opts: LagOptions) {
    this.source = opts.source;
    this.periodMs = opts.periodMs ?? 100;
    this.lateMs = opts.lateMs ?? 50;
    this.minuteMs = opts.minuteMs ?? 60_000;
    this.hidden = opts.hidden ?? null;
    this.hiddenLateMs = opts.hiddenLateMs ?? 1100;
  }

  start(rec: DebugRecorder): void {
    this.rec = rec;
    const now = rec.clock.now();
    this.minuteFrom = now;
    this.resetMinute();
    this.arm(now);
  }

  stop(): void {
    this.cancel?.();
    this.cancel = null;
    const rec = this.rec;
    if (rec !== null && this.ticks > 0) this.minuteLine(rec, rec.clock.now(), true);
    this.rec = null;
  }

  private arm(now: number): void {
    this.due = now + this.periodMs;
    this.cancel = this.rec!.clock.timer(this.periodMs, () => this.tick());
  }

  private tick(): void {
    const rec = this.rec;
    if (rec === null) return;
    const now = rec.clock.now();
    const late = now - this.due;
    this.ticks++;
    if (late > this.lateMs) {
      rec.lag(this.source, late, this.due);
      if (late > 50) this.over[0]++;
      if (late > 250) this.over[1]++;
      if (late > 1000) this.over[2]++;
      if (late > this.worst) this.worst = late;
      const hid = this.hidden !== null && this.hidden();
      if (!hid || late > this.hiddenLateMs) {
        rec.line(this.due, this.source, 'lag', 'late', { late_ms: Math.round(late), period_ms: this.periodMs, hidden: this.hidden === null ? undefined : hid });
      }
    }
    if (now - this.minuteFrom >= this.minuteMs) this.minuteLine(rec, now, false);
    this.arm(now);
  }

  private minuteLine(rec: DebugRecorder, now: number, partial: boolean): void {
    const d: Record<string, number | boolean> = {
      ticks: this.ticks, over50: this.over[0], over250: this.over[1], over1000: this.over[2], worst_ms: Math.round(this.worst), span_s: Math.round((now - this.minuteFrom) / 1000),
    };
    if (this.hidden !== null) d.hidden = this.hidden();
    if (partial) d.partial = true;
    rec.line(now, this.source, 'lag', 'lag-minute', d);
    this.minuteFrom = now;
    this.resetMinute();
  }

  private resetMinute(): void {
    this.ticks = 0;
    this.over = [0, 0, 0];
    this.worst = 0;
  }
}
