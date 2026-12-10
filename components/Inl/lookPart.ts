/**
 * P5b (D52, B-JS): the part `look` (lazyPart.tsx), loaded on first use and with the other parts on idle: the Inspector's
 * section Trace (TraceInspector.tsx) and the legend's colour popover (LegendPopover.tsx). W5b: Traces ▾'s rows moved to
 * the part `traces` (tracesPart.ts), the Traces tab's.
 */
import type * as TraceInspectorModule from './TraceInspector';
import { part } from './lazyPart';

// @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
export const LOOK = part('look', () => import('./TraceInspector') as Promise<typeof TraceInspectorModule>);
