// Fakes for the debug log's tests (and the tool's, step G2): a clock that moves only when told, with a PC clock that
// can jump; an event target that counts its listeners; and a directory of parts in memory that can be made slow.
// Imported by tests only.

import type { DebugClock } from './clock';
import type { Listener, ListenerTarget } from './probes/types';
import type { PartDir, PartFile } from './sink';

interface Timer {
  at: number;
  seq: number;
  fn: (() => void) | null;
}

function macrotask(): Promise<void> {
  const g = globalThis as { setImmediate?: (fn: () => void) => unknown };
  if (typeof g.setImmediate === 'function') return new Promise((resolve) => g.setImmediate!(resolve));
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Lets every promise callback queued so far run, without moving a fake clock. */
export const settle = macrotask;

/** 2026-12-15T09:30:00.000+01:00 on both scales. */
export const T0 = Date.UTC(2026, 11, 15, 8, 30);

/** A clock that moves only when `advance`, `stall` or `move` is called. Timers fire in time order, each followed by
 * a turn of the event loop. `wall()` is `now()` plus a shift that `shiftWall` changes (a sleep, a clock set). */
export class FakeDebugClock implements DebugClock {
  private t: number;
  private seq = 0;
  private timers: Timer[] = [];
  private shift = 0;
  /** Timers set and not cancelled or fired. */
  live = 0;

  constructor(start = T0) {
    this.t = start;
  }

  now(): number {
    return this.t;
  }

  wall(): number {
    return this.t + this.shift;
  }

  timer(ms: number, fn: () => void): () => void {
    const timer: Timer = { at: this.t + (ms > 0 ? ms : 0), seq: this.seq++, fn };
    this.timers.push(timer);
    this.live++;
    return () => {
      if (timer.fn !== null) {
        timer.fn = null;
        this.live--;
      }
    };
  }

  /** The PC's clock jumps by `ms` against the monotonic one. */
  shiftWall(ms: number): void {
    this.shift += ms;
  }

  /** Moves the time on at once, firing nothing (a synchronous call that takes `ms`, as a slow write). */
  move(ms: number): void {
    this.t += ms;
  }

  advance(ms: number): Promise<void> {
    return this.advanceTo(this.t + ms);
  }

  async advanceTo(t: number): Promise<void> {
    await macrotask();
    for (;;) {
      const next = this.next(t);
      if (next === null) break;
      const fn = next.fn!;
      next.fn = null;
      this.live--;
      if (next.at > this.t) this.t = next.at;
      fn();
      await macrotask();
    }
    if (t > this.t) this.t = t;
  }

  /** The event loop held up for `ms`: the time jumps on, and the timers that fell due fire late, at its end. */
  async stall(ms: number): Promise<void> {
    await macrotask();
    this.t += ms;
    await this.advanceTo(this.t);
  }

  private next(t: number): Timer | null {
    let best: Timer | null = null;
    let w = 0;
    for (let i = 0; i < this.timers.length; i++) {
      const x = this.timers[i];
      if (x.fn === null) continue;
      this.timers[w++] = x;
      if (x.at <= t && (best === null || x.at < best.at || (x.at === best.at && x.seq < best.seq))) best = x;
    }
    this.timers.length = w;
    return best;
  }
}

/** An event target that counts its listeners and dispatches plain objects. */
export class FakeTarget implements ListenerTarget {
  private readonly map = new Map<string, Set<Listener>>();

  addEventListener(type: string, listener: Listener): void {
    let s = this.map.get(type);
    if (s === undefined) this.map.set(type, (s = new Set()));
    s.add(listener);
  }

  removeEventListener(type: string, listener: Listener): void {
    this.map.get(type)?.delete(listener);
  }

  listeners(): number {
    let n = 0;
    for (const s of this.map.values()) n += s.size;
    return n;
  }

  dispatch(type: string, fields: Record<string, unknown> = {}): void {
    const ev = { type, ...fields } as unknown as Event;
    for (const l of [...(this.map.get(type) ?? [])]) l(ev);
  }
}

export interface MemoryPart {
  chunks: Uint8Array[];
  flushes: number;
  closed: boolean;
}

/** Parts in memory. `slowMs` makes every write take that long on `clock` (moved at once, as a held OPFS write). */
export class MemoryDir implements PartDir {
  readonly files = new Map<string, MemoryPart>();
  /** Every call, in order: `create part-1`, `remove part-2`. */
  readonly calls: string[] = [];
  slowMs = 0;

  constructor(private readonly clock?: FakeDebugClock) {}

  create(name: string): PartFile {
    this.calls.push(`create ${name}`);
    const part: MemoryPart = { chunks: [], flushes: 0, closed: false };
    this.files.set(name, part);
    return {
      write: (bytes) => {
        if (part.closed) throw new Error(`${name} is closed`);
        if (this.slowMs > 0) this.clock?.move(this.slowMs);
        part.chunks.push(bytes.slice());
      },
      flush: () => {
        part.flushes++;
      },
      close: () => {
        part.closed = true;
      },
    };
  }

  remove(name: string): void {
    this.calls.push(`remove ${name}`);
    this.files.delete(name);
  }

  text(name: string): string {
    const p = this.files.get(name);
    if (p === undefined) return '';
    const dec = new TextDecoder();
    return p.chunks.map((c) => dec.decode(c)).join('');
  }

  /** Every part kept, joined in name order (part-1, part-2, … by number). */
  all(): string {
    const names = [...this.files.keys()].sort((a, b) => Number(a.replace(/\D+/g, '')) - Number(b.replace(/\D+/g, '')));
    return names.map((n) => this.text(n)).join('');
  }
}
