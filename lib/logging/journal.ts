// The journal (D7, B-JOURNAL): the LogSink the loggers write to in the worker. Every logger file is one OPFS file
// written through a FileSystemSyncAccessHandle: each batch's write goes straight to the file (it survives a killed
// tab), flush() runs at most every flushMs (100 ms) from a timer, never inside a batch (an idle file's first flush can
// take 10 ms). A manifest lists each file with its D10 name, clock pair, state and byte count; it is rewritten at once
// (without a flush) when a file opens or closes or its copy moves on, and for byte counts at most every manifestMs,
// alternating between two slots so a write cut by a crash leaves the other slot whole. Recovery reads the file sizes
// themselves (recover.ts). A spare journal file is kept open so open() never waits; writes before a handle is ready
// are kept in memory until it is. One session folder per worker, held by a Web Lock while it lives.

import type { ClockPair, LogFormat } from './format';
import type { CloseReason, LogFile, LogSink } from './sink';
import { removeIfThere, syncHandle, type DirLike, type SyncHandle } from './files';
import { SERIAL_ROOT } from './root';

/** Where a file goes besides the journal: nowhere (kept in the browser), a picked folder (copy.ts), a download. */
export type Dest = 'browser' | 'folder' | 'download';

export interface JournalEntry {
  /** The journal file's name in the session folder (`j000001`). */
  id: string;
  /** D10's name, the logger, its id, the file's format and index (LogFile). */
  name: string;
  logger: string;
  loggerId: number;
  format: LogFormat;
  index: number;
  /** D8's clock pair when the file opened, and the start's line-clock and clock times. */
  pair: ClockPair;
  stamp: number;
  wall: number;
  state: 'open' | 'closed';
  reason: CloseReason | null;
  /** Bytes and records written (in memory: now; in the manifest: as of its last write). */
  bytes: number;
  records: number;
  dest: Dest;
  /** The folder copy: the name taken in the folder ('' before the first part), bytes in parts, parts written. */
  target: string;
  copied: number;
  parts: number;
  /** Joined into the folder, downloaded or settled: nothing left to do. */
  done: boolean;
  /** Clock times of the last change and of the close (0 while open). */
  updated: number;
  ended: number;
  /** Why writing stopped (a full disk), or null. */
  error: string | null;
  /** The bench's "Compress while logging" (L3; never set by the serial monitor): the first `packed` bytes of the file
   * are kept as `members` gzip files beside it (`<id>.<k>.gz`, k from 1, written and checked by the bench before
   * `cut`), the rest in the plain file `plain` (`<id>.p<k>` after a cut; absent: `id`; '' once the whole file is in
   * members). Absent in every manifest written before. */
  packed?: number;
  members?: number;
  plain?: string;
  /** The file's own id, for a root with `fileIds`: 16 random bytes as lower-case hex, the same for as long as the file
   * is kept (`id` repeats in every session). Absent in files made without it. */
  fid?: string;
}

/** The plain journal file of an entry (L3: the rest after its members; '' when none is left). */
export const plainName = (e: JournalEntry): string => e.plain ?? e.id;

export interface Manifest {
  v: 1;
  session: string;
  /** Rises with every write; recovery takes the slot with the higher one that parses. */
  seq: number;
  started: number;
  written: number;
  entries: JournalEntry[];
}

export const MANIFEST_SLOTS = ['manifest-0.json', 'manifest-1.json'] as const;
export const SESSION_PREFIX = 's-';
/** The Web Lock a live session holds (`prefix`: its tool's `LogRoot.lockPrefix`); recovery leaves sessions whose lock is
 * held alone. */
export const sessionLock = (session: string, prefix = SERIAL_ROOT.lockPrefix): string => prefix + session;

