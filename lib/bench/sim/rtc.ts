// The real-time clock of a simulated HMC8012 or HMC8042 (M4), as measured on the owner's instruments
// (docs/bench/lab-setup.md "Clocks"): `SYST:DATE?` → `2026,12,11`, `SYST:TIME?` → `15,19,2` (local time, whole
// seconds, no leading zeros); `SYST:DATE y,m,d` sets the date and keeps the time of day; `SYST:TIME h,m,s` sets the
// time and restarts the sub-second count, so a clock set just before a whole second is right to a few ms. The clock
// runs `ppm` fast (76 ppm and −25 ppm on the two meters) from an offset against the PC's clock, so a test knows the
// truth at every instant (`offsetAt`). Self-contained (types only), so the browser harness compiles it unchanged.

import type { Clock } from '../clock';

/** Minutes east of UTC at an instant (lib/serial/logger/format.ts `TimeZone`, structurally). */
export interface SimZone {
  offset(wall: number): number;
}

export interface SimRtcOptions {
  /** The PC's Unix ms at a stamp `t`. Default `t` itself: the computer's clock (`timeOrigin + performance.now()`). */
  wall?: (t: number) => number;
  /** The instrument's local zone. Default the machine's. */
  zone?: SimZone;
  /** Instrument − PC at the start, ms. Default 0. */
  offsetMs?: number;
  /** How fast it runs against the PC, parts per million. Default 0. */
  ppm?: number;
}

const DAY_MS = 86_400_000;
const MACHINE: SimZone = { offset: (wall) => -new Date(wall).getTimezoneOffset() || 0 };
const SET = /^SYST:(DATE|TIME) (\d{1,4}),(\d{1,2}),(\d{1,2})$/;

export class SimRtc {
  /** Lines that set it, with the stamp each was taken at (a test's record). */
  readonly sets: { line: string; t: number }[] = [];
  private readonly wall: (t: number) => number;
  private readonly zone: SimZone;
  private base = 0;
  private tBase = 0;
  private rate = 1;

  constructor(
    private readonly clock: Clock,
    options: SimRtcOptions = {},
  ) {
    this.wall = options.wall ?? ((t) => t);
    this.zone = options.zone ?? MACHINE;
    this.truth(options.offsetMs ?? 0, options.ppm ?? 0);
  }

  /** From now on: `offsetMs` ahead of the PC, running `ppm` fast. */
  truth(offsetMs: number, ppm = 0): void {
    const t = this.clock.now();
    this.base = this.wall(t) + offsetMs;
    this.tBase = t;
    this.rate = 1 + ppm * 1e-6;
  }

  /** The instrument's Unix ms at stamp `t` (with its sub-second part, which it never shows). */
  unix(t: number): number {
    return this.base + (t - this.tBase) * this.rate;
  }

  /** Instrument − PC at stamp `t`, ms: the truth a measurement is judged by. */
  offsetAt(t: number): number {
    return this.unix(t) - this.wall(t);
  }

  /** Its local time at `t` as Unix-like ms (local fields read with the UTC getters). */
  local(t: number): number {
    const u = this.unix(t);
    return u + this.zone.offset(u) * 60_000;
  }

  /** The reply to `SYST:DATE?` or `SYST:TIME?`. */
  query(p: string, t: number): string {
    const d = new Date(Math.floor(this.local(t)));
    return p === 'SYST:DATE?' ? `${d.getUTCFullYear()},${d.getUTCMonth() + 1},${d.getUTCDate()}` : `${d.getUTCHours()},${d.getUTCMinutes()},${d.getUTCSeconds()}`;
  }

  /** Sets it from `SYST:DATE y,m,d` or `SYST:TIME h,m,s` (upper case, no colon). The error queue entry when the
   * line is not one, its values are out of range, or `refuse` (the instrument's own log runs); null when set. */
  set(p: string, t: number, refuse: boolean): string | null {
    const m = SET.exec(p);
    if (m === null) return '-113,"Undefined header"';
    if (refuse) return '-221,"Settings conflict"';
    const a = Number(m[2]);
    const b = Number(m[3]);
    const c = Number(m[4]);
    const local = this.local(t);
    const day = Math.floor(local / DAY_MS) * DAY_MS;
    let next: number;
    if (m[1] === 'DATE') {
      const date = Date.UTC(a, b - 1, c);
      const check = new Date(date);
      if (a < 2000 || check.getUTCMonth() !== b - 1 || check.getUTCDate() !== c) return '-222,"Data out of range"';
      next = date + (local - day);
    } else {
      if (a > 23 || b > 59 || c > 59) return '-222,"Data out of range"';
      // The sub-second count starts again from the whole second set.
      next = day + (a * 3600 + b * 60 + c) * 1000;
    }
    let u = next - this.zone.offset(next) * 60_000;
    u = next - this.zone.offset(u) * 60_000;
    this.base = u;
    this.tBase = t;
    this.sets.push({ line: p, t });
    return null;
  }
}
