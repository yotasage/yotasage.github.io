// The page's storage (S5e1, D7, D10, D19): the picked folder (kept in IndexedDB, posted to the worker's disk copy while
// its permission is granted, "Reconnect folder" after a browser restart), the copy's part and join progress as waits,
// Firefox's downloads of each finished file (research-storage-view §1.4), and the Logs list (this session's files from
// the storage events, past sessions' from recover.ts) with Download, Save to the folder and Delete. Used by useLoggers,
// which gives the loggers' destinations to the worker; recover.ts and copy.ts load on first use.
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { SerialClient } from '../../lib/serial/client';
import { canPickFolder, downloadEntry, downloadName, keptLength, logBlob, offerDownload } from '../../lib/logging/download';
import { asDir, serialRoot } from '../../lib/logging/files';
import type { JournalEntry } from '../../lib/logging/journal';
import type { FoundLog } from '../../lib/logging/recover';
import { folderPermission, loadFolder, pickFolder, saveFolder } from '../../lib/serial/page/folder';
import { setKeptHook } from '../../lib/serial/page/keptHook';
import { logRows, type LogRow } from '../../lib/serial/page/logs';
import type { StorageEvent } from '../../lib/serial/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';
import type { WaitHandle } from '../../lib/waits/registry';
import { waits } from './waits';

type RecoverModule = typeof import('../../lib/logging/recover');
type CopyModule = typeof import('../../lib/logging/copy');
// @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
const loadRecover = () => import('../../lib/logging/recover') as Promise<RecoverModule>;
// @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
const loadCopy = () => import('../../lib/logging/copy') as Promise<CopyModule>;

/** `ready`: the copy runs; `ask`: "Reconnect folder" (after a restart, or `refused` once the visitor said no). */
export type FolderState =
  | { kind: 'none' }
  | { kind: 'ready' | 'ask'; handle: FileSystemDirectoryHandle; name: string; refused?: boolean };

/** Why the last pick gave no folder (the system-folder refusal is a `cancel`: Edge rejects it the same way). */
export interface FolderNote {
  why: 'cancel' | 'gesture' | 'error' | 'store';
  message: string;
}

export interface LogsDeps {
  t: TFunc;
  clientRef: MutableRefObject<SerialClient | null>;
  engine: string | null;
  say: (text: string, kind?: 'info' | 'error') => void;
}

const BUMP_MS = 250;
const errText = (e: unknown): string => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

async function journalFile(session: string, id: string): Promise<Blob> {
  const dir = await (await serialRoot()).getDirectoryHandle(session);
  return (await dir.getFileHandle(id)).getFile();
}

