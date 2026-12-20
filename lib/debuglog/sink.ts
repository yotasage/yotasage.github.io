// Where the debug log's bytes go (docs/debug-log/plan.md, "Bounded" and "Keeping faults on long runs"). A sink takes
// batches (the recorder writes every few seconds and on stop) and keeps at most a cap: RingSink in memory, PartsSink as
// numbered parts in a small directory interface (an in-memory fake in tests, OPFS in the tool, step G2). The cap is
// kept by removing the oldest part (or memory chunk) but the first, which holds the file's header and the environment;
// `droppedBytes` grows, and the recorder writes a line saying how much went and the time span it held.
//
// G5 (BL560): a PartsSink's cap counts **stored** bytes. A part compressed after it closed (Instrument control's
// compression, lib/bench/worker/compress.ts) is reported with `packed(name, storedBytes)` and from then counts at its
// compressed size; a part not compressed (yet) counts at its plain size, so the count errs on the safe side. Each part
// records its number, plain and stored size and the Unix ms of its first and last line (`PartInfo`, the one place a
// later index file, step G10, can persist). Nothing is created or touched before the first write.
//
// G10: the cap can change while the sink is written (`setCap`: Instrument control's quota guard holds every cap within
// a share of the free storage), `shrink` lowers it and removes the oldest parts now (a full disk drops the trace
// first), and `changed` is told when a part closes or goes (the session's index file).

export type MaybePromise<T> = T | Promise<T>;

/** Unix ms of the earliest and the latest line of a batch. */
export interface LineSpan {
  first: number;
  last: number;
}

export interface DebugSink {
  /** A batch; `span` is the time of its lines when they have one (header and comment lines alone do not). */
  write(bytes: Uint8Array, span?: LineSpan): MaybePromise<void>;
  flush(): MaybePromise<void>;
  close?(): MaybePromise<void>;
  /** The cap, when it has one (counted in stored bytes). */
  readonly capBytes?: number;
  /** Plain bytes removed by the cap so far. */
  readonly droppedBytes?: number;
  /** Bytes kept now as stored (what the cap counts: compressed parts at their compressed size). */
  readonly storedBytes?: number;
  /** Plain bytes kept now (the text's size when read back). */
  readonly plainBytes?: number;
  /** The parts removed by the cap, oldest first (a sink of parts). */
  readonly droppedParts?: readonly PartInfo[];
  /** G6b (a sink of parts): whether a write of `bytes` now leaves the part full, so the write after it begins a new
   * part. The recorder asks before a trace batch, so the fold's references end in the part they belong to. */
  fills?(bytes: number): boolean;
  /** The next write begins a new part (when the present one holds anything). */
  roll?(): void;
}

export const MB = 1024 * 1024;
/** The default caps, in stored bytes (owner, 2026-12-18; plan, "Keeping faults on long runs"): the SCPI trace's. */
export const TRACE_CAP_BYTES = 200 * MB;
/** The events' (every category but the SCPI trace, kept whole all run long; its own sink from step G6). */
export const EVENTS_CAP_BYTES = 1024 * MB;
/** The capture windows' (small files of their own, step G7). */
export const CAPTURES_CAP_BYTES = 500 * MB;
/** A sink's cap when none is given: the trace's, which today's single file holds. */
export const DEFAULT_CAP_BYTES = TRACE_CAP_BYTES;

/** Batches in memory, at most `capBytes` (whole batches are dropped, oldest first, but the first). */
export class RingSink implements DebugSink {
  private chunks: Uint8Array[] = [];
  private head = 0;
  storedBytes = 0;
  droppedBytes = 0;

  constructor(readonly capBytes = 16 * MB) {}

  /** Nothing is compressed in memory: plain is stored. */
  get plainBytes(): number {
    return this.storedBytes;
  }

  write(bytes: Uint8Array): void {
    if (bytes.length === 0) return;
    this.chunks.push(bytes);
    this.storedBytes += bytes.length;
    // chunks[0] is the first batch (the header); drop from chunks[1] on.
    while (this.storedBytes > this.capBytes && this.chunks.length - this.head > 2) {
      const i = this.head + 1;
      const c = this.chunks[i];
      this.storedBytes -= c.length;
      this.droppedBytes += c.length;
      this.chunks[i] = this.chunks[this.head];
      this.head++;
    }
    if (this.head > 64 && this.head * 2 > this.chunks.length) {
      this.chunks = this.chunks.slice(this.head);
      this.head = 0;
    }
  }

