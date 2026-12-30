// The serial monitor's messages between the page (lib/serial/client.ts) and the worker core (core.ts), both ways
// (S4b, architecture §1). The worker posts at most one `batch` per frame (D60) with every source's new lines as packed
// typed arrays (transferred), counters, the open line, logger states, values, journal and copy events and query
// results; the page acks each batch and the worker posts the next only after the ack (backpressure, D61). Rows the page
// has not got (it fell behind, or scrolled back after its window dropped them) are asked for with `rows` (D62).

import type { Query, FilterMode } from '../find';
import type { LineOptions } from '../lines';
import type { StoreLimits } from '../store';
import type { LoggerSpec, LoggerState, PauseReason } from '../../logging/logger';
import type { Dest, JournalEntry } from '../../logging/journal';
import type { DeviceId } from '../devices/index';
import type { RepeatInfo } from './repeats';

export type { RepeatEnd, RepeatInfo } from './repeats';

export const PROTOCOL = 1;
/** In the worker's chunk so the harness's fake serial is added to it (notes-S1.md). */
export const WORKER_MARKER = '__SERIAL_WORKER__';

// --- rows ------------------------------------------------------------------------------------------------------------

/**
 * Lines [base, base + count) in the store's own layout (D35): `text` holds each line's UTF-8 followed by '\n', line i
 * is `text[start[i] .. start[i + 1] − 1)`; style runs of line i are `runAt/runStyle[runFirst[i] .. runFirst[i + 1])`.
 * `start` and `runFirst` have count + 1 entries and may begin above 0 (a page-side cache reuses the shape).
 */
export interface Rows {
  base: number;
  count: number;
  text: Uint8Array;
  start: Uint32Array;
  time: Float64Array;
  span: Float32Array;
  flags: Uint16Array;
  runFirst: Uint32Array;
  runAt: Uint16Array;
  runStyle: Uint16Array;
  /** Device times (NaN for none) or null when no line of the range has one. */
  dev: Float64Array | null;
}

/** The open line (S2's `partial()`), copied. */
export interface PartialRow {
  text: string;
  runAt: Uint16Array;
  runStyle: Uint16Array;
  time: number;
  flags: number;
}

// --- sources -----------------------------------------------------------------------------------------------------------

/** What to send at open, how to pace writes (D24, D25). */
export interface PortSettings {
  baudRate: number;
  dataBits?: 7 | 8;
  stopBits?: 1 | 2;
  parity?: 'none' | 'even' | 'odd';
  flowControl?: 'none' | 'hardware';
}

export type SourceSpec =
  /** A built-in simulated device run inside the worker (S1). */
  | { kind: 'device'; device: DeviceId; seed?: number }
  /** S5d3: a saved log read in slices, read-only (fileSource.ts); `modified` dates time-only lines. */
  | { kind: 'file'; file: Blob; name: string; modified?: number }
  /** A real port the page granted (requestPort), opened in the worker by its USB IDs (architecture §1). */
  | {
      kind: 'port';
      usbVendorId?: number;
      usbProductId?: number;
      settings: PortSettings;
      dtr?: boolean;
      rts?: boolean;
      /** D17: the page confirmed a 1200-baud open of a Raspberry Pi board. */
      confirmTouch?: boolean;
      /** D25: sent after every open, `connectDelay` ms after it; text as UTF-8, bytes as they are (D112). */
      connectCommands?: (string | Uint8Array)[];
      connectDelay?: number;
      /** D24: ms after each character and after each line end. */
      pacing?: { char: number; line: number };
    };

export interface SourceOptions {
  line?: Partial<LineOptions>;
  limits?: Partial<StoreLimits>;
  /** A rule whose groups (`devtime`, or `h`, `m`, `s`) give the device's own time (D8); null removes it. */
  deviceTime?: string | null;
  /** W2 (R37, D660): the port's name as the page shows it (a simulated device's `SCOMn`), written by `{port}`. */
  name?: string;
}

