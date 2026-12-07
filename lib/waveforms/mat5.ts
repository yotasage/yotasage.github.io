/**
 * MATLAB level 5 MAT-files (`save -v6`, `-v7`; N1b-6): the variables of a file as a flat list, for the reader in
 * stream/mat5.ts to map to a dataset. Layout as docs/plotter/notes-N1a.md §3.1 gives MathWorks' "MAT-File Format"
 * (the PDF itself was not fetched) and scipy.io.matlab reads it (BSD-3, the harness's reference): a 128-byte header (116 bytes of text, 8 bytes of subsystem offset, u16 version
 * 0x0100, `IM` little-endian or `MI` big-endian), then data elements, each with an 8-byte tag (type, byte count; a
 * "small element" packs a count of 1–4 into the tag's first word and its data into the second) padded to 8 bytes.
 * `miCOMPRESSED` elements hold one zlib stream with one element inside, not padded.
 *
 * A `miMATRIX` holds array flags (class in the low byte; 0x08 complex, 0x02 logical in the next), dimensions (int32),
 * the name, then per class: numeric classes their real part (and imaginary part), stored in any numeric type, which
 * keeps the values (a double array of small integers is often stored as uint8); char its text (UTF-16 code units,
 * UTF-8 or bytes); struct a field-name length, the names and one miMATRIX per field per element (column-major);
 * cell one miMATRIX per element. Sparse arrays, objects, function handles and the MCOS objects (table, string,
 * datetime) are listed as not read, with the reason.
 *
 * Nothing is read twice or held longer than needed: uncompressed numeric data stays in the file (a `DataRef` with
 * `buf` null) and is read in pieces when the channel is filled; a compressed element is inflated once, in pieces, its
 * output bounded by the size its own tag declares and the whole file's by `maxZipBytes` (I3: a decompression bomb
 * stops there). Every size is checked against its parent element before anything is read, dimensions against the
 * bytes their data holds, containers are entered two levels deep at most, and the variables a file may list are
 * capped, so a hostile file stops with a reason before any large allocation.
 */

import { Unzlib } from 'fflate';
import { FORMAT_NAMES, FormatError } from './detect';
import { checkCount, waveformLimits, WaveformLimitError } from './limits';
import type { ByteSource, Ticker } from './stream/source';

/** Element types (MathWorks' miXXX numbers). */
export const MI = { INT8: 1, UINT8: 2, INT16: 3, UINT16: 4, INT32: 5, UINT32: 6, SINGLE: 7, DOUBLE: 9, INT64: 12, UINT64: 13, MATRIX: 14, COMPRESSED: 15, UTF8: 16, UTF16: 17, UTF32: 18 } as const;

/** Bytes per value of the numeric element types. */
export const MI_BYTES: Readonly<Record<number, number>> = { 1: 1, 2: 1, 3: 2, 4: 2, 5: 4, 6: 4, 7: 4, 9: 8, 12: 8, 13: 8 };

const MI_NAMES: Readonly<Record<number, string>> = { 1: 'int8', 2: 'uint8', 3: 'int16', 4: 'uint16', 5: 'int32', 6: 'uint32', 7: 'single', 9: 'double', 12: 'int64', 13: 'uint64' };

/** Array classes (mxXXX_CLASS); 16 is a function handle, 17 an MCOS object (table, string, datetime, classdef). */
export const CLASS_NAMES: readonly string[] = ['', 'cell', 'struct', 'object', 'char', 'sparse', 'double', 'single', 'int8', 'uint8', 'int16', 'uint16', 'int32', 'uint32', 'int64', 'uint64', 'function handle', 'object'];

const HEADER_BYTES = 128;
/** Containers (struct, cell) are entered at depth 0 and 1: `s.f`, `s.sub.f`, `c{2}`, `s.c{1}`. */
const MAX_CONTAINER_DEPTH = 2;
const MAX_DIMS = 32;
const MAX_NAME_BYTES = 1024;
const MAX_FIELD_NAME = 256;
const MAX_FIELDS = 65536;
const MAX_TEXT_BYTES = 65536;
/** Bytes of compressed data pushed into the inflater at once (output per push ≤ about 1032 × this). */
const INFLATE_PIECE = 1 << 14;

