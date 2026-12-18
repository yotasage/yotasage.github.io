// Test kit for the capture windows (capture*.test.ts): a capture sink in memory and a synthetic SCPI trace driven on
// the fake clock. Imported by tests only.

import type { CaptureEngine, CaptureFile, CaptureInfo, CaptureSink } from './capture';
import type { FakeDebugClock } from './fakes';
import type { TraceTuple } from './tuple';

export interface MemCapture {
  slices: string[];
  ended: boolean;
  info: Readonly<CaptureInfo>;
}

/** Captures in memory. `storedOf` gives a finished capture's stored bytes (default: its characters). */
export class MemCaptureSink implements CaptureSink {
  readonly files = new Map<string, MemCapture>();
  readonly removed: string[] = [];
  storedOf: ((text: string) => number) | null = null;

  begin(name: string, info: Readonly<CaptureInfo>): CaptureFile {
    const f: MemCapture = { slices: [], ended: false, info };
    this.files.set(name, f);
    return {
      write: (text) => {
        if (f.ended) throw new Error(`${name} ended`);
        f.slices.push(text);
      },
      end: () => {
        f.ended = true;
        const text = f.slices.join('');
        return this.storedOf === null ? text.length : this.storedOf(text);
      },
    };
  }

  remove(name: string): void {
    this.removed.push(name);
    this.files.delete(name);
  }

  text(name: string): string {
    return this.files.get(name)?.slices.join('') ?? '';
  }

  names(): string[] {
    return [...this.files.keys()];
  }
}

export interface TraceOptions {
  /** Instruments' keys (default one, `M1`). */
  keys?: readonly string[];
  /** Each key polled this often (default 100 ms). */
  periodMs?: number;
  /** Reply latency (default 4 ms). */
  latencyMs?: number;
  /** The reading changes this often (default 200 ms). */
  changeMs?: number;
  /** Advance the clock in steps of this (default 100 ms). */
  stepMs?: number;
}

/** Pushes a steady poll (`FETC?` and its reply, keys staggered by 3 ms) into the engine while the clock moves on by
 * `ms`, and returns every tuple pushed (also appended to `log`). Times are whole ms. */
export async function drive(engine: CaptureEngine, clock: FakeDebugClock, ms: number, opts: TraceOptions = {}, log: TraceTuple[] = []): Promise<TraceTuple[]> {
  const keys = opts.keys ?? ['M1'];
  const period = opts.periodMs ?? 100;
  const lat = opts.latencyMs ?? 4;
  const change = opts.changeMs ?? 200;
  const step = opts.stepMs ?? 100;
  const end = clock.now() + ms;
  while (clock.now() < end) {
    const t0 = clock.now();
    const t1 = Math.min(t0 + step, end);
    for (let k = 0; k < keys.length; k++) {
      const off = k * 3;
      let n = Math.ceil((t0 - off) / period);
      for (let t = n * period + off; t < t1; t = ++n * period + off) {
        const send: TraceTuple = { t, key: keys[k], kind: 'send', cmd: 'FETC?', text: '', ms: NaN };
        const reply: TraceTuple = { t: t + lat, key: keys[k], kind: 'reply', cmd: 'FETC?', text: `+1.${Math.floor(t / change) % 1000}E+00`, ms: lat };
        engine.push(send);
        engine.push(reply);
        log.push(send, reply);
      }
    }
    await clock.advance(t1 - t0);
  }
  return log;
}

/** A timeout of `key` at the clock's time (its send `waited` before), pushed and logged. */
export function pushTimeout(engine: CaptureEngine, clock: FakeDebugClock, key: string, waited: number, log: TraceTuple[]): TraceTuple {
  const t = clock.now();
  const send: TraceTuple = { t: t - waited, key, kind: 'send', cmd: 'FETC?', text: '', ms: NaN };
  const to: TraceTuple = { t, key, kind: 'timeout', cmd: 'FETC?', text: '', ms: waited };
  engine.push(send);
  engine.push(to);
  log.push(send, to);
  return to;
}

/** The lines of a capture as [time, source, kind, details], comments left out. */
export const rows = (text: string): string[][] => text.split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));

export function kv(details: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of details.split('; ')) {
    const at = p.indexOf('=');
    if (at > 0) out[p.slice(0, at)] = p.slice(at + 1);
  }
  return out;
}
