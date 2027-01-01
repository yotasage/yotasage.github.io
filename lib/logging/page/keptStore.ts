// A tool's entry in the storage manager's Data tab (S5d3, D19, D254–D256; one per LogRoot since L6, D36), loaded only when
// that tab opens (lib/ui/storageExtras.ts): the tool's localStorage keys with what each keeps, the logs kept in this browser
// (its OPFS folder) with their size, the folder kept in IndexedDB, and "Clear logs" (keptLogs.ts: asks first, refused while
// a logger writes, says how much was freed). Works on every page of the site; on the tool's own page the page's hook
// (keptHook.ts) forgets this tab's own files through its worker and drops the folder it holds. The root has no default:
// what is cleared is only ever the folder the tool names.

import { asDir, type DirLike } from '../files';
import { heldSessions } from '../recover';
import type { LogRoot } from '../root';
import '../../ui/i18nRegister/serialFilesStore';
import type { TFunc } from '../../ui/i18n';
import type { ExtraStore, ExtraStoreView } from '../../ui/storageExtras';
import { formatByteSize, type StorageLike } from '../../ui/storageManager';
import { loadFolder, saveFolder } from './folder';
import { clearKept, keptHook, keptSize } from './keptLogs';

export interface KeptStoreOptions {
  root: LogRoot;
  /** The entry's id, unlike any other store's. */
  id: string;
  /** Word keys: the entry's title and the heading over its keys; the other words are the same for every tool. */
  title: string;
  keysTitle: string;
  /** What every localStorage key of the tool begins with, its dot included. */
  keyPrefix: string;
  /** The word key for what a localStorage key keeps, or null: then it is listed without a meaning. */
  keyMeaning(key: string): string | null;
}

/** The root's folder in OPFS if it is there (never made here). */
async function dirOf(root: LogRoot): Promise<DirLike | null> {
  try {
    const opfs = await navigator.storage.getDirectory();
    return asDir(await opfs.getDirectoryHandle(root.opfs));
  } catch {
    return null;
  }
}

async function folderName(root: LogRoot): Promise<string | null> {
  try {
    return (await loadFolder(root))?.name ?? null;
  } catch {
    return null;
  }
}

/** Live sessions under the root's own prefix, to show sizes by; none when the browser cannot say. */
const heldOf = (root: LogRoot): Promise<Set<string>> => heldSessions(root.lockPrefix).catch(() => new Set<string>());

export const keptStore = ({ root, id, title, keysTitle, keyPrefix, keyMeaning }: KeptStoreOptions): ExtraStore => ({
  id,
  async view(t: TFunc, storage: StorageLike | null): Promise<ExtraStoreView> {
    const keys: ExtraStoreView['keys'] = [];
    if (storage) {
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k === null || !k.startsWith(keyPrefix)) continue;
        const word = keyMeaning(k);
        keys.push({ key: k, meaning: word ? t(word) : '', bytes: (k.length + (storage.getItem(k) ?? '').length) * 2 });
      }
      keys.sort((a, b) => (a.key < b.key ? -1 : 1));
    }
    const [r, held, folder] = await Promise.all([dirOf(root), heldOf(root), folderName(root)]);
    const k = await keptSize(r, held);
    const notes: string[] = [];
    if (k.onlyHere) notes.push(t('serialFilesStore.store.onlyHere', { n: k.onlyHere }));
    if (folder) notes.push(t('serialFilesStore.store.folder', { name: folder }));
    const size = formatByteSize(k.bytes);
    return {
      id,
      title: t(title),
      detail: k.files ? t('serialFilesStore.store.detail', { files: k.files, sessions: k.sessions, size }) : t('serialFilesStore.store.none'),
      bytes: k.bytes,
      keys,
      keysTitle: t(keysTitle),
      notes,
      canClear: k.files > 0 || folder !== null,
      clearLabel: t('serialFilesStore.store.clear'),
      ask: `${t('serialFilesStore.store.ask', { size })}${k.onlyHere ? ` ${t('serialFilesStore.store.askOnly', { n: k.onlyHere })}` : ''}`,
      confirmLabel: t('serialFilesStore.store.confirm'),
    };
  },
  async clear(t: TFunc): Promise<{ ok: boolean; message: string }> {
    try {
      const hook = keptHook(root);
      // not heldOf: a browser that cannot say which sessions are live must clear nothing, rather than take all for dead
      const r = await clearKept(await dirOf(root), await heldSessions(root.lockPrefix), hook);
      if (!('bytes' in r)) return { ok: false, message: t('serialFilesStore.store.refused', { names: r.refused.join(', ') }) };
      await saveFolder(root, null).catch(() => false);
      hook?.dropFolder();
      let message = t('serialFilesStore.store.cleared', { size: formatByteSize(r.bytes), files: r.files });
      if (r.keptBytes > 0) message += ` ${t('serialFilesStore.store.keptOther', { size: formatByteSize(r.keptBytes) })}`;
      return { ok: true, message };
    } catch (e) {
      return { ok: false, message: t('serialFilesStore.store.failed', { message: e instanceof Error ? e.message : String(e) }) };
    }
  },
});
