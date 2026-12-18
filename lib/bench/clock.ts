// The bench's clock: milliseconds on the scale of `stamp()` in lib/serial/port.ts (performance.timeOrigin +
// performance.now()), with timers. Everything in lib/bench takes one, so tests run days of polling on a fake clock.

export interface Clock {
  /** Milliseconds, monotonic. */
  now(): number;
  /** Calls `fn` once after `delayMs` (never for `Infinity`); returns a cancel function. */
  timer(delayMs: number, fn: () => void): () => void;
}

const noop = (): void => {};

/** The computer's clock: the same number as the serial monitor's `stamp()`, and `setTimeout`. */
export function realClock(): Clock {
  const perf = globalThis.performance;
  return {
    now: () => perf.timeOrigin + perf.now(),
    timer(delayMs, fn) {
      if (!(delayMs < Infinity)) return noop;
      const id = setTimeout(fn, delayMs > 0 ? delayMs : 0);
      return () => clearTimeout(id);
    },
  };
}

interface Timer {
  at: number;
  seq: number;
  fn: (() => void) | null;
}

/** FakeClock.run's real-time grace after its fake time runs out. */
const REAL_GRACE_MS = 20_000;

function macrotask(): Promise<void> {
  const g = globalThis as { setImmediate?: (fn: () => void) => unknown };
  if (typeof g.setImmediate === 'function') return new Promise((resolve) => g.setImmediate!(resolve));
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Lets every promise callback queued so far (and those they queue) run, without moving a fake clock. */
export const settle = macrotask;

/** A clock that moves only when `advance` or `advanceTo` is awaited. Timers fire in time order (ties in the order
 * they were set), each followed by a turn of the event loop, so the code a timer wakes runs before the next one. */
export class FakeClock implements Clock {
  private t: number;
  private seq = 0;
  private readonly heap: Timer[] = [];
  /** Timers set and not cancelled or fired. */
  live = 0;

  constructor(start = 0) {
    this.t = start;
  }

  now(): number {
    return this.t;
  }

  timer(delayMs: number, fn: () => void): () => void {
    if (!(delayMs < Infinity)) return noop;
    const timer: Timer = { at: this.t + (delayMs > 0 ? delayMs : 0), seq: this.seq++, fn };
    this.push(timer);
    this.live++;
    return () => {
      if (timer.fn !== null) {
        timer.fn = null;
        this.live--;
      }
    };
  }

  advance(ms: number): Promise<void> {
    return this.advanceTo(this.t + ms);
  }

  async advanceTo(t: number): Promise<void> {
    await macrotask();
    const heap = this.heap;
    while (heap.length > 0 && heap[0].at <= t) {
      const timer = this.pop();
      const fn = timer.fn;
      if (fn === null) continue;
      timer.fn = null;
      this.live--;
      if (timer.at > this.t) this.t = timer.at;
      fn();
      await macrotask();
    }
    if (t > this.t) this.t = t;
  }

  /** A synchronous call that takes `ms` (a held OPFS flush in a test): the time moves on at once, nothing fires. */
  move(ms: number): void {
    this.t += ms;
  }

  /** The event loop held up for `ms` (a paused page or a busy computer, R3): the time jumps on, and the timers that
   * fell due meanwhile fire late, at its end, in their order, each seeing the time the hold-up ended. */
  async stall(ms: number): Promise<void> {
    await macrotask();
    this.t += ms;
    await this.advanceTo(this.t);
  }

  /** Advances in steps of `stepMs` until `promise` settles (at most `maxMs`), and gives its outcome: for a call
   * that needs the clock to move before it returns. The fake time runs out in a burst that takes little real time,
   * so a call that also waits on real work (gzip through CompressionStream, a streamed `Response.blob()`) gets a grace
   * of up to `REAL_GRACE_MS` of real time, the clock still stepping, before it counts as hung: on a slow computer
   * (CI's runners) that work can outlast the burst (BL552's debug-file test failed there with nothing wrong). */
  async run<T>(promise: Promise<T>, stepMs = 10, maxMs = 60000): Promise<T> {
    let settled = false;
    const done = (): void => {
      settled = true;
    };
    promise.then(done, done);
    const end = this.t + maxMs;
    await macrotask();
    while (!settled && this.t < end) await this.advance(stepMs);
    const realEnd = Date.now() + REAL_GRACE_MS;
    while (!settled && Date.now() < realEnd) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      await this.advance(stepMs);
    }
    if (!settled) throw new Error(`Not settled after ${maxMs} ms of fake time and ${REAL_GRACE_MS} ms of real time.`);
    return promise;
  }

  private push(timer: Timer): void {
    const heap = this.heap;
    let i = heap.length;
    heap.push(timer);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      const p = heap[parent];
      if (p.at < timer.at || (p.at === timer.at && p.seq < timer.seq)) break;
      heap[i] = p;
      i = parent;
    }
    heap[i] = timer;
  }

  private pop(): Timer {
    const heap = this.heap;
    const top = heap[0];
    const last = heap.pop()!;
    const n = heap.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        const r = c + 1;
        if (r < n && (heap[r].at < heap[c].at || (heap[r].at === heap[c].at && heap[r].seq < heap[c].seq))) c = r;
        const child = heap[c];
        if (last.at < child.at || (last.at === child.at && last.seq < child.seq)) break;
        heap[i] = child;
        i = c;
      }
      heap[i] = last;
    }
    return top;
  }
}

/** A seeded random source in [0, 1): mulberry32, integer arithmetic only, the same on every engine. */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
