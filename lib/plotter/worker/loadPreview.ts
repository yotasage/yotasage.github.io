/**
 * The data core's side of a streaming load that the page watches (P4b): the early overview (`loadPreview`, min and
 * max per column of the rows read so far, drawn by the page while the file arrives) and the re-read of an open
 * dataset at another precision, which keeps the dataset's id, names and channel ids so the traces stay as they are.
 */

import type { PlotDataset } from '../data/dataset';
import { rangeMinMax, type MinMax, type PyramidBuilder } from '../data/pyramid';
import type { ColumnsView } from '../../waveforms/stream';
import { PROTOCOL_VERSION, type Reply } from './protocol';

/** Columns of the overview (the page scales them to its strip). */
export const PREVIEW_WIDTH = 240;
/** Channels the overview shows. */
export const PREVIEW_LANES = 4;
/** Least time between two overviews, ms (the first goes as soon as any pyramid data exists). */
export const PREVIEW_EVERY_MS = 120;

/**
 * Min and max of each of `width` columns spread over `span` rows, for the first `PREVIEW_LANES` channels, from the
 * pyramids built so far (NaN where no row is built yet); null when no pyramid has data.
 */
export function previewLanes(builders: readonly (PyramidBuilder | null)[], rows: number, span: number, width = PREVIEW_WIDTH): Float32Array | null {
  const lanes: PyramidBuilder[] = [];
  for (const b of builders) if (b && lanes.length < PREVIEW_LANES) lanes.push(b);
  if (lanes.length === 0 || !lanes.some((b) => b.pyramid.built > 0)) return null;
  const out = new Float32Array(lanes.length * width * 2).fill(Number.NaN);
  const total = Math.max(rows, span, 1);
  const mm: MinMax = { min: Number.NaN, max: Number.NaN };
  for (let c = 0; c < lanes.length; c++) {
    const b = lanes[c];
    const built = Math.min(rows, b.pyramid.built);
    for (let i = 0; i < width; i++) {
      const i0 = Math.floor((i * total) / width);
      if (i0 >= built) break;
      const i1 = Math.max(i0, Math.min(built, Math.floor(((i + 1) * total) / width)) - 1);
      rangeMinMax(b.pyramid, b.source, i0, i1, mm);
      out[(c * width + i) * 2] = mm.min;
      out[(c * width + i) * 2 + 1] = mm.max;
    }
  }
  return out;
}

/** Posts the early overview of load `job`: the first as soon as there is pyramid data, then at most every 120 ms. */
export class LoadPreviewer {
  private bytes = 0;
  private total = 0;
  private last = Number.NEGATIVE_INFINITY;
  private pending = false;
  /** Overviews posted (for the checks). */
  count = 0;

  constructor(
    private readonly job: number,
    private readonly now: () => number,
    private readonly post: (msg: Reply, transfer: Transferable[]) => void,
    private readonly schedule: (fn: () => void) => void
  ) {}

  progress(bytes: number, total: number): void {
    this.bytes = bytes;
    this.total = total;
  }

  /** After a reader slice: the overview is made in a task of its own (the slice stays within its budget). */
  rows(cols: ColumnsView, builders: readonly (PyramidBuilder | null)[]): void {
    if (this.pending || this.now() - this.last < PREVIEW_EVERY_MS) return;
    const rows = cols.rows;
    this.pending = true;
    this.schedule(() => {
      this.pending = false;
      // Rows expected in the whole file, from the share of its bytes read so far. Builders handed on at the end of
      // the read are gone (an empty list): no overview then.
      const estRows = this.bytes > 0 && this.total > this.bytes ? Math.round((rows * this.total) / this.bytes) : rows;
      const lanes = previewLanes(builders, rows, estRows);
      if (!lanes) return;
      this.last = this.now();
      this.count++;
      this.post({ v: PROTOCOL_VERSION, type: 'loadPreview', job: this.job, rows, estRows, width: PREVIEW_WIDTH, lanes }, [lanes.buffer as ArrayBuffer]);
    });
  }
}

/**
 * Makes `next` (the same file read again at another precision) take the place of `old`: its id, name, run label and
 * each channel's id, name and unit; channels `old` has beyond the file's (formula channels) are kept when they have
 * the file's length. Returns false when the file no longer has the dataset's channels.
 */
export function takePlaceOf(next: PlotDataset, old: PlotDataset): boolean {
  const n = next.channels.length;
  if (n > old.channels.length) return false;
  const len = n > 0 ? next.channels[0].values.length : 0;
  for (let i = n; i < old.channels.length; i++) if (old.channels[i].values.length !== len) return false;
  next.id = old.id;
  next.name = old.name;
  next.runLabel = old.runLabel;
  next.channels = next.channels.map((c, i) => ({ ...c, id: old.channels[i].id, name: old.channels[i].name, unit: old.channels[i].unit }));
  for (let i = n; i < old.channels.length; i++) next.channels.push(old.channels[i]);
  return true;
}