export type SourceState =
  | { kind: 'closed' }
  | { kind: 'opening' }
  | { kind: 'open'; since: number }
  | { kind: 'waiting'; since: number; reconnect: boolean }
  | { kind: 'ask'; since: number; choices: number }
  | { kind: 'failed'; name: string; message: string };

export type SourceEvent =
  | { type: 'error'; kind: string; t: number; message: string }
  | { type: 'lost'; t: number; message: string }
  | { type: 'gap'; from: number; to: number }
  | { type: 'signals'; signals: InputSignals | null }
  | { type: 'note'; text: string; t: number }
  /** U4a (D440): reading paused at `t` (on) or resumed at `t` (off, with the bytes dropped meanwhile). */
  | { type: 'pause'; on: boolean; t: number; dropped: number };

export interface InputSignals {
  dataCarrierDetect: boolean;
  clearToSend: boolean;
  ringIndicator: boolean;
  dataSetReady: boolean;
}

/** Counters of one source for the status line (D29); line counters from S2's splitter. */
export interface SourceCounters {
  rxBytes: number;
  txBytes: number;
  lastRx: number;
  lastTx: number;
  breaks: number;
  framing: number;
  parity: number;
  overruns: number;
  unknown: number;
  losses: number;
  reconnects: number;
  rxChunks: number;
  /** Bytes waiting in the write queue (D24). */
  queued: number;
  /** Output signals as last set. */
  dtr: boolean;
  rts: boolean;
  brk: boolean;
  marks: number;
  badBytes: number;
  escapes: number;
  clears: number;
  /** S2's detected line end (auto), or null. */
  lineEnd: string | null;
  /** Bytes the store holds (D31's limit). */
  storeBytes: number;
  /** U4a (D440): when reading was paused (D8 clock), 0 while reading; bytes dropped since (or by the last pause). */
  paused: number;
  dropped: number;
}

/** One source's share of a batch. */
export interface SourceBatch {
  id: string;
  /** Kept lines are [first, end). */
  first: number;
  end: number;
  oldest: number;
  /** New rows, when the page has fewer than `end` (the newest at most `TAIL_ROWS` when it fell behind). */
  rows: Rows | null;
  /** Flags of lines [flagsFrom, rows.base) that `rows` leaves out (the page keeps every line's flags). */
  flags: { from: number; data: Uint16Array } | null;
  /** The open line: absent = unchanged, null = none. */
  partial?: PartialRow | null;
  /** New style table entries [from, from + fg.length). */
  styles: { from: number; fg: Uint32Array; bg: Uint32Array; attrs: Uint16Array } | null;
  state?: SourceState;
  events?: SourceEvent[];
  counters: SourceCounters;
}

// --- loggers, values, storage, queries ---------------------------------------------------------------------------------

export interface LoggerInfo {
  key: number;
  name: string;
  state: LoggerState;
  pause: PauseReason | null;
  lines: number;
  records: number;
  unmatched: number;
  bytes: number;
  files: number;
  file: string | null;
  columns: string[];
}

/** The latest captured values of a logger (the strip, D26) and when they were taken. */
export interface ValueInfo {
  key: number;
  time: number;
  columns: string[];
  texts: string[];
  nums: number[];
  /** BL624 (D728): each column's newest text that was not empty ('' when none yet), and its time (NaN then). */
  last?: string[];
  lastTimes?: number[];
}

export type StorageEvent =
  | { type: 'open' | 'close' | 'released'; entry: JournalEntry }
  | { type: 'error'; entry: JournalEntry | null; error: string }
  | { type: 'progress'; entry: JournalEntry; phase: 'part' | 'join'; done: number; total: number }
  | { type: 'copyError'; entry: JournalEntry | null; name: string; message: string }
  | { type: 'joined'; entry: JournalEntry; target: string };

