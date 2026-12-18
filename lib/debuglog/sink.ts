// Where the debug log's bytes go (docs/debug-log/plan.md, "Bounded"). A sink takes batches (the recorder writes every
// few seconds and on stop) and keeps at most a cap: RingSink in memory, PartsSink as numbered parts in a small
// directory interface (an in-memory fake in tests, OPFS in the tool, step G2). The cap is kept by removing the oldest
// part (or memory chunk) but the first, which holds the file's header and the environment; `droppedBytes` grows, and
// the recorder writes a line saying how much went. Nothing is created or touched before the first write.

export type MaybePromise<T> = T | Promise<T>;

export interface DebugSink {
  write(bytes: Uint8Array): MaybePromise<void>;
  flush(): MaybePromise<void>;
  close?(): MaybePromise<void>;
  /** The cap, when it has one. */
  readonly capBytes?: number;
  /** Bytes removed by the cap so far. */
  readonly droppedBytes?: number;
  /** Bytes kept now. */
  readonly storedBytes?: number;
}

export const MB = 1024 * 1024;
/** The owner's default cap (plan, "Bounded"). */
export const DEFAULT_CAP_BYTES = 200 * MB;

/** Batches in memory, at most `capBytes` (whole batches are dropped, oldest first, but the first). */
export class RingSink implements DebugSink {
  private chunks: Uint8Array[] = [];
  private head = 0;
  storedBytes = 0;
  droppedBytes = 0;

  constructor(readonly capBytes = 16 * MB) {}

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
  /** Total bytes kept (default 200 MB). */
  capBytes?: number;
  /** A part is closed and the next begun past this size (default a twentieth of the cap, at least 64 kB). */
  partBytes?: number;
  /** Part names: `${prefix}${n}${suffix}`, n from 1 (default `part-1`, `part-2`, …). */
  prefix?: string;
  suffix?: string;
}

export interface PartInfo {
  name: string;
  bytes: number;
}

/** Numbered parts with a total cap: past it the oldest part but the first is removed. Read the file by joining
 * `parts()` in order. */
export class PartsSink implements DebugSink {
  readonly capBytes: number;
  readonly partBytes: number;
  private readonly prefix: string;
  private readonly suffix: string;
  private readonly list: PartInfo[] = [];
  private file: PartFile | null = null;
  private n = 0;
  private rolled = false;
  storedBytes = 0;
  droppedBytes = 0;
  /** Names of the parts removed by the cap. */
  readonly droppedParts: string[] = [];

  constructor(
    private readonly dir: PartDir,
    opts: PartsOptions = {},
  ) {
    this.capBytes = opts.capBytes ?? DEFAULT_CAP_BYTES;
    this.partBytes = Math.max(64 * 1024, Math.min(this.capBytes / 2, opts.partBytes ?? this.capBytes / 20));
    this.prefix = opts.prefix ?? 'part-';
    this.suffix = opts.suffix ?? '';
  }

  /** The parts kept, oldest first. */
  parts(): readonly PartInfo[] {
    return this.list;
  }

  async write(bytes: Uint8Array): Promise<void> {
    if (bytes.length === 0) return;
    const cur = this.list[this.list.length - 1];
    if (this.file === null || cur.bytes >= this.partBytes || this.rolled) await this.next();
    this.rolled = false;
    await this.file!.write(bytes);
    this.list[this.list.length - 1].bytes += bytes.length;
    this.storedBytes += bytes.length;
    // Keep the first part (header, environment) and the one being written.
    while (this.storedBytes > this.capBytes && this.list.length > 2) {
      const old = this.list.splice(1, 1)[0];
      await this.dir.remove(old.name);
      this.storedBytes -= old.bytes;
      this.droppedBytes += old.bytes;
      this.droppedParts.push(old.name);
    }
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
    }
  }

  private async next(): Promise<void> {
    if (this.file !== null) {
      const f = this.file;
      this.file = null;
      await f.flush();
      await f.close();
    }
    const name = `${this.prefix}${++this.n}${this.suffix}`;
    this.file = await this.dir.create(name);
    this.list.push({ name, bytes: 0 });
  }
}
