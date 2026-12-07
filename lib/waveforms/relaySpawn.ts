/**
 * Spawning Send to FFT's relay worker (O1d-1, handoffRelay.ts); null where workers are missing or refused, and
 * `FftSender` then moves the payload itself. Apart from handoffRelay.ts because `import.meta` cannot load in Node tests.
 */

import { relayCarrier, type RelayPort } from './handoffRelay';
import type { Carrier } from './fftChannel';

export function spawnRelay(): (Carrier & { close(): void }) | null {
  if (typeof Worker !== 'function') return null;
  try {
    // @ts-expect-error -- tsconfig uses module: node16 which flags import.meta.url; Next.js bundles module workers
    const w = new Worker(new URL('./handoffRelay.worker.ts', import.meta.url), { type: 'module' });
    return relayCarrier(w as unknown as RelayPort);
  } catch {
    return null;
  }
}
