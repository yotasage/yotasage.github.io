// The page's side of a logger's values: what the worker's batches bring of them (ValueInfo, worker/protocol.ts), kept for
// value strips, tiles and sparklines.

/** The values of one logger for the strip (D26): the latest and a short history per column for a sparkline. */
export class ValueTrack {
  columns: string[] = [];
  texts: string[] = [];
  nums: number[] = [];
  time = NaN;
  /** BL624 (D728): each column's newest text that was not empty ('' when none yet), and its time (NaN then). */
  last: string[] = [];
  lastTimes: number[] = [];
  /** History ring: `times[i]` and `values[i * columns.length + c]`, `count` valid, newest at `(head − 1) mod cap`. */
  times: Float64Array;
  values: Float64Array = new Float64Array(0);
  head = 0;
  count = 0;

  constructor(readonly capacity = 512) {
    this.times = new Float64Array(capacity);
  }

  /** A record. `last` and `lastTimes` are the worker's (a batch brings only its newest record, so a value an earlier
   * line of the batch gave is in them alone); without them they are kept here from the records pushed. */
  push(time: number, columns: string[], texts: string[], nums: number[], last?: string[], lastTimes?: number[]): void {
    if (columns.length !== this.columns.length || columns.some((c, i) => c !== this.columns[i])) {
      this.columns = columns;
      this.values = new Float64Array(this.capacity * columns.length);
      this.head = this.count = 0;
      this.last = columns.map(() => '');
      this.lastTimes = columns.map(() => NaN);
    }
    this.texts = texts;
    this.nums = nums;
    this.time = time;
    if (last && lastTimes) {
      this.last = last;
      this.lastTimes = lastTimes;
    } else {
      for (let c = 0; c < texts.length; c++) {
        if (texts[c] === '' || texts[c] === undefined) continue;
        this.last[c] = texts[c];
        this.lastTimes[c] = time;
      }
    }
    const k = columns.length, h = this.head;
    this.times[h] = time;
    for (let c = 0; c < k; c++) this.values[h * k + c] = nums[c] ?? NaN;
    this.head = (h + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }

  /** Column `c`'s history, oldest first, as [times, values]. */
  series(c: number): [Float64Array, Float64Array] {
    const n = this.count, k = this.columns.length, cap = this.capacity;
    const t = new Float64Array(n), v = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const j = (this.head - n + i + cap) % cap;
      t[i] = this.times[j];
      v[i] = this.values[j * k + c];
    }
    return [t, v];
  }
}