/** Where an array's values are: in the file (`buf` null, `at` absolute) or in an inflated element. */
export interface DataRef {
  buf: Uint8Array | null;
  at: number;
  /** Element type the values are stored in (`MI`). */
  type: number;
  count: number;
}

/** One part of a file (MATLAB v5 here; MATLAB v7.3 and HDF5 in ../hdf5.ts with their own `R`). */
export interface Mat5Array<R = DataRef> {
  /** MATLAB's own way of naming the part: `v`, `s.f`, `s(2).f`, `c{3}`. */
  path: string;
  /** The last name in the path (a field name or the variable's name). */
  name: string;
  /** The struct the array is a field of (its path), when it is one. */
  parent?: string;
  cls: number;
  dims: number[];
  numel: number;
  complex: boolean;
  logical: boolean;
  real?: R;
  imag?: R;
  text?: string;
}

export interface Mat5Skipped {
  path: string;
  why: string;
}

export interface Mat5File {
  le: boolean;
  /** The header's descriptive text (`MATLAB 5.0 MAT-file, Platform: …, Created on: …`). */
  header: string;
  arrays: Mat5Array[];
  skipped: Mat5Skipped[];
  /** Bytes inflated from compressed elements. */
  unpacked: number;
  compressed: boolean;
}

const article = (format: string) => (/^(HDF|NI |[AEIOU])/.test(format) ? 'an' : 'a');

/** A file whose elements do not fit together. */
export function matDamaged(file: string, detail: string, format: string = FORMAT_NAMES.mat5): FormatError {
  return new FormatError('damaged', { file, format, detail }, `${file} looks like ${article(format)} ${format} file, but ${detail}.`);
}

/** A well-formed file holding nothing the plotter reads. */
export function matNotRead(file: string, detail: string, format: string = FORMAT_NAMES.mat5): FormatError {
  return new FormatError('not-read', { file, format, detail }, `${file} is ${article(format)} ${format} file, but it holds ${detail}, which the plotter cannot read yet.`);
}

/** Bytes of the file or of an inflated element, read from `base` on. */
interface Region {
  /** The inflated element, or null for the file itself. */
  buf: Uint8Array | null;
  get(at: number, n: number): Promise<Uint8Array>;
}

interface Tag {
  type: number;
  size: number;
  data: number;
  next: number;
}

const latin1 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
};

const utf8 = new TextDecoder('utf-8');

function u32(b: Uint8Array, o: number, le: boolean): number {
  return le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
}

/** Adler-32 over `chunks` (zlib's own checksum; fflate's stream does not check it). */
function adler32(chunks: readonly Uint8Array[]): number {
  let a = 1;
  let b = 0;
  for (const c of chunks) {
    for (let i = 0; i < c.length; ) {
      const end = Math.min(c.length, i + 3800);
      for (; i < end; i++) {
        a += c[i];
        b += a;
      }
      a %= 65521;
      b %= 65521;
    }
  }
  return ((b << 16) | a) >>> 0;
}

class Scanner {
  readonly arrays: Mat5Array[] = [];
  readonly skipped: Mat5Skipped[] = [];
  unpacked = 0;
  compressed = false;
  private readonly maxEntries: number;
  private entries = 0;

  constructor(
    private readonly file: string,
    readonly le: boolean,
    private readonly ticker: Ticker
  ) {
    this.maxEntries = waveformLimits().maxChannels * 16;
  }

  damaged(detail: string): FormatError {
    return matDamaged(this.file, detail);
  }

  /** The tag at `at`, checked to end by `end`. */
  async tag(r: Region, at: number, end: number, what: string): Promise<Tag> {
    if (at + 8 > end) throw this.damaged(`the ${what} at byte ${at} is cut off`);
    const b = await r.get(at, 8);
    if (b.length < 8) throw this.damaged(`the file ends inside the ${what} at byte ${at}`);
    const w0 = u32(b, 0, this.le);
    const small = w0 >>> 16;
    if (small !== 0) {
      if (small > 4) throw this.damaged(`the ${what} at byte ${at} is a small element of ${small} bytes`);
      return { type: w0 & 0xffff, size: small, data: at + 4, next: at + 8 };
    }
    const size = u32(b, 4, this.le);
    const data = at + 8;
    if (data + size > end) throw this.damaged(`the ${what} at byte ${at} claims ${size} bytes, past the end of the ${r.buf ? 'element holding it' : 'file'}`);
    return { type: w0, size, data, next: data + Math.ceil(size / 8) * 8 };
  }

