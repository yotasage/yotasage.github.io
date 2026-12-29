// Instrument control: "now" on the scale of the readings' times, for their ages and the trends. Framework-free.
//
// A reading's time (`LiveView.t`) is the worker's monotonic clock plus an offset taken once, as in the data files.
// The PC's own clock (`Date.now()`) is corrected against the internet all the while and leaves that scale: 13.6 ppm on
// the owner's laptop, 10.6 s in nine days, so an age taken from it called every live reading "not updating" after four
// days (2026-12-29). Here now is what the worker's newest message said (`t + ageMs`), carried on by the page's own
// monotonic clock, which runs at the worker's rate. A PC clock set forward or back does not change it either.

export interface Aged {
  /** The reading's time (0: none yet) and its age when the message was made. */
  t: number;
  ageMs: number;
}

export class LiveNow {
  /** Readings' scale − the page's monotonic clock; NaN before the first reading. */
  private skew = NaN;

  constructor(
    private readonly mono: () => number = () => performance.now(),
    private readonly wall: () => number = () => Date.now(),
  ) {}

  /** A message's readings as they arrive. An entry kept from an earlier message is older: the newest says now. */
  take(live: Iterable<Aged>): void {
    let now = -Infinity;
    for (const l of live) if (l.t > 0 && l.t + l.ageMs > now) now = l.t + l.ageMs;
    if (now > -Infinity) this.skew = now - this.mono();
  }

  /** The PC's clock until a reading has come. */
  now(): number {
    return this.skew === this.skew ? this.mono() + this.skew : this.wall();
  }
}
