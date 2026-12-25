// Helpers for the logger tests (and later steps' tests): a rig of S2's store and splitter with a LoggerSet writing
// to a MemorySink under a settable clock, a time zone with the EU's daylight-saving rules (so tests do not depend on
// the machine's zone), and a small RFC 4180 reader.

import type { SimResult } from '../devices/simulate';
import { LineSplitter, type LineOptions } from '../lines';
import { LineStore } from '../store';
import type { TimeZone } from './format';
import { LoggerSet, type LoggerSetOptions } from './logger';
import { MemorySink } from './sink';

/** 2026-03-28 12:00 at +01:00: the day before the EU's spring change (2026-03-29 01:00 UTC). */
export const BASE = Date.UTC(2026, 2, 28, 11);

function lastSunday(year: number, month: number): number {
  const d = new Date(Date.UTC(year, month + 1, 0));
  return Date.UTC(year, month, d.getUTCDate() - d.getUTCDay(), 1);
}

/** Central European time by the EU's rules: summer time from the last Sunday of March to that of October, 01:00 UTC. */
export function euZone(standard = 60): TimeZone {
  return {
    offset(wall: number): number {
      const y = new Date(wall).getUTCFullYear();
      return wall >= lastSunday(y, 2) && wall < lastSunday(y, 9) ? standard + 60 : standard;
    },
  };
}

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

/** Rows of a CSV text (RFC 4180, any line end); lines starting with # outside quotes are skipped. */
export function csvRows(text: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let atStart = true;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (atStart && c === '#') {
      while (i < text.length && text[i] !== '\n') i++;
      continue;
    }
    atStart = false;
    if (c === '"') quoted = true;
    else if (c === delimiter) {
      row.push(field);
      field = '';
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      atStart = true;
    } else field += c;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}
