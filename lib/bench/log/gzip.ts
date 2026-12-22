// BL552: gzip for the bench's finished files, with the browser's own CompressionStream and DecompressionStream (also
// in Node 22; no library). A file is compressed in slices of `SLICE_BYTES` with a pause (a new task) between them, so
// the worker's timers (the instruments' polls) run while a large file is compressed.
//
// A file `<name>` in a folder becomes `<name>.gz` beside it (the journal's `j000001.gz`, a debug part's
// `<session>_part-3.txt.gz`). Crash-safe without a rename (the File System API in a worker has none that all
// browsers give): the `.gz` is written through a writable, which replaces the file only at its close; it is then
// read back whole and must give the same byte count and FNV-1a hash as the plain file (DecompressionStream checks
// gzip's own CRC-32 and length as well); only then is the plain file deleted. So the deletion of the plain file is the
// commit: while both are there, the plain one is the file and the `.gz` may be half made or not yet checked
// (`settlePair` deletes it).

import { errName, removeIfThere, type DirLike } from '../../serial/logger/files';

export const GZ = '.gz';
export const GZ_MIME = 'application/gzip';
/** Bytes compressed between two pauses. */
export const SLICE_BYTES = 256 * 1024;

export interface SliceOptions {
  /** Bytes per slice (default `SLICE_BYTES`). */
  slice?: number;
  /** What runs between two slices (default: a new task through `setTimeout(0)`). */
  pause?: () => Promise<void>;
}

/** The stages of `compressFile`, for tests that stop it there as a crash would. */
export type PackStage = 'written' | 'verified';

export interface PackOptions extends SliceOptions {
  now?: () => number;
  /** Called after the stage, outside any clean-up: a throw leaves the files as a crash there would. */
  at?: (stage: PackStage) => void;
}

/** A file compressed: its bytes before and after, and the time it took (ms). */
export interface Packed {
  plain: number;
  stored: number;
  ms: number;
}

const nextTask = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const FNV0 = 0x811c9dc5;

/** FNV-1a (32 bits) of `b`, continued from `h`. */
export function fnv(h: number, b: Uint8Array): number {
  let x = h | 0;
  for (let i = 0; i < b.length; i++) x = Math.imul(x ^ b[i], 0x01000193);
  return x >>> 0;
}

interface Sum {
  bytes: number;
  hash: number;
}

/** Compresses `plain` slice by slice; each gzip chunk goes to `out` as it comes. */
export async function gzipInto(plain: Blob, out: (chunk: Uint8Array) => Promise<void> | void, o: SliceOptions = {}): Promise<Sum> {
  const cs = new CompressionStream('gzip');
  const w = cs.writable.getWriter();
  const r = cs.readable.getReader();
  const reading = (async () => {
    for (;;) {
      const { done, value } = await r.read();
      if (done) return;
      await out(value);
    }
  })();
  // An `out` that fails ends the writes (they would wait for a reader that is gone).
  const failed = reading.then(() => new Promise<never>(() => {}));
  const step = o.slice ?? SLICE_BYTES;
  const pause = o.pause ?? nextTask;
  let hash = FNV0;
  try {
    for (let at = 0; at < plain.size; at += step) {
      const b = new Uint8Array(await plain.slice(at, at + step).arrayBuffer());
      hash = fnv(hash, b);
      await Promise.race([w.write(b), failed]);
      await pause();
    }
    await Promise.race([w.close(), failed]);
    await reading;
  } catch (e) {
    await w.abort(e).catch(() => {});
    await r.cancel(e).catch(() => {});
    throw e;
  }
  return { bytes: plain.size, hash };
}

/** Decompresses `gz`; each plain chunk goes to `each`. Throws on a cut or damaged file. */
export async function gunzipEach(gz: Blob, each: (chunk: Uint8Array) => void, o: SliceOptions = {}): Promise<Sum> {
  const r = gz.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const step = o.slice ?? SLICE_BYTES;
  const pause = o.pause ?? nextTask;
  let bytes = 0;
  let hash = FNV0;
  let since = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    bytes += value.length;
    hash = fnv(hash, value);
    each(value);
    since += value.length;
    if (since >= step) {
      since = 0;
      await pause();
    }
  }
  return { bytes, hash };
}

/**
 * BL558: a stream (the file through a DecompressionStream or CompressionStream) as a Blob of `type`, without holding
 * it in the JS heap: `Response.blob()` hands the chunks to the browser's own blob storage as they come, and Chrome
 * writes a blob built from a stream to disk when it is large. Measured in Edge (notes-BL552.md, "Streamed downloads"): a debug log of 200 MB
 * unpacked this way peaked at 24–56 MB of JS heap (garbage chunks before a collection) and left the browser process
 * 15 MB larger; gathered as chunks into one Blob, it took 190 MB of JS heap and 200 MB in the browser process.
 */
