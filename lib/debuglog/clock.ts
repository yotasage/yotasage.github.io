// The debug log's clock (docs/debug-log/plan.md): a monotonic clock on the scale of the serial monitor's and the
// bench's `stamp()` (performance.timeOrigin + performance.now(), the same in a page and its workers), the PC's clock
// (Date.now()) and timers. The core and every probe take one, so tests run hours on a fake clock (fakes.ts).

export interface DebugClock {
  /** Milliseconds, monotonic: `performance.timeOrigin + performance.now()`. */
  now(): number;
  /** The PC's clock in ms since 1970: `Date.now()`. */
  wall(): number;
  /** The time a line stamped `t` (of `now()`) gets, when the tool's other files have a scale of their own (`PcClock`);
   * without it, by the last clock pair. */
  at?(t: number): number;
  /** Calls `fn` once after `ms`; returns a cancel function. */
  timer(ms: number, fn: () => void): () => void;
}

/** The computer's clocks and `setTimeout`. Reading them touches nothing; only `timer` starts anything. */
export function realDebugClock(): DebugClock {
  const perf = globalThis.performance;
  return {
    now: () => perf.timeOrigin + perf.now(),
    wall: () => Date.now(),
    timer(ms, fn) {
      const id = setTimeout(fn, ms > 0 ? ms : 0);
      return () => clearTimeout(id);
    },
  };
}
