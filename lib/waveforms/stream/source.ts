/**
 * Streaming reads (P4a): a file is read in byte chunks (`Blob.slice`), text is decoded as it arrives and split into
 * lines across chunk boundaries, and the work is cut into slices of about `budgetMs` with a pause (a new task) between
 * them, so a worker answers hover and frames while it reads. A load can be cancelled between any two slices.
 */

/** Bytes that can be read in pieces: a `Blob`/`File` (read by `slice`) or bytes already in memory. */
export interface ByteSource {
  readonly size: number;
  read(offset: number, length: number): Promise<Uint8Array>;
  /** The `Blob`/`File` itself, where there is one (N1c-1: a worker mounts it for the HDF5 library instead of copying it). */
  readonly blob?: Blob;
}

export function byteSource(data: Blob | ArrayBuffer | Uint8Array): ByteSource {
  if (data instanceof ArrayBuffer || data instanceof Uint8Array) {
    const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
    return { size: u8.length, read: async (o, n) => u8.subarray(o, Math.min(u8.length, o + n)) };
  }
  const blob = data;
  return { size: blob.size, blob, read: async (o, n) => new Uint8Array(await blob.slice(o, Math.min(blob.size, o + n)).arrayBuffer()) };
}

/** Progress of a streaming read: bytes read of `total`, data rows (samples per channel) so far. */
export interface StreamProgress {
  bytes: number;
  total: number;
  rows: number;
}

/** The columns being filled, as the plotter's progressive pyramids see them (`ColumnSink`). */
export interface ColumnsView {
  readonly rows: number;
  /** The analog channel arrays (capacity-sized; samples `[0, rows)` are written). */
  readonly channels: readonly (Float64Array | Float32Array)[];
}

export interface StreamControl {
  /** Checked between slices; when set, the read stops with `LoadCancelledError`. */
  signal?: { readonly aborted: boolean };
  /** After every chunk (and once at the end). */
  onProgress?(p: StreamProgress): void;
  /** After every slice that wrote samples, with the columns so far (the plotter advances its pyramids here). */
  onRows?(cols: ColumnsView): void;
  /** Ends the slice: resolves in a new task (the data core's `schedule`). Without it, slices never pause. */
  pause?(): Promise<void>;
  now?(): number;
  /** A slice's work budget; 6 ms when left out. */
  budgetMs?: number;
  /** Bytes per read (a number, or a function for the tests' random sizes); 1 MiB when left out. */
  chunkBytes?: number | (() => number);
  /** Filled in: slices run and the longest, in ms (for the checks). */
  stats?: { slices: number; maxSliceMs: number };
  /** Filled in by the reader: the ms left in the current slice (0 once it is due), for `onRows` to bound its work by. */
  sliceLeft?: () => number;
}

export class LoadCancelledError extends Error {
  constructor() {
    super('The load was cancelled.');
    this.name = 'LoadCancelledError';
  }
}

export const DEFAULT_CHUNK_BYTES = 1 << 20;

/**
 * Bytes of a chunk converted between two looks at the slice clock (F55): 64 KiB is 8–64 thousand samples, well under
 * 0.1 ms of warm code and under 1 ms while the code is still cold, so a slice ends close to its budget. A whole 1 MiB
 * chunk at once ran a slice to 9–10 ms (the first chunk, cold and writing to fresh pages, to 14 ms).
 */
export const PIECE_BYTES = 1 << 16;

/** Whole units of `unit` bytes in one piece (at least one). */
export function pieceUnits(unit: number): number {
  return Math.max(1, Math.floor(PIECE_BYTES / Math.max(1, unit)));
}

/** Cuts the read into slices: `due()` says when the slice is over, `pause()` ends it. */
export class Ticker {
  private readonly now: () => number;
  private readonly budget: number;
  private start: number;
  constructor(private readonly c: StreamControl) {
    this.now = c.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    this.budget = c.budgetMs ?? 6;
    this.start = this.now();
    c.sliceLeft = () => Math.max(0, this.budget - (this.now() - this.start));
    if (c.stats) {
      c.stats.slices = 0;
      c.stats.maxSliceMs = 0;
    }
  }

  checkCancel(): void {
    if (this.c.signal?.aborted) throw new LoadCancelledError();
  }

  due(): boolean {
    return this.now() - this.start >= this.budget;
  }

  chunk(): number {
    const c = this.c.chunkBytes;
    return Math.max(1, Math.floor(typeof c === 'function' ? c() : (c ?? DEFAULT_CHUNK_BYTES)));
  }

  /** Ends the slice (when the control can pause), then checks for a cancel. */
  async pause(): Promise<void> {
    this.checkCancel();
    const end = this.now();
    const s = this.c.stats;
    if (s) {
      s.slices++;
      if (end - this.start > s.maxSliceMs) s.maxSliceMs = end - this.start;
    }
    if (this.c.pause) await this.c.pause();
    this.checkCancel();
    this.start = this.now();
  }

  /** Pauses only when the slice is due. */
  async tick(): Promise<void> {
    if (this.due()) await this.pause();
  }

  /** Records the last slice (at the end of a read). */
  end(): void {
    const s = this.c.stats;
    if (!s) return;
    const ms = this.now() - this.start;
    s.slices++;
    if (ms > s.maxSliceMs) s.maxSliceMs = ms;
  }
}

/**
 * Reads `source` from `from` in chunks, handing each to `take` (the reader pauses inside when its slice is due).
 * Reports progress after every chunk.
 */
export async function eachChunk(
  source: ByteSource,
  from: number,
  ticker: Ticker,
  control: StreamControl,
  rows: () => number,
  take: (bytes: Uint8Array, offset: number, last: boolean) => Promise<void> | void
): Promise<void> {
  let off = from;
  if (off >= source.size) await take(new Uint8Array(0), off, true);
  while (off < source.size) {
    ticker.checkCancel();
    const bytes = await source.read(off, ticker.chunk());
    if (bytes.length === 0) break;
    const at = off;
    off += bytes.length;
    await take(bytes, at, off >= source.size);
    control.onProgress?.({ bytes: off, total: source.size, rows: rows() });
    await ticker.tick();
  }
}

/**
 * Splits text that arrives in pieces into lines at `\n` (a `\r` before it stays on the line; readers trim), numbering
 * them from 1 as they are in the file. `push` returns the complete lines of the text so far.
 */
export class LineSplitter {
  private carry = '';
  /** Line number of the first line `push` will return next. */
  lineNo = 1;

  /** Calls `line(text, lineNo)` for each complete line; with `last`, also for the text after the last `\n`. */
  push(text: string, last: boolean, line: (text: string, lineNo: number) => void): void {
    const s = this.carry.length > 0 ? this.carry + text : text;
    let pos = 0;
    for (;;) {
      const nl = s.indexOf('\n', pos);
      if (nl < 0) break;
      line(s.slice(pos, nl), this.lineNo++);
      pos = nl + 1;
    }
    this.carry = pos === 0 ? s : s.slice(pos);
    if (last) {
      line(this.carry, this.lineNo++);
      this.carry = '';
    }
  }
}
