// The serial monitor's dedicated worker (S4b): the core of core.ts over this worker's `navigator.serial`. The string
// below marks this chunk for the harness, which puts its fake Web Serial in front of it (notes-S1.md).

import { SerialCore } from './core';
import type { Journal } from '../../logging/journal';
import { isOpenReadHello, serveOpenRead } from './openRead';
import type { Command } from './protocol';
import type { SerialLike } from '../ports';

interface WorkerScope {
  postMessage(msg: unknown, transfer: Transferable[]): void;
  onmessage: ((ev: MessageEvent) => void) | null;
  navigator: { serial?: SerialLike };
  __serialWorker?: string;
}

const scope = self as unknown as WorkerScope;
scope.__serialWorker = '__SERIAL_WORKER__';
const core = new SerialCore({ post: (m, t) => scope.postMessage(m, t ?? []), serial: scope.navigator.serial ?? null, local: false });
// U3b (D465): the page's channel for reading a log still being written; the journal is the core's own (BL612 moves
// this into the protocol)
const journal = () => (core as unknown as { journal: Journal | null }).journal;
scope.onmessage = (e) => {
  if (isOpenReadHello(e.data)) serveOpenRead(e.data.port, journal);
  else core.handle(e.data as Command);
};
