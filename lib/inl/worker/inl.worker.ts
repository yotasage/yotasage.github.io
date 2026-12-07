/**
 * The INL & DNL analyser's worker (L5): the analysis core served on the worker's own port. Spawned by spawn.ts with
 * `new Worker(new URL('./inl.worker.ts', import.meta.url), { type: 'module' })`; files arrive as `File` objects and
 * are read here, so the page never holds the readings.
 */

import { serveCore, type Port } from './serve';

serveCore(self as unknown as Port);
