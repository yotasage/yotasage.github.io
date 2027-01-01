// What the tests of guard.ts's users share: a counted clock, and workers that answer when a test says so and can stop for
// good on a request, as a runaway exec does. No real time anywhere.

import type { GuardReply, TrialTimers } from './guard';
import type { TrialWorkerLike } from './trialClient';

export class Clock implements TrialTimers {
  t = 0;
  private id = 0;
  private readonly list = new Map<number, { at: number; fn: () => void }>();
  now = (): number => this.t;
  set = (fn: () => void, ms: number): number => {
    this.list.set(++this.id, { at: this.t + ms, fn });
    return this.id;
  };
  clear = (h: unknown): void => void this.list.delete(h as number);
  get waiting(): number {
    return this.list.size;
  }
  /** Goes on `ms`, running what falls due in order. */
  go(ms: number): void {
    const end = this.t + ms;
    for (;;) {
      const next = [...this.list].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!next) break;
      this.list.delete(next[0]);
      this.t = Math.max(this.t, next[1].at);
      next[1].fn();
    }
    this.t = Math.max(this.t, end);
  }
}

export interface FakeWorker<R> extends TrialWorkerLike {
  ended: boolean;
  /** Every request it got. */
  got: R[];
  ready(): void;
  /** Serves the oldest request, or stops for good on it. Returns false when there was none. */
  serve(): boolean;
  /** Dies, as a worker that runs out of memory. */
  die(): void;
}

/** `make`: the worker's side; `hangs`: the number a request would stop at (as it names its lines), −1 when it ends. */
export function fakeWorkers<R extends { named: boolean }, A>(make: (post: (m: GuardReply<A>) => void) => (r: R) => void, hangs: (r: R) => number) {
  const workers: FakeWorker<R>[] = [];
  const spawn = (): FakeWorker<R> => {
    const queue: R[] = [];
    let hung = false;
    let out: GuardReply<A>[] = [];
    const say = (m: GuardReply<A>): void => {
      if (!w.ended) w.onmessage?.({ data: m } as MessageEvent);
    };
    const server = make((m) => void out.push(m));
    const w: FakeWorker<R> = {
      ended: false, got: [], onmessage: null, onerror: null,
      postMessage: (m, transfer) => {
        // (as a browser does it: what is handed over is gone for the sender)
        const r = structuredClone(m, { transfer }) as R;
        w.got.push(r);
        queue.push(r);
      },
      terminate: () => void (w.ended = true),
      ready: () => say({ type: 'ready' }),
      serve: () => {
        const r = queue.shift();
        if (!r || hung || w.ended) return false;
        const at = hangs(r);
        out = [];
        if (at < 0) server(r);
        else {
          hung = true;
          if (r.named) for (let i = 0; i <= at; i++) out.push(i);
        }
        out.forEach(say);
        return true;
      },
      die: () => w.onerror?.({ message: 'gone', preventDefault() {} } as ErrorEvent),
    };
    workers.push(w);
    return w;
  };
  return { workers, spawn, last: () => workers[workers.length - 1] };
}
