/**
 * HDF5 (`.h5`, `.hdf5`) and MATLAB v7.3 (`.mat` saved with `-v7.3`, HDF5 behind a 512-byte text block) as a dataset
 * (N1c-1). The file is read by the HDF5 library itself (h5wasm, ../h5runtime.ts, loaded only now); this file walks
 * its groups and datasets into the parts MATLAB v5's reader lists (../mat5.ts `Mat5Array`) and hands them to the same
 * mapper (./mat5.ts `mapMatParts`), so the three read alike (docs/plotter/notes-N1c.md):
 *
 * - HDF5: integer, float, h5py's boolean enum (digital) and complex compound (`r`/`i`, `real`/`imag`, `re`/`im`)
 *   datasets are parts named by their path without the leading `/` (`run1/v`); a 2-D dataset of shape (n, k) gives
 *   NumPy-named series along its longer side (`M[:, 0]` …), the shape reversed being MATLAB's view of the same bytes.
 *   String datasets are texts. Attributes: `unit`/`units` the unit of their dataset (of every dataset of a group when
 *   set on the group), numeric scalars (`dt`, `fs`, `t0`, NI's `wf_increment` …: ./mat5.ts) the time axis, and every
 *   short scalar or text a field of the info dialog (`path@name`). A dimension scale attached to the sample axis
 *   (h5py's `dims[0].attach_scale`, netCDF-4) is X before any `t`/`time` name.
 * - MATLAB v7.3: variables carry `MATLAB_class`; HDF5 keeps MATLAB's column-major arrays with the shape reversed, so
 *   the bytes are MATLAB's order and the reversed shape is MATLAB's dims. Numeric classes, logical, char (UTF-16),
 *   complex (a `real`/`imag` compound), structs (groups; a struct array's fields are datasets of references, one per
 *   element) and cells (datasets of references into `#refs#`) are read as v5 reads them, two levels deep; sparse
 *   matrices, objects (`MATLAB_object_decode`: string, table, datetime, classes) and function handles are listed as
 *   not read.
 *
 * Values are read straight from the library's memory in hyperslabs of about 1 MiB (raw little-endian bytes, decoded
 * by ../mat5.ts `decodeMat`), so nothing larger is allocated in WebAssembly. Before a dataset is listed its chunk size
 * and its declared size (against the file's size: a dataset of fill values or a compressed bomb) are checked, and
 * groups, references and objects are capped, so a hostile file stops with a reason before any large allocation.
 */

import { FORMAT_NAMES, FormatError } from '../detect';
import { type H5Api, type H5Dataset, type H5File, type H5Group, type H5Meta, type H5Object, h5Runtime } from '../h5runtime';
import { checkCount, type StoragePrecision, waveformLimits, WaveformLimitError } from '../limits';
import { decodeMat, MI, MI_BYTES, type Mat5Array, type Mat5Skipped, matDamaged, matNotRead } from '../mat5';
import { sourceField, type SourceField } from '../sourceInfo';
import type { ParseOptions } from '../types';
import type { StreamedRead } from './csv';
import { mapMatParts, type MatValues, type Series } from './mat5';
import { type ByteSource, LoadCancelledError, type StreamControl, Ticker } from './source';

/** Where a part's values are: a dataset, the shape HDF5 gives it, the stored type and (compound) member. */
export interface H5Ref {
  ds: H5Dataset;
  shape: number[];
  /** Element type of the values (`MI`). */
  mi: number;
  /** Bytes of one element of the dataset, and the value's offset in it (a compound's member). */
  elem: number;
  off: number;
}

const T_INT = 0;
const T_FLOAT = 1;
const T_STRING = 3;
const T_COMPOUND = 6;
const T_REFERENCE = 7;
const T_ENUM = 8;
const TYPE_WORDS: Readonly<Record<number, string>> = { 2: 'a time type', 4: 'a bit field', 5: 'opaque data', 7: 'object references', 9: 'variable-length data', 10: 'an array type' };

