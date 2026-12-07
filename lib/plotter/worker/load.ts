/**
 * Reading a file for the data core (P3b2, streaming since P4a). Bytes and `File`s are read in chunks by
 * `lib/waveforms/stream` (samples written at the chosen precision, caps checked as data arrives, slices with a pause
 * between them, cancel between any two), and each analog channel's pyramid is built while the data arrives, so
 * `progress.built` tells how much of the overview could be drawn. Text, and files mapped by the CSV import dialog,
 * are read whole as before. The reader precision is set for the read only and put back after, so the page's fallback
 * core leaves the page's own setting as it was.
 */

import { setReaderPrecision } from '../../waveforms/limits';
import { parseNpzBufferAsync, parseNpyBuffer, parseWavBuffer, parseWaveformText } from '../../waveforms/loaders';
import { parseSpiceRawBuffer } from '../../waveforms/spiceRaw';
import { byteSource, LoadCancelledError, type RawSampleOptions, type BadLinePolicy, type ColumnsView, type Delimiter, type SkippedLines, type StreamControl, streamWaveform } from '../../waveforms/stream';
import type { WaveformDataset } from '../../waveforms/types';
import { parseVcdText } from '../../waveforms/vcd';
import { type CsvMappingConfig, parseDelimitedWithMapping } from '../csvMapper';
import { fromWaveformDataset, type PlotDataset } from '../data/dataset';
import type { PrecisionSetting } from '../data/precision';
import { adoptBuilder, PyramidBuilder } from '../data/pyramid';
import type { Values } from '../data/timeAxis';

export interface LoadInput {
  name: string;
  data: ArrayBuffer | Blob | string;
  precision: PrecisionSetting;
  csvMapping?: CsvMappingConfig;
  runLabel?: string;
  /** Reader options a fix of an import error sets (D29): decimal commas, the delimiter, skipping bad lines. */
  decimalComma?: boolean;
  delimiter?: Delimiter;
  badLines?: BadLinePolicy;
  /**
   * N1r: the other file of a header and data pair (R&S RTB2000 `.BXM`/`.BIN`, `.FXM`/`.FLT`) that the page paired by
   * name (`pairRtbFiles`); either file may be `data`. Read through the streaming path only.
   */
  companion?: { name: string; data: ArrayBuffer | Blob };
  /** N1b-1: the import error card's "Read as raw samples" settings (the file is then read only that way). */
  raw?: RawSampleOptions;
}

/** A streaming load's progress: bytes read of `total`, rows so far, and the share of their pyramid built (0–1). */
export interface LoadProgress {
  bytes: number;
  total: number;
  rows: number;
  built: number;
}

export interface LoadHooks extends Pick<StreamControl, 'signal' | 'pause' | 'now' | 'budgetMs' | 'chunkBytes' | 'stats'> {
  onProgress?(p: LoadProgress): void;
  /** The lines a text file skipped (bad lines with `badLines: 'skip'`). */
  onSkipped?(s: SkippedLines): void;
  /** Called with the columns so far (after the pyramids advanced); P4b's early overview reads them. */
  onRows?(cols: ColumnsView, pyramids: readonly (PyramidBuilder | null)[]): void;
}

async function readWhole(name: string, data: ArrayBuffer | string, csvMapping: CsvMappingConfig | undefined, runLabel: string | undefined): Promise<WaveformDataset> {
  if (typeof data === 'string') {
    return csvMapping ? parseDelimitedWithMapping(data, name, csvMapping) : parseWaveformText(data, name, { runLabel });
  }
  const lower = name.toLowerCase();
  if (lower.endsWith('.raw')) return parseSpiceRawBuffer(data, name, runLabel);
  if (lower.endsWith('.npy')) return parseNpyBuffer(data, name, { runLabel });
  if (lower.endsWith('.npz')) return parseNpzBufferAsync(data, name, { runLabel });
  if (lower.endsWith('.wav')) return parseWavBuffer(data, name, { runLabel });
  const text = new TextDecoder().decode(data);
  if (csvMapping) return parseDelimitedWithMapping(text, name, csvMapping);
  return lower.endsWith('.vcd') ? parseVcdText(text, name, runLabel) : parseWaveformText(text, name, { runLabel });
}

