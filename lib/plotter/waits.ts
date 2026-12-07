/**
 * O3: the plotter page's one registry of waits (lib/waits/registry.ts, shared with the FFT tool since O3c, says what a
 * wait is and how the status line and the result places show it). Every plotter module imports the registry and its
 * types from here.
 */
import { WaitRegistry } from '../waits/registry';

export * from '../waits/registry';

/** The page's one registry. */
export const waits = new WaitRegistry();