async function streamBlob(stream: ReadableStream<Uint8Array>, type: string): Promise<Blob> {
  const b = await new Response(stream as ReadableStream<Uint8Array<ArrayBuffer>>).blob();
  return b.type === type ? b : b.slice(0, b.size, type);
}

/** The plain bytes of a gzip file as a Blob of `type`, streamed (BL558; throws on a cut or damaged file). */
export function gunzipBlob(gz: Blob, type = ''): Promise<Blob> {
  return streamBlob(gz.stream().pipeThrough(new DecompressionStream('gzip')), type);
}

/** A gzip of `plain` as a Blob, streamed (BL558): "Download compressed" of a file kept plain. */
export function gzipBlob(plain: Blob): Promise<Blob> {
  return streamBlob(plain.stream().pipeThrough(new CompressionStream('gzip')), GZ_MIME);
}

/** The plain size gzip's trailer gives (ISIZE: the size modulo 2³², exact below 4 GiB). */
export async function gzipPlainSize(gz: Blob): Promise<number> {
  if (gz.size < 18) return 0;
  const t = new Uint8Array(await gz.slice(gz.size - 4).arrayBuffer());
  return (t[0] | (t[1] << 8) | (t[2] << 16) | (t[3] << 24)) >>> 0;
}

async function fileOf(dir: DirLike, name: string): Promise<Blob | null> {
  try {
    return await (await dir.getFileHandle(name)).getFile();
  } catch (e) {
    if (errName(e) === 'NotFoundError') return null;
    throw e;
  }
}

/**
 * Compresses `<name>` in `dir` into `<name>.gz`, checks it and deletes `<name>`. On an error the `.gz` is deleted and
 * the plain file stays.
 */
export function compressFile(dir: DirLike, name: string, o: PackOptions = {}): Promise<Packed> {
  return compressAs(dir, name, name + GZ, o);
}

/** BL558: as `compressFile`, into `gzName` (the folder copy, where `<name>.gz` may be taken by another file). */
export async function compressAs(dir: DirLike, name: string, gzName: string, o: PackOptions = {}): Promise<Packed> {
  const now = o.now ?? (() => Date.now());
  const t0 = now();
  const plain = await fileOf(dir, name);
  if (plain === null) throw new Error(`${name} is not there`);
  const stored = await writeChecked(dir, gzName, plain, name, o);
  o.at?.('verified');
  await dir.removeEntry(name);
  return { plain: plain.size, stored, ms: now() - t0 };
}

/** Writes `plain` compressed into `gzName` through a writable and reads it back whole (byte count and hash); on any
 * failure the file `gzName` is deleted and the error thrown. Returns its size. */
async function writeChecked(dir: DirLike, gzName: string, plain: Blob, name: string, o: PackOptions): Promise<number> {
  let sum: Sum;
  const w = await (await dir.getFileHandle(gzName, { create: true })).createWritable();
  try {
    sum = await gzipInto(plain, (c) => w.write(c), o);
    await w.close();
  } catch (e) {
    await w.abort().catch(() => {});
    await removeIfThere(dir, gzName);
    throw e;
  }
  o.at?.('written');
  const gz = (await fileOf(dir, gzName)) as Blob;
  let back: Sum | null = null;
  try {
    back = await gunzipEach(gz, () => {}, o);
  } catch {
    // a damaged copy: as one that reads back different
  }
  if (back === null || back.bytes !== sum.bytes || back.hash !== sum.hash) {
    await removeIfThere(dir, gzName);
    throw new Error(`${name}: the compressed copy did not read back the same (${back?.bytes ?? 0} of ${sum.bytes} bytes)`);
  }
  return gz.size;
}

/** Which of `<name>` and `<name>.gz` holds the file after a crash: both there, the plain one (the `.gz` is deleted:
 * it may be half made or not checked yet); neither: `none`. */
export async function settlePair(dir: DirLike, name: string): Promise<'plain' | 'gz' | 'none'> {
  const plain = await fileOf(dir, name);
  const gz = await fileOf(dir, name + GZ);
  if (plain !== null) {
    if (gz !== null) await removeIfThere(dir, name + GZ);
    return 'plain';
  }
  return gz !== null ? 'gz' : 'none';
}

/** The plain bytes of `<name>` (the file itself) or of `<name>.gz` (decompressed, streamed), typed `type`. Every
 * reader of a file that may be compressed goes through this. */
