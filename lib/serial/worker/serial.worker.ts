// The serial monitor's dedicated worker (S4b): the core of core.ts over this worker's `navigator.serial`. The string
// below marks this chunk for the harness, which puts its fake Web Serial in front of it (notes-S1.md).

import { SerialCore } from './core';
import type { Command } from './protocol';
import type { SerialLike } from '../ports';
import { spawnSearchWorker } from './spawnSearch';

interface WorkerScope {
  postMessage(msg: unknown, transfer: Transferable[]): void;
  onmessage: ((ev: MessageEvent) => void) | null;
  navigator: { serial?: SerialLike };
  __serialWorker?: string;
}

const scope = self as unknown as WorkerScope;
scope.__serialWorker = '__SERIAL_WORKER__';
const core = new SerialCore({ post: (m, t) => scope.postMessage(m, t ?? []), serial: scope.navigator.serial ?? null, local: false, spawnSearch: spawnSearchWorker });
scope.onmessage = (e) => core.handle(e.data as Command);
