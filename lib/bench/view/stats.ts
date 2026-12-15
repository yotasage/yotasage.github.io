// Instrument control: running statistics of the readings that reached the page (step U4). Framework-free.
// The page gets at most about ten values a second of what an instrument measures, so these are statistics "of the
// readings shown here", not the instrument's own (those need the worker: every reading). One pass, no list kept.

export class RunStats {
  count = 0;
  min = Infinity;
  max = -Infinity;
  mean = 0;
  private m2 = 0;
  private lastT = 0;

  /** One reading by its time stamp: a time seen before (the same message painted twice) is not counted again. */
  add(t: number, value: number): void {
    if (t === this.lastT || t === 0 || !Number.isFinite(value)) return;
    this.lastT = t;
    const n = ++this.count;
    if (value < this.min) this.min = value;
    if (value > this.max) this.max = value;
    const d = value - this.mean;
    this.mean += d / n;
    this.m2 += d * (value - this.mean);
  }

  /** The sample standard deviation (n − 1); NaN under two readings. */
  get sd(): number {
    return this.count > 1 ? Math.sqrt(this.m2 / (this.count - 1)) : NaN;
  }

  get peak(): number {
    return this.count > 0 ? this.max - this.min : NaN;
  }

  reset(): void {
    this.count = 0;
    this.min = Infinity;
    this.max = -Infinity;
    this.mean = 0;
    this.m2 = 0;
  }
}
