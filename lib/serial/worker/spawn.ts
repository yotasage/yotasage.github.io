// Making the serial worker and the regex trial's worker, and loading the page core (S4b, S4c), apart from client.ts and
// trialClient.ts because `import.meta` cannot load in Node or in the harness's classic-script bundle. S5's page calls
// `openSerialClient()` and `trialRegex()`.

import { SerialClient, type ClientOptions } from '../client';
import type { SerialCore } from './core';
import { openReadHello } from './openRead';
import { RegexTrial, type TrialOptions, type TrialResult } from './trialClient';

export function spawnSerialWorker(): Worker {
  // @ts-expect-error -- tsconfig uses module: node16 which flags import.meta.url; Next.js bundles module workers
  const w: Worker = new Worker(new URL('./serial.worker.ts', import.meta.url), { type: 'module' });
  // U3b (D465): the channel over which the Logs view reads a log its logger still writes (openRead.ts), posted first
  const { hello, transfer } = openReadHello();
  w.postMessage(hello, transfer);
  return w;
}

/** The regex trial's throwaway worker (D113). */
export function spawnTrialWorker(): Worker {
  // @ts-expect-error -- as spawnSerialWorker
  return new Worker(new URL('./trial.worker.ts', import.meta.url), { type: 'module' });
}

export async function loadPageCore(): Promise<typeof SerialCore> {
  // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
  const m = (await import('./core')) as { SerialCore: typeof SerialCore };
  return m.SerialCore;
}

/** The serial client over the worker (the page core when no worker can be made, or with `forceLocal`). */
export function openSerialClient(o: Partial<ClientOptions> = {}): Promise<SerialClient> {
  return SerialClient.open({ spawn: spawnSerialWorker, loadCore: loadPageCore, ...o });
}

let trial: RegexTrial | null = null;
/** The page's one regex trial (made on first use; `warm()` it when an editor opens). */
export function regexTrial(): RegexTrial {
  return (trial ??= new RegexTrial(typeof Worker === 'function' ? spawnTrialWorker : null));
}

/**
 * D45, D113: tries `pattern` over `lines` (the editor's last 200) in the throwaway worker with a hard limit (1 s): `ok`
 * with each line's matches, `error` (does not compile), `timeout` with the line it stalled on ("This pattern takes too
 * long on these lines"), `superseded` by a later call, or `untried` without workers (accept with a warning).
 */
export function trialRegex(pattern: string, flags: string, lines: readonly string[], o?: TrialOptions): Promise<TrialResult> {
  return regexTrial().run(pattern, flags, lines, o);
}
