// Clocks for simulated devices: the real clock (the PC's monotonic time and timers, D18) and a virtual clock that a
// test advances, so a day of device output runs in milliseconds in Node.

export interface Clock {
  /** Seconds, monotonic. */
  now(): number;
  /** Calls `fn` after `delay` seconds (never for `Infinity`); returns a cancel function. */
  timer(delay: number, fn: () => void): () => void;
}

const noop = (): void => {};

/** The PC's clock: `performance.now()` and `setTimeout`. */
export function realClock(): Clock {
  const perf = globalThis.performance;
  return {
    now: () => perf.now() / 1000,
    timer(delay, fn) {
      if (!(delay < Infinity)) return noop;
      const id = setTimeout(fn, delay > 0 ? delay * 1000 : 0);
      return () => clearTimeout(id);
    },
  };
}

interface Timer {
  at: number;
  seq: number;
  fn: (() => void) | null;
}

/** Yields to the event loop once, so every microtask queued so far (and those they queue) runs first. */
export function macrotask(): Promise<void> {
  const g = globalThis as { setImmediate?: (fn: () => void) => unknown };
  if (typeof g.setImmediate === 'function') return new Promise((resolve) => g.setImmediate!(resolve));
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** A clock that moves only when `advance` or `advanceTo` is awaited. Timers fire in time order (ties in the order
 * they were set), each followed by a turn of the event loop so the device code they wake runs before the next. */
export class VirtualClock implements Clock {
  private t: number;
  private seq = 0;
  private readonly heap: Timer[] = [];

  constructor(start = 0) {
    this.t = start;
  }

  now(): number {
    return this.t;
  }

  timer(delay: number, fn: () => void): () => void {
    if (!(delay < Infinity)) return noop;
    const timer: Timer = { at: this.t + (delay > 0 ? delay : 0), seq: this.seq++, fn };
    this.push(timer);
    return () => {
      timer.fn = null;
    };
  }

  /** Timers not yet fired (cancelled ones included until they come up). */
  get pending(): number {
    return this.heap.length;
  }

  advance(seconds: number): Promise<void> {
    return this.advanceTo(this.t + seconds);
  }

  async advanceTo(t: number): Promise<void> {
    await macrotask();
    const heap = this.heap;
    while (heap.length > 0 && heap[0].at <= t) {
      const timer = this.pop();
      const fn = timer.fn;
      if (fn === null) continue;
      timer.fn = null;
      if (timer.at > this.t) this.t = timer.at;
      fn();
      await macrotask();
    }
    if (t > this.t) this.t = t;
  }

  private less(a: Timer, b: Timer): boolean {
    return a.at < b.at || (a.at === b.at && a.seq < b.seq);
  }

  private push(timer: Timer): void {
    const heap = this.heap;
    let i = heap.length;
    heap.push(timer);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(heap[i], heap[parent])) break;
      [heap[i], heap[parent]] = [heap[parent], heap[i]];
      i = parent;
    }
  }

  private pop(): Timer {
    const heap = this.heap;
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && this.less(heap[l], heap[m])) m = l;
        if (r < heap.length && this.less(heap[r], heap[m])) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m], heap[i]];
        i = m;
      }
    }
    return top;
  }
}