/** Bytes of raw values read per call. */
const PIECE_BYTES = 1 << 20;
const MAX_CHUNK_BYTES = 64 << 20;
const MAX_OBJECTS = 10_000;
const MAX_GROUP_DEPTH = 8;
const MAX_CONTAINER_DEPTH = 2;
const MAX_ATTRS = 64;
const MAX_TEXT_UNITS = 32_768;
const MAX_ELEM_BYTES = 1 << 16;
/** Filters built into h5wasm's HDF5 (szip and the registered plugins such as LZF, Blosc, Zstandard are not). */
const FILTERS = new Set([1, 2, 3, 5, 6]);

/** MATLAB's class names and their v5 class numbers (../mat5.ts `CLASS_NAMES`). */
const MATLAB_CLASSES: Readonly<Record<string, number>> = { double: 6, single: 7, int8: 8, uint8: 9, int16: 10, uint16: 11, int32: 12, uint32: 13, int64: 14, uint64: 15 };
const OBJECT_CLASSES = /^(string|table|timetable|datetime|duration|calendarDuration|categorical|containers\.Map|function_handle_workspace)$/;

/** The element type of an integer or float of `size` bytes. */
function miOf(meta: { type: number; size: number; signed: boolean }): number | null {
  if (meta.type === T_FLOAT) return meta.size === 8 ? MI.DOUBLE : meta.size === 4 ? MI.SINGLE : null;
  if (meta.type !== T_INT && meta.type !== T_ENUM) return null;
  switch (meta.size) {
    case 1: return meta.signed ? MI.INT8 : MI.UINT8;
    case 2: return meta.signed ? MI.INT16 : MI.UINT16;
    case 4: return meta.signed ? MI.INT32 : MI.UINT32;
    case 8: return meta.signed ? MI.INT64 : MI.UINT64;
    default: return null;
  }
}

/** The v5 class number of a stored type (for the info dialog's data format). */
const CLASS_OF_MI: Readonly<Record<number, number>> = { [MI.DOUBLE]: 6, [MI.SINGLE]: 7, [MI.INT8]: 8, [MI.UINT8]: 9, [MI.INT16]: 10, [MI.UINT16]: 11, [MI.INT32]: 12, [MI.UINT32]: 13, [MI.INT64]: 14, [MI.UINT64]: 15 };

const COMPLEX_PAIRS: readonly [string, string][] = [['real', 'imag'], ['r', 'i'], ['re', 'im']];

const strip = (p: string) => p.replace(/^\/+/, '');
const fmt = (v: number) => (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(15))));
const product = (shape: readonly number[]) => shape.reduce((a, b) => a * b, 1);

/** Reads raw values of `ds` (a hyperslab, or all of it with `count` null) as little-endian bytes. */
function readRaw(api: H5Api, ds: H5Dataset, count: bigint[] | null, offset: bigint[] | null, nbytes: number, damaged: (d: string) => FormatError): Uint8Array {
  const M = api.Module;
  const ptr = M._malloc(Math.max(1, nbytes));
  if (!ptr) throw new RangeError(`could not allocate ${nbytes} bytes`);
  try {
    let st: number;
    try {
      st = M.get_dataset_data(ds.file_id, ds.path, count, offset, count ? count.map(() => 1n) : null, BigInt(ptr));
    } catch (e) {
      throw damaged(`its dataset ${strip(ds.path)} could not be read (${e instanceof Error ? e.message : String(e)})`);
    }
    if (st < 0) throw damaged(`its dataset ${strip(ds.path)} could not be read`);
    return M.HEAPU8.slice(ptr, ptr + nbytes);
  } finally {
    M._free(ptr);
  }
}

/** Values of `n` elements in `raw` as float64 (a compound's member gathered first). */
function decode(raw: Uint8Array, ref: H5Ref, n: number, out: Float64Array): void {
  const size = MI_BYTES[ref.mi];
  if (ref.elem === size) {
    decodeMat(raw, ref.mi, true, n, out);
    return;
  }
  const g = new Uint8Array(n * size);
  for (let i = 0, at = ref.off; i < n; i++, at += ref.elem) g.set(raw.subarray(at, at + size), i * size);
  decodeMat(g, ref.mi, true, n, out);
}

