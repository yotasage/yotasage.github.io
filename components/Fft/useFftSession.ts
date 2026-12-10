// FFT U1c-2c (P48): the page's start, out of FftTool. D21 (P25): the saved session back (its files from IndexedDB,
// the examples made again), then a `#s=` link and the `?fs=&f0=&n=` bridge over it (one entry each, then off the
// address: P51), then the autosave on with `flush` on `pagehide`; the analysis, opened files and sends wait for this.
import { useEffect, useMemo, useState } from 'react';
import type { ParsedDataset } from '../../lib/fft/types';
import type { FftStore } from '../../lib/fft/state/store';
import type { FftKv } from '../../lib/fft/state/storage';
import { parseSimSetupQuery } from '../../lib/fft/state/settings';
import { restoreSession, startAutosave, type Autosaver, type Restored, type SaveState } from '../../lib/fft/state/autosave';
import { FFT_STORAGE_KEYS } from '../../lib/fft/state/session';
import type * as LinkModule from '../../lib/fft/state/link';
import { clearAddress, linkDoc, loadPresetGen, rereadKept, restoredDoc, restoredNote } from './session';
import { createSignal } from './FftShell';
import type { TFunc } from '../../lib/ui/i18n';

export interface FftSessionDeps {
  store: FftStore;
  dataRef: { readonly current: Map<string, ParsedDataset> };
  /** Re-renders after the samples map was changed in place (useFftData). */
  bump: () => void;
  kv: () => { ready: Promise<FftKv | null> };
  setStorageFull: (full: boolean) => void;
  /** U1c-3a: a session or link saved in the old Compare workspace opens the Compare dock tab (the overlays are on). */
  onOpenCompare: () => void;
  /** U1c-3b: a session or link saved in the old Theory workspace opens the Theory panel. */
  onOpenTheory: () => void;
  t: TFunc;
}

/**
 * `ready` (state) and `restored` (a promise resolved at the same moment) once the session, the link and the bridge
 * are in; the notes on the restored session and the link; `saved`, the autosave's state for the status line (a signal
 * read there without re-rendering the page). U1c-3b (D22): the Analyzer is the only workspace; an old session or link
 * that names Compare or Theory opens the Compare dock tab or the Theory panel.
 */
export function useFftSession({ store, dataRef, bump, kv, setStorageFull, onOpenCompare, onOpenTheory, t }: FftSessionDeps) {
  const dispatch = store.dispatch;
  const [sessionNote, setSessionNote] = useState<string | null>(null);
  const [linkNote, setLinkNote] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const restored = useMemo(() => {
    let done!: () => void;
    const promise = new Promise<void>((r) => (done = r));
    return { promise, done };
  }, []);
  const [saved] = useState(() => createSignal<SaveState | null>(null));

  useEffect(() => {
    let cancelled = false;
    let saver: Autosaver | null = null;
    const flush = () => saver?.flush();
    // X1b-1a: the examples' generators are fetched only when the session or the link names an example.
    const gen = () => loadPresetGen().catch(() => null);
    const takeRestored = async (r: Restored) => {
      const g = r.presets.length ? await gen() : null;
      if (cancelled) return;
      dispatch({ type: 'load', doc: restoredDoc(r, dataRef.current, g), view: r.state.view, ui: r.state.ui });
      bump();
      setSessionNote(restoredNote(r, t));
      if (r.openCompare) onOpenCompare();
      if (r.openTheory) onOpenTheory();
    };
    // U8d-2a: the link's reader (lib/fft/state/link.ts) is off the first load: fetched only for an address with `s=`,
    // from the start, beside the session's restore.
    const reader = /(?:^#|&)s=/.test(window.location.hash)
      ? // @ts-expect-error TS2835: no extension in import() (CLAUDE.md; components/Viewer3D/Viewer3D.tsx).
        (import('../../lib/fft/state/link') as Promise<typeof LinkModule>).catch(() => null)
      : null;
    const takeLink = async (m: typeof LinkModule | null) => {
      const link = m?.decodeLink(window.location.hash);
      const q = parseSimSetupQuery(window.location.search);
      if (m && link) {
        const g = link.data && 'preset' in link.data ? await gen() : null;
        const { doc, note } = linkDoc(store.getState().history.present, link, dataRef.current, t, m.docFromLink, g);
        // X1b-1a: a link that opens an example on an empty page is the page's start (as dispatchOpen), else one entry.
        const fresh = !store.getState().history.present.datasets.list.length && doc.datasets.list.length > 0;
        dispatch(fresh ? { type: 'load', doc } : { type: 'apply', doc, label: { key: 'fft.undo.link' } });
        bump();
        setLinkNote(note);
        if (link.openCompare) onOpenCompare();
        if (link.openTheory) onOpenTheory();
      }
      if (q.fs || q.f0 || q.n) {
        const cur = store.getState().history.present.setup;
        dispatch({
          type: 'setup',
          patch: { fs: q.fs ?? undefined, f0Hint: q.f0 ?? undefined, n: q.n ? Math.min(cur.n, Math.max(16, Math.round(q.n))) : undefined },
        });
      }
      if (link || q.fs || q.f0 || q.n) clearAddress();
    };
    void (async () => {
      try {
        let has = false;
        try {
          has = !!window.localStorage.getItem(FFT_STORAGE_KEYS.session);
        } catch {
          /* storage blocked: nothing to restore */
        }
        if (has) {
          // X1b-1b: a file only the worker held (over 4 MB) is read again from its kept file, with its wait.
          const k = await kv().ready;
          const r = await restoreSession(window.localStorage, k, k ? (meta) => rereadKept(k, meta) : undefined);
          if (!cancelled && r.ok === true) await takeRestored(r.restored);
        }
      } catch {
        /* a session that cannot be read is left alone; the page starts fresh */
      }
      const m = await reader;
      if (cancelled) return;
      await takeLink(m);
      if (cancelled) return;
      try {
        saver = startAutosave(store, { storage: window.localStorage, onError: (why) => why === 'quota' && setStorageFull(true), onState: saved.set });
      } catch {
        saver = null;
      }
      window.addEventListener('pagehide', flush);
      setReady(true);
      restored.done();
      kv(); // opened now, so a file opened later is copied into it at once
    })();
    return () => {
      cancelled = true;
      window.removeEventListener('pagehide', flush);
      saver?.flush();
      saver?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { ready, restored, saved, sessionNote, setSessionNote, linkNote, setLinkNote };
}
