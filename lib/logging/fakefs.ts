// For tests: an in-memory stand-in for OPFS and a picked folder with the behaviour the storage relies on: sync
// access handles lock their file (a second handle or a writable throws NoModificationAllowedError), a writable
// replaces the file only at close() (abort leaves it), getFile() is a snapshot, a missing name throws NotFoundError
// and a folder where a file is asked for TypeMismatchError. Counters for flushes and writable closes, and failing
// writes on demand (a full disk).

import type { DirLike, FileLike, SyncHandle, WritableLike } from './files';
import { Journal, type Dest } from './journal';
import type { LogFile } from './sink';
import { BASE } from './testbase';

const err = (name: string, msg: string): Error => new DOMException(msg, name);

export class MemFile implements FileLike {
  readonly kind = 'file' as const;
  data: Uint8Array<ArrayBuffer> = new Uint8Array(0);
  size = 0;
  locked = false;
  flushes = 0;
  closes = 0;
  /** Sync writes that may still succeed before QuotaExceededError (Infinity: no limit). */
  writesLeft = Infinity;

  constructor(
    readonly name: string,
    /** Its folder, whose `onFlush` (or a parent's) is called at each sync flush. */
    readonly dir: MemDir | null = null,
  ) {}

  bytes(): Uint8Array<ArrayBuffer> {
    return this.data.slice(0, this.size);
  }

  private put(at: number, src: Uint8Array): void {
    const end = at + src.length;
    if (end > this.data.length) {
      const d = new Uint8Array(Math.max(end, this.data.length * 2, 1024));
      d.set(this.data.subarray(0, this.size));
      this.data = d;
    }
    this.data.set(src, at);
    if (end > this.size) this.size = end;
  }

  async getFile(): Promise<Blob> {
    return new Blob([this.bytes()]);
  }

  async createWritable(): Promise<WritableLike> {
    if (this.locked) throw err('NoModificationAllowedError', `${this.name} is locked`);
    const chunks: Uint8Array[] = [];
    let open = true;
    return {
      write: async (d) => {
        if (!open) throw new TypeError('closed');
        chunks.push(d instanceof Uint8Array ? d.slice() : new Uint8Array(await d.arrayBuffer()));
      },
      close: async () => {
        open = false;
        this.size = 0;
        for (const c of chunks) this.put(this.size, c);
        this.closes++;
      },
      abort: async () => {
        open = false;
      },
    };
  }

  async createSyncAccessHandle(): Promise<SyncHandle> {
    if (this.locked) throw err('NoModificationAllowedError', `${this.name} is locked`);
    this.locked = true;
    let open = true;
    const check = (): void => {
      if (!open) throw err('InvalidStateError', 'closed');
    };
    return {
      read: (buf, { at }) => {
        check();
        const n = Math.max(0, Math.min(buf.length, this.size - at));
        buf.set(this.data.subarray(at, at + n));
        return n;
      },
      write: (buf, { at }) => {
        check();
        if (this.writesLeft <= 0) throw err('QuotaExceededError', 'the disk is full');
        this.writesLeft--;
        this.put(at, buf);
        return buf.length;
      },
      truncate: (n) => {
        check();
        if (n < this.size) this.size = n;
        else this.put(n, new Uint8Array(0));
      },
      getSize: () => this.size,
      flush: () => {
        check();
        this.flushes++;
        for (let d = this.dir; d !== null; d = d.parent) if (d.onFlush !== null) d.onFlush(this);
      },
      close: () => {
        if (open) this.locked = false;
        open = false;
      },
    };
  }
}

export class MemDir implements DirLike {
  readonly kind = 'directory' as const;
  readonly items = new Map<string, MemFile | MemDir>();
  /** Called at every sync flush of a file in it or below it (a test makes a flush slow by moving its clock). */
  onFlush: ((file: MemFile) => void) | null = null;

  constructor(
    readonly name: string,
    readonly parent: MemDir | null = null,
  ) {}

  async getFileHandle(name: string, o: { create?: boolean } = {}): Promise<MemFile> {
    const it = this.items.get(name);
    if (it instanceof MemDir) throw err('TypeMismatchError', `${name} is a folder`);
    if (it) return it;
    if (!o.create) throw err('NotFoundError', `${name} not found`);
    const f = new MemFile(name, this);
    this.items.set(name, f);
    return f;
  }

