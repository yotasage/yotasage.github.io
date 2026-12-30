// The serial monitor's entry in the storage manager's Data tab (S5d3, D19, D254–D256), loaded only when that tab opens
// (lib/ui/storageExtras.ts): the `serial.` keys with what each keeps, the logs kept in this browser (OPFS `serial/`)
// with their size, the folder kept in IndexedDB, and "Clear logs" (keptLogs.ts: asks first, refused while a logger
// writes, says how much was freed). Works on every page of the site; on the serial page itself the page's hook
// (useLogs.ts) forgets this tab's own files through its worker and drops the folder it holds.

import { asDir, type DirLike } from '../../logging/files';
import { heldSessions } from '../../logging/recover';
import { SERIAL_ROOT } from '../../logging/root';
import '../../ui/i18nRegister/serialFilesStore';
import type { TFunc } from '../../ui/i18n';
import type { ExtraStore, ExtraStoreView } from '../../ui/storageExtras';
import { formatByteSize, type StorageLike } from '../../ui/storageManager';
import { loadFolder, saveFolder } from './folder';
import { clearKept, keptHook, keptSize } from './keptLogs';

/** The `serial.` keys whose meaning the Data tab names (others are listed without one). */
export const SERIAL_KEYS = [
  'serial.view', 'serial.layout', 'serial.ports', 'serial.send', 'serial.history', 'serial.macros', 'serial.colours',
  'serial.captures', 'serial.loggers', 'serial.tiles', 'serial.awake', 'serial.recordShown', 'serial.logsOpen',
  'serial.recoverSeen', 'serial.saveTimes', 'serial.examplesSeen',
] as const;

/** OPFS `serial/` if it is there (never made here). */
async function root(): Promise<DirLike | null> {
  try {
    const opfs = await navigator.storage.getDirectory();
    return asDir(await opfs.getDirectoryHandle(SERIAL_ROOT.opfs));
  } catch {
    return null;
  }
}

async function folderName(): Promise<string | null> {
  try {
    return (await loadFolder())?.name ?? null;
  } catch {
    return null;
  }
}

export const store: ExtraStore = {
  id: 'serial-logs',
  async view(t: TFunc, storage: StorageLike | null): Promise<ExtraStoreView> {
    const keys: ExtraStoreView['keys'] = [];
    if (storage) {
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k === null || !k.startsWith('serial.')) continue;
        const known = (SERIAL_KEYS as readonly string[]).includes(k);
        keys.push({ key: k, meaning: known ? t(`serialFilesStore.key.${k}`) : '', bytes: (k.length + (storage.getItem(k) ?? '').length) * 2 });
      }
      keys.sort((a, b) => (a.key < b.key ? -1 : 1));
    }
    const [r, held, folder] = await Promise.all([root(), heldSessions().catch(() => new Set<string>()), folderName()]);
    const k = await keptSize(r, held);
    const notes: string[] = [];
    if (k.onlyHere) notes.push(t('serialFilesStore.store.onlyHere', { n: k.onlyHere }));
    if (folder) notes.push(t('serialFilesStore.store.folder', { name: folder }));
    const size = formatByteSize(k.bytes);
    return {
      id: 'serial-logs',
      title: t('serialFilesStore.store.title'),
      detail: k.files ? t('serialFilesStore.store.detail', { files: k.files, sessions: k.sessions, size }) : t('serialFilesStore.store.none'),
      bytes: k.bytes,
      keys,
      keysTitle: t('serialFilesStore.store.keys'),
      notes,
      canClear: k.files > 0 || folder !== null,
      clearLabel: t('serialFilesStore.store.clear'),
      ask: `${t('serialFilesStore.store.ask', { size })}${k.onlyHere ? ` ${t('serialFilesStore.store.askOnly', { n: k.onlyHere })}` : ''}`,
      confirmLabel: t('serialFilesStore.store.confirm'),
    };
  },
  async clear(t: TFunc): Promise<{ ok: boolean; message: string }> {
    try {
      const hook = keptHook();
      const r = await clearKept(await root(), await heldSessions().catch(() => new Set<string>()), hook);
      if (!('bytes' in r)) return { ok: false, message: t('serialFilesStore.store.refused', { names: r.refused.join(', ') }) };
      await saveFolder(null).catch(() => false);
      hook?.dropFolder();
      let message = t('serialFilesStore.store.cleared', { size: formatByteSize(r.bytes), files: r.files });
      if (r.keptBytes > 0) message += ` ${t('serialFilesStore.store.keptOther', { size: formatByteSize(r.keptBytes) })}`;
      return { ok: true, message };
    } catch (e) {
      return { ok: false, message: t('serialFilesStore.store.failed', { message: e instanceof Error ? e.message : String(e) }) };
    }
  },
};
