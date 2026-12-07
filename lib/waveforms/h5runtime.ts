/**
 * The HDF5 library for HDF5 and MATLAB v7.3 files (N1c-1): `h5wasm` (NIST; the HDF5 C library 2.0.0 compiled to
 * WebAssembly), served unmodified from `/h5wasm/` (copied there by scripts/copy-h5wasm-assets.mjs) and loaded by URL
 * the first time such a file is opened, so it is never part of a page's bundle. Its ES-module build is used: the
 * plotter's data worker is a module worker, and the module's WebAssembly is inlined in `hdf5_util.js`.
 *
 * The library reads files through its own (Emscripten) file system. In a worker a `File`/`Blob` is mounted with
 * `WORKERFS`, which reads the parts HDF5 asks for with `FileReaderSync`, so nothing is copied; elsewhere (the FFT tool
 * opens files on the page, and bytes already in memory) the bytes are written into its in-memory file system, which
 * keeps one copy of the file in JavaScript memory while it is read, up to `H5_COPY_LIMIT`.
 *
 * Node (unit tests, the harness) hands in its own runtime with `setH5Runtime` (h5wasm's Node build, which opens real
 * paths), since the browser's URL does not exist there.
 */

import type { ByteSource } from './stream/source';

/** h5wasm's dataset and attribute metadata, as far as the reader uses it. */
export interface H5Meta {
  /** H5T class: 0 integer, 1 float, 2 time, 3 string, 4 bitfield, 5 opaque, 6 compound, 7 reference, 8 enum, 9 vlen, 10 array. */
  type: number;
  size: number;
  signed: boolean;
  littleEndian: boolean;
  shape: number[] | null;
  total_size: number;
  chunks: number[] | null;
  vlen: boolean;
  compound_type?: { members: (H5Meta & { name: string; offset: number })[]; nmembers: number };
  enum_type?: { members: Record<string, number>; nmembers: number; type: number };
}

export interface H5Attr {
  readonly metadata: H5Meta;
  readonly value: unknown;
}

export interface H5Object {
  readonly file_id: bigint;
  readonly path: string;
  readonly attrs: Record<string, H5Attr>;
}

export interface H5Dataset extends H5Object {
  readonly metadata: H5Meta;
  readonly value: unknown;
  /** The dataset's filters (deflate is 1, shuffle 2, Fletcher-32 3, szip 4, N-bit 5, scale-offset 6, others registered). */
  readonly filters: { id: number; name: string }[];
  get_attached_scales(index: number): string[];
}

export interface H5Group extends H5Object {
  keys(): string[];
  get(name: string): unknown;
}

export interface H5File extends H5Group {
  close(): unknown;
}

/** The part of h5wasm's module the reader calls (its ES module's named exports). */
export interface H5Api {
  File: new (path: string, mode: 'r') => H5File;
  Group: abstract new (...args: never[]) => H5Group;
  Dataset: abstract new (...args: never[]) => H5Dataset;
  Module: {
    get_dataset_data(fileId: bigint, path: string, count: bigint[] | null, offset: bigint[] | null, strides: bigint[] | null, ptr: bigint): number;
    get_referenced_name(fileId: bigint, ref: Uint8Array, isObject: boolean): string;
    _malloc(n: number): number;
    _free(ptr: number): void;
    HEAPU8: Uint8Array;
  };
}

/** A file opened in the library's file system: its path there, the bytes copied to put it there, and the cleanup. */
export interface H5Opened {
  path: string;
  copied: number;
  release(): void;
}

export interface H5Runtime {
  api: H5Api;
  open(source: ByteSource, name: string): Promise<H5Opened>;
}

/** The largest file copied into memory to be read (outside a worker, or from bytes). */
export const H5_COPY_LIMIT = 1 << 30;

/** Where the copied library is served (public/h5wasm). */
export const H5_BASE = '/h5wasm/';

interface EmFs {
  mkdir(path: string): void;
  rmdir(path: string): void;
  mount(type: unknown, opts: unknown, dir: string): void;
  unmount(dir: string): void;
  writeFile(path: string, data: Uint8Array): void;
  unlink(path: string): void;
  filesystems: Record<string, unknown>;
}

let seq = 0;

async function browserRuntime(): Promise<H5Runtime> {
  const at = (globalThis as { location?: { href: string } }).location?.href ?? 'http://localhost/';
  const url = new URL(`${H5_BASE}hdf5_hl.js`, at).href;
  const mod = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url)) as H5Api & { ready: Promise<unknown>; FS: EmFs | null };
  await mod.ready;
  return {
    api: mod,
    async open(source) {
      const fs = (mod as { FS: EmFs | null }).FS as EmFs;
      const id = ++seq;
      const canMount = source.blob && typeof (globalThis as { FileReaderSync?: unknown }).FileReaderSync === 'function' && fs.filesystems.WORKERFS;
      // How the last file was opened, for the harness (ui-formats.mjs reads it in the worker).
      (globalThis as { __plotterH5Open?: string }).__plotterH5Open = canMount ? 'mounted' : 'copied';
      if (canMount) {
        const dir = `/h5in${id}`;
        fs.mkdir(dir);
        fs.mount(fs.filesystems.WORKERFS, { blobs: [{ name: 'file', data: source.blob }] }, dir);
        return {
          path: `${dir}/file`,
          copied: 0,
          release: () => {
            fs.unmount(dir);
            fs.rmdir(dir);
          },
        };
      }
      if (source.size > H5_COPY_LIMIT) throw new RangeError(`more than ${H5_COPY_LIMIT / 2 ** 30} GiB to copy into memory`);
      const bytes = await source.read(0, source.size);
      const path = `/h5mem${id}`;
      fs.writeFile(path, bytes);
      return { path, copied: bytes.length, release: () => fs.unlink(path) };
    },
  };
}

let loading: Promise<H5Runtime> | null = null;
let custom: (() => Promise<H5Runtime>) | null = null;

/** Hands in the runtime to use (Node: h5wasm's Node build); null restores the browser's. */
export function setH5Runtime(make: (() => Promise<H5Runtime>) | null): void {
  custom = make;
  loading = null;
}

/** The library, loaded on first use (a failed load is tried again next time). */
export function h5Runtime(): Promise<H5Runtime> {
  if (!loading) {
    loading = (custom ?? browserRuntime)();
    loading.catch(() => (loading = null));
  }
  return loading;
}