  flush(): void {}

  /** Everything kept, in order. */
  bytes(): Uint8Array {
    const out = new Uint8Array(this.storedBytes);
    let at = 0;
    for (let i = this.head; i < this.chunks.length; i++) {
      out.set(this.chunks[i], at);
      at += this.chunks[i].length;
    }
    return out;
  }

  text(): string {
    return new TextDecoder().decode(this.bytes());
  }
}

/** One part file: written in order, flushed, closed. */
export interface PartFile {
  write(bytes: Uint8Array): MaybePromise<void>;
  flush(): MaybePromise<void>;
  close(): MaybePromise<void>;
}

/** Where parts live: the tool's OPFS folder (G2), or MemoryDir (fakes.ts) in tests. */
export interface PartDir {
  create(name: string): MaybePromise<PartFile>;
  remove(name: string): MaybePromise<void>;
}

export interface PartsOptions {
  /** Total bytes kept, counted stored (default `DEFAULT_CAP_BYTES`, 200 MB). */
  capBytes?: number;
  /** A part is closed and the next begun past this many plain bytes (default a twentieth of the cap, at least 64 kB). */
  partBytes?: number;
  /** Part names: `${prefix}${n}${suffix}`, n from 1 (default `part-1`, `part-2`, …). */
  prefix?: string;
  suffix?: string;
  /** G10: a part closed (`closed`) or was removed by the cap (`removed`). */
  changed?: (p: PartInfo, what: 'closed' | 'removed') => void;
}

/** A part as the sink knows it (an index file, step G10, can keep this as it is). */
export interface PartInfo {
  name: string;
  /** Its number, from 1. */
  n: number;
  /** Plain bytes written to it. */
  bytes: number;
  /** Its size once compressed; null while plain (it then counts at `bytes`). */
  stored: number | null;
  /** Unix ms of its first and last line; null before a batch with lines. */
  first: number | null;
  last: number | null;
}

/** What a part counts against the cap. */
export const storedSize = (p: PartInfo): number => p.stored ?? p.bytes;

/** Numbered parts with a total cap in stored bytes: past it the oldest part but the first is removed. Read the file by
 * joining `parts()` in order. */
/** A part's size: the one asked for, else a twentieth of the cap; at most half the cap, at least 64 kB. */
const partSize = (cap: number, wanted: number | null): number => Math.max(64 * 1024, Math.min(cap / 2, wanted ?? cap / 20));

export class PartsSink implements DebugSink {
  private cap: number;
  private part: number;
  /** The part size asked for (null: a twentieth of the cap, which follows `setCap`). */
  private readonly partWanted: number | null;
  private readonly onChange: PartsOptions['changed'];
  private readonly prefix: string;
  private readonly suffix: string;
  private readonly list: PartInfo[] = [];
  private file: PartFile | null = null;
  private n = 0;
  private rolled = false;
  /** What the cap counts: compressed parts at their compressed size, the others plain. */
  storedBytes = 0;
  /** Plain bytes kept. */
  plainBytes = 0;
  /** Plain bytes removed by the cap, and what they took on disk. */
  droppedBytes = 0;
  droppedStoredBytes = 0;
  /** The parts removed by the cap, oldest first. */
  readonly droppedParts: PartInfo[] = [];

  constructor(
    private readonly dir: PartDir,
    opts: PartsOptions = {},
  ) {
    this.cap = opts.capBytes ?? DEFAULT_CAP_BYTES;
    this.partWanted = opts.partBytes ?? null;
    this.part = partSize(this.cap, this.partWanted);
    this.onChange = opts.changed;
    this.prefix = opts.prefix ?? 'part-';
    this.suffix = opts.suffix ?? '';
  }

  /** Total bytes kept, counted stored. */
  get capBytes(): number {
    return this.cap;
  }

  /** A part is closed past this many plain bytes. */
  get partBytes(): number {
    return this.part;
  }

  /** G10: a new cap (the quota guard); the part size follows it (a twentieth, at most half), and the next write keeps
   * it. */
  setCap(capBytes: number): void {
    if (!(capBytes > 0)) return;
    this.cap = capBytes;
    this.part = partSize(capBytes, this.partWanted);
  }