export interface QueryUpdate {
  qid: number;
  scanned: number;
  total: number;
  matches: number;
  done: boolean;
  /** Entries of the list (sorted line numbers) added at its end since the last update. */
  add: Float64Array;
  /** Entries added in front (sorted, all below the page's first entry; D135, D136). */
  pre?: Float64Array;
  /** Entries below this line were dropped. */
  first: number;
  /** Set once for a regex that failed to compile. */
  error?: string;
}

export interface Batch {
  type: 'batch';
  seq: number;
  /** Worker's D8 clock when posted. */
  at: number;
  sources: SourceBatch[];
  loggers?: LoggerInfo[];
  values?: ValueInfo[];
  storage?: StorageEvent[];
  queries?: QueryUpdate[];
  /** Repeats that sent or ended since the last batch (D110); an ended one has `end` set and is gone from the worker. */
  repeats?: RepeatInfo[];
  /** ms the worker spent on its own work since the last batch (chunks, loggers, queries). */
  busy: number;
}

// --- page → worker ------------------------------------------------------------------------------------------------------

export type LoggerOp = 'remove' | 'arm' | 'start' | 'stop' | 'resume';

export type Command =
  /** `cpuFactor` (harness only): stretch the core's own work by spinning, as a CPU that many times slower would (CDP
   * cannot throttle a worker). */
  | { type: 'init'; journal: boolean; dest?: Dest; frameMs?: number; cpuFactor?: number }
  | { type: 'open'; req: number; id: string; spec: SourceSpec; options?: SourceOptions; restarted?: number }
  | { type: 'close'; req: number; id: string }
  /** D16: after the page's Reconnect (requestPort with the port's filter), look for the device again. */
  | { type: 'rescan'; req: number; id: string }
  /** BL669 (D726): another spec for a port that waits for its device (`waiting`, `ask`); replies whether it was taken. */
  | { type: 'retune'; req: number; id: string; spec: Extract<SourceSpec, { kind: 'port' }> }
  | { type: 'break'; req: number; id: string; ms?: number }
  /** Drop the writes that wait in the port's queue. */
  | { type: 'clearQueue'; id: string }
  /** D27: reopen the ports this browser still allows (the page's saved profiles); replies ReopenKind[]. */
  | { type: 'reopen'; req: number; entries: { id: string; spec: Extract<SourceSpec, { kind: 'port' }>; sameAs: string; options?: SourceOptions }[] }
  /** Forget a closed source and its lines. */
  | { type: 'remove'; id: string }
  /** The page's answer to state `ask` (two granted ports match, D16; at open or at a reconnect). */
  | { type: 'choose'; req: number; id: string; index: number }
  /** Timings for the status line and the harness (WorkerStats). */
  | { type: 'stats'; req: number }
  /** Stop the loggers' files cleanly before the worker ends. */
  | { type: 'dispose'; req: number }
  | { type: 'send'; req: number; id: string; data: Uint8Array | string; echo?: boolean }
  /** D110: send `data` on source `source` every `every` ms, `count` times (0: until stopped), timed in the worker; a
   * second repeat with the same `id` (the page's macro) replaces the first. Replies once the first send is queued. */
  | { type: 'repeat'; req: number; id: string; source: string; data: Uint8Array | string; every: number; count: number; echo?: boolean }
  | { type: 'stopRepeat'; id: string }
  | { type: 'signals'; req: number; id: string; dtr?: boolean; rts?: boolean; brk?: boolean }
  /**
   * U4a (R20, D440): stop or go on taking the source's bytes. The port stays open and is read as before (the device
   * notices nothing); while paused its chunks are dropped (counted in `dropped`), at Resume the rest of a line the pause
   * cut is left out too. `note` is the line the terminal and the text logs get, in the page's words: `{s}` (seconds
   * paused, one decimal) and `{bytes}` (bytes dropped) are filled in at Resume.
   */
  | { type: 'pause'; id: string; on: boolean; note?: string }
  | { type: 'options'; id: string; options: SourceOptions }
  | { type: 'clear'; id: string }
  | { type: 'flag'; id: string; n: number; mask: number; on: boolean }
  | { type: 'note'; id: string; text: string; flags?: number }
  | { type: 'rows'; req: number; id: string; from: number; to: number }
  | { type: 'logger'; req: number; op: 'add'; key: number; spec: LoggerSpec; held?: number; dest?: Dest }
  /** `reason` of a remove (U2a, D364): `move` when the logger goes on on another port (its file's close reason). */
  | { type: 'logger'; req: number; op: LoggerOp; key: number; reason?: 'move' }
  | { type: 'find'; qid: number; id: string; query: Query }
  | { type: 'filter'; qid: number; id: string; filters: { query: Query; mode: FilterMode }[]; from?: number }
  | { type: 'unquery'; qid: number }
  | { type: 'nearest'; req: number; qid: number; from: number; dir: 1 | -1 }
  | { type: 'folder'; req: number; handle: FileSystemDirectoryHandle | null }
  | { type: 'folderResume'; req: number }
  | { type: 'dest'; dest: Dest }
  /** S5e1: a logger's destination for its new files and its open one (one with parts in the folder ends there). */
  | { type: 'loggerDest'; key: number; dest: Dest }
  /** S5e1: a journal file the page settled: downloaded or saved to the folder (`done`, as `target`), or deleted. */
  | { type: 'entry'; req: number; op: 'done' | 'forget'; id: string; target?: string }
  | { type: 'ack'; seq: number }
  | { type: 'frame'; ms: number }
  | { type: 'ping'; n: number }
  /** Harness only: block the worker for `ms` (the watchdog check). */
  | { type: 'spin'; ms: number };

