// G10 (docs/debug-log/plan.md "Keeping faults on long runs"): the debug log's copy to the visitor's folder, for runs of
// weeks (owner, 2026-12-18: "Debug logs may be copied to the visitor's folder"). Chosen per file type in the
// compression table (log/compressPolicy.ts: a debug log's folder cell is `none`, the default, `parts` or `gz`).
//
// - **Closed parts only.** Each part of this worker's debug sessions is copied once it is closed (never the one being
//   written), and each capture once it ended, as a file of its own under the same name in a folder named after the
//   session's debug folder (`<picked folder>/InstrumentControl_debug_<date>_<time>/<session>_part-<n>.txt`), so a
//   crash or a cap never leaves a half file there and the folder keeps every part, also those the browser's cap later
//   removes ("as far as the disk allows").
// - **As set:** `parts` writes the plain text, `gz` the part compressed (`.txt.gz`). A part kept compressed in the
//   browser is copied as its bytes are (byte for byte the browser's `.gz`) or decompressed; a plain one as it is or
//   compressed on the way. With `gz` and the browser compressing debug logs too, a part just closed waits up to
//   `PACK_WAIT_MS` for its own compress, so it is compressed once. Every copy is written through a writable (the old
//   file stays until it is closed) and read back: the same size, and a compressed one decompressed to the same bytes.
// - **Parts close for the copy:** while the log is on and copied, its parts close every `ROLL_MS` (as "Compress while
//   logging" closes them every 5 minutes), else the events file, whose parts are 50 MB of text, would reach the folder
//   only at Stop.
// - A part the browser's cap removed before it was copied is not copied (it is gone). A failure (the folder's
//   permission gone, a full disk) is one problem line and the copy is tried again at the first change `RETRY_MS`
//   later.

import type { Clock } from '../clock';
import { errName, type DirLike, type WritableLike } from '../../serial/logger/files';
import { GZ, gunzipBlob, gunzipEach, gzipInto, SLICE_BYTES, type SliceOptions } from '../log/gzip';
import type { FolderMode } from '../log/compressPolicy';

/** With `gz`, a plain part waits this long for the browser's own compress before it is compressed for the folder. */
export const PACK_WAIT_MS = 2 * 60_000;
/** While copied, the log's parts close this often. */
export const ROLL_MS = 10 * 60_000;
/** After a failure, the copy is tried again at the first change this long after. */
export const RETRY_MS = 10_000;

/** A closed part or ended capture of a debug session, as the debug log lists it for the copy. */
export interface DebugCopyItem {
  /** The file's id (`debug:<folder>`, `debug:<folder>_trace`). */
  id: string;
  /** The session's debug folder (also the folder's name in the picked folder). */
  folder: string;
  /** The plain name in the browser (`.gz` added when it is kept compressed). */
  name: string;
  /** Plain bytes, and the `.gz`'s bytes when kept compressed (else null). */
  bytes: number;
  stored: number | null;
}

export interface DebugCopySource {
  /** Whether the log is on (its parts roll for the copy). */
  readonly on: boolean;
  /** The closed parts and ended captures of this worker's sessions. */
  copyItems(): DebugCopyItem[];
  /** A session's debug folder in the browser's storage. */
  opfsDir(folder: string): Promise<DirLike>;
  roll(): void;
}

export interface DebugCopyHost {
  readonly clock: Clock;
  readonly debug: DebugCopySource;
  /** The debug logs' folder choice now. */
  mode(): FolderMode;
  /** Whether the browser compresses debug parts (their `.gz` is then waited for). */
  packs(): boolean;
  problem(text: string): void;
  touch(): void;
}

interface Copied {
  target: string;
  bytes: number;
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** A part compressed or removed in the browser while it was read: tried again at the next change. */
const moved = (e: unknown): boolean => ['NotFoundError', 'NotReadableError'].includes(errName(e));

async function fileOf(dir: DirLike, name: string): Promise<Blob | null> {
  try {
    return await (await dir.getFileHandle(name)).getFile();
  } catch (e) {
    if (errName(e) === 'NotFoundError') return null;
    throw e;
  }
}

export class DebugFolderCopy {
  /** Tests: the compress slices. */
  slice: SliceOptions = {};
  private dir: DirLike | null = null;
  /** Copied files by session folder, then by plain name. */
  private readonly copied = new Map<string, Map<string, Copied>>();
  /** When a part was first seen closed (by `<folder>/<name>`), for `PACK_WAIT_MS`. */
  private readonly seen = new Map<string, number>();
  private running: Promise<void> | null = null;
  private again = false;
  private error: string | null = null;
  private cancelRoll: (() => void) | null = null;
  private ended = false;
  /** At the worker's end the browser's compress is over: no part waits for it. */
  private ending = false;
  private retryAt = -Infinity;
  /** Copies done (tests). */
  readonly done: { name: string; target: string; bytes: number }[] = [];

  constructor(private readonly host: DebugCopyHost) {}

  /** The picked folder (FolderCopy's), or none. */
  set(dir: DirLike | null): void {
    if (dir !== this.dir) {
      this.copied.clear();
      this.error = null;
    }
    this.dir = dir;
    this.kick();
  }

  get active(): boolean {
    return this.dir !== null && this.host.mode() !== 'none' && !this.ended;
  }

