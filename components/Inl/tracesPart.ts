/**
 * W5b (D60, B-JS): the part `traces` (lazyPart.tsx): the Traces tab's rows (TracesRows.tsx), loaded while the left
 * panel shows that tab and with the other parts on idle.
 */
import type * as TracesRowsModule from './TracesRows';
import { part } from './lazyPart';

// @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
export const TRACES = part('traces', () => import('./TracesRows') as Promise<typeof TracesRowsModule>);
