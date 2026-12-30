// Helpers for the logger tests (and later steps' tests): a rig of S2's store and splitter with a LoggerSet writing
// to a MemorySink under a settable clock. The time zone and the CSV reader are in testbase.ts.

import type { SimResult } from '../devices/simulate';
import { LineSplitter, type LineOptions } from '../lines';
import { LineStore } from '../store';
import { LoggerSet, type LoggerSetOptions } from '../../logging/logger';
import { MemorySink } from '../../logging/sink';
import { euZone } from '../../logging/testbase';

export class Rig {
  now = 0;
  readonly sink = new MemorySink();
  readonly store = new LineStore();
  readonly sp: LineSplitter;
  readonly set: LoggerSet;

  /**
   * The CPU-time clock of the loggers' time checks (D45) stands still unless a test gives one (T2, docs/testing/guide.md):
   * on the real clock a batch that took over 50 ms on a busy machine paused a logger, and a test that counts records
   * then failed now and then (BL544, BL545; over thirty rigs fed lines that way). A test of the checks themselves
   * passes a scripted clock (slow.test.ts) or, for real work, the real one (logger.timing.test.ts).
   */
  constructor(options: Partial<LoggerSetOptions> & { line?: Partial<LineOptions> } = {}) {
    this.sp = new LineSplitter(this.store, options.line ?? {});
    this.set = new LoggerSet({ zone: euZone(), clock: () => ({ stamp: this.now, wall: this.now }), cpu: () => 0, ...options, sink: this.sink });
  }

  /** One line (sent, a note…) at time t, handed to the loggers at once. */
  line(text: string, t: number, flags = 0, source = ''): void {
    const n0 = this.store.end;
    this.now = t;
    this.store.appendText(text, t, flags);
    this.set.lines(this.store, n0, this.store.end, source);
  }

  /** A chunk as a port read gives it: raw loggers first, then the splitter and the new lines. */
  push(bytes: Uint8Array, t: number, source = ''): void {
    this.now = t;
    this.set.bytes(bytes, t, source);
    const n0 = this.store.end;
    this.sp.push(bytes, t);
    this.set.lines(this.store, n0, this.store.end, source);
  }

  /** Every chunk of a simulation, device time 0 at `base`; then the open line is closed. */
  feed(sim: SimResult, base: number, source = ''): void {
    for (const c of sim.chunks) this.push(c.bytes, base + c.at * 1000, source);
    const n0 = this.store.end;
    this.sp.flush();
    this.set.lines(this.store, n0, this.store.end, source);
  }
}