  /** The bytes of a tag's data (small; a name, dimensions, text). */
  async bytes(r: Region, t: Tag, max: number, what: string): Promise<Uint8Array> {
    if (t.size > max) throw this.damaged(`its ${what} is ${t.size} bytes long`);
    const b = await r.get(t.data, t.size);
    if (b.length < t.size) throw this.damaged(`the file ends inside an ${what}`);
    return b;
  }

  /** int32 or uint32 values (dimensions, the field-name length). */
  ints(b: Uint8Array, type: number, what: string): number[] {
    const n = MI_BYTES[type];
    if (!(type >= MI.INT8 && type <= MI.UINT32)) throw this.damaged(`its ${what} are stored as element type ${type}`);
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const out: number[] = [];
    for (let o = 0; o + n <= b.length; o += n) {
      const v = n === 4 ? (type === MI.INT32 ? dv.getInt32(o, this.le) : dv.getUint32(o, this.le)) : n === 2 ? (type === MI.INT16 ? dv.getInt16(o, this.le) : dv.getUint16(o, this.le)) : type === MI.INT8 ? dv.getInt8(o) : dv.getUint8(o);
      out.push(v);
    }
    return out;
  }

  text(b: Uint8Array, type: number): string {
    if (type === MI.UTF8) return utf8.decode(b);
    if (type === MI.UINT16 || type === MI.UTF16 || type === MI.INT16) {
      let s = '';
      for (let o = 0; o + 2 <= b.length; o += 2) s += String.fromCharCode(this.le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
      return s;
    }
    if (type === MI.UTF32 || type === MI.UINT32 || type === MI.INT32) {
      let s = '';
      for (let o = 0; o + 4 <= b.length; o += 4) {
        const c = u32(b, o, this.le);
        s += c <= 0x10ffff ? String.fromCodePoint(c) : '�';
      }
      return s;
    }
    return latin1(b);
  }

  skip(path: string, why: string): void {
    this.count();
    this.skipped.push({ path, why });
  }

  count(): void {
    this.entries++;
    checkCount('channels', this.entries, this.maxEntries);
  }

  /** Every element of a region from `at` to `end` (the file after its header, or an inflated element). */
  async elements(r: Region, at: number, end: number, source: ByteSource | null): Promise<void> {
    let off = at;
    while (off + 8 <= end) {
      await this.ticker.tick();
      const t = await this.tag(r, off, end, 'data element');
      if (t.type === MI.COMPRESSED) {
        if (r.buf || !source) throw this.damaged(`a compressed element at byte ${off} sits inside another`);
        const inner = await this.inflate(source, t.data, t.size, off);
        await this.elements({ buf: inner, get: async (o, n) => inner.subarray(o, Math.min(inner.length, o + n)) }, 0, inner.length, null);
        off = t.data + t.size;
        continue;
      }
      if (t.type === MI.MATRIX) await this.matrix(r, t, undefined, 0, undefined);
      off = t.next;
    }
  }

  /** One compressed element, inflated in pieces with its output bounded (see the file's comment). */
  async inflate(source: ByteSource, at: number, size: number, tagAt: number): Promise<Uint8Array> {
    this.compressed = true;
    const lim = waveformLimits();
    const chunks: Uint8Array[] = [];
    let total = 0;
    let bound = -1;
    const z = new Unzlib((d) => {
      if (d.length === 0) return;
      chunks.push(d);
      total += d.length;
      if (bound < 0 && total >= 8) {
        // The inner element's own tag declares its size: the output may not pass it (plus padding).
        const head = new Uint8Array(8);
        let k = 0;
        for (const c of chunks) for (let i = 0; i < c.length && k < 8; i++) head[k++] = c[i];
        const w0 = u32(head, 0, this.le);
        bound = w0 >>> 16 ? 8 : 8 + u32(head, 4, this.le);
        if (this.unpacked + bound > lim.maxZipBytes) throw new WaveformLimitError('unpacked', { limit: `${lim.maxZipBytes / 2 ** 30} GiB` });
      }
      if (bound >= 0 && total > bound + 7) throw this.damaged(`the compressed element at byte ${tagAt} unpacks to more than the ${bound} bytes its contents declare`);
      if (this.unpacked + total > lim.maxZipBytes) throw new WaveformLimitError('unpacked', { limit: `${lim.maxZipBytes / 2 ** 30} GiB` });
    });
    try {
      for (let o = 0; o < size; o += INFLATE_PIECE) {
        const n = Math.min(INFLATE_PIECE, size - o);
        const piece = await source.read(at + o, n);
        if (piece.length < n) throw this.damaged(`the file ends inside the compressed element at byte ${tagAt}`);
        z.push(piece, o + n >= size);
        await this.ticker.tick();
      }
      if (size === 0) z.push(new Uint8Array(0), true);
    } catch (e) {
      if (e instanceof FormatError || e instanceof WaveformLimitError || (e instanceof Error && e.name === 'LoadCancelledError')) throw e;
      throw this.damaged(`the compressed element at byte ${tagAt} does not unpack (${e instanceof Error ? e.message : 'bad data'})`);
    }
    // The zlib stream's own checksum (scipy checks it too, verify_compressed_data_integrity).
    const tail = size >= 6 ? await source.read(at + size - 4, 4) : new Uint8Array(0);
    if (tail.length !== 4 || adler32(chunks) !== u32(tail, 0, false)) throw this.damaged(`the compressed element at byte ${tagAt} fails its checksum`);
    this.unpacked += total;
    if (chunks.length === 1) return chunks[0];
    const out = new Uint8Array(total);
    let k = 0;
    for (const c of chunks) {
      out.set(c, k);
      k += c.length;
    }
    return out;
  }

  /**
   * A miMATRIX element `t` at container depth `depth`. At the top level (`at` undefined) it is named by its own name;
   * inside a container `at` gives its path and `name` its last part (a field name, or `c{2}` for a cell).
   */
  async matrix(r: Region, t: Tag, at0: { path: string; name: string } | undefined, depth: number, parent: string | undefined): Promise<void> {
    if (t.size === 0) return; // an empty element (MATLAB writes these for empty cells)
    const end = t.data + t.size;
    const ft = await this.tag(r, t.data, end, 'array flags');
    const fb = await this.bytes(r, ft, 16, 'array flags');
    if (fb.length < 4) throw this.damaged('an array has no array flags');
    const flags = u32(fb, 0, this.le);
    const cls = flags & 0xff;
    const complex = (flags & 0x800) !== 0;
    const logical = (flags & 0x200) !== 0;
    const dt = await this.tag(r, ft.next, end, 'dimensions');
    const dims = this.ints(await this.bytes(r, dt, MAX_DIMS * 4, 'dimensions'), dt.type, 'dimensions');
    if (dims.length < 2 && cls !== 0) throw this.damaged(`an array has ${dims.length} dimension${dims.length === 1 ? '' : 's'}`);
    let numel = 1;
    for (const d of dims) {
      if (!(d >= 0)) throw this.damaged(`an array has the dimension ${d}`);
      numel *= d;
    }
    if (!Number.isSafeInteger(numel)) throw this.damaged(`an array claims ${dims.join('×')} values`);
    const nt = await this.tag(r, dt.next, end, 'array name');
    const own = this.text(await this.bytes(r, nt, MAX_NAME_BYTES, 'array name'), nt.type).replace(/\0+$/, '');
    // A top-level array without a name is MATLAB's subsystem data (function workspaces, MCOS objects): not a variable.
    if (!at0 && !own) return;
    const path = at0 ? at0.path : own;
    const name = at0 ? at0.name : path;
    let at = nt.next;
    const label = CLASS_NAMES[cls];

    if (cls === 1 || cls === 2) {
      if (depth >= MAX_CONTAINER_DEPTH) return this.skip(path, `a ${label} inside ${depth} levels of structs or cells (two are read)`);
      if (cls === 2) {
        const lt = await this.tag(r, at, end, 'field-name length');
        const len = this.ints(await this.bytes(r, lt, 8, 'field-name length'), lt.type, 'field-name length')[0] ?? 0;
        if (!(len >= 0 && len <= MAX_FIELD_NAME)) throw this.damaged(`a struct's field names are ${len} bytes long`);
        const namesTag = await this.tag(r, lt.next, end, 'field names');
        const nb = await this.bytes(r, namesTag, Math.max(len, 1) * MAX_FIELDS, 'field names');
        const nf = len > 0 ? Math.floor(nb.length / len) : 0;
        const fields: string[] = [];
        // A repeated field name gets scipy's prefix (`_1_name`, `_2_name`), so every part keeps a name of its own.
        const seen = new Map<string, number>();
        for (let i = 0; i < nf; i++) {
          const f = latin1(nb.subarray(i * len, (i + 1) * len)).replace(/\0.*$/s, '');
          const k = seen.get(f) ?? 0;
          seen.set(f, k + 1);
          fields.push(k ? `_${k}_${f}` : f);
        }
        at = namesTag.next;
        if (nf * numel === 0) return;
        if (nf * numel > this.maxEntries) checkCount('channels', this.entries + nf * numel, this.maxEntries);
        for (let k = 0; k < numel; k++) {
          const base = numel === 1 ? path : `${path}(${k + 1})`;
          for (const f of fields) {
            const ft2 = await this.tag(r, at, end, 'struct field');
            if (ft2.type !== MI.MATRIX) throw this.damaged(`a field of ${path} is element type ${ft2.type}, not an array`);
            await this.matrix(r, ft2, { path: `${base}.${f}`, name: f }, depth + 1, base);
            at = ft2.next;
          }
        }
        return;
      }
      for (let k = 0; k < numel; k++) {
        const ct = await this.tag(r, at, end, 'cell');
        if (ct.type !== MI.MATRIX) throw this.damaged(`a cell of ${path} is element type ${ct.type}, not an array`);
        await this.matrix(r, ct, { path: `${path}{${k + 1}}`, name: `${name}{${k + 1}}` }, depth + 1, parent);
        at = ct.next;
      }
      return;
    }
    if (cls === 3) return this.skip(path, 'a MATLAB object');
    if (cls === 5) return this.skip(path, 'a sparse matrix');
    if (cls === 16) return this.skip(path, 'a function handle');
    if (cls === 17) return this.skip(path, 'a MATLAB object (a table, string, datetime or class)');
    if (cls === 4) {
      if (numel === 0) return this.push({ path, name, parent, cls, dims, numel, complex: false, logical: false, text: '' });
      const ct = await this.tag(r, at, end, 'text');
      if (ct.size > MAX_TEXT_BYTES) return this.skip(path, `a text of ${ct.size} bytes`);
      const raw = this.text(await this.bytes(r, ct, MAX_TEXT_BYTES, 'text'), ct.type);
      // Rows of a char matrix are stored column by column.
      const rows = dims[0];
      let s = raw;
      if (rows > 1 && dims.length === 2 && raw.length === numel) {
        const lines: string[] = [];
        for (let i = 0; i < rows; i++) {
          let l = '';
          for (let j = 0; j < dims[1]; j++) l += raw[i + j * rows];
          lines.push(l.trimEnd());
        }
        s = lines.join('; ');
      }
      return this.push({ path, name, parent, cls, dims, numel, complex: false, logical: false, text: s });
    }
    if (cls < 6 || cls > 15) return this.skip(path, `an array of class ${cls}`);
    const [real, next] = await this.data(r, at, end, numel, path, 'real part');
    const imag = complex ? (await this.data(r, next, end, numel, path, 'imaginary part'))[0] : undefined;
    this.push({ path, name, parent, cls, dims, numel, complex, logical, real, imag });
  }

  async data(r: Region, at: number, end: number, numel: number, path: string, what: string): Promise<[DataRef, number]> {
    const t = await this.tag(r, at, end, what);
    const n = MI_BYTES[t.type];
    if (n === undefined) throw this.damaged(`the ${what} of ${path} is stored as element type ${t.type}`);
    if (t.size !== numel * n) throw this.damaged(`the ${what} of ${path} holds ${t.size} bytes of ${MI_NAMES[t.type]} for ${numel} values`);
    return [{ buf: r.buf, at: t.data, type: t.type, count: numel }, t.next];
  }

  push(a: Mat5Array): void {
    this.count();
    this.arrays.push(a);
  }
}

/** The 128-byte header: byte order and text, or a damaged/not-read error. */
export function mat5Header(h: Uint8Array, file: string): { le: boolean; header: string } {
  if (h.length < HEADER_BYTES) throw matDamaged(file, 'it is shorter than its 128-byte header');
  const ind = String.fromCharCode(h[126], h[127]);
  const le = ind === 'IM';
  if (!le && ind !== 'MI') throw matDamaged(file, `its endian mark is "${ind}"`);
  const version = le ? h[124] | (h[125] << 8) : (h[124] << 8) | h[125];
  if (version !== 0x0100) throw matDamaged(file, `its header names version 0x${version.toString(16)}`);
  return { le, header: latin1(h.subarray(0, 116)).replace(/[\0 ]+$/, '').trim() };
}

/** Lists the variables of a MAT-file (see the file's comment); numeric values stay where they are. */
export async function scanMat5(source: ByteSource, file: string, ticker: Ticker): Promise<Mat5File> {
  const { le, header } = mat5Header(await source.read(0, HEADER_BYTES), file);
  const s = new Scanner(file, le, ticker);
  await s.elements({ buf: null, get: (o, n) => source.read(o, n) }, HEADER_BYTES, source.size, source);
  return { le, header, arrays: s.arrays, skipped: s.skipped, unpacked: s.unpacked, compressed: s.compressed };
}

/** Values `[from, from + count)` of `ref` as float64 into `out[0…count)` (`bytes` holds exactly those values). */
export function decodeMat(b: Uint8Array, type: number, le: boolean, count: number, out: Float64Array): void {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  switch (type) {
    case MI.INT8:
      for (let i = 0; i < count; i++) out[i] = (b[i] << 24) >> 24;
      return;
    case MI.UINT8:
      for (let i = 0; i < count; i++) out[i] = b[i];
      return;
    case MI.INT16:
      for (let i = 0; i < count; i++) out[i] = dv.getInt16(i * 2, le);
      return;
    case MI.UINT16:
      for (let i = 0; i < count; i++) out[i] = dv.getUint16(i * 2, le);
      return;
    case MI.INT32:
      for (let i = 0; i < count; i++) out[i] = dv.getInt32(i * 4, le);
      return;
    case MI.UINT32:
      for (let i = 0; i < count; i++) out[i] = dv.getUint32(i * 4, le);
      return;
    case MI.SINGLE:
      for (let i = 0; i < count; i++) out[i] = dv.getFloat32(i * 4, le);
      return;
    case MI.INT64:
      // hi·2³² + lo: both exact, the sum rounded once (exact up to 2⁵³).
      for (let i = 0; i < count; i++) out[i] = dv.getInt32(i * 8 + (le ? 4 : 0), le) * 4294967296 + dv.getUint32(i * 8 + (le ? 0 : 4), le);
      return;
    case MI.UINT64:
      for (let i = 0; i < count; i++) out[i] = dv.getUint32(i * 8 + (le ? 4 : 0), le) * 4294967296 + dv.getUint32(i * 8 + (le ? 0 : 4), le);
      return;
    default:
      for (let i = 0; i < count; i++) out[i] = dv.getFloat64(i * 8, le);
  }
}

/**
 * Values `[from, from + count)` of `ref`, decoded in pieces of about 64 KiB and handed to `take(values, first, n)`
 * (`first` counts from the array's start); pieces in the file are read as they are needed.
 */
export async function eachValues(source: ByteSource, ref: DataRef, le: boolean, from: number, count: number, ticker: Ticker, take: (v: Float64Array, first: number, n: number) => void): Promise<void> {
  const size = MI_BYTES[ref.type];
  const per = Math.max(1, Math.floor((1 << 16) / size));
  const scratch = new Float64Array(Math.min(per, Math.max(1, count)));
  for (let i = 0; i < count; i += per) {
    const n = Math.min(per, count - i);
    const at = ref.at + (from + i) * size;
    const b = ref.buf ? ref.buf.subarray(at, at + n * size) : await source.read(at, n * size);
    if (b.length < n * size) throw new Error('The file ended while it was read.');
    decodeMat(b, ref.type, le, n, scratch);
    take(scratch, from + i, n);
    await ticker.tick();
  }
}
