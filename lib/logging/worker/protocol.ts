// The logging part of the messages between a page and the worker that runs a LogHost (host.ts): the commands about
// loggers and storage, and what a batch says about them. A tool puts them into its own protocol beside the messages of
// its sources: the serial monitor (lib/serial/worker/protocol.ts) does, the Log hub will. Every command with a `req`
// gets one reply, sent after the change; the others get none.

import type { Dest, JournalEntry } from '../journal';
import type { LoggerSpec, LoggerState, PauseReason } from '../logger';

// --- worker → page ------------------------------------------------------------------------------------------------------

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

/** A log read while it is written (`readOpen`): its bytes as they were; `open` false when it was closed by then. */
export interface OpenLog {
  blob: Blob;
  open: boolean;
}

/** How far a `readOpen` got, in bytes. A message of its own, sent at once: in a batch it would wait for the page's
 * acknowledgement of the batch before. */
export interface ReadProgress {
  type: 'readProgress';
  req: number;
  done: number;
  of: number;
}

/** The logging part of a batch; a part without news is absent. */
export interface LogBatch {
  loggers?: LoggerInfo[];
  values?: ValueInfo[];
  storage?: StorageEvent[];
}

/** The journal's write and flush timings (ms; S3b's Timings). */
export interface JournalStats {
  writes: number;
  writeP95: number;
  writeMax: number;
  writeMaxAt: number;
  flushes: number;
  flushP95: number;
  flushMax: number;
}

// --- page → worker ------------------------------------------------------------------------------------------------------

export type LoggerOp = 'remove' | 'arm' | 'start' | 'stop' | 'resume';

/** The commands a LogHost runs (`run`). `key` is the page's own number for a logger. */
export type LogCommand =
  | { type: 'logger'; req: number; op: 'add'; key: number; spec: LoggerSpec; held?: number; dest?: Dest }
  /** `reason` of a remove (U2a, D364): `move` when the logger goes on on another port (its file's close reason). */
  | { type: 'logger'; req: number; op: LoggerOp; key: number; reason?: 'move' }
  | { type: 'folder'; req: number; handle: FileSystemDirectoryHandle | null }
  | { type: 'folderResume'; req: number }
  | { type: 'dest'; dest: Dest }
  /** S5e1: a logger's destination for its new files and its open one (one with parts in the folder ends there). */
  | { type: 'loggerDest'; key: number; dest: Dest }
  /** S5e1: a journal file the page settled: downloaded or saved to the folder (`done`, as `target`), or deleted. */
  | { type: 'entry'; req: number; op: 'done' | 'forget'; id: string; target?: string }
  /** U3b (D465): the bytes of a journal file while its logger still writes it, up to now; replies an OpenLog, with
   * ReadProgress on the way (openRead.ts). */
  | { type: 'readOpen'; req: number; id: string };

/** A reply's error as a plain object. */
export function errorOf(e: unknown): { name: string; message: string } {
  if (e instanceof Error) return { name: e.name, message: e.message };
  return { name: 'Error', message: String(e) };
}