export function newSessionName(wall = Date.now()): string {
  return `${SESSION_PREFIX}${wall.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export type JournalEvent =
  | { type: 'open'; entry: JournalEntry }
  | { type: 'close'; entry: JournalEntry }
  /** The handle is closed: the file can be read with getFile() (copy.ts, download.ts). */
  | { type: 'released'; entry: JournalEntry }
  | { type: 'error'; entry: JournalEntry | null; error: string };

export interface JournalOptions {
  /** The session's folder (openSession). */
  dir: DirLike;
  session: string;
  /** Destination of new files; default 'browser'. */
  dest?: Dest;
  /** At most one flush per this many ms (B-JOURNAL); default 100. */
  flushMs?: number;
  /** Byte counts reach the manifest at most this often; default 1000. */
  manifestMs?: number;
  wall?: () => number;
  mono?: () => number;
  timer?: (fn: () => void, ms: number) => unknown;
  /** Hold the session's Web Lock; default: when navigator.locks exists. */
  lock?: boolean;
  /** The lock's name before the session's (`LogRoot.lockPrefix`); default the serial monitor's. */
  lockPrefix?: string;
  /** Give new files a `fid` (`LogRoot.fileIds`); default no. */
  fileIds?: boolean;
}

/** What a timing hook is told: a file write, a file flush, a manifest write, a manifest slot's flush. */
export type JournalOp = 'write' | 'flush' | 'manifest' | 'manifest-flush';
/** An optional observer of every write and flush (Instrument control's debug log, docs/debug-log/plan.md): `name` the
 * file's D10 name or the manifest slot, `bytes` the write's size (a flush: the file's size), `ms` how long it took
 * from monotonic `t0`. Set only while someone listens; null (the default, and the serial monitor's) costs one check. */
export type JournalTiming = (op: JournalOp, name: string, bytes: number, ms: number, t0: number) => void;

/** Durations in ms of the last 8192 writes and flushes. */
export class Timings {
  readonly ms = new Float32Array(8192);
  n = 0;
  total = 0;
  max = 0;
  /** The count (1-based) at which the longest came. */
  maxAt = 0;
  add(ms: number): void {
    this.ms[this.n++ & 8191] = ms;
    this.total += ms;
    if (ms > this.max) {
      this.max = ms;
      this.maxAt = this.n;
    }
  }
  quantile(q: number): number {
    const k = Math.min(this.n, 8192);
    if (k === 0) return 0;
    const s = this.ms.slice(0, k).sort();
    return s[Math.min(k - 1, Math.floor(q * k))];
  }
}

interface Open {
  file: LogFile;
  entry: JournalEntry;
  h: SyncHandle | null;
  /** Writes made before the handle was ready (copies). */
  pend: Uint8Array[] | null;
  size: number;
  /** L3: bytes before the plain file's first byte (kept in members), so a write goes at `size - base`. */
  base: number;
  dirty: boolean;
  closing: boolean;
  release: () => void;
  released: Promise<void>;
}

const ENC = new TextEncoder();
const pad6 = (n: number): string => String(n).padStart(6, '0');
const message = (e: unknown): string => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

const newFileId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

/** Makes a new session folder under a tool's root. */
export async function openSession(root: DirLike, wall = Date.now()): Promise<{ session: string; dir: DirLike }> {
  const session = newSessionName(wall);
  return { session, dir: await root.getDirectoryHandle(session, { create: true }) };
}

export class Journal implements LogSink {
  readonly session: string;
  readonly dir: DirLike;
  readonly entries: JournalEntry[] = [];
  readonly writes = new Timings();
  readonly flushes = new Timings();
  /** Manifest writes, and bytes dropped after a write error. */
  manifests = 0;
  /** Optional timing hook (`JournalTiming`); null: nothing is told and nothing more is timed. */
  timing: JournalTiming | null = null;
  lost = 0;
  dest: Dest;
  /** A new file's destination by its logger (the page's per-logger "Saves to", S5e1); `dest` when it gives none. */
  destOf: ((file: LogFile) => Dest | undefined) | null = null;
  private readonly started: number;
  private readonly flushMs: number;
  private readonly manifestMs: number;
  private readonly wall: () => number;
  private readonly mono: () => number;
  private readonly fileIds: boolean;
  private readonly timer: (fn: () => void, ms: number) => unknown;
  private readonly byFile = new Map<LogFile, Open>();
  private readonly byId = new Map<string, Open>();
  private readonly listeners: ((e: JournalEvent) => void)[] = [];
  private slots: SyncHandle[];
  private slotDirty = [false, false];
  private seq = 0;
  private lastFlush = -Infinity;
  private lastManifest = -Infinity;
  private flushTimer = false;
  private manifestTimer = false;
  private bytesChanged = false;
  private spare: { id: string; h: SyncHandle } | null = null;
  private spareBusy = false;
  private nextId = 1;
  private unlock: (() => void) | null = null;
  private disposed = false;
  private flushing = false;

  private constructor(o: JournalOptions, slots: SyncHandle[]) {
    this.session = o.session;
    this.dir = o.dir;
    this.dest = o.dest ?? 'browser';
    this.flushMs = o.flushMs ?? 100;
    this.manifestMs = o.manifestMs ?? 1000;
    this.wall = o.wall ?? Date.now;
    this.mono = o.mono ?? (() => performance.now());
    this.timer = o.timer ?? ((fn, ms) => setTimeout(fn, ms));
    this.fileIds = o.fileIds === true;
    this.slots = slots;
    this.started = this.wall();
  }

  /** Opens the manifest slots, writes the first manifest and a spare journal file, takes the session's lock. */
  static async create(o: JournalOptions): Promise<Journal> {
    const slots = [await syncHandle(o.dir, MANIFEST_SLOTS[0]), await syncHandle(o.dir, MANIFEST_SLOTS[1])];
    const j = new Journal(o, slots);
    const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
    if (o.lock ?? !!locks) {
      if (!locks) throw new Error('Web Locks are missing');
      let granted!: () => void;
      const got = new Promise<void>((r) => (granted = r));
      void locks.request(sessionLock(o.session, o.lockPrefix), () => {
        granted();
        return new Promise<void>((r) => (j.unlock = r));
      });
      await got;
    }
    j.writeManifest();
    j.flush();
    await j.refill();
    return j;
  }

  /** A new session folder under `root` and its journal. */
  static async start(root: DirLike, o: Omit<JournalOptions, 'dir' | 'session'> = {}): Promise<Journal> {
    const { session, dir } = await openSession(root, (o.wall ?? Date.now)());
    return Journal.create({ ...o, dir, session });
  }

  listen(fn: (e: JournalEvent) => void): () => void {
    this.listeners.push(fn);
    return () => {
      const i = this.listeners.indexOf(fn);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }

  private emit(e: JournalEvent): void {
    for (const fn of this.listeners.slice()) fn(e);
  }

  // --- LogSink -------------------------------------------------------------------------------------------------

  open(file: LogFile): void {
    const now = this.wall();
    const entry: JournalEntry = {
      id: '', name: file.name, logger: file.logger, loggerId: file.loggerId, format: file.format, index: file.index,
      pair: { stamp: file.pair.stamp, wall: file.pair.wall }, stamp: file.stamp, wall: file.wall, state: 'open', reason: null,
      bytes: 0, records: 0, dest: this.destOf?.(file) ?? this.dest, target: '', copied: 0, parts: 0, done: false, updated: now, ended: 0, error: null,
    };
    if (this.fileIds) entry.fid = newFileId();
    let release!: () => void;
    const released = new Promise<void>((r) => (release = r));
    const o: Open = { file, entry, h: null, pend: null, size: 0, base: 0, dirty: false, closing: false, release, released };
    if (this.spare) {
      entry.id = this.spare.id;
      o.h = this.spare.h;
      this.spare = null;
      void this.refill();
    } else {
      entry.id = `j${pad6(this.nextId++)}`;
      o.pend = [];
      void this.attach(o);
    }
    this.entries.push(entry);
    this.byFile.set(file, o);
    this.byId.set(entry.id, o);
    this.writeManifest();
    this.schedule();
    this.emit({ type: 'open', entry });
  }

  write(file: LogFile, data: Uint8Array): void {
    const o = this.byFile.get(file);
    if (!o || o.closing) {
      this.emit({ type: 'error', entry: o?.entry ?? null, error: `write to ${file.name}, which is not open` });
      return;
    }
    if (o.entry.error) {
      this.lost += data.length;
      return;
    }
    if (o.h) {
      const t0 = this.mono();
      try {
        const n = o.h.write(data, { at: o.size - o.base });
        if (n !== data.length) throw new Error(`wrote ${n} of ${data.length} bytes`);
      } catch (e) {
        this.fail(o, e, data.length);
        return;
      }
      const ms = this.mono() - t0;
      this.writes.add(ms);
      if (this.timing !== null) this.timing('write', o.entry.name, data.length, ms, t0);
    } else if (o.pend) {
      o.pend.push(data.slice());
    }
    o.size += data.length;
    o.entry.bytes = o.size;
    o.entry.records = file.records;
    o.dirty = true;
    this.bytesChanged = true;
    this.schedule();
  }

  close(file: LogFile, reason: CloseReason): void {
    const o = this.byFile.get(file);
    if (!o || o.closing) return;
    o.closing = true;
    const e = o.entry;
    e.state = 'closed';
    e.reason = reason;
    e.records = file.records;
    e.bytes = o.size;
    e.ended = e.updated = this.wall();
    this.byFile.delete(file);
    this.writeManifest();
    this.schedule();
    this.emit({ type: 'close', entry: e });
  }

  // --- flushing and the manifest ---------------------------------------------------------------------------------

  private schedule(): void {
    if (this.flushTimer || this.disposed) return;
    this.flushTimer = true;
    this.timer(() => {
      this.flushTimer = false;
      this.flush();
    }, Math.max(0, this.lastFlush + this.flushMs - this.mono()));
  }

  /** Flushes dirty files and manifest slots, closes the handles of closed files and writes the byte counts when
   * due. Runs from the timer; call it directly only at the end. */
  flush(): void {
    this.flushing = true;
    for (const o of [...this.byId.values()]) {
      if (!o.h) continue;
      if (o.dirty) {
        const t0 = this.mono();
        try {
          o.h.flush();
        } catch (e) {
          this.emit({ type: 'error', entry: o.entry, error: message(e) });
        }
        const ms = this.mono() - t0;
        this.flushes.add(ms);
        if (this.timing !== null) this.timing('flush', o.entry.name, o.size, ms, t0);
        o.dirty = false;
      }
      if (o.closing) this.releaseHandle(o);
    }
    const now = this.wall();
    if (this.bytesChanged) {
      if (now - this.lastManifest >= this.manifestMs) this.writeManifest();
      else if (!this.manifestTimer && !this.disposed) {
        this.manifestTimer = true;
        this.timer(() => {
          this.manifestTimer = false;
          if (this.bytesChanged) this.schedule();
        }, this.lastManifest + this.manifestMs - now);
      }
    }
    for (let i = 0; i < 2; i++) {
      if (!this.slotDirty[i]) continue;
      const timing = this.timing;
      const t0 = timing !== null ? this.mono() : 0;
      try {
        this.slots[i].flush();
      } catch (e) {
        this.emit({ type: 'error', entry: null, error: message(e) });
      }
      if (timing !== null) timing('manifest-flush', MANIFEST_SLOTS[i], 0, this.mono() - t0, t0);
      this.slotDirty[i] = false;
    }
    this.lastFlush = this.mono();
    this.flushing = false;
  }

  private releaseHandle(o: Open): void {
    try {
      o.h?.close();
    } catch {
      // closing a handle whose file is gone; the entry keeps its error
    }
    o.h = null;
    this.byId.delete(o.entry.id);
    o.release();
    this.emit({ type: 'released', entry: o.entry });
  }

  /** Writes the manifest into the next slot (no flush: the timer flushes it). */
  writeManifest(): void {
    if (this.disposed) return;
    const now = this.wall();
    for (const o of this.byId.values()) {
      o.entry.bytes = o.size;
      if (!o.closing) o.entry.records = o.file.records;
    }
    const m: Manifest = { v: 1, session: this.session, seq: ++this.seq, started: this.started, written: now, entries: this.entries };
    const bytes = ENC.encode(JSON.stringify(m));
    const i = this.seq & 1;
    const timing = this.timing;
    const t0 = timing !== null ? this.mono() : 0;
    try {
      this.slots[i].write(bytes, { at: 0 });
      this.slots[i].truncate(bytes.length);
    } catch (e) {
      this.emit({ type: 'error', entry: null, error: `manifest: ${message(e)}` });
    }
    if (timing !== null) timing('manifest', MANIFEST_SLOTS[i], bytes.length, this.mono() - t0, t0);
    this.slotDirty[i] = true;
    this.lastManifest = now;
    this.bytesChanged = false;
    this.manifests++;
    if (!this.flushing) this.schedule();
  }

  // --- handles ---------------------------------------------------------------------------------------------------

  private async refill(): Promise<void> {
    if (this.spareBusy || this.spare || this.disposed) return;
    this.spareBusy = true;
    const id = `j${pad6(this.nextId++)}`;
    try {
      this.spare = { id, h: await syncHandle(this.dir, id) };
    } catch (e) {
      this.emit({ type: 'error', entry: null, error: `spare journal file: ${message(e)}` });
    } finally {
      this.spareBusy = false;
    }
  }

  private async attach(o: Open): Promise<void> {
    let h: SyncHandle;
    try {
      h = await syncHandle(this.dir, o.entry.id);
    } catch (e) {
      this.fail(o, e, o.size);
      return;
    }
    let at = 0;
    try {
      for (const p of o.pend ?? []) at += h.write(p, { at });
    } catch (e) {
      o.h = h;
      this.fail(o, e, o.size - at);
      return;
    }
    o.pend = null;
    o.h = h;
    if (this.disposed) {
      h.flush();
      this.releaseHandle(o);
    } else this.schedule();
  }

  private fail(o: Open, e: unknown, lost: number): void {
    o.entry.error = message(e);
    o.pend = null;
    this.lost += lost;
    this.writeManifest();
    this.emit({ type: 'error', entry: o.entry, error: o.entry.error });
  }

  // --- for the copy ----------------------------------------------------------------------------------------------

  /** Bytes of an open entry that read() can give (writes still waiting for their handle are not counted). */
  readable(entry: JournalEntry): number {
    const o = this.byId.get(entry.id);
    return o?.h && !o.pend ? o.size : 0;
  }

  /** Reads an open entry's bytes from `at` into `buf` (whole, or throws). */
  read(entry: JournalEntry, at: number, buf: Uint8Array): void {
    const o = this.byId.get(entry.id);
    if (!o?.h) throw new Error(`${entry.name} is not open in the journal`);
    if (at < o.base) throw new Error(`${entry.name}: the bytes before ${o.base} are compressed`);
    let n = 0;
    while (n < buf.length) {
      const k = o.h.read(buf.subarray(n), { at: at - o.base + n });
      if (k <= 0) throw new Error(`${entry.name}: read ${n} of ${buf.length} bytes at ${at}`);
      n += k;
    }
  }

  /** Resolves when the entry's handle is closed (at once when it is not open). */
  released(entry: JournalEntry): Promise<void> {
    return this.byId.get(entry.id)?.released ?? Promise.resolve();
  }

  /** The entry's journal file (after released()). */
  async file(entry: JournalEntry): Promise<Blob> {
    return (await this.dir.getFileHandle(plainName(entry))).getFile();
  }

  /**
   * L3 ("Compress while logging", the bench): the entry's bytes up to `upto` are now kept in its member `<id>.<k>.gz`
   * (k = `members + 1`, already written and checked by the caller), so its plain file starts there. A new plain file
   * `<id>.p<k>` is opened; then, in one synchronous run (no write can come between), the bytes written since `upto`
   * are copied into it and flushed, writes go there, and the manifest naming it, `packed` and `members` is written
   * and flushed: that is the commit. Only then is the old plain file closed and deleted. A crash before the commit
   * leaves the old plain file whole and member k unnamed (recovery deletes it); after it, the old plain file unnamed.
   * False (nothing changed) when the entry is not open with its handle, or `upto` is not after its last cut or past
   * its bytes. `stage` lets a test stop there as a crash would (a throw leaves the files as they are).
   */
  async cut(entry: JournalEntry, upto: number, stage?: (at: 'opened' | 'committed') => void): Promise<boolean> {
    const ok = (o: Open | undefined): o is Open => !!o?.h && !o.pend && !o.closing && !entry.error && !this.disposed && upto > o.base && upto <= o.size;
    const o = this.byId.get(entry.id);
    if (!ok(o)) return false;
    const k = (entry.members ?? 0) + 1;
    const name = `${entry.id}.p${k}`;
    const h = await syncHandle(this.dir, name);
    const old = o.h as SyncHandle;
    const oldName = plainName(entry);
    if (this.byId.get(entry.id) !== o || o.h !== old || !ok(o)) {
      h.close();
      await removeIfThere(this.dir, name);
      return false;
    }
    stage?.('opened');
    try {
      const tail = new Uint8Array(o.size - upto);
      let n = 0;
      while (n < tail.length) {
        const r = old.read(tail.subarray(n), { at: upto - o.base + n });
        if (r <= 0) throw new Error(`${entry.name}: read ${n} of ${tail.length} bytes at ${upto}`);
        n += r;
      }
      h.truncate(0);
      if (tail.length > 0 && h.write(tail, { at: 0 }) !== tail.length) throw new Error(`${entry.name}: the plain rest was not written whole`);
      h.flush();
    } catch (e) {
      h.close();
      await removeIfThere(this.dir, name);
      throw e;
    }
    o.h = h;
    o.base = upto;
    o.dirty = false;
    entry.plain = name;
    entry.packed = upto;
    entry.members = k;
    this.commitManifest();
    stage?.('committed');
    try {
      old.close();
    } catch {
      // already closed
    }
    await removeIfThere(this.dir, oldName);
    return true;
  }

  /** L3: writes the manifest and flushes it now (a change of members that must be on the disk before a file goes). */
  commitManifest(): void {
    this.writeManifest();
    for (let i = 0; i < 2; i++) {
      if (!this.slotDirty[i]) continue;
      try {
        this.slots[i].flush();
      } catch (e) {
        this.emit({ type: 'error', entry: null, error: `manifest: ${message(e)}` });
      }
      this.slotDirty[i] = false;
    }
  }

  /** The copy moved on: bytes in parts, parts written, the name taken in the folder. */
  noteCopied(entry: JournalEntry, copied: number, parts: number, target: string): void {
    entry.copied = copied;
    entry.parts = parts;
    entry.target = target;
    entry.updated = this.wall();
    this.writeManifest();
  }

  /** Nothing is left to do for the entry (joined, downloaded or kept); `target` is the joined file's name. */
  markDone(entry: JournalEntry, target = entry.target): void {
    entry.done = true;
    entry.target = target;
    entry.updated = this.wall();
    this.writeManifest();
  }

  /** Where an entry goes (the folder after it is picked or reconnected, downloads, the browser only). */
  setDest(entry: JournalEntry, dest: Dest): void {
    entry.dest = dest;
    entry.updated = this.wall();
    this.writeManifest();
  }

  /** The entry of a journal file by its id (`j000001`), or undefined. */
  entry(id: string): JournalEntry | undefined {
    return this.entries.find((e) => e.id === id);
  }

  /** Removes a closed entry whose handle is released, with its journal file (the Logs list's Delete, S5e1). False
   * while it is open or still held. */
  async forget(entry: JournalEntry): Promise<boolean> {
    const i = this.entries.indexOf(entry);
    if (i < 0 || entry.state === 'open' || this.byId.has(entry.id)) return false;
    this.entries.splice(i, 1);
    this.writeManifest();
    await removeIfThere(this.dir, entry.id);
    if (entry.plain) await removeIfThere(this.dir, entry.plain);
    return true;
  }

  /** Flushes and closes every handle and releases the lock. Open entries stay 'open' in the manifest, as after a
   * crash: the next visit offers them back. */
  dispose(): void {
    if (this.disposed) return;
    this.writeManifest();
    for (const o of this.byId.values()) if (o.h) o.dirty = true;
    this.flush();
    this.disposed = true;
    for (const o of [...this.byId.values()]) if (o.h) this.releaseHandle(o);
    if (this.spare) {
      const { id, h } = this.spare;
      h.close();
      void this.dir.removeEntry(id).catch(() => undefined);
    }
    this.spare = null;
    for (const s of this.slots) s.close();
    this.unlock?.();
    this.unlock = null;
  }
}
