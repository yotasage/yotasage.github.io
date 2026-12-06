/**
 * Spawning the data worker and choosing the host (P3b2; notes-P3a.md §5 "Choice"): `WorkerHost` when the browser
 * has `OffscreenCanvas` with `transferToImageBitmap` and the worker could make a 2D context (`ready.offscreen`);
 * otherwise, or with `forceLocal` (`?plotterHost=local`), `LocalHost`. A worker that fails or sends no `ready`
 * within 10 s is dropped for `LocalHost` as well. Apart from host.ts because `import.meta` cannot load in Node tests.
 */

import { WorkerHost, type DataHost } from './host';
import type { LocalHost as LocalHostClass } from './localHost';

export function spawnDataWorker(): Worker {
  // @ts-expect-error -- tsconfig uses module: node16 which flags import.meta.url; Next.js bundles module workers
  return new Worker(new URL('./entry.ts', import.meta.url), { type: 'module' });
}

export function canRenderOffscreen(): boolean {
  return typeof Worker === 'function' && typeof OffscreenCanvas === 'function' && 'transferToImageBitmap' in OffscreenCanvas.prototype;
}

export async function openDataHost(opts: { forceLocal?: boolean } = {}): Promise<DataHost> {
  if (!opts.forceLocal && canRenderOffscreen()) {
    let host: WorkerHost | null = null;
    try {
      host = new WorkerHost(spawnDataWorker());
      const r = await host.ready;
      if (r.offscreen) return host;
    } catch {
      // Falls back below.
    }
    host?.dispose();
  }
  // P5: the page's core (DataCore with its readers and renderers) is loaded only when it is used.
  // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
  const { LocalHost } = (await import('./localHost')) as { LocalHost: typeof LocalHostClass };
  return new LocalHost();
}