// --- worker → page ------------------------------------------------------------------------------------------------------

export type WorkerEvent =
  | { type: 'ready'; v: number; marker: string; session: string | null; storage: string | null; local: boolean }
  | { type: 'reply'; req: number; ok: true; value?: unknown }
  | { type: 'reply'; req: number; ok: false; name: string; message: string }
  | { type: 'rows'; req: number; id: string; rows: Rows | null; first: number; end: number }
  | { type: 'pong'; n: number; at: number }
  | Batch;

export interface WorkerStats {
  /** Chunks handled and the longest one (ms, with loggers), the longest gap between two chunks of a source (ms). */
  chunks: number;
  chunkMax: number;
  chunkGapMax: number;
  /** The journal's write and flush timings (ms; S3b's Timings). */
  writes: number;
  writeP95: number;
  writeMax: number;
  writeMaxAt: number;
  flushes: number;
  flushP95: number;
  flushMax: number;
  /** Bytes the stores hold (typed arrays). */
  storeMemory: number;
  batches: number;
}

/** What a reopened entry became (D27): open, the page must choose, not there, or failed (the source's state says why). */
export type ReopenKind = 'open' | 'ask' | 'none' | 'failed';

/** Default frame interval of the worker's batches (ms); the page posts its measured one with `frame`. */
export const FRAME_MS = 16;
/** At most this many rows of new lines ride in one batch; older new lines are fetched with `rows` (D62). */
export const TAIL_ROWS = 4096;

/** The buffers of a `Rows` (for the transfer list). */
export function rowBuffers(r: Rows, out: Transferable[]): void {
  out.push(r.text.buffer, r.start.buffer, r.time.buffer, r.span.buffer, r.flags.buffer, r.runFirst.buffer, r.runAt.buffer, r.runStyle.buffer);
  if (r.dev) out.push(r.dev.buffer);
}

/** A reply's error as a plain object. */
export function errorOf(e: unknown): { name: string; message: string } {
  if (e instanceof Error) return { name: e.name, message: e.message };
  return { name: 'Error', message: String(e) };
}