function h5Values(api: H5Api, ticker: Ticker, damaged: (d: string) => FormatError): MatValues<H5Ref> {
  /** `len` values along one axis from `start`, the other axis (if any) fixed. */
  const run = async (ref: H5Ref, axis: number, start: number, len: number, fixed: [number, number] | null, take: (v: Float64Array, first: number, n: number) => void) => {
    const per = Math.max(1, Math.floor(PIECE_BYTES / ref.elem));
    const scratch = new Float64Array(Math.min(per, Math.max(1, len)));
    for (let i = 0; i < len; i += per) {
      const n = Math.min(per, len - i);
      let raw: Uint8Array;
      if (ref.shape.length === 0) raw = readRaw(api, ref.ds, null, null, ref.elem, damaged);
      else {
        const offset = ref.shape.map(() => 0n);
        const count = ref.shape.map(() => 1n);
        if (axis >= 0) {
          offset[axis] = BigInt(start + i);
          count[axis] = BigInt(n);
        }
        if (fixed) offset[fixed[0]] = BigInt(fixed[1]);
        raw = readRaw(api, ref.ds, count, offset, n * ref.elem, damaged);
      }
      decode(raw, ref, n, scratch);
      take(scratch, i, n);
      await ticker.tick();
    }
  };
  return {
    async scalar(ref) {
      let v = NaN;
      await run(ref, -1, 0, 1, null, (s) => (v = s[0]));
      return v;
    },
    async series(s: Series<H5Ref>, ref, out) {
      const big = ref.shape.map((d, i) => [d, i]).filter(([d]) => d > 1).map(([, i]) => i);
      const take = (v: Float64Array, first: number, n: number) => out.set(n === v.length ? v : v.subarray(0, n), first);
      if (big.length <= 1) return run(ref, big.length ? big[0] : -1, s.from, s.len, null, take);
      const [p, q] = big;
      const inner = ref.shape[q];
      // MATLAB's column k of the reversed dims is the C-order row k (axis p fixed); its row k the column k (axis q fixed).
      if (s.rows === undefined) return run(ref, q, s.from % inner, s.len, [p, Math.floor(s.from / inner)], take);
      return run(ref, p, 0, s.len, [q, s.row as number], take);
    },
  };
}

interface At {
  path: string;
  name: string;
  parent?: string;
}

/** Walks an opened file into parts (`mat`: MATLAB v7.3's conventions). */
class Walker {
  readonly arrays: Mat5Array<H5Ref>[] = [];
  readonly skipped: Mat5Skipped[] = [];
  readonly fields: SourceField[] = [];
  readonly units = new Map<string, string>();
  readonly scalars: [string, number][] = [];
  readonly xFirst: string[] = [];
  private objects = 0;
  private readonly maxBytes: number;
  private readonly maxEntries: number;

  constructor(
    private readonly api: H5Api,
    private readonly file: H5File,
    private readonly fileSize: number,
    private readonly damaged: (d: string) => FormatError,
    private readonly ticker: Ticker
  ) {
    const lim = waveformLimits();
    // A dataset may not claim more bytes than the file could plausibly unpack to (I3's ratio), nor past the unpack cap.
    this.maxBytes = Math.min(lim.maxZipBytes, Math.max(1 << 20, fileSize * lim.maxZipRatio));
    this.maxEntries = lim.maxChannels * 4;
  }

  skip(path: string, why: string): void {
    if (this.skipped.length < 256) this.skipped.push({ path, why });
  }

  private count(path: string): boolean {
    if (++this.objects <= MAX_OBJECTS) return true;
    if (this.objects === MAX_OBJECTS + 1) this.skip(path, `more than ${MAX_OBJECTS} objects (the rest)`);
    return false;
  }

  private isGroup(o: unknown): o is H5Group {
    return o instanceof this.api.Group;
  }

  private isDataset(o: unknown): o is H5Dataset {
    return o instanceof this.api.Dataset;
  }

  private attrNames(o: H5Object): string[] {
    try {
      return Object.keys(o.attrs);
    } catch {
      return [];
    }
  }

  /** A text attribute's value (MATLAB_class and the like), or '' when there is none. */
  private attrText(o: H5Object, name: string): string {
    if (!this.attrNames(o).includes(name)) return '';
    const a = o.attrs[name];
    if (a.metadata.type !== T_STRING || a.metadata.total_size > 16) return '';
    const v = a.value;
    return typeof v === 'string' ? v : Array.isArray(v) ? v.join('') : '';
  }

