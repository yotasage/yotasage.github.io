// The time a log line gets: the PC's clock, followed without jumps (owner, 2026-12-29). Framework-free; shared by the
// serial monitor's loggers and Instrument control's files.
//
// A line is stamped with the monotonic clock (`timeOrigin + performance.now()`), whose steps are right and never go
// back, but which nobody corrects: it left the PC's clock by 10.6 s in the owner's nine-day run. The PC's clock is
// corrected against the internet, but can jump. So a stamp becomes a time by an offset that is moved after the PC's
// clock: looked at every 10 s of lines, and moved there over 20 s, never faster than 0.5 ms a second. The time between
// two lines is thereby off by at most 0.05 % (0.1 ms in 200 ms), times never go back or repeat, and with a PC's usual
// drift (some 10 ppm) a line is within half a millisecond of the PC's clock, read as its millisecond turns (`readTick`).
//
// The offset is a function of the stamp and is remembered, so a stamp gives the same time whenever it is asked (a row
// held back, a mean stamped at its start, a debug capture of the minutes before). While nothing asks, nothing runs: the
// next look moves the offset over the whole pause since the last line, which nobody can see.
//
// A PC clock that is set by hand, or was far wrong, is followed no faster: a log that runs takes its time (1 s in 33
// minutes). `restart()` takes the clock's time at once, for when no log runs.

import type { ClockPair } from './format';

const LOOK_MS = 10_000;
const SLIDE_MS = 20_000;
/** The offset's most change, ms per ms. */
export const MAX_SLEW = 5e-4;
/** `restart()` leaves less than this to the slide. */
export const RESTART_MS = 20;
/** Offsets closer than this are the same (a double holds a time of today to 0.0002 ms). */
const SAME_MS = 0.01;
/** Pieces remembered: over a day of them. */
const KEEP = 10_000;

/** From stamp `from` to `to` the offset goes evenly from `a` to `b`, and stays there. */
interface Piece {
  from: number;
  to: number;
  a: number;
  b: number;
}

export class PcClock {
  private readonly pieces: Piece[] = [];
  /** The newest stamp asked for: what comes before it does not change any more. */
  private used = -Infinity;
  private looked = -Infinity;

  constructor(private readonly read: () => ClockPair) {}

  /** The time (Unix ms, not rounded) of a line stamped `t`. */
  readonly wall = (t: number): number => {
    if (t - this.looked >= LOOK_MS) this.look(t);
    if (t > this.used) this.used = t;
    return t + this.offsetAt(t);
  };

  /** The stamp whose time is `wall`; for a time to come, as it looks now. */
  readonly stampOf = (wall: number): number => {
    if (this.pieces.length === 0) this.look(-Infinity);
    let t = wall - this.pieces[this.pieces.length - 1].b;
    // The offset changes by at most MAX_SLEW of the error, so this is exact after a few rounds.
    for (let i = 0; i < 4; i++) t = wall - this.offsetAt(t);
    return t;
  };

  /** Lines' time − the PC's clock, now. */
  error(): number {
    const p = this.read();
    if (this.pieces.length === 0) return 0;
    return p.stamp + this.offsetAt(p.stamp) - p.wall;
  }

  /** Takes the PC's time at once: only while no log runs. Returns how far the lines' time was moved, 0 for nothing. */
  restart(): number {
    if (this.pieces.length === 0) return 0;
    const p = this.read();
    const want = p.wall - p.stamp;
    const by = want - this.offsetAt(p.stamp);
    if (Math.abs(by) < RESTART_MS) return 0;
    const from = Math.max(p.stamp, this.used + 0.001);
    this.add({ from, to: from, a: want, b: want });
    this.looked = p.stamp;
    return by;
  }

  private look(t: number): void {
    const p = this.read();
    this.looked = Math.max(p.stamp, t);
    const want = p.wall - p.stamp;
    if (this.pieces.length === 0) {
      this.pieces.push({ from: p.stamp, to: p.stamp, a: want, b: want });
      return;
    }
    const last = this.pieces[this.pieces.length - 1];
    const from = Math.max(this.used, last.from);
    const a = this.offsetAt(from);
    if (Math.abs(want - a) < SAME_MS && Math.abs(last.b - a) < SAME_MS) return;
    const to = Math.max(p.stamp, from + SLIDE_MS);
    const most = MAX_SLEW * (to - from);
    this.add({ from, to, a, b: a + Math.max(-most, Math.min(most, want - a)) });
  }

  private add(p: Piece): void {
    const l = this.pieces;
    while (l.length > 0 && l[l.length - 1].from >= p.from) l.pop();
    l.push(p);
    if (l.length > KEEP) l.splice(0, KEEP / 10);
  }

  private offsetAt(t: number): number {
    const l = this.pieces;
    let i = l.length - 1;
    while (i > 0 && l[i].from > t) i--;
    const p = l[i];
    if (t >= p.to) return p.b;
    if (t <= p.from) return p.a;
    return p.a + ((p.b - p.a) * (t - p.from)) / (p.to - p.from);
  }
}

/** The two clocks read together. A stall between the two reads would look like a clock that moved, so the tightest of
 * a few readings counts. */
export function readPair(now: () => number, wall: () => number = () => Date.now()): ClockPair {
  let best = Infinity;
  let pair: ClockPair = { stamp: 0, wall: 0 };
  for (let i = 0; i < 5 && best > 0.2; i++) {
    const a = now();
    const w = wall();
    const b = now();
    if (b - a < best) {
      best = b - a;
      pair = { stamp: (a + b) / 2, wall: w };
    }
  }
  return pair;
}

/** As `readPair`, but at the instant `Date.now()` goes to its next millisecond, so the pair is right to about 0.1 ms
 * (the monotonic clock's own steps) instead of 1. Waits for it, at most 2.5 ms: for the readings the lines' times are
 * steered by, every 10 s, not for every use. A tick a stall hid is left out and the next one taken. */
export function readTick(now: () => number, wall: () => number = () => Date.now()): ClockPair {
  const t0 = now();
  // the last reading of the PC's clock, `w`, was made after `from` and before `a`; the next is made between `a` and `b`
  let from = t0;
  let w = wall();
  let a = now();
  for (let i = 0; i < 100_000; i++) {
    const v = wall();
    const b = now();
    if (v === w + 1 && b - from < 0.35) return { stamp: (from + b) / 2, wall: v };
    if (b - t0 > 2.5) break;
    w = v;
    from = a;
    a = b;
  }
  return readPair(now, wall);
}
