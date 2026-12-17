// Making the bench worker, apart from client.ts because `import.meta` cannot load in Node tests (as
// lib/serial/worker/spawn.ts). The page calls `openBenchClient()`.

import { BenchClient, benchSupport, type WorkerLike } from './client';

export function spawnBenchWorker(): Worker {
  // @ts-expect-error -- tsconfig uses module: node16 which flags import.meta.url; Next.js bundles module workers
  return new Worker(new URL('./bench.worker.ts', import.meta.url), { type: 'module' });
}

/** The client over a new worker. Throws, in plain words, where the browser has no workers or no private storage;
 * call `client.start()` next (it rejects when the storage cannot be used after all). */
export function openBenchClient(): BenchClient {
  const support = benchSupport();
  if (support.message !== null) throw new Error(support.message);
  return new BenchClient(spawnBenchWorker() as unknown as WorkerLike);
}