  /** Plain HDF5's attributes: units, time-axis scalars and fields. */
  private attributes(o: H5Object, path: string, isGroup: boolean): void {
    const names = this.attrNames(o);
    for (const name of names.slice(0, MAX_ATTRS)) {
      if (/^(DIMENSION_LIST|REFERENCE_LIST|CLASS|NAME|_Netcdf4\w*|_nc3_strict)$/.test(name)) continue;
      let meta: H5Meta;
      try {
        meta = o.attrs[name].metadata;
      } catch {
        continue;
      }
      const key = `${path}@${name}`;
      if (meta.type === T_STRING && meta.total_size <= 64 && (meta.vlen || meta.size <= 4096)) {
        const v = o.attrs[name].value;
        const text = (Array.isArray(v) ? v.join('; ') : String(v ?? '')).slice(0, 1024);
        this.fields.push(sourceField(key, text));
        const u = text.trim();
        if (/^units?$/i.test(name) && u && u.length <= 32) this.units.set(isGroup ? `${path}.*` : path, u);
        continue;
      }
      if ((meta.type === T_INT || meta.type === T_FLOAT) && meta.total_size >= 1 && meta.total_size <= 16 && meta.size <= 8) {
        const v = o.attrs[name].value;
        const list = ArrayBuffer.isView(v) ? Array.from(v as unknown as ArrayLike<number | bigint>, Number) : [Number(v)];
        this.fields.push(sourceField(key, list.map(fmt).join(', ')));
        if (list.length === 1 && Number.isFinite(list[0])) this.scalars.push([name, list[0]]);
      }
    }
    if (names.length > MAX_ATTRS) this.skip(path || '/', `${names.length - MAX_ATTRS} more attributes`);
  }

  /** Checks a dataset's sizes before it is listed; the reason when it is refused. */
  private sizeProblem(meta: H5Meta, numel: number): string | null {
    if (meta.size > MAX_ELEM_BYTES) return `elements of ${meta.size} bytes`;
    const chunk = meta.chunks ? product(meta.chunks) * meta.size : 0;
    if (chunk > MAX_CHUNK_BYTES) return `chunks of ${(chunk / 2 ** 20).toFixed(0)} MiB`;
    if (numel * meta.size > this.maxBytes) return `${numel} values, more than a file of ${this.fileSize} bytes can hold`;
    return null;
  }

  /** A numeric (or complex, or logical) dataset as a part, or the reason it is not one. */
  private numeric(ds: H5Dataset, meta: H5Meta, at: At, cls: number | null, logical: boolean): void {
    const shape = meta.shape as number[];
    const numel = product(shape);
    const base = { path: at.path, name: at.name, ...(at.parent ? { parent: at.parent } : {}), dims: shape.length ? [...shape].reverse() : [1, 1], numel, logical };
    if (numel === 0) return;
    const problem = this.sizeProblem(meta, numel);
    if (problem) return this.skip(at.path, problem);
    let missing: { id: number; name: string } | undefined;
    try {
      missing = meta.chunks ? ds.filters.find((f) => !FILTERS.has(f.id)) : undefined;
    } catch {
      missing = { id: -1, name: 'unknown' };
    }
    if (missing) return this.skip(at.path, `data compressed with ${missing.name || `filter ${missing.id}`}, which this HDF5 library lacks`);
    if (meta.type === T_COMPOUND) {
      const members = meta.compound_type?.members ?? [];
      const names = members.map((m) => m.name.toLowerCase());
      const pair = members.length === 2 ? COMPLEX_PAIRS.find(([r, i]) => names[0] === r && names[1] === i) : undefined;
      const re = members[0];
      const im = members[1];
      const mi = pair ? miOf(re) : null;
      if (!pair || mi === null || re.type !== im.type || re.size !== im.size) return this.skip(at.path, `a compound dataset (a table of ${members.length} field${members.length === 1 ? '' : 's'})`);
      this.arrays.push({ ...base, cls: cls ?? CLASS_OF_MI[mi], complex: true, real: { ds, shape, mi, elem: meta.size, off: re.offset }, imag: { ds, shape, mi, elem: meta.size, off: im.offset } });
      return;
    }
    const mi = miOf(meta);
    if (mi === null) return this.skip(at.path, `${meta.size}-byte ${meta.type === T_FLOAT ? 'floats' : 'integers'}`);
    this.arrays.push({ ...base, cls: cls ?? CLASS_OF_MI[mi], complex: false, real: { ds, shape, mi, elem: meta.size, off: 0 } });
  }

