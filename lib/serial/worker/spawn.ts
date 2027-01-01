// Making the serial worker and loading the page core (S4b), apart from client.ts because `import.meta` cannot load in
// Node or in the harness's classic-script bundle. S5's page calls `openSerialClient()`. The regex trial's worker is made
// in lib/logging/worker/spawnTrial.ts.

import { SerialClient, type ClientOptions } from '../client';
import type { SerialCore } from './core';
import { spawnSearchWorker } from './spawnSearch';

export function spawnSerialWorker(): Worker {
  // @ts-expect-error -- tsconfig uses module: node16 which flags import.meta.url; Next.js bundles module workers
  return new Worker(new URL('./serial.worker.ts', import.meta.url), { type: 'module' });
}

export async function loadPageCore(): Promise<typeof SerialCore> {
  // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
  const m = (await import('./core')) as { SerialCore: typeof SerialCore };
  return m.SerialCore;
}

/** The serial client over the worker (the page core when no worker can be made, or with `forceLocal`). */
export function openSerialClient(o: Partial<ClientOptions> = {}): Promise<SerialClient> {
  return SerialClient.open({ spawn: spawnSerialWorker, loadCore: loadPageCore, spawnSearch: spawnSearchWorker, ...o });
}
