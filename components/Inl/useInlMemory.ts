/**
 * L10: what the INL & DNL analyser keeps between visits (D17, security.md S6).
 *
 * - The stage settings and Inspector choices (`inl.settings.v1`, lib/inl/memory/prefs.ts): written (debounced) after
 *   each change while files are open, read once when the page opens through the session file's checks
 *   (`parseStoredSettings`, loaded on first use) and given to the page state as the edit new files start with
 *   (`setBase`); a record that fails the checks is removed. Never per-file edits.
 * - The recent logs (lib/inl/memory/recent.ts, IndexedDB, loaded on first use): every file opened is added to the
 *   workspace's entry (one per workspace until Close all), and the session (settings, edits, names, the view; L9a's
 *   `sessionText`) is saved into it after each change (debounced). "Continue" reads the files back (a wait of kind
 *   `restore`), opens them through the normal open path (the core reads and hashes them again), compares the hashes
 *   with the stored ones and applies the session as one undo entry. Forget and Clear all remove entries.
 *
 * A full storage is shown in the toolbar's message, never thrown.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { inlWaits } from '../../lib/inl/waits';
import { dropItem, INL_SETTINGS_KEY, loadItem, quotaListeners, settingsText, storeItem } from '../../lib/inl/memory/prefs';
import type { RecentEntry, RecentFileInput, RecentStore, StorageState } from '../../lib/inl/memory/recent';
import type { FileInput, LogsPayload } from '../../lib/inl/worker/protocol';
import type { SessionView } from '../../lib/inl/export/session';
import type { InlSession } from './useInlSession';
import { sessionModule, type useSessionFile } from './useSessionFile';
import { sessionPlots } from './plotLooks';
import { keptLooks, setKeptLooks } from '../../lib/inl/memory/prefs';
import { headOf } from './headState';
import { sessionExport } from './ExportTab';

type RecentModule = typeof import('../../lib/inl/memory/recent');
let storeP: Promise<{ m: RecentModule; st: RecentStore }> | null = null;
function recentStore(): Promise<{ m: RecentModule; st: RecentStore }> {
  // K12 (BL283): the storage line's words (inlLater3.ts) come with the store, before its state is shown.
  // @ts-expect-error -- TypeScript wants a .js extension for our own dynamic import, which Turbopack does not resolve.
  storeP ??= Promise.all([import('../../lib/inl/memory/recent') as Promise<RecentModule>, import('../../lib/ui/i18nRegister/inlLater3')]).then(([m]) => ({ m, st: new m.RecentStore() }));
  return storeP;
}

const SAVE_MS = 700;
const SETTINGS_MS = 300;

export interface InlMemory {
  /** Newest first; null until read. */
  entries: RecentEntry[] | null;
  /** False without IndexedDB. */
  storage: boolean;
  capBytes: number;
  /** The entry being restored. */
  restoring: string | null;
  onOpened(files: ReadonlyArray<File | FileInput>, payload: LogsPayload): void;
  continueWith(id: string): void;
  forget(id: string | null): void;
  /** K12 (BL283): the browser's storage state (null until read), and whether the page asked it to keep the logs. */
  keep: (StorageState & { asked: boolean }) | null;
  /** K12: ask the browser again to keep the recent logs. */
  askKeep(): void;
}

export const entryLabel = (e: RecentEntry): string => e.files.map((f) => f.name).join(', ');

/** `theoryAt`: P3 (D49), null on the analyser, else the Theory tab's topic ('' at its top), saved with the session;
 *  `onExport` (E5a, D80): the Export tab shows; `exportDoc` (E5b): the tab's doc or its waiting session, saved again
 *  when it changes (the entry's `export` is `sessionExport()`). */
