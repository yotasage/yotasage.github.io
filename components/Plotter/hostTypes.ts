/**
 * The data host link's shared types (split from usePlotHost.ts, F1): what the stage asks a frame for, the presenter,
 * the page's document inputs and a streaming load's options and results. usePlotHost.ts re-exports them.
 */

import type { DatasetShell } from '../../lib/plotter/data/shell';
import type { PrecisionSetting } from '../../lib/plotter/data/precision';
import type { FigureView } from '../../lib/plotter/figureView';
import type { LayoutSnapshot } from '../../lib/plotter/render/snapshot';
import type { CursorState, FigureConfig, SiteShade, TraceConfig } from '../../lib/plotter/types';
import type { Reply } from '../../lib/plotter/worker/protocol';
import type { RawSampleOptions } from '../../lib/waveforms/stream';

/** What the stage asks a frame for; the view and the document come from the page's latest inputs. */
export interface FrameAsk {
  size: { w: number; h: number }; // CSS pixels
  dpr: number;
  hoveredTraceId: string | null;
  cursors?: CursorState;
}

export type FrameImage = CanvasImageSource & { width: number; height: number };

/**
 * Draws a frame on the base canvas. With `moved`, the frame was drawn for the view `from`: the presenter moves it
 * (`movedFrames`, X and Y, linear or log: U4a) to show `to` until the frame of that view arrives (P3c2, notes-P3a.md §4).
 */
export type Presenter = (image: FrameImage, layout: LayoutSnapshot, moved?: { from: FigureView; to: FigureView }) => void;

export interface DocInputs {
  figure: FigureConfig;
  traces: TraceConfig[];
  waterfallOffset: number | undefined;
  isSiteDark: SiteShade;
  lang: 'en' | 'nb'; // O4b: the day marks' weekdays
}

/** Reader options of a streaming load: the precision, an import error's fixes (D29), the dataset a re-read replaces. */
export interface StreamLoadOptions {
  precision: PrecisionSetting;
  decimalComma?: boolean;
  delimiter?: ',' | ';' | '	';
  badLines?: 'skip' | 'error';
  replaceId?: string;
  /** N1r-b: the data file of an RTB2000 header (or the header of a data file), read with it as one dataset. */
  companion?: { name: string; data: Blob };
  /** N1b-1: the import error card's "Read as raw samples" settings. */
  raw?: RawSampleOptions;
}
/** Lines a text file skipped: bad lines, empty lines, the first bad line (1-based; 0 when none). */
export interface SkippedNote {
  malformed: number;
  empty: number;
  firstLine: number;
}
export interface LoadedFile {
  dataset: DatasetShell;
  skipped?: SkippedNote;
}
export interface LoadWatch {
  onJob?(job: number): void;
  onProgress?(p: Extract<Reply, { type: 'loadProgress' }>): void;
  onPreview?(p: Extract<Reply, { type: 'loadPreview' }>): void;
}