  private text(at: At, text: string): void {
    this.arrays.push({ path: at.path, name: at.name, ...(at.parent ? { parent: at.parent } : {}), cls: 4, dims: [1, text.length], numel: text.length, complex: false, logical: false, text });
  }

  // --- plain HDF5 -------------------------------------------------------------------------------------------------

  async group(g: H5Group, path: string, depth: number): Promise<void> {
    this.attributes(g, path, true);
    for (const key of g.keys()) {
      const p = path ? `${path}/${key}` : key;
      if (!this.count(p)) return;
      const o = g.get(key);
      if (this.isGroup(o)) {
        if (depth + 1 >= MAX_GROUP_DEPTH) this.skip(p, `a group ${depth + 2} levels deep (${MAX_GROUP_DEPTH} are read)`);
        else await this.group(o, p, depth + 1);
      } else if (this.isDataset(o)) this.dataset(o, { path: p, name: key, ...(path ? { parent: path } : {}) });
      else if (o && typeof o === 'object' && 'filename' in o) this.skip(p, 'a link to another file');
      else if (o && typeof o === 'object' && 'target' in o) this.skip(p, 'a broken link');
      await this.ticker.tick();
    }
  }

  private dataset(ds: H5Dataset, at: At): void {
    const meta = ds.metadata;
    if (!meta.shape) return;
    this.attributes(ds, at.path, false);
    if (meta.type === T_STRING) {
      if (meta.total_size > 256 || (!meta.vlen && meta.size * meta.total_size > MAX_TEXT_UNITS)) return this.skip(at.path, `${meta.total_size} texts`);
      const v = ds.value;
      return this.text(at, (Array.isArray(v) ? v.join('; ') : String(v ?? '')).slice(0, MAX_TEXT_UNITS));
    }
    if (meta.type === T_INT || meta.type === T_FLOAT || meta.type === T_COMPOUND) {
      this.numeric(ds, meta, at, null, false);
      this.scale(ds, meta.shape);
      return;
    }
    if (meta.type === T_ENUM) {
      const keys = Object.keys(meta.enum_type?.members ?? {}).sort().join(',');
      const base = { ...meta, type: meta.enum_type?.type ?? T_INT };
      return this.numeric(ds, base, at, null, keys === 'FALSE,TRUE');
    }
    this.skip(at.path, TYPE_WORDS[meta.type] ?? `HDF5 type class ${meta.type}`);
  }

  /** A dimension scale attached to the sample axis (the longer one) is tried first as X. */
  private scale(ds: H5Dataset, shape: number[]): void {
    if (!this.attrNames(ds).includes('DIMENSION_LIST') || shape.length === 0) return;
    let axis = 0;
    for (let i = 1; i < shape.length; i++) if (shape[i] > shape[axis]) axis = i;
    try {
      const scales = ds.get_attached_scales(axis);
      if (scales.length) this.xFirst.push(strip(scales[0]));
    } catch {
      // A damaged dimension list leaves the dataset without a scale.
    }
  }

  // --- MATLAB v7.3 ------------------------------------------------------------------------------------------------

  async matRoot(): Promise<void> {
    for (const key of this.file.keys()) {
      if (key === '#refs#' || key === '#subsystem#') continue;
      if (!this.count(key)) return;
      await this.matObject(this.file.get(key), { path: key, name: key }, 0);
    }
  }

  private deref(ref: unknown): unknown {
    const data = (ref as { ref_data?: Uint8Array } | null)?.ref_data;
    if (!(data instanceof Uint8Array)) return null;
    try {
      return this.file.get(this.api.Module.get_referenced_name(this.file.file_id, data, true));
    } catch {
      return null;
    }
  }

