/**
 * P2 (D56, BL440): the part `notes`, the charts' notes loaded on first use (lazyPart.tsx). It holds ChartNotes.tsx (the
 * hook that lays out, draws and edits a chart's notes, with NoteParts.tsx, noteOps.ts, noteSources.ts and
 * lib/inl/plot/annotate.ts). It is asked for by every chart's first-load hook (useChartNotes.tsx) when a note tool is
 * chosen or the chart has notes, by InlTool when the page holds any note (a session file, undo), by the figure exports
 * before they draw, and fetched with the other parts by `prefetchParts`.
 */
import { part } from './lazyPart';
import type * as ChartNotesModule from './ChartNotes';

// @ts-expect-error TS2835: Turbopack resolves our own files without the extension (CLAUDE.md, "tsconfig uses module node16").
export const NOTES = part('notes', () => import('./ChartNotes') as Promise<typeof ChartNotesModule>);