export function useLogs(d: LogsDeps) {
  const { t, clientRef, engine, say } = d;
  const [canPick, setCanPick] = useState(true);
  const [folder, setFolder] = useState<FolderState>({ kind: 'none' });
  const [note, setNote] = useState<FolderNote | null>(null);
  const [version, setVersion] = useState(0);
  const [past, setPast] = useState<FoundLog[]>([]);
  const [scanned, setScanned] = useState(false);
  /** BL841: the sessions with files here that another tab held at the last look (a new array for each look). */
  const [others, setOthers] = useState<readonly string[]>([]);
  /** S5e2: the kept folder and its permission have been looked at (recovery on load waits for it). */
  const [checked, setChecked] = useState(false);
  const live = useRef(new Map<string, JournalEntry>());
  const savedAs = useRef(new Map<string, string>());
  const folderRef = useRef(folder);
  folderRef.current = folder;
  const tRef = useRef(t);
  tRef.current = t;
  const sayRef = useRef(say);
  sayRef.current = say;
  const posted = useRef<{ client: SerialClient | null; handle: FileSystemDirectoryHandle | null }>({ client: null, handle: null });
  const pruned = useRef(false);
  const bumpTimer = useRef(0);
  const bump = useCallback((now = false) => {
    if (now) {
      window.clearTimeout(bumpTimer.current);
      bumpTimer.current = 0;
      setVersion((v) => v + 1);
      return;
    }
    if (bumpTimer.current) return;
    bumpTimer.current = window.setTimeout(() => {
      bumpTimer.current = 0;
      setVersion((v) => v + 1);
    }, BUMP_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(bumpTimer.current), []);

  // The browser's support and the kept folder with its permission now.
  useEffect(() => {
    const can = canPickFolder();
    setCanPick(can);
    if (!can) {
      setChecked(true);
      return undefined;
    }
    let gone = false;
    void (async () => {
      const h = await loadFolder();
      if (gone) return;
      if (h) {
        const p = await folderPermission(h);
        if (gone) return;
        setFolder({ kind: p === 'granted' ? 'ready' : 'ask', handle: h, name: h.name });
      }
      setChecked(true);
    })().catch(() => setChecked(true));
    return () => {
      gone = true;
    };
  }, []);

  // The worker copies to the folder while it is granted (a new worker after a restart gets it from the client).
  useEffect(() => {
    const c = clientRef.current;
    if (!c || c.storage !== null) return;
    const h = folder.kind === 'ready' ? folder.handle : null;
    if (posted.current.client === c && posted.current.handle === h) return;
    const first = posted.current.client !== c;
    posted.current = { client: c, handle: h };
    if (first && !h) return;
    c.setFolder(h).catch((e: unknown) => sayRef.current(tRef.current('serialLogs.folderFailed', { message: errText(e) }), 'error'));
  }, [clientRef, engine, folder]);

  // --- storage events: the Logs list, the copy's waits, downloads, a lost permission ------------------------------------
  const copyWaits = useRef(new Map<string, WaitHandle>());
  const endWaits = (id: string) => {
    for (const [k, w] of copyWaits.current) {
      if (k.startsWith(`${id}:`)) {
        w.end();
        copyWaits.current.delete(k);
      }
    }
  };
  const downloading = useRef(new Set<string>());
  const autoDownload = useCallback(async (c: SerialClient, e: JournalEntry) => {
    if (!c.session || downloading.current.has(e.id)) return;
    downloading.current.add(e.id);
    const w = waits.begin({ kind: 'logs.download', name: downloadName(e) });
    try {
      const dir = await (await serialRoot()).getDirectoryHandle(c.session);
      await downloadEntry(dir, e);
      await c.entryDone(e.id, downloadName(e));
      live.current.set(e.id, { ...(live.current.get(e.id) ?? e), done: true, target: downloadName(e) });
      bump();
    } catch (err) {
      sayRef.current(tRef.current('serialLogs.downloadFailed', { name: downloadName(e), message: errText(err) }), 'error');
    } finally {
      w.end();
      downloading.current.delete(e.id);
    }
  }, [bump]);

  useEffect(() => {
    const c = clientRef.current;
    if (!c) return undefined;
    const onStorage = (e: StorageEvent) => {
      if (e.type === 'open' || e.type === 'close' || e.type === 'released' || e.type === 'joined') {
        const was = live.current.get(e.entry.id);
        // a download marked done on the page stays done (the worker's snapshots of it may be older)
        live.current.set(e.entry.id, was?.done && !e.entry.done ? { ...e.entry, done: true, target: was.target } : e.entry);
        if (e.type === 'joined') endWaits(e.entry.id);
        if (e.type === 'released' && e.entry.dest === 'download' && !e.entry.done) void autoDownload(c, e.entry);
        bump(e.type !== 'open');
      } else if (e.type === 'progress') {
        const k = `${e.entry.id}:${e.phase}`;
        let w = copyWaits.current.get(k);
        if (!w && e.done < e.total) {
          w = waits.begin({ kind: e.phase === 'join' ? 'logs.join' : 'logs.copy', name: e.phase === 'join' ? e.entry.target || e.entry.name : e.entry.name });
          copyWaits.current.set(k, w);
        }
        if (w) {
          w.progress(e.total > 0 ? Math.min(1, e.done / e.total) : null, { n: e.done, of: e.total, unit: 'bytes' });
          if (e.done >= e.total) {
            w.end();
            copyWaits.current.delete(k);
          }
        }
      } else if (e.type === 'copyError') {
        if (e.entry) endWaits(e.entry.id);
        const f = folderRef.current;
        if ((e.name === 'NotAllowedError' || e.name === 'SecurityError') && f.kind !== 'none') {
          void folderPermission(f.handle).then((p) => {
            if (p !== 'granted') setFolder((x) => (x.kind === 'none' ? x : { ...x, kind: 'ask' }));
          });
        } else {
          sayRef.current(tRef.current('serialLogs.copyFailed', { name: e.entry?.name ?? '', message: `${e.name}: ${e.message}` }), 'error');
        }
      } else if (e.type === 'error') {
        sayRef.current(tRef.current('serialLogs.journalFailed', { name: e.entry?.name ?? '', message: e.error }), 'error');
      }
    };
    const off = c.on('storage', onStorage);
    return () => {
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientRef, engine, autoDownload, bump]);

  useEffect(() => () => {
    for (const w of copyWaits.current.values()) w.end();
  }, []);

  // --- the folder: choose (inside a click), reconnect (inside a click), stop using -------------------------------------
  /** Opens the picker; resolves with the folder or null. Call it first thing in a click (the picker needs the click). */
  const choose = useCallback(async (): Promise<FileSystemDirectoryHandle | null> => {
    const r = await pickFolder();
    if (!('handle' in r)) {
      setNote({ why: r.why, message: r.message });
      return null;
    }
    const kept = await saveFolder(r.handle);
    setNote(kept ? null : { why: 'store', message: '' });
    posted.current = { client: posted.current.client, handle: null };
    setFolder({ kind: 'ready', handle: r.handle, name: r.handle.name });
    return r.handle;
  }, []);

  /** "Reconnect folder": one click asks the browser for the kept folder again; the copy then catches up. */
  const reconnect = useCallback(async (): Promise<FileSystemDirectoryHandle | null> => {
    const f = folderRef.current;
    if (f.kind === 'none') return null;
    const p = await folderPermission(f.handle, true);
    if (p !== 'granted') {
      setFolder({ ...f, kind: 'ask', refused: true });
      return null;
    }
    posted.current = { client: posted.current.client, handle: null };
    setFolder({ kind: 'ready', handle: f.handle, name: f.name });
    return f.handle;
  }, []);

  const forget = useCallback(() => {
    void saveFolder(null);
    setNote(null);
    setFolder({ kind: 'none' });
  }, []);

  // --- Logs --------------------------------------------------------------------------------------------------------
  const scan = useCallback(async () => {
    const w = waits.begin({ kind: 'logs.scan' });
    try {
      const rec = await loadRecover();
      const root = await serialRoot();
      const held = await rec.heldSessions();
      const own = clientRef.current?.session ?? null;
      const alive = (s: string) => held.has(s) || s === own;
      if (!pruned.current) {
        pruned.current = true;
        await rec.prune(root, alive).catch(() => undefined);
      }
      const logs = await rec.scanLogs(root, alive);
      const dirs = held.size ? await rec.sessionDirs(root) : [];
      setPast(logs);
      setOthers(dirs.map((d) => d.name).filter((s) => held.has(s) && s !== own));
      setScanned(true);
    } catch (e) {
      sayRef.current(tRef.current('serialLogs.scanFailed', { message: errText(e) }), 'error');
    } finally {
      w.end();
    }
    // a new engine (its session is ours, an earlier one's lock is gone): the list is looked for again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientRef, engine]);

  const rows: LogRow[] = useMemo(() => {
    const out = logRows(live.current.values(), clientRef.current?.session ?? null, past.map((p) => ({ session: p.session, entry: p.entry, status: p.status, keep: p.keep })));
    for (const r of out) {
      const name = savedAs.current.get(r.key);
      if (name && r.status !== 'folder') {
        r.status = 'folder';
        r.entry = { ...r.entry, target: name };
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, past, engine]);

  const pastOf = (r: LogRow) => past.find((p) => p.session === r.session && p.entry.id === r.entry.id) ?? null;

  const download = useCallback(async (r: LogRow) => {
    const w = waits.begin({ kind: 'logs.download', name: downloadName(r.entry) });
    try {
      const file = await journalFile(r.session, r.entry.id);
      offerDownload(logBlob(file, r.entry.format, await keptLength(file, r.entry.format)), downloadName(r.entry));
    } catch (e) {
      sayRef.current(tRef.current('serialLogs.downloadFailed', { name: downloadName(r.entry), message: errText(e) }), 'error');
    } finally {
      w.end();
    }
  }, []);

  /** Saves a file into the folder (asks for the folder or its permission first: call it first thing in a click). */
  const save = useCallback(async (r: LogRow): Promise<boolean> => {
    const f = folderRef.current;
    const handle = f.kind === 'none' ? await choose() : f.kind === 'ask' ? await reconnect() : f.handle;
    if (!handle) return false;
    const w = waits.begin({ kind: 'logs.save', name: r.entry.name });
    try {
      const copy = await loadCopy();
      const file = await journalFile(r.session, r.entry.id);
      const keep = await keptLength(file, r.entry.format);
      const res = await copy.saveKept(asDir(handle), r.entry, file, keep, (done, total) => w.progress(total > 0 ? done / total : null, { n: done, of: total, unit: 'bytes' }));
      savedAs.current.set(r.key, res.name);
      const c = clientRef.current;
      if (r.live && c) {
        await c.entryDone(r.entry.id, res.name);
        const e = live.current.get(r.entry.id);
        if (e) live.current.set(e.id, { ...e, done: true, target: res.name });
      } else {
        const p = pastOf(r);
        if (p) await (await loadRecover()).settle(p, 'done');
      }
      bump(true);
      sayRef.current(tRef.current('serialLogs.savedAs', { name: res.name, folder: handle.name }));
      return true;
    } catch (e) {
      sayRef.current(tRef.current('serialLogs.saveFailed', { name: r.entry.name, message: errText(e) }), 'error');
      return false;
    } finally {
      w.end();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bump, choose, clientRef, reconnect, past]);

  const remove = useCallback(async (r: LogRow): Promise<boolean> => {
    try {
      if (r.live) {
        const c = clientRef.current;
        if (!c || !(await c.forgetEntry(r.entry.id))) return false;
        live.current.delete(r.entry.id);
      } else {
        const p = pastOf(r);
        if (!p) return false;
        await (await loadRecover()).settle(p, 'discard');
        setPast((xs) => xs.filter((x) => x !== p));
      }
      bump(true);
      return true;
    } catch (e) {
      sayRef.current(tRef.current('serialLogs.deleteFailed', { name: r.entry.name, message: errText(e) }), 'error');
      return false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bump, clientRef, past]);

  /** U3b (D463): what was kept of a closed file, up to its last whole record (the Logs view's tabs read it; S5d3 opened
   * it as a Monitor tab). */
  const kept = useCallback(async (r: LogRow): Promise<Blob> => {
    const file = await journalFile(r.session, r.entry.id);
    return file.slice(0, await keptLength(file, r.entry.format));
  }, []);

  const client = useCallback(() => clientRef.current, [clientRef]);

  const api = useMemo(() => ({
    canPick, folder, note, rows, scanned, others, checked, choose, reconnect, forget, scan, download, save, remove, kept, client, clearNote: () => setNote(null),
  }), [canPick, folder, note, rows, scanned, others, checked, choose, reconnect, forget, scan, download, save, remove, kept, client]);

  // The harness's handle: the list, this session's entries, and a folder handed over without the picker (an OPFS
  // stand-in where the native dialog cannot be driven).
  const apiRef = useRef(api);
  apiRef.current = api;
  useEffect(() => {
    (window as unknown as { __serialLogs?: unknown }).__serialLogs = {
      get api() {
        return apiRef.current;
      },
      live: () => [...live.current.values()],
      useFolder: (h: FileSystemDirectoryHandle) => {
        posted.current = { client: posted.current.client, handle: null };
        setFolder({ kind: 'ready', handle: h, name: h.name });
      },
    };
  }, []);

  // S5d3 (D255): the storage manager's "Clear logs" asks this tab for its running loggers, forgets its closed files
  // through the worker and drops the folder it holds.
  useEffect(() => {
    setKeptHook({
      session: () => clientRef.current?.session ?? null,
      running: () => [...live.current.values()].filter((e) => e.state === 'open').map((e) => e.logger),
      forget: async () => {
        const c = clientRef.current;
        let bytes = 0;
        let files = 0;
        for (const e of [...live.current.values()]) {
          if (e.state === 'open' || !c) continue;
          if (await c.forgetEntry(e.id)) {
            bytes += e.bytes;
            files++;
            live.current.delete(e.id);
          }
        }
        setPast([]);
        bump(true);
        void apiRef.current.scan();
        return { bytes, files };
      },
      dropFolder: () => apiRef.current.forget(),
    });
    return () => setKeptHook(null);
  }, [bump, clientRef]);

  return api;
}

export type Logs = ReturnType<typeof useLogs>;
