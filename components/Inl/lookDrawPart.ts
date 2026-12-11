/**
 * P6c-1 (D56, B-JS): the part `lookDraw` (lazyPart.tsx), the drawing of a trace's look beyond its colour (width, dash,
 * markers, opacity: lib/inl/plot/restyle.ts, which sets frame.ts' `TraceSink.put` drawing when it is imported). Asked
 * for by plotLooks.ts' `useKindLook` while a chart's style has such a look and the drawing is not there (a session, the
 * kept settings, a link, the trace inspector); the chart draws the colours alone until it arrives, then again with the
 * look (styleFor's style changes with `lookDrawn`). Fetched with the other parts on idle. The exports and the report
 * import restyle.ts themselves (exportRun.ts), so a figure never waits for it.
 */
import { part } from './lazyPart';
import type * as RestyleModule from '../../lib/inl/plot/restyle';

// @ts-expect-error TS2835: Turbopack resolves our own files without the extension (CLAUDE.md, "tsconfig uses module node16").
export const LOOK_DRAW = part('lookDraw', () => import('../../lib/inl/plot/restyle') as Promise<typeof RestyleModule>);
