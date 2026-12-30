// The parts of the File System API the storage uses (D7): OPFS for the journal and a picked folder for the disk copy.
// Small structural interfaces, so the journal, the copy and recovery run on Node's fakefs.ts in tests; a real
// FileSystemDirectoryHandle is cast with asDir. A tool's logs are in its own folder (root.ts), one folder per session.

import { SERIAL_ROOT, type LogRoot } from './root';

/** FileSystemSyncAccessHandle (dedicated workers only; exclusive while open). */
export interface SyncHandle {
  read(buffer: Uint8Array, options: { at: number }): number;
  write(buffer: Uint8Array, options: { at: number }): number;
  truncate(size: number): void;
  getSize(): number;
  flush(): void;
  close(): void;
}

/** FileSystemWritableFileStream: written to a swap file, which replaces the file at close(). */
export interface WritableLike {
  write(data: Blob | Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort(reason?: unknown): Promise<void>;
}

export interface FileLike {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<Blob>;
  createWritable(options?: { keepExistingData?: boolean }): Promise<WritableLike>;
  /** OPFS only, in a dedicated worker. */
  createSyncAccessHandle?(): Promise<SyncHandle>;
}

export interface DirLike {
  readonly kind: 'directory';
  readonly name: string;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileLike>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirLike>;
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>;
  values(): AsyncIterable<FileLike | DirLike>;
}

export const asDir = (h: FileSystemDirectoryHandle): DirLike => h as unknown as DirLike;

/** A tool's folder in the origin's private storage (OPFS), made when missing. */
export async function openRoot(root: LogRoot): Promise<DirLike> {
  const opfs = await navigator.storage.getDirectory();
  return asDir(await opfs.getDirectoryHandle(root.opfs, { create: true }));
}

export const serialRoot = (): Promise<DirLike> => openRoot(SERIAL_ROOT);

const errName = (e: unknown): string => (e && typeof e === 'object' && 'name' in e ? String((e as { name: unknown }).name) : '');

/** Whether `name` is taken in `dir` (by a file or a folder). */
export async function taken(dir: DirLike, name: string): Promise<boolean> {
  try {
    await dir.getFileHandle(name);
    return true;
  } catch (e) {
    if (errName(e) === 'TypeMismatchError') return true;
    if (errName(e) !== 'NotFoundError') throw e;
  }
  return false;
}

/** Removes an entry; a missing one is not an error. */
export async function removeIfThere(dir: DirLike, name: string, recursive = false): Promise<void> {
  try {
    await dir.removeEntry(name, { recursive });
  } catch (e) {
    if (errName(e) !== 'NotFoundError') throw e;
  }
}

/** Opens a sync access handle on `name` (made when missing). */
export async function syncHandle(dir: DirLike, name: string): Promise<SyncHandle> {
  const fh = await dir.getFileHandle(name, { create: true });
  if (!fh.createSyncAccessHandle) throw new Error('createSyncAccessHandle is missing (it needs OPFS in a dedicated worker)');
  return fh.createSyncAccessHandle();
}

/** `name.ext` → [`name`, `.ext`]. */
export function splitExt(name: string): [string, string] {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
}

export { errName };