export async function openPlain(dir: DirLike, name: string, type = ''): Promise<Blob> {
  const plain = await fileOf(dir, name);
  if (plain !== null) return type === '' ? plain : plain.slice(0, plain.size, type);
  const gz = await fileOf(dir, name + GZ);
  if (gz === null) throw new DOMException(`${name} is not there`, 'NotFoundError');
  return gunzipBlob(gz, type);
}

/** `<name>` as gzip: `<name>.gz` itself, or the plain file compressed now (streamed). */
export async function openGz(dir: DirLike, name: string): Promise<Blob> {
  const gz = (await fileOf(dir, name)) === null ? await fileOf(dir, name + GZ) : null;
  if (gz !== null) return gz.slice(0, gz.size, GZ_MIME);
  const plain = await fileOf(dir, name);
  if (plain === null) throw new DOMException(`${name} is not there`, 'NotFoundError');
  return gzipBlob(plain);
}

// --- L3: compressed while written (members) -------------------------------------------------------------------------
//
// "Compress while logging" keeps a file being written as numbered gzip members, one per batch (`<id>.<k>.gz`, k from
// 1, each compressed once), and its plain rest. Their concatenation is one valid gzip file (RFC 1952 allows members
// one after the other; gzip, 7-Zip and Python read all of them), which is what ".gz" downloads. But the browser's own
// DecompressionStream stops at the end of the first member (Edge 159 throws "Junk found after end of compressed data",
// Node 26.12 as well; Node 22 reads them all: measured, notes-L3.md), so every reader here unpacks member by member (`joinPlain`).

/** The gzip member `k` (from 1) of the journal file `id`. */
export const memberName = (id: string, k: number): string => `${id}.${k}${GZ}`;

/** The member names of `id` in order. */
export const memberNames = (id: string, n: number): string[] => Array.from({ length: n }, (_, k) => memberName(id, k + 1));

/** Compresses `plain` (one batch) into the member `k` of `id`, checked as `compressFile` checks (on an error the member
 * is deleted). The plain bytes are the caller's to drop (the journal's `cut`) once this resolves. */
export async function packMember(dir: DirLike, id: string, k: number, plain: Blob, o: PackOptions = {}): Promise<Packed> {
  const now = o.now ?? (() => Date.now());
  const t0 = now();
  const stored = await writeChecked(dir, memberName(id, k), plain, `${id} (batch ${k})`, o);
  o.at?.('verified');
  return { plain: plain.size, stored, ms: now() - t0 };
}

/** The bytes the members of `id` take (0 for a member that is not there). */
export async function membersSize(dir: DirLike, id: string, n: number): Promise<number> {
  let total = 0;
  for (const name of memberNames(id, n)) total += (await fileOf(dir, name))?.size ?? 0;
  return total;
}

/** One stream of several, read one after the other (each opened when the one before has ended). */
function chain(parts: (() => Promise<ReadableStream<Uint8Array>>)[]): ReadableStream<Uint8Array> {
  let i = 0;
  let r: ReadableStreamDefaultReader<Uint8Array> | null = null;
  return new ReadableStream<Uint8Array>({
    async pull(c) {
      for (;;) {
        if (r === null) {
          if (i >= parts.length) {
            c.close();
            return;
          }
          r = (await parts[i++]()).getReader();
        }
        const { done, value } = await r.read();
        if (done) {
          r = null;
          continue;
        }
        c.enqueue(value);
        return;
      }
    },
    async cancel(e) {
      await r?.cancel(e);
    },
  });
}

async function needFile(dir: DirLike, name: string): Promise<Blob> {
  const f = await fileOf(dir, name);
  if (f === null) throw new DOMException(`${name} is not there`, 'NotFoundError');
  return f;
}

/** The plain bytes of a file kept as members of `id` and a plain rest `tail` (null: none), as one Blob of `type`,
 * streamed (BL558): each member through its own DecompressionStream. */
export async function joinPlain(dir: DirLike, id: string, n: number, tail: Blob | null, type = ''): Promise<Blob> {
  const files = await Promise.all(memberNames(id, n).map((name) => needFile(dir, name)));
  const parts = files.map((f) => () => Promise.resolve(f.stream().pipeThrough(new DecompressionStream('gzip'))));
  if (tail !== null && tail.size > 0) parts.push(() => Promise.resolve(tail.stream()));
  return streamBlob(chain(parts), type);
}

/** The same file as one gzip: its members as they are (by reference, not copied), then the rest compressed now. */
export async function joinGz(dir: DirLike, id: string, n: number, tail: Blob | null): Promise<Blob> {
  const parts: Blob[] = await Promise.all(memberNames(id, n).map((name) => needFile(dir, name)));
  if (tail !== null && tail.size > 0) parts.push(await gzipBlob(tail));
  return new Blob(parts, { type: GZ_MIME });
}
