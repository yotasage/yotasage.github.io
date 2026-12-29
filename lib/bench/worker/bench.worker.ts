// The Instrument control tool's dedicated worker (D38): the core of core.ts on the computer's clock, this worker's
// own `navigator.serial` (the page only asks for the permission and says "connect") and the origin's private
// storage, whose sync access handles exist only here. The string below marks this chunk for the browser harness,
// which puts its fake Web Serial in front of it (B1b).

import { LOCAL_ZONE } from '../../serial/logger/format';
import { readPair, readTick } from '../../serial/logger/pcclock';
import { heldSessions } from '../../serial/logger/recover';
import { stamp } from '../../serial/port';
import { realClock } from '../clock';
import { benchRoot } from '../log/store';
import { simBench } from '../sim/bench';
import { SerialPorts, type SerialApi } from '../transport/webserial';
import { BenchCore } from './core';
import { errorText, type Command, type WorkerMessage } from './protocol';

interface WorkerScope {
  postMessage(message: WorkerMessage): void;
  onmessage: ((ev: MessageEvent) => void) | null;
  addEventListener(type: string, fn: (ev: Event) => void): void;
  navigator: { serial?: SerialApi };
  __benchWorker?: string;
}

const scope = self as unknown as WorkerScope;
scope.__benchWorker = '__BENCH_WORKER__';
const clock = realClock(); // the same scale as `stamp()`: performance.timeOrigin + performance.now()
const serial = scope.navigator.serial ?? null;

const core = new BenchCore({
  clock,
  post: (m) => scope.postMessage(m),
  root: async () => {
    const handle = (globalThis as { FileSystemFileHandle?: { prototype: object } }).FileSystemFileHandle;
    if (!handle || !('createSyncAccessHandle' in handle.prototype)) throw new Error('this browser cannot write files from a worker (no createSyncAccessHandle)');
    return benchRoot();
  },
  pair: () => readPair(stamp),
  tick: () => readTick(stamp),
  zone: LOCAL_ZONE,
  held: heldSessions,
  ports: serial === null ? null : new SerialPorts(serial, { clock }),
  sim: simBench,
});

scope.onmessage = (e) => core.handle(e.data as Command);
// Nothing may vanish: what nobody caught reaches the page as a state.
scope.addEventListener('error', (e) => core.fail(errorText((e as ErrorEvent).error ?? (e as ErrorEvent).message)));
scope.addEventListener('unhandledrejection', (e) => core.fail(errorText((e as PromiseRejectionEvent).reason)));
