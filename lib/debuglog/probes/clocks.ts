// Clocks (category `clocks`): the PC's clock (Date.now()) against the monotonic clock. A heartbeat every second
// compares how far each moved since the last; when they differ by more than 50 ms the PC's clock jumped against the
// monotonic one (a sleep and resume, where the monotonic clock may stand still, or Windows setting the time), and a
// `clock-jump` line says by how much, with a new clock pair so later lines' times read right. A hold-up of the
// thread moves both alike and is the lag probe's. Each minute a `clocks` line gives the difference and its drift
// since the start.

import type { DebugProbe, DebugRecorder } from '../host';

export interface ClocksOptions {
  source: string;
  periodMs?: number;
  jumpMs?: number;
  minuteMs?: number;
}

export class ClocksProbe implements DebugProbe {
  readonly category = 'clocks' as const;
  readonly name = 'clocks';
  private readonly source: string;
  private readonly periodMs: number;
  private readonly jumpMs: number;
  private readonly minuteMs: number;
  private rec: DebugRecorder | null = null;
  private cancel: (() => void) | null = null;
  private lastNow = 0;
  private lastWall = 0;
  private diff0 = 0;
  private minuteFrom = 0;
  private jumps = 0;

  constructor(opts: ClocksOptions) {
    this.source = opts.source;
    this.periodMs = opts.periodMs ?? 1000;
    this.jumpMs = opts.jumpMs ?? 50;
    this.minuteMs = opts.minuteMs ?? 60_000;
  }

  start(rec: DebugRecorder): void {
    this.rec = rec;
    const now = rec.clock.now();
    const wall = rec.clock.wall();
    this.lastNow = now;
    this.lastWall = wall;
    this.diff0 = wall - now;
    this.minuteFrom = now;
    this.jumps = 0;
    rec.line(now, this.source, 'clocks', 'clocks', { diff_ms: wall - now, drift_ms: 0 });
    this.arm();
  }

  stop(): void {
    this.cancel?.();
    this.cancel = null;
    this.rec = null;
  }

  private arm(): void {
    this.cancel = this.rec!.clock.timer(this.periodMs, () => this.tick());
  }

  private tick(): void {
    const rec = this.rec;
    if (rec === null) return;
    const now = rec.clock.now();
    const wall = rec.clock.wall();
    const jump = wall - this.lastWall - (now - this.lastNow);
    if (Math.abs(jump) > this.jumpMs) {
      this.jumps++;
      // The new pair first, so this line's time is read against it.
      rec.clockPair();
      rec.line(now, this.source, 'clocks', 'clock-jump', {
        jump_ms: Math.round(jump), mono_gap_ms: Math.round(now - this.lastNow), wall_gap_ms: Math.round(wall - this.lastWall),
      });
      rec.track('clocks', 'jump_ms', Math.abs(jump), now);
    }
    this.lastNow = now;
    this.lastWall = wall;
    if (now - this.minuteFrom >= this.minuteMs) {
      rec.line(now, this.source, 'clocks', 'clocks', { diff_ms: wall - now, drift_ms: wall - now - this.diff0, jumps: this.jumps });
      this.minuteFrom = now;
      this.jumps = 0;
    }
    this.arm();
  }
}
