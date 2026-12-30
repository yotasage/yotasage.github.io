// The disk copy (D7, B-COPY), in the worker beside the journal: the journal's sync handles lock their files, so only
// the worker can read a file while it is written; FileSystemWritableFileStream works in a dedicated worker, and the
// writing itself happens in the browser process (the worker only awaits it and keeps reading the port).
//
// Every `interval` (10 s) the bytes written since the last copy go to a new part file
// `<name without extension>.parts/000001.<ext>` in the picked folder: created, written, closed, so each copy costs
// the same whatever the log's size (65 ms on a real disk, research-storage-view §1.2). Parts end on a record (the
// journal is written in whole records; a part cut at maxPart ends at the last LF). At stop and rotation the parts are
// joined into the file's D10 name (one writable: every part's File, then the rest from the journal file) with
// progress, and the parts folder is removed. When the parts do not add up to what was copied (one was removed or
// changed outside the page), the joined file is written from the journal alone, which holds every byte.
// saveKept does the same for a log a crashed tab left (recover.ts).

import { EXTENSION, type LogFormat } from './format';
import { removeIfThere, splitExt, taken, type DirLike } from './files';
import type { Journal, JournalEntry } from './journal';

export interface CopyProgress {
  entry: JournalEntry;
  phase: 'part' | 'join';
  done: number;
  total: number;
}

export interface CopyTiming {
  entry: string;
  /** The journal file's size when the part was taken, the part's bytes, the wall time of read, create, write, close. */
  at: number;
  bytes: number;
  ms: number;
}

export interface JoinResult {
  name: string;
  bytes: number;
  parts: number;
  ms: number;
  /** False when the parts did not add up and the journal alone was written. */
  fromParts: boolean;
}

export interface CopyOptions {
  /** ms between part copies; default 10 000. */
  interval?: number;
  /** Largest part in bytes (a folder reconnected after a long wait catches up in several); default 32 MiB. */
  maxPart?: number;
  mono?: () => number;
  timer?: (fn: () => void, ms: number) => unknown;
  clear?: (t: unknown) => void;
  onProgress?: (p: CopyProgress) => void;
  /** A copy or join that failed (a folder whose permission is gone: NotAllowedError); the next tick retries. */
  onError?: (entry: JournalEntry | null, error: unknown) => void;
  onJoined?: (entry: JournalEntry, result: JoinResult) => void;
}

const JOIN_CHUNK = 8 << 20;

export const partsDirName = (target: string): string => `${splitExt(target)[0]}.parts`;
export const partName = (n: number, format: LogFormat): string => `${String(n).padStart(6, '0')}.${EXTENSION[format]}`;

/** D10: a name in `folder` that neither a file nor its parts folder takes yet (`-2`, `-3`… before the extension). */
export async function pickTarget(folder: DirLike, name: string): Promise<string> {
  const [stem, ext] = splitExt(name);
  for (let k = 1; ; k++) {
    const n = k === 1 ? name : `${stem}-${k}${ext}`;
    if (!(await taken(folder, n)) && !(await taken(folder, partsDirName(n)))) return n;
  }
}

/**
 * Joins `parts` part files of `target` and the journal's bytes from `copied` to `keep` into `target` in `folder`,
 * then removes the parts folder. Progress is reported after every part and every 8 MiB of the rest.
 */
export async function joinLog(
  folder: DirLike, target: string, format: LogFormat, parts: number, journal: Blob, copied: number, keep: number,
  onProgress?: (done: number, total: number) => void, mono: () => number = () => performance.now(),
): Promise<JoinResult> {
  const t0 = mono();
  const pdName = partsDirName(target);
  const files: Blob[] = [];
  let sum = 0;
  if (parts > 0) {
    try {
      const dir = await folder.getDirectoryHandle(pdName);
      for (let i = 1; i <= parts; i++) {
        const f = await (await dir.getFileHandle(partName(i, format))).getFile();
        files.push(f);
        sum += f.size;
      }
    } catch {
      files.length = 0;
    }
  }
  const fromParts = files.length === parts && sum === copied && copied <= keep;
  const sources: Blob[] = fromParts ? files : [];
  for (let at = fromParts ? copied : 0; at < keep; at += JOIN_CHUNK) sources.push(journal.slice(at, Math.min(keep, at + JOIN_CHUNK)));
  const w = await (await folder.getFileHandle(target, { create: true })).createWritable();
  let done = 0;
  try {
    for (const s of sources) {
      await w.write(s);
      done += s.size;
      onProgress?.(done, keep);
    }
    await w.close();
  } catch (e) {
    await w.abort().catch(() => undefined);
    throw e;
  }
  await removeIfThere(folder, pdName, true);
  return { name: target, bytes: done, parts: fromParts ? parts : 0, ms: mono() - t0, fromParts };
}

/** "Save what was kept": joins a crashed tab's parts and the rest of its journal file (`keep` bytes, recover.ts). */
export async function saveKept(
  folder: DirLike, entry: JournalEntry, journal: Blob, keep: number, onProgress?: (done: number, total: number) => void,
): Promise<JoinResult> {
  const target = entry.target || (await pickTarget(folder, entry.name));
  return joinLog(folder, target, entry.format, entry.parts, journal, Math.min(entry.copied, keep), keep, onProgress);
}