/** Most samples one progress step advances a pyramid by (a builder that starts over catches up over several). */
const PYRAMID_STEP = 1 << 19;

/** The pyramids of a streaming read's channels, advanced as rows arrive and moved onto the arrays that grow. */
export class StreamPyramids {
  readonly builders: (PyramidBuilder | null)[] = [];
  private rows = 0;

  update(cols: ColumnsView, leftMs = 2): void {
    this.rows = cols.rows;
    // One time budget for every channel's step (F52, U4a), at most what is left of the reader's slice (F55); each
    // channel advances by at least one piece.
    const deadline = performance.now() + Math.min(2, leftMs);
    cols.channels.forEach((arr, c) => {
      let b = this.builders[c] ?? null;
      if (b === null) b = new PyramidBuilder(arr);
      else if (b.source !== arr) b = b.rebase(arr);
      this.builders[c] = b;
      b.advanceUntil(Math.min(cols.rows, b.pyramid.built + PYRAMID_STEP), deadline);
    });
  }

  /** Share of the rows so far whose pyramid is built, over every channel. */
  built(rows = this.rows): number {
    if (this.builders.length === 0 || rows <= 0) return 0;
    let done = 0;
    for (const b of this.builders) done += Math.min(rows, b ? b.pyramid.built : 0);
    return done / (rows * this.builders.length);
  }

  /** Hands each builder on to the channel's final array as its cached pyramid (the core's build then continues it). */
  finish(finals: readonly Values[]): void {
    finals.forEach((arr, c) => {
      const b = this.builders[c];
      if (!b) return;
      adoptBuilder(arr, b.source === arr ? b : b.rebase(arr));
    });
    this.builders.length = 0;
  }
}

/** Reads the file (bytes, a `File`/`Blob`, or text) into a `PlotDataset` at the given precision. */
export async function loadDataset(input: LoadInput, hooks: LoadHooks = {}): Promise<PlotDataset> {
  const before = setReaderPrecision(input.precision);
  try {
    if (typeof input.data === 'string' || input.csvMapping) {
      const raw = typeof input.data === 'string' ? input.data : input.data instanceof ArrayBuffer ? input.data : await input.data.arrayBuffer();
      const bytes = typeof raw === 'string' ? undefined : raw.byteLength;
      const ds = await readWhole(input.name, raw, input.csvMapping, input.runLabel);
      return fromWaveformDataset(ds, { precision: input.precision, filename: input.name, bytes });
    }
    const source = byteSource(input.data);
    const pyramids = new StreamPyramids();
    const control: StreamControl = {
      signal: hooks.signal,
      pause: hooks.pause,
      now: hooks.now,
      budgetMs: hooks.budgetMs,
      chunkBytes: hooks.chunkBytes,
      stats: hooks.stats,
      onRows: (cols) => {
        pyramids.update(cols, control.sliceLeft?.());
        hooks.onRows?.(cols, pyramids.builders);
      },
      onProgress: hooks.onProgress ? (p) => hooks.onProgress?.({ ...p, built: pyramids.built(p.rows) }) : undefined,
    };
    const { ds, skipped } = await streamWaveform(
      source,
      input.name,
      {
        precision: input.precision,
        runLabel: input.runLabel,
        decimalComma: input.decimalComma,
        delimiter: input.delimiter,
        badLines: input.badLines,
        companion: input.companion ? { name: input.companion.name, source: byteSource(input.companion.data) } : undefined,
        raw: input.raw,
      },
      control
    );
    if (skipped.malformed + skipped.empty > 0) hooks.onSkipped?.(skipped);
    // The conversion (uniform detection) and handing on the pyramids start a task of their own.
    if (hooks.pause) await hooks.pause();
    if (hooks.signal?.aborted) throw new LoadCancelledError();
    // The streamed channels may already be 32-bit: `fromWaveformDataset` keeps arrays at the precision it resolves.
    const bytes = source.size + (input.companion ? byteSource(input.companion.data).size : 0);
    const pd = fromWaveformDataset(ds, { precision: input.precision, filename: input.name, bytes });
    if (pyramids.builders.length > 0) pyramids.finish(pd.channels.filter((c) => c.kind === 'analog').map((c) => c.values));
    return pd;
  } finally {
    setReaderPrecision(before);
  }
}