  /** G10: the cap lowered to `capBytes` and the oldest parts but the first removed now until the kept parts fit (the
   * first and the one being written always stay). Returns the parts removed. */
  async shrink(capBytes: number): Promise<PartInfo[]> {
    this.setCap(capBytes);
    return this.trim();
  }

  /** The parts kept, oldest first. */
  parts(): readonly PartInfo[] {
    return this.list;
  }

  /** A closed part was compressed to `stored` bytes: from now on it counts at that. False (nothing changed) for a part
   * the cap removed meanwhile, or the one being written. */
  packed(name: string, stored: number): boolean {
    if (!(stored >= 0)) return false;
    let p: PartInfo | undefined;
    for (let i = this.list.length - 1; i >= 0; i--) {
      if (this.list[i].name === name) {
        p = this.list[i];
        break;
      }
    }
    if (p === undefined || (this.file !== null && p === this.list[this.list.length - 1])) return false;
    this.storedBytes += stored - storedSize(p);
    p.stored = stored;
    return true;
  }

  async write(bytes: Uint8Array, span?: LineSpan): Promise<void> {
    if (bytes.length === 0) return;
    const cur = this.list[this.list.length - 1];
    if (this.file === null || cur.bytes >= this.part || this.rolled) await this.next();
    this.rolled = false;
    await this.file!.write(bytes);
    const p = this.list[this.list.length - 1];
    p.bytes += bytes.length;
    if (span !== undefined) {
      if (p.first === null || span.first < p.first) p.first = span.first;
      if (p.last === null || span.last > p.last) p.last = span.last;
    }
    this.storedBytes += bytes.length;
    this.plainBytes += bytes.length;
    await this.trim();
  }

  /** Keeps the cap: the oldest parts but the first (header, environment) go, never the one being written. The parts
   * are taken off the list (and counted) at once, then removed, so a write or a shrink meanwhile sees the list as it
   * will be. */
  private async trim(): Promise<PartInfo[]> {
    const gone: PartInfo[] = [];
    while (this.storedBytes > this.cap && this.list.length > 2) {
      const old = this.list.splice(1, 1)[0];
      const stored = storedSize(old);
      this.storedBytes -= stored;
      this.plainBytes -= old.bytes;
      this.droppedBytes += old.bytes;
      this.droppedStoredBytes += stored;
      this.droppedParts.push(old);
      gone.push(old);
    }
    let failed: unknown = null;
    for (const old of gone) {
      try {
        await this.dir.remove(old.name);
      } catch (e) {
        failed ??= e;
      }
      this.onChange?.(old, 'removed');
    }
    if (failed !== null) throw failed;
    return gone;
  }
  fills(bytes: number): boolean {
    const cur = this.list[this.list.length - 1];
    // A write that begins a new part itself (none yet, the present one full, or rolled) fills that one from 0.
    const starts = this.file === null || cur === undefined || cur.bytes >= this.part || this.rolled;
    return (starts ? 0 : cur.bytes) + bytes >= this.part;
  }

  /** The next write begins a new part (when the one being written holds anything): Instrument control's "Compress
   * while logging" closes a part every few minutes, so it is compressed while the log goes on. */
  roll(): void {
    const cur = this.list[this.list.length - 1];
    if (this.file !== null && cur !== undefined && cur.bytes > 0) this.rolled = true;
  }

  async flush(): Promise<void> {
    if (this.file !== null) await this.file.flush();
  }

  async close(): Promise<void> {
    const f = this.file;
    this.file = null;
    if (f !== null) {
      await f.flush();
      await f.close();
      this.onChange?.(this.list[this.list.length - 1], 'closed');
    }
  }

  /** G10: whether the part `p` is closed (every part but the one being written). */
  closed(p: PartInfo): boolean {
    return this.file === null || p !== this.list[this.list.length - 1];
  }

  private async next(): Promise<void> {
    if (this.file !== null) {
      const f = this.file;
      this.file = null;
      await f.flush();
      await f.close();
      this.onChange?.(this.list[this.list.length - 1], 'closed');
    }
    const n = ++this.n;
    const name = `${this.prefix}${n}${this.suffix}`;
    this.file = await this.dir.create(name);
    this.list.push({ name, n, bytes: 0, stored: null, first: null, last: null });
  }
}