  async getDirectoryHandle(name: string, o: { create?: boolean } = {}): Promise<MemDir> {
    const it = this.items.get(name);
    if (it instanceof MemFile) throw err('TypeMismatchError', `${name} is a file`);
    if (it) return it;
    if (!o.create) throw err('NotFoundError', `${name} not found`);
    const d = new MemDir(name, this);
    this.items.set(name, d);
    return d;
  }

  async removeEntry(name: string, o: { recursive?: boolean } = {}): Promise<void> {
    const it = this.items.get(name);
    if (!it) throw err('NotFoundError', `${name} not found`);
    if (it instanceof MemDir && it.items.size > 0 && !o.recursive) throw err('InvalidModificationError', `${name} is not empty`);
    if (it instanceof MemFile && it.locked) throw err('NoModificationAllowedError', `${name} is locked`);
    this.items.delete(name);
  }

  async *values(): AsyncIterable<MemFile | MemDir> {
    for (const it of [...this.items.values()]) yield it;
  }

  /** A file by path (`a/b`), for tests. */
  file(path: string): MemFile {
    const parts = path.split('/');
    let d: MemDir = this;
    for (const p of parts.slice(0, -1)) {
      const it = d.items.get(p);
      if (!(it instanceof MemDir)) throw new Error(`no folder ${p} in ${path}`);
      d = it;
    }
    const f = d.items.get(parts[parts.length - 1]);
    if (!(f instanceof MemFile)) throw new Error(`no file ${path}`);
    return f;
  }

  /** A crashed tab: every lock it held is released (its handles stay as they were). */
  crash(): void {
    for (const it of this.items.values()) {
      if (it instanceof MemDir) it.crash();
      else it.locked = false;
    }
  }

  names(): string[] {
    return [...this.items.keys()].sort();
  }
}

/** A timer queue on a virtual clock: `timer` for the code under test, `advance(ms)` runs what falls due. */
export class FakeTime {
  now = 0;
  private q: { at: number; fn: () => void; id: number }[] = [];
  private id = 0;

  readonly timer = (fn: () => void, ms: number): number => {
    const id = ++this.id;
    this.q.push({ at: this.now + Math.max(0, ms), fn, id });
    return id;
  };

  readonly clear = (t: unknown): void => {
    this.q = this.q.filter((x) => x.id !== t);
  };

  readonly clock = (): number => this.now;

  /** Moves the clock on, running timers in order (also those they set within the span). */
  advance(ms: number): void {
    const end = this.now + ms;
    for (;;) {
      this.q.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = this.q[0];
      if (!next || next.at > end) break;
      this.q.shift();
      this.now = next.at;
      next.fn();
    }
    this.now = end;
  }

  get pending(): number {
    return this.q.length;
  }
}

// --- the storage tests' rig --------------------------------------------------------------------------------------

const enc = new TextEncoder();
/** Lets pending promises (handles, copies) run. */
export const settle = async (): Promise<void> => {
  for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
};

/** A journal on a fake OPFS with a virtual clock. */
export async function rig(o: { dest?: Dest; fileIds?: boolean } = {}) {
  const root = new MemDir('serial');
  const time = new FakeTime();
  time.now = 1000;
  const j = await Journal.start(root, { lock: false, wall: () => BASE + time.now, mono: time.clock, timer: time.timer, dest: o.dest, fileIds: o.fileIds });
  return { root, time, j, dir: root.items.get(j.session) as MemDir };
}

/** A LogFile made by hand (as LoggerSet makes them). */
export function logFile(name: string, format: LogFile['format'] = 'text', wall = BASE): LogFile {
  return { logger: name.split('-')[0], loggerId: 0, name, format, index: 0, pair: { stamp: 5, wall }, stamp: 5, wall, bytes: 0, records: 0 };
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const RING = ALPHABET + ALPHABET;
/** Numbered lines of 67 bytes with the LF, the same as the fire hose's (journal.test.ts compares them). */
export function lines(from: number, n: number): Uint8Array {
  let s = '';
  for (let i = from; i < from + n; i++) {
    const at = i % ALPHABET.length;
    s += `${String(i).padStart(10, '0')} ${RING.slice(at, at + 55)}\n`;
  }
  return enc.encode(s);
}