  /** The references of a dataset of them (a cell, a struct array's field), checked against the caps first. */
  private refs(ds: H5Dataset, path: string, per: number): unknown[] | null {
    const meta = ds.metadata;
    const n = meta.shape ? product(meta.shape) : 0;
    if (meta.type !== T_REFERENCE) return null;
    if (n * per > this.maxEntries) checkCount('channels', n * per, this.maxEntries);
    if (n > MAX_OBJECTS) {
      this.skip(path, `${n} references`);
      return [];
    }
    const v = ds.value;
    return Array.isArray(v) ? v : [];
  }

  private async matObject(o: unknown, at: At, depth: number): Promise<void> {
    await this.ticker.tick();
    if (this.isGroup(o)) {
      const cls = this.attrText(o, 'MATLAB_class');
      const names = this.attrNames(o);
      if (names.includes('MATLAB_sparse')) return this.skip(at.path, 'a sparse matrix');
      if (cls === 'function_handle') return this.skip(at.path, 'a function handle');
      if (names.includes('MATLAB_object_decode') || OBJECT_CLASSES.test(cls)) return this.skip(at.path, 'a MATLAB object (a table, string, datetime or class)');
      if (cls !== 'struct') return this.skip(at.path, cls ? `a ${cls} group` : 'a group without a MATLAB class');
      if (depth >= MAX_CONTAINER_DEPTH) return this.skip(at.path, `a struct inside ${depth} levels of structs or cells (two are read)`);
      const keys = this.fieldOrder(o);
      for (const f of keys) {
        if (!this.count(`${at.path}.${f}`)) return;
        const child = o.get(f);
        // A struct array's field: one reference per element (`s(k).f`); a 1×1 struct's field is the value itself.
        if (this.isDataset(child) && !this.attrText(child, 'MATLAB_class') && child.metadata.type === T_REFERENCE) {
          const list = this.refs(child, `${at.path}.${f}`, keys.length) ?? [];
          for (let k = 0; k < list.length; k++) {
            if (!this.count(`${at.path}(${k + 1}).${f}`)) return;
            const base = list.length === 1 ? at.path : `${at.path}(${k + 1})`;
            await this.matObject(this.deref(list[k]), { path: `${base}.${f}`, name: f, parent: base }, depth + 1);
          }
        } else await this.matObject(child, { path: `${at.path}.${f}`, name: f, parent: at.path }, depth + 1);
      }
      return;
    }
    if (!this.isDataset(o)) {
      if (o === null) this.skip(at.path, 'a reference that leads nowhere');
      return;
    }
    const names = this.attrNames(o);
    const cls = this.attrText(o, 'MATLAB_class');
    if (names.includes('MATLAB_empty')) return;
    if (cls === 'function_handle') return this.skip(at.path, 'a function handle');
    if (names.includes('MATLAB_object_decode') || OBJECT_CLASSES.test(cls)) return this.skip(at.path, 'a MATLAB object (a table, string, datetime or class)');
    const meta = o.metadata;
    if (!meta.shape) return;
    if (cls === 'cell') {
      if (depth >= MAX_CONTAINER_DEPTH) return this.skip(at.path, `a cell inside ${depth} levels of structs or cells (two are read)`);
      const list = this.refs(o, at.path, 1);
      if (!list) return this.skip(at.path, 'a cell without references');
      for (let k = 0; k < list.length; k++) {
        if (!this.count(`${at.path}{${k + 1}}`)) return;
        await this.matObject(this.deref(list[k]), { path: `${at.path}{${k + 1}}`, name: `${at.name}{${k + 1}}`, ...(at.parent ? { parent: at.parent } : {}) }, depth + 1);
      }
      return;
    }
    if (cls === 'char') return this.char(o, meta, at);
    if (cls === 'logical') return this.numeric(o, meta, at, 9, true);
    if (cls in MATLAB_CLASSES) return this.numeric(o, meta, at, MATLAB_CLASSES[cls], false);
    if (cls === 'struct') return;
    this.skip(at.path, cls ? `an array of class ${cls}` : 'a dataset without a MATLAB class');
  }

