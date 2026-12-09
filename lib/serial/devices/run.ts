// Drives a device program as a byte stream: what the device writes comes out as UTF-8 chunks (`output`), what the
// host sends goes in (`input`), the host's signals reach the device's `onSignal` handlers, and the device's own
// unplug faults come out as events. Works under the real clock and the virtual clock alike.

import type { Clock } from './clock';
import { DeviceStopped, type Device, type DeviceProgram, type SignalName, type SignalState } from './contract';
import { createRandom } from './random';

export type RunEvent = { kind: 'unplug'; seconds: number; at: number } | { kind: 'replug'; at: number };

export interface RunOptions {
  clock: Clock;
  seed: number;
  /** What `print` appends. */
  lineEnd: string;
  /** Each `print` or `write` as one chunk of bytes (never empty). */
  output(bytes: Uint8Array): void;
  /** The device's `log` notes. */
  note?(text: string, at: number): void;
  /** The device's unplug faults. */
  event?(e: RunEvent): void;
  /** Signals when the device starts; all off when absent (the host then raises DTR and RTS as Chromium's open does). */
  signals?: Partial<SignalState>;
}

export interface RunResult {
  reason: 'returned' | 'stopped' | 'error';
  error?: unknown;
}

export interface DeviceRun {
  /** Bytes (or UTF-8 text) the host sends; lost while the device is unplugged or stopped. */
  input(data: Uint8Array | string): void;
  /** Changes signals; each change calls the device's handlers at once. */
  setSignals(signals: Partial<SignalState>): void;
  signals(): SignalState;
  /** Device time in seconds. */
  time(): number;
  /** Ends the program: its pending wait (and every later one) rejects with `DeviceStopped`. */
  stop(): void;
  readonly stopped: boolean;
  /** True between the device's `unplug` and its `replug` event. */
  readonly unplugged: boolean;
  /** Resolves when the program ends. */
  readonly done: Promise<RunResult>;
}

const CR = 13;
const LF = 10;

interface Waiter {
  kind: 'line' | 'bytes' | 'sleep';
  resolve(value: unknown): void;
  reject(error: unknown): void;
  cancel: () => void;
}

export function run(program: DeviceProgram, options: RunOptions): DeviceRun {
  const { clock, lineEnd, output } = options;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const start = clock.now();
  const sig: SignalState = { dtr: false, rts: false, break: false, ...options.signals };
  const handlers: Record<SignalName, ((on: boolean) => void)[]> = { dtr: [], rts: [], break: [] };
  let buf = new Uint8Array(256);
  let len = 0;
  let skipLF = false;
  let waiter: Waiter | null = null;
  let stopped = false;
  let unplugged = false;

  const time = (): number => clock.now() - start;

  const emit = (bytes: Uint8Array): void => {
    if (!stopped && !unplugged && bytes.length > 0) output(bytes);
  };

  const dropLeadingLF = (): void => {
    if (skipLF && len > 0) {
      skipLF = false;
      if (buf[0] === LF) consume(1);
    }
  };

  function consume(n: number): void {
    buf.copyWithin(0, n, len);
    len -= n;
  }

  const takeLine = (): string | null => {
    dropLeadingLF();
    for (let i = 0; i < len; i++) {
      const b = buf[i];
      if (b === CR || b === LF) {
        const line = decoder.decode(buf.subarray(0, i));
        consume(i + 1);
        skipLF = b === CR;
        return line;
      }
    }
    return null;
  };

  const takeBytes = (): Uint8Array | null => {
    dropLeadingLF();
    if (len === 0) return null;
    const out = buf.slice(0, len);
    len = 0;
    return out;
  };

  const settle = (w: Waiter, value: unknown): void => {
    waiter = null;
    w.cancel();
    w.resolve(value);
  };

  const wake = (): void => {
    const w = waiter;
    if (w === null || w.kind === 'sleep') return;
    const value = w.kind === 'line' ? takeLine() : takeBytes();
    if (value !== null) settle(w, value);
  };

  function wait<T>(kind: Waiter['kind'], timeout: number | undefined, take: () => T | null, onTimeout: T): Promise<T> {
    if (stopped) return Promise.reject(new DeviceStopped());
    if (waiter !== null) return Promise.reject(new Error('A device may wait for one thing at a time.'));
    const ready = take();
    if (ready !== null) return Promise.resolve(ready);
    const t = timeout === undefined ? Infinity : timeout;
    if (!(t > 0) && kind !== 'sleep') return Promise.resolve(onTimeout);
    return new Promise<T>((resolve, reject) => {
      const w: Waiter = { kind, resolve: resolve as (v: unknown) => void, reject, cancel: () => {} };
      w.cancel = clock.timer(t > 0 ? t : 0, () => {
        if (waiter === w) settle(w, onTimeout);
      });
      waiter = w;
    });
  }

  const sleep = (seconds: number): Promise<void> => wait<void>('sleep', seconds, () => null, undefined);

  const device: Device = {
    lineEnd,
    random: createRandom(options.seed),
    print(text = '') {
      emit(encoder.encode(text + lineEnd));
    },
    write(data) {
      emit(typeof data === 'string' ? encoder.encode(data) : data.slice());
    },
    readLine: (timeout) => wait<string | null>('line', timeout, takeLine, null),
    read: (timeout) => wait<Uint8Array | null>('bytes', timeout, takeBytes, null),
    time,
    sleep,
    onSignal(signal, handler) {
      handlers[signal].push(handler);
    },
    signals: () => ({ ...sig }),
    log(note) {
      if (!stopped) options.note?.(note, time());
    },
    async unplug(seconds) {
      if (stopped) throw new DeviceStopped();
      unplugged = true;
      len = 0;
      skipLF = false;
      options.event?.({ kind: 'unplug', seconds, at: time() });
      try {
        await sleep(seconds);
      } finally {
        unplugged = false;
      }
      len = 0;
      options.event?.({ kind: 'replug', at: time() });
    },
  };

  const done: Promise<RunResult> = (async () => {
    try {
      await program(device);
      return { reason: 'returned' } as RunResult;
    } catch (error) {
      return error instanceof DeviceStopped ? { reason: 'stopped' } : { reason: 'error', error };
    } finally {
      stopped = true;
    }
  })();

  return {
    input(data) {
      if (stopped || unplugged) return;
      const bytes = typeof data === 'string' ? encoder.encode(data) : data;
      if (bytes.length === 0) return;
      if (len + bytes.length > buf.length) {
        let size = buf.length * 2;
        while (size < len + bytes.length) size *= 2;
        const bigger = new Uint8Array(size);
        bigger.set(buf.subarray(0, len));
        buf = bigger;
      }
      buf.set(bytes, len);
      len += bytes.length;
      wake();
    },
    setSignals(next) {
      for (const name of ['dtr', 'rts', 'break'] as const) {
        const on = next[name];
        if (on === undefined || on === sig[name]) continue;
        sig[name] = on;
        if (stopped) continue;
        for (const h of handlers[name]) {
          try {
            h(on);
          } catch (e) {
            options.note?.(`signal handler failed: ${e instanceof Error ? e.message : String(e)}`, time());
          }
        }
      }
    },
    signals: () => ({ ...sig }),
    time,
    stop() {
      if (stopped) return;
      stopped = true;
      const w = waiter;
      if (w !== null) {
        waiter = null;
        w.cancel();
        w.reject(new DeviceStopped());
      }
    },
    get stopped() {
      return stopped;
    },
    get unplugged() {
      return unplugged;
    },
    done,
  };
}
