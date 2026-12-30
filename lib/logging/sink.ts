// Where a logger's files go (D7, D44). The logger engine opens, writes and closes files through a LogSink; S3b's
// journal (OPFS, then the disk copy or a download) implements it in the worker, MemorySink keeps files in memory for
// tests. Calls are synchronous and in order: open, then writes (at most one per logger per batch, the bytes of whole
// records), then close. `data` is a view into a buffer the engine reuses: copy or write it before returning.

import type { ClockPair, LogFormat } from './format';

export interface LogFile {
  /** The logger's name and its id in its LoggerSet. */
  readonly logger: string;
  readonly loggerId: number;
  /** D10's name, unique among this logger's files of this run. */
  readonly name: string;
  readonly format: LogFormat;
  /** 0 for a logger's first file, then 1, 2… at each rotation and restart. */
  readonly index: number;
  /** D8's clock pair read when the file opened (also written at its top, except in raw files). */
  readonly pair: ClockPair;
  /** Line-clock time and clock time the file starts at (its name's time). */
  readonly stamp: number;
  readonly wall: number;
  /** Bytes written so far and records (lines; chunks for raw) in them. */
  bytes: number;
  records: number;
}

/** `move` (U2a, R15, D364): the logger was moved to another port and goes on in a new file there. */
export type CloseReason = 'rotate' | 'stop' | 'move';

export interface LogSink {
  open(file: LogFile): void;
  write(file: LogFile, data: Uint8Array): void;
  close(file: LogFile, reason: CloseReason): void;
}

/** Keeps every file's bytes in memory (tests, the editor's preview). */
export class MemorySink implements LogSink {
  readonly files: LogFile[] = [];
  readonly closed = new Map<LogFile, CloseReason>();
  private readonly parts = new Map<LogFile, Uint8Array[]>();

  open(file: LogFile): void {
    this.files.push(file);
    this.parts.set(file, []);
  }

  write(file: LogFile, data: Uint8Array): void {
    const p = this.parts.get(file);
    if (!p) throw new Error(`write to ${file.name}, which is not open`);
    if (this.closed.has(file)) throw new Error(`write to ${file.name} after close`);
    p.push(data.slice());
  }

  close(file: LogFile, reason: CloseReason): void {
    this.closed.set(file, reason);
  }

  bytes(file: LogFile): Uint8Array {
    const p = this.parts.get(file) ?? [];
    let n = 0;
    for (const a of p) n += a.length;
    const out = new Uint8Array(n);
    n = 0;
    for (const a of p) {
      out.set(a, n);
      n += a.length;
    }
    return out;
  }

  text(file: LogFile): string {
    return new TextDecoder().decode(this.bytes(file));
  }

  /** The files of one logger, in order. */
  of(logger: string): LogFile[] {
    return this.files.filter((f) => f.logger === logger);
  }
}