  /** A struct's fields in MATLAB's order (its `MATLAB_fields` attribute), else as HDF5 lists them. */
  private fieldOrder(g: H5Group): string[] {
    const keys = g.keys();
    if (!this.attrNames(g).includes('MATLAB_fields')) return keys;
    try {
      const a = g.attrs.MATLAB_fields;
      if (a.metadata.total_size > 65536) return keys;
      const v = a.value;
      const names = Array.isArray(v) ? v.map((x) => (Array.isArray(x) ? x.join('') : String(x))) : [];
      const set = new Set(keys);
      return names.length === keys.length && names.every((n) => set.has(n)) ? names : keys;
    } catch {
      return keys;
    }
  }

  /** A char array (UTF-16 code units, MATLAB's dims the shape reversed): its rows joined with "; ". */
  private char(ds: H5Dataset, meta: H5Meta, at: At): void {
    const shape = meta.shape as number[];
    const numel = product(shape);
    if (numel > MAX_TEXT_UNITS) return this.skip(at.path, `a text of ${numel} characters`);
    const mi = miOf(meta);
    if (mi === null || meta.type !== T_INT) return this.skip(at.path, 'a text in an unknown encoding');
    const v = new Float64Array(numel);
    if (numel) decode(readRaw(this.api, ds, null, null, numel * meta.size, this.damaged), { ds, shape, mi, elem: meta.size, off: 0 }, numel, v);
    const dims = shape.length ? [...shape].reverse() : [1, 1];
    const r = dims[0] || 1;
    const c = numel / r;
    const rows: string[] = [];
    for (let i = 0; i < r; i++) {
      let s = '';
      for (let j = 0; j < c; j++) s += String.fromCharCode(v[i + j * r]);
      rows.push(s.replace(/\s+$/, ''));
    }
    this.text(at, rows.join('; '));
  }
}

/** Reads an HDF5 file (`format` `hdf5`) or a MATLAB v7.3 file (`mat73`) into a dataset. */
export async function streamHdf5(source: ByteSource, filename: string, format: 'hdf5' | 'mat73', options: ParseOptions & { precision?: StoragePrecision } = {}, control: StreamControl = {}): Promise<StreamedRead> {
  const ticker = new Ticker(control);
  const formatName = FORMAT_NAMES[format];
  const damaged = (d: string) => matDamaged(filename, d, formatName);
  const header = format === 'mat73' ? new TextDecoder('latin1').decode(await source.read(0, 116)).replace(/[\0 ]+$/, '').trim() : '';
  const rt = await h5Runtime();
  let opened;
  try {
    opened = await rt.open(source, filename);
  } catch (e) {
    if (e instanceof RangeError) throw matNotRead(filename, e.message, formatName);
    throw e;
  }
  let file: H5File | null = null;
  try {
    try {
      file = new rt.api.File(opened.path, 'r');
    } catch (e) {
      throw damaged(`the HDF5 library could not open it (${e instanceof Error ? e.message : String(e)})`);
    }
    const w = new Walker(rt.api, file, source.size, damaged, ticker);
    try {
      if (format === 'mat73') await w.matRoot();
      else await w.group(file, '', 0);
    } catch (e) {
      if (e instanceof FormatError || e instanceof WaveformLimitError || e instanceof LoadCancelledError) throw e;
      throw damaged(`its structure could not be read (${e instanceof Error ? e.message : String(e)})`);
    }
    const fields: SourceField[] = [];
    if (header) fields.push(sourceField('Header', header));
    fields.push(sourceField('Saved as', format === 'mat73' ? 'MATLAB 7.3 (-v7.3, HDF5)' : 'HDF5'));
    fields.push(...w.fields);
    return await mapMatParts(
      {
        format,
        reader: format,
        formatName,
        arrays: w.arrays,
        skipped: w.skipped,
        fields,
        sep: format === 'mat73' ? '.' : '/',
        style: format === 'mat73' ? 'matlab' : 'numpy',
        byteOrder: 'little',
        values: h5Values(rt.api, ticker, damaged),
        units: w.units,
        scalars: w.scalars,
        xFirst: w.xFirst,
      },
      filename,
      options,
      ticker
    );
  } finally {
    try {
      file?.close();
    } finally {
      opened.release();
    }
  }
}