export class DiskCopy {
  readonly timings: CopyTiming[] = [];
  readonly joins: JoinResult[] = [];
  private readonly interval: number;
  private readonly maxPart: number;
  private readonly mono: () => number;
  private readonly timer: (fn: () => void, ms: number) => unknown;
  private readonly clear: (t: unknown) => void;
  private chain: Promise<void> = Promise.resolve();
  private buf = new Uint8Array(0);
  private readonly dirs = new Map<string, DirLike>();
  private handle: unknown = null;
  private running = false;
  private unlisten: (() => void) | null = null;

  constructor(readonly journal: Journal, readonly folder: DirLike, private readonly o: CopyOptions = {}) {
    this.interval = o.interval ?? 10_000;
    this.maxPart = o.maxPart ?? 32 << 20;
    this.mono = o.mono ?? (() => performance.now());
    this.timer = o.timer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clear = o.clear ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  }

  /** Copies every `interval`, joins each folder file when it closes, and finishes closed files left from before. */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.unlisten = this.journal.listen((e) => {
      if (e.type === 'close' && e.entry.dest === 'folder') void this.queue(() => this.finish(e.entry));
    });
    void this.resume();
    this.arm();
  }

  stop(): void {
    this.running = false;
    this.unlisten?.();
    this.unlisten = null;
    if (this.handle !== null) this.clear(this.handle);
    this.handle = null;
  }

  /** Retries what is left: closed folder files not yet joined (after "Reconnect folder"), then a part copy. */
  resume(): Promise<void> {
    for (const e of this.journal.entries) if (e.dest === 'folder' && e.state === 'closed' && !e.done) void this.queue(() => this.finish(e));
    return this.copyNow();
  }

  /** A part for every open folder file now (queued after any copy in progress). */
  copyNow(): Promise<void> {
    return this.queue(async () => {
      for (const e of this.journal.entries) if (e.dest === 'folder' && e.state === 'open' && !e.error) await this.part(e);
    });
  }

  /** Resolves when every queued copy and join has ended. */
  idle(): Promise<void> {
    return this.chain;
  }

  private arm(): void {
    if (!this.running) return;
    this.handle = this.timer(() => {
      this.handle = null;
      void this.copyNow().then(() => this.arm());
    }, this.interval);
  }

  private queue(task: () => Promise<void>): Promise<void> {
    const p = this.chain.then(task).catch((err: unknown) => this.o.onError?.(null, err));
    this.chain = p;
    return p;
  }

  private async partsDir(e: JournalEntry): Promise<DirLike> {
    let d = this.dirs.get(e.id);
    if (!d) {
      d = await this.folder.getDirectoryHandle(partsDirName(e.target), { create: true });
      this.dirs.set(e.id, d);
    }
    return d;
  }

  /** Copies what the journal held when called (bytes arriving meanwhile wait for the next copy), in parts of at most
   * maxPart. */
  private async part(e: JournalEntry): Promise<void> {
    const end = this.journal.readable(e);
    for (;;) {
      if (end <= e.copied || e.state !== 'open') return;
      const t0 = this.mono();
      let len = Math.min(end - e.copied, this.maxPart);
      if (this.buf.length < len) this.buf = new Uint8Array(Math.max(len, Math.min(this.maxPart, this.buf.length * 2)));
      const view = this.buf.subarray(0, len);
      this.journal.read(e, e.copied, view);
      if (len < end - e.copied && e.format !== 'raw') {
        const lf = view.lastIndexOf(10);
        if (lf >= 0) len = lf + 1;
      }
      try {
        if (!e.target) e.target = await pickTarget(this.folder, e.name);
        const fh = await (await this.partsDir(e)).getFileHandle(partName(e.parts + 1, e.format), { create: true });
        const w = await fh.createWritable();
        await w.write(this.buf.subarray(0, len));
        await w.close();
      } catch (err) {
        this.dirs.delete(e.id);
        this.o.onError?.(e, err);
        return;
      }
      const at = end;
      this.journal.noteCopied(e, e.copied + len, e.parts + 1, e.target);
      this.timings.push({ entry: e.name, at, bytes: len, ms: this.mono() - t0 });
      this.o.onProgress?.({ entry: e, phase: 'part', done: e.copied, total: end });
    }
  }

  private async finish(e: JournalEntry): Promise<void> {
    if (e.done) return;
    await this.journal.released(e);
    try {
      const journal = await this.journal.file(e);
      if (!e.target) e.target = await pickTarget(this.folder, e.name);
      const r = await joinLog(this.folder, e.target, e.format, e.parts, journal, e.copied, e.bytes,
        (done, total) => this.o.onProgress?.({ entry: e, phase: 'join', done, total }), this.mono);
      this.dirs.delete(e.id);
      this.joins.push(r);
      this.journal.markDone(e, r.name);
      this.o.onJoined?.(e, r);
    } catch (err) {
      this.o.onError?.(e, err);
    }
  }
}
