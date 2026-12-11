/**
 * Making the analyser's client (L5): the worker when one can be made and says `ready` within 10 s, otherwise (or with
 * `forceLocal`, e.g. `?inlHost=local`) the page's fallback, whose core is loaded with `await import` only then. Apart
 * from client.ts because `import.meta` cannot load in Node tests (as lib/plotter/worker/spawn.ts).
 */

import type { WaitRegistry } from '../../waits/registry';
import { InlClient, workerHost } from './client';
import type { localHost as LocalHostFn } from './local';

export function spawnInlWorker(): Worker {
  // @ts-expect-error -- tsconfig uses module: node16 which flags import.meta.url; Next.js bundles module workers
  return new Worker(new URL('./inl.worker.ts', import.meta.url), { type: 'module' });
}

const READY_MS = 10_000;

export async function openInlClient(opts: { forceLocal?: boolean; waits?: WaitRegistry } = {}): Promise<InlClient> {
  if (!opts.forceLocal && typeof Worker === 'function') {
    let client: InlClient | null = null;
    try {
      client = new InlClient(workerHost(spawnInlWorker()), { waits: opts.waits });
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('no ready')), READY_MS);
      });
      try {
        await Promise.race([client.ready, late]);
      } finally {
        clearTimeout(timer);
      }
      return client;
    } catch {
      client?.dispose();
    }
  }
  // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
  const { localHost } = (await import('./local')) as { localHost: typeof LocalHostFn };
  return new InlClient(localHost(), { waits: opts.waits });
}