  /** What the Files view shows of a debug file (`toFolder`, `target`, `copied` plain bytes, `saved` when every part
   * is there); null when it is not copied. */
  fileState(id: string, folder: string, writing: boolean): { target: string; copied: number; saved: boolean } | null {
    const got = this.copied.get(folder);
    if (got === undefined && !this.active) return null;
    let bytes = 0;
    let all = true;
    let any = false;
    for (const it of this.host.debug.copyItems()) {
      if (it.id !== id) continue;
      any = true;
      const c = got?.get(it.name);
      if (c === undefined) all = false;
      else bytes += c.bytes;
    }
    if (!any && got === undefined) return this.active && writing ? { target: folder, copied: 0, saved: false } : null;
    return { target: folder, copied: bytes, saved: !writing && all && any };
  }

  /** Copies what is closed and not copied yet (one run at a time; a change meanwhile runs it again). */
  kick(): void {
    this.armRoll();
    if (!this.active) return;
    if (this.running !== null) {
      this.again = true;
      return;
    }
    this.running = (async () => {
      do {
        this.again = false;
        await this.runOnce();
      } while (this.again && this.active);
    })().finally(() => {
      this.running = null;
    });
  }

  /** Resolves when no copy runs (tests, the worker's end). */
  async idle(): Promise<void> {
    while (this.running !== null) await this.running;
  }

  /** At the worker's end (after the debug log stopped): its last parts copied, then nothing more. */
  async end(): Promise<void> {
    this.ending = true;
    this.retryAt = -Infinity;
    this.kick();
    await this.idle();
    this.ended = true;
    this.armRoll();
  }

  private armRoll(): void {
    const want = this.active && this.host.debug.on;
    if (!want) {
      this.cancelRoll?.();
      this.cancelRoll = null;
      return;
    }
    if (this.cancelRoll !== null) return;
    this.cancelRoll = this.host.clock.timer(ROLL_MS, () => {
      this.cancelRoll = null;
      if (this.active && this.host.debug.on) this.host.debug.roll();
      this.armRoll();
    });
  }

  private async runOnce(): Promise<void> {
    const dir = this.dir;
    if (dir === null) return;
    const mode = this.host.mode();
    if (mode === 'none') return;
    const now = this.host.clock.now();
    if (now < this.retryAt) return;
    for (const it of this.host.debug.copyItems()) {
      if (this.dir !== dir || this.host.mode() !== mode) return;
      let got = this.copied.get(it.folder);
      if (got?.has(it.name)) continue;
      const key = `${it.folder}/${it.name}`;
      const t = this.seen.get(key) ?? now;
      this.seen.set(key, t);
      if (mode === 'gz' && it.stored === null && !this.ending && this.host.packs() && now - t < PACK_WAIT_MS) continue;
      try {
        const c = await this.copyOne(dir, it, mode === 'gz');
        if (c === null) continue;
        if (got === undefined) {
          got = new Map();
          this.copied.set(it.folder, got);
        }
        got.set(it.name, c);
        this.seen.delete(key);
        this.done.push({ name: it.name, target: c.target, bytes: c.bytes });
        if (this.error !== null) this.error = null;
        this.host.touch();
      } catch (e) {
        if (moved(e)) {
          this.again = true;
          continue;
        }
        const text = `A debug log part (${it.name}) could not be copied to the folder "${dir.name}": ${message(e)}. It stays in the browser; the copy is tried again.`;
        if (this.error !== text) this.host.problem(text);
        this.error = text;
        this.retryAt = now + RETRY_MS;
        return;
      }
    }
  }

  /** One part into `<dir>/<folder>/<name>[.gz]`, read back; null when it is no longer in the browser. */
  private async copyOne(dir: DirLike, it: DebugCopyItem, gz: boolean): Promise<Copied | null> {
    const src = await this.host.debug.opfsDir(it.folder);
    const plain = await fileOf(src, it.name);
    const packed = plain === null ? await fileOf(src, it.name + GZ) : null;
    if (plain === null && packed === null) return null;
    const out = await dir.getDirectoryHandle(it.folder, { create: true });
    const target = gz ? it.name + GZ : it.name;
    const fh = await out.getFileHandle(target, { create: true });
    const w: WritableLike = await fh.createWritable();
    let want: number;
    let sum: { bytes: number; hash: number } | null = null;
    try {
      if (gz && packed !== null) {
        await w.write(packed);
        want = packed.size;
      } else if (!gz && plain !== null) {
        await w.write(plain);
        want = plain.size;
      } else if (gz && plain !== null) {
        sum = await gzipInto(plain, (c) => w.write(c), { slice: this.slice.slice ?? SLICE_BYTES, pause: this.slice.pause });
        want = -1;
      } else {
        const b = await gunzipBlob(packed as Blob);
        await w.write(b);
        want = b.size;
      }
      await w.close();
    } catch (e) {
      await w.abort().catch(() => undefined);
      throw e;
    }
    const back = await fh.getFile();
    if (sum !== null) {
      let r: { bytes: number; hash: number } | null = null;
      try {
        r = await gunzipEach(back, () => {}, this.slice);
      } catch {
        // damaged: as different
      }
      if (r === null || r.bytes !== sum.bytes || r.hash !== sum.hash) throw new Error(`the copy of ${it.name} did not read back the same`);
    } else if (back.size !== want) throw new Error(`the copy of ${it.name} has ${back.size} of ${want} bytes`);
    return { target: `${it.folder}/${target}`, bytes: it.bytes };
  }
}
