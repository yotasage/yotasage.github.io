// The picked folder (D10, D19, S5e1): one folder for every logger of a tool that saves to a folder, its handle kept in
// IndexedDB (the database of the tool's LogRoot, store `handles`, key `folder`) for later visits. Edge keeps the permission through reloads and
// crashed tabs and asks again after each browser restart (research-storage-view §1.3): the page then shows "Reconnect
// folder", one click that calls requestPermission() (it needs the click), while the journal keeps every line.
// Browser-only (IndexedDB and the File System Access API); the words live in lib/ui/i18n/serialLogs.ts.

import type { LogRoot } from '../root';

export const FOLDER_STORE = 'handles';
export const FOLDER_KEY = 'folder';

/** `granted`: the copy runs; `prompt`: one click on "Reconnect folder"; `denied`: the visitor said no (choose again). */
export type FolderPermission = 'granted' | 'prompt' | 'denied';

type PermHandle = FileSystemDirectoryHandle & {
  queryPermission?(o: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission?(o: { mode: 'readwrite' }): Promise<PermissionState>;
};

function openDb(root: LogRoot): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(root.idbName, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(FOLDER_STORE)) req.result.createObjectStore(FOLDER_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB could not be opened'));
    req.onblocked = () => reject(new Error('IndexedDB is blocked by another tab'));
  });
}

async function withStore<T>(root: LogRoot, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | null): Promise<T | undefined> {
  const db = await openDb(root);
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(FOLDER_STORE, mode);
      const req = fn(tx.objectStore(FOLDER_STORE));
      let out: T | undefined;
      if (req) req.onsuccess = () => (out = req.result);
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB aborted'));
    });
  } finally {
    db.close();
  }
}

/** The kept folder handle, or null (none kept, or IndexedDB not available). */
export async function loadFolder(root: LogRoot): Promise<FileSystemDirectoryHandle | null> {
  try {
    const h = await withStore<unknown>(root, 'readonly', (s) => s.get(FOLDER_KEY));
    return h && typeof h === 'object' && (h as { kind?: string }).kind === 'directory' ? (h as FileSystemDirectoryHandle) : null;
  } catch {
    return null;
  }
}

/** Keeps (or with null forgets) the folder handle; false when IndexedDB refused it (then it lasts this visit only). */
export async function saveFolder(root: LogRoot, h: FileSystemDirectoryHandle | null): Promise<boolean> {
  try {
    await withStore<unknown>(root, 'readwrite', (s) => (h ? s.put(h, FOLDER_KEY) : s.delete(FOLDER_KEY)) as IDBRequest<unknown>);
    return true;
  } catch {
    return false;
  }
}

/** The folder's read-write permission now; with `ask` (inside a click) the browser asks the visitor. */
export async function folderPermission(h: FileSystemDirectoryHandle, ask = false): Promise<FolderPermission> {
  const p = h as PermHandle;
  try {
    const st = ask && p.requestPermission ? await p.requestPermission({ mode: 'readwrite' }) : p.queryPermission ? await p.queryPermission({ mode: 'readwrite' }) : 'granted';
    return st === 'granted' ? 'granted' : st === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'prompt';
  }
}

/**
 * Opens the folder picker (inside a click). Resolves with the handle, or with why not: `cancel` (closed, or the
 * browser's own "Can't open this folder" sheet for a system folder, which rejects the same way, AbortError), `gesture`
 * (no click to go with it), `error` (anything else, with its message).
 */
export async function pickFolder(root: LogRoot): Promise<{ handle: FileSystemDirectoryHandle } | { why: 'cancel' | 'gesture' | 'error'; message: string }> {
  const pick = (globalThis as { showDirectoryPicker?: (o: object) => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
  if (typeof pick !== 'function') return { why: 'error', message: 'showDirectoryPicker is missing' };
  try {
    return { handle: await pick({ id: root.pickerId, mode: 'readwrite', startIn: 'documents' }) };
  } catch (e) {
    const name = e && typeof e === 'object' && 'name' in e ? String((e as { name: unknown }).name) : '';
    const message = e instanceof Error ? e.message : String(e);
    if (name === 'AbortError') return { why: 'cancel', message };
    if (name === 'SecurityError' || name === 'NotAllowedError') return { why: 'gesture', message };
    return { why: 'error', message };
  }
}