export function useInlMemory(x: InlSession, ses: ReturnType<typeof useSessionFile>, view: SessionView, theoryAt: string | null = null, onExport = false, exportDoc: unknown = null): InlMemory {
  const { t } = useI18n();
  const [entries, setEntries] = useState<RecentEntry[] | null>(null);
  const [storage, setStorage] = useState(true);
  const [capBytes, setCap] = useState(256 * 2 ** 20);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [keep, setKeep] = useState<(StorageState & { asked: boolean }) | null>(null);
  const asked = useRef(false);
  const [tick, setTick] = useState(0);
  const active = useRef<string | null>(null);
  const restore = useRef<RecentEntry | null>(null);
  const adopt = useRef<{ id: string; edit: InlSession['edit'] } | null>(null);
  const xRef = useRef(x);
  xRef.current = x;
  const keptRef = useRef<unknown>(null);
  const sesRef = useRef(ses);
  sesRef.current = ses;
  const tRef = useRef(t);
  tRef.current = t;

  const full = useCallback(() => sesRef.current.setMsg({ kind: 'error', text: tRef.current('inl.mem.quota') }), []);

  const refresh = useCallback(async () => {
    try {
      const { m, st } = await recentStore();
      setCap(m.RECENT_LIMITS.bytes);
      const ok = await st.available();
      setStorage(ok);
      const list = ok ? await st.list() : [];
      setEntries(list);
      // K12 (BL283): past a size, the browser is asked once a visit to keep the logs (it may grant, ask or refuse).
      const ask = !asked.current && list.reduce((n, e) => n + e.bytes, 0) >= m.PERSIST_BYTES;
      if (ask) asked.current = true;
      if (list.length) setKeep({ ...(await m.storageState(ask)), asked: asked.current });
    } catch {
      setStorage(false);
      setEntries([]);
    }
  }, []);

  // When the page opens: the recent logs listed, the kept settings read and made the edit new files start with.
  useEffect(() => {
    void refresh();
    quotaListeners.add(full);
    // V4b-2 (D37): the looks kept in this browser (hidden traces, colours, legend places per chart kind).
    const kept = keptLooks();
    keptRef.current = kept;
    if (Object.keys(kept).length) xRef.current.setBaseLooks(kept);
    if (loadItem(INL_SETTINGS_KEY) !== null) {
      void sessionModule().then((m) => {
        const r = m.parseStoredSettings(loadItem(INL_SETTINGS_KEY));
        if (!r) return;
        if (r.ok === false) dropItem(INL_SETTINGS_KEY);
        else xRef.current.setBase(r.value.stages, r.value.flagsIn, r.value.adc, r.value.times, r.value.own);
      });
    }
    return () => {
      quotaListeners.delete(full);
    };
  }, [refresh, full]);

  // The settings kept after each change while files are open.
  const { stages, flagsIn, adc, times, own } = x.edit;
  useEffect(() => {
    if (x.phase !== 'ready') return;
    const id = setTimeout(() => {
      if (storeItem(INL_SETTINGS_KEY, settingsText(stages, flagsIn, adc, times, own)) === 'ok') xRef.current.setBase(stages, flagsIn, adc, times, own);
    }, SETTINGS_MS);
    return () => clearTimeout(id);
  }, [x.phase, stages, flagsIn, adc, times, own]);

  // V4b-2: the looks kept after each change (whether files are open or not).
  const looks = x.edit.plots?.looks;
  useEffect(() => {
    if (!looks || looks === keptRef.current) return;
    const id = setTimeout(() => {
      keptRef.current = looks;
      setKeptLooks(looks);
    }, SETTINGS_MS);
    return () => clearTimeout(id);
  }, [looks]);

  // Close all: the next files start a new entry; the list is read again for the start area. W5a: the start view after
  // the last log was removed (logs still there, all of them removed) keeps the entry, so Undo saves into it again.
  const closed = !x.logs;
  useEffect(() => {
    if (x.phase !== 'empty') return;
    if (closed) {
      active.current = null;
      adopt.current = null;
    }
    void refresh();
  }, [x.phase, closed, refresh]);

  // A continued workspace is adopted (saved into again) once its session is applied.
  useEffect(() => {
    const a = adopt.current;
    if (a && x.edit !== a.edit) {
      active.current = a.id;
      adopt.current = null;
    }
  }, [x.edit]);

  // The session saved into the workspace's entry after each change.
  useEffect(() => {
    const id = active.current;
    const logs = x.logs;
    if (x.phase !== 'ready' || !logs || !id) return;
    const edit = x.edit;
    const timer = setTimeout(() => {
      void (async () => {
        const m = await sessionModule();
        const text = m.sessionText({
          saved: new Date().toISOString(),
          files: [...new Map(logs.parts.map((p) => [p.fileName, { name: p.fileName, bytes: p.bytes, ...(p.sha256 ? { sha256: p.sha256 } : {}) }])).values()],
          logs: logs.logs.map((l) => ({ id: l.id, name: l.name, parts: [...l.parts] })),
          edit,
          view,
          plots: sessionPlots(edit),
          headline: headOf(edit.head),
          export: sessionExport(),
          ...(onExport ? { workspace: 'export' as const } : theoryAt !== null ? { workspace: 'theory' as const, ...(theoryAt ? { theoryTopic: theoryAt } : {}) } : {}),
        });
        const { st } = await recentStore();
        if ((await st.setSession(id, text).catch(() => 'none')) === 'quota') full();
      })();
    }, SAVE_MS);
    return () => clearTimeout(timer);
  }, [x.phase, x.logs, x.edit, view, theoryAt, onExport, exportDoc, tick, full]);

  const onOpened = useCallback((files: ReadonlyArray<File | FileInput>, payload: LogsPayload) => {
    const r = restore.current;
    const tr = tRef.current;
    if (r) {
      restore.current = null;
      // S6 (BL512): kept files that give no log (an entry kept as 0 B before S6) are useless: said and forgotten.
      if (!payload.parts.length) {
        sesRef.current.setMsg({ kind: 'error', text: tr('inl.mem.gone') });
        void recentStore().then(({ st }) => st.forget(r.id)).catch(() => {}).then(() => refresh());
        return;
      }
      const bad = r.files.filter((f) => f.sha256 && !payload.parts.some((p) => p.fileName === f.name && p.bytes === f.size && p.sha256 === f.sha256));
      if (bad.length) {
        sesRef.current.setMsg({ kind: 'error', text: tr('inl.mem.hashBad', { files: bad.map((f) => f.name).join(', ') }) });
        return;
      }
      if (!r.session) {
        active.current = r.id;
        return;
      }
      void sessionModule().then((m) => {
        const s = m.parseSession(r.session ?? '');
        if (s.ok === false) {
          sesRef.current.setMsg({ kind: 'error', text: tr('inl.mem.sessionBad', { why: s.why }) });
          active.current = r.id;
          return;
        }
        adopt.current = { id: r.id, edit: xRef.current.edit };
        sesRef.current.applySession(s.value, entryLabel(r), tr('inl.mem.undoContinue'), tr('inl.mem.continued', { files: entryLabel(r) }));
      });
      return;
    }
    if (!payload.parts.length) return;
    const failed = new Set(payload.failed.map((f) => f.name));
    const list: RecentFileInput[] = [];
    for (const f of files) {
      if (failed.has(f.name)) continue;
      const blob = f instanceof Blob ? f : f.data instanceof Blob ? f.data : new Blob([f.data as BlobPart]);
      const part = payload.parts.find((p) => p.fileName === f.name && p.bytes === blob.size);
      list.push({ name: f.name, size: blob.size, lastModified: f.lastModified ?? Date.now(), sha256: part?.sha256 ?? null, blob });
    }
    if (!list.length) return;
    void (async () => {
      const { m, st } = await recentStore();
      const id = (active.current ??= m.newRecentId());
      const res = await st.addFiles(id, list).catch(() => 'none' as const);
      if (res === 'quota') full();
      else if (res === 'tooLarge') sesRef.current.setMsg({ kind: 'info', text: tr('inl.mem.tooLarge', { cap: Math.round(m.RECENT_LIMITS.bytes / 2 ** 20) }) });
      setTick((n) => n + 1);
    })();
  }, [full, refresh]);

  const continueWith = useCallback((id: string) => {
    if (restoring) return;
    const e = entries?.find((q) => q.id === id);
    if (!e) return;
    setRestoring(id);
    const w = inlWaits.begin({ kind: 'restore', name: entryLabel(e), bytes: e.bytes });
    void (async () => {
      try {
        const { st } = await recentStore();
        const r = await st.read(id, (n, of) => w.progress(n / of));
        if (!r) {
          sesRef.current.setMsg({ kind: 'error', text: tRef.current('inl.mem.gone') });
          void refresh();
          return;
        }
        restore.current = r.entry;
        xRef.current.openFiles(r.files);
      } catch {
        sesRef.current.setMsg({ kind: 'error', text: tRef.current('inl.mem.gone') });
      } finally {
        w.end();
        setRestoring(null);
      }
    })();
  }, [entries, restoring, refresh]);

  const forget = useCallback((id: string | null) => {
    void (async () => {
      const { st } = await recentStore();
      await (id === null ? st.clear() : st.forget(id)).catch(() => {});
      if (id === null || id === active.current) active.current = null;
      void refresh();
    })();
  }, [refresh]);

  const askKeep = useCallback(() => {
    asked.current = true;
    void recentStore().then(async ({ m }) => setKeep({ ...(await m.storageState(true)), asked: true }));
  }, []);

  return { entries, storage, capBytes, restoring, onOpened, continueWith, forget, keep, askKeep };
}
