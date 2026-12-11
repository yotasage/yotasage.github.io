// FFT U1c-2c (P48): the page's start, out of FftTool. D21 (P25): the saved session back (its files from IndexedDB,
// the examples made again), then a `#s=` link and the `?fs=&f0=&n=` bridge over it (one entry each, then off the
// address: P51), then the autosave on with `flush` on `pagehide`; the analysis, opened files and sends wait for this.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ParsedDataset } from '../../lib/fft/types';
import { applyDocAction, type DocAction, type FftStore } from '../../lib/fft/state/store';
import type { DatasetMeta } from '../../lib/fft/state/doc';
import type { ReadFix } from '../../lib/fft/data/open';
import type * as FpModule from '../../lib/fft/data/fingerprint';
import type * as LinkPendingModule from '../../lib/fft/state/linkPending';
import type { FftKv } from '../../lib/fft/state/storage';
import { parseSimSetupQuery } from '../../lib/fft/state/settings';
import { restoreSession, startAutosave, type Autosaver, type Restored, type SaveState } from '../../lib/fft/state/autosave';
import { FFT_STORAGE_KEYS } from '../../lib/fft/state/session';
import type * as LinkModule from '../../lib/fft/state/link';
import type { DecodedLink, LinkMatch } from '../../lib/fft/state/link';
import { clearAddress, linkDoc, loadPresetGen, pageHolds, rereadKept, restoredDoc, restoredNote } from './session';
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

/** The link's reader and (X2c-1) the pending link's parts, one chunk off the first load. */
type LinkMods = typeof LinkModule & typeof LinkPendingModule;
/** X2c-1: a settings link waiting for its file: the decoded link, its `#s=` text (kept in localStorage) and its module. */
interface PendingLink {
  link: DecodedLink & { data: Extract<DecodedLink['data'], { name: string }> };
  hash: string;
  m: LinkMods;
}
type OpenAction = Extract<DocAction, { type: 'openDataset' }>;

/** The `#s=` text of the address (only the link's own field), or null. */
const linkText = (hash: string): string | null => {
  const p = /(?:^#|&)s=([A-Za-z0-9_-]+)/.exec(hash)?.[1];
  return p ? `#s=${p}` : null;
};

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
  // X2c-1: the link waiting for its file (ref for the open, state for the page: X2c-2's start card reads `pendingLink`),
  // and whether the note offers "Use the link's settings anyway" (a file of the same name, or data that was not a file).
  const pendingRef = useRef<PendingLink | null>(null);
  const [pendingLink, setPendingLink] = useState<PendingLink['link']['data'] | null>(null);
  const [linkOffer, setLinkOffer] = useState(false);
  const tRef = useRef(t);
  tRef.current = t;
  const hold = useCallback((p: PendingLink | null) => {
    pendingRef.current = p;
    setPendingLink(p ? p.link.data : null);
    if (!p) setLinkOffer(false);
    try {
      if (p) p.m.writePendingLink(window.localStorage, p.hash);
      else window.localStorage.removeItem(FFT_STORAGE_KEYS.link);
    } catch {
      /* storage blocked: the link waits on this page only */
    }
  }, []);
  /** The note on a link that waits: the file it names (or that its data was not a file), and what was reset. */
  const waitNote = (link: PendingLink['link']) => {
    const tt = tRef.current;
    const d = link.data;
    const notes = [d.src
      ? tt('fft.link.noFile', { name: d.name, what: tt(`fft.link.src.${d.src}`) })
      : tt('fft.link.file', { name: d.name, rows: d.rows !== undefined ? tt('fft.link.rows', { rows: d.rows }) : '' })];
    if (link.problems.length) notes.push(tt('fft.link.problems', { fields: link.problems.join(', ') }));
    return notes.join(' ');
  };
  /** The note on a file of the link's name that is not its file: what differs. */
  const differsNote = (name: string, match: LinkMatch, link: PendingLink['link']) => {
    const tt = tRef.current;
    const parts = match.differs.filter((k) => k !== 'name').map((k) => tt(`fft.link.diff.${k}`, { rows: link.data.rows ?? '', bytes: link.data.bytes ?? '' }));
    return tt('fft.link.differs', { name, list: parts.join(', ') });
  };
  /**
   * X2c-1: a link that waits, read from the address (`fresh`: its setup and plot are applied now, one entry) or kept from
   * before a reload. When the session already holds its file, that dataset is selected and the link applied at once.
   */
  const takeWaiting = (m: LinkMods, link: PendingLink['link'], hash: string, fresh: boolean): string => {
    const doc = store.getState().history.present;
    const hit = link.data.src ? null : m.findLinkMatch(link, doc.datasets.list, m.linkMatches);
    if (hit?.match.kind === 'same') {
      const base = hit.meta.id === doc.datasets.activeId ? doc : applyDocAction(doc, { type: 'selectDataset', id: hit.meta.id });
      dispatch({ type: 'apply', doc: { ...base, ...m.linkFullDoc(base, link, m.docFromLink, hit.meta) }, label: { key: 'fft.undo.link' } });
      hold(null);
      return tRef.current('fft.link.selected', { name: hit.meta.name });
    }
    if (fresh) dispatch({ type: 'apply', doc: m.linkNowDoc(doc, link, m.docFromLink), label: { key: 'fft.undo.link' } });
    hold({ link, hash, m });
    if (link.data.src) setLinkOffer(true);
    return waitNote(link);
  };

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
    // U8d-2a: the link's reader (lib/fft/state/link.ts) is off the first load: fetched only for an address with `s=`
    // (X2c-1: or a link still waiting for its file, with lib/fft/state/linkPending.ts), beside the session's restore.
    let kept: string | null = null;
    try {
      kept = window.localStorage.getItem(FFT_STORAGE_KEYS.link);
    } catch {
      kept = null;
    }
    const fromAddress = /(?:^#|&)s=/.test(window.location.hash);
    const reader = fromAddress || kept
      ? Promise.all([
          // @ts-expect-error TS2835: no extension in import() (CLAUDE.md; components/Viewer3D/Viewer3D.tsx).
          import('../../lib/fft/state/link') as Promise<typeof LinkModule>,
          // @ts-expect-error TS2835: no extension in import() (CLAUDE.md; components/Viewer3D/Viewer3D.tsx).
          import('../../lib/fft/state/linkPending') as Promise<typeof LinkPendingModule>,
        ]).then(([a, b]): LinkMods => ({ ...a, ...b })).catch(() => null)
      : null;
    const takeLink = async (m: LinkMods | null) => {
      const link = fromAddress ? m?.decodeLink(window.location.hash) : null;
      const q = parseSimSetupQuery(window.location.search);
      const text = linkText(window.location.hash);
      if (m && link && m.linkWaits(link) && text) {
        setLinkNote(takeWaiting(m, link as PendingLink['link'], text, true));
        if (link.openCompare) onOpenCompare();
        if (link.openTheory) onOpenTheory();
      } else if (m && link) {
        if (pendingRef.current || kept) hold(null);
        const g = link.data && 'preset' in link.data ? await gen() : null;
        const { doc, note } = linkDoc(store.getState().history.present, link, dataRef.current, t, m.docFromLink, m.linkOwned, g);
        // X1b-1a: a link that opens an example on an empty page is the page's start (as dispatchOpen), else one entry.
        const fresh = !store.getState().history.present.datasets.list.length && doc.datasets.list.length > 0;
        dispatch(fresh ? { type: 'load', doc } : { type: 'apply', doc, label: { key: 'fft.undo.link' } });
        bump();
        setLinkNote(note);
        if (link.openCompare) onOpenCompare();
        if (link.openTheory) onOpenTheory();
      } else if (m && kept && !fromAddress) {
        // X2c-1: a link that waited when the page was left (its setup and plot are in the restored session).
        const text2 = m.readPendingLink(window.localStorage);
        const back = text2 ? m.decodeLink(text2) : null;
        if (back && text2 && m.linkWaits(back)) setLinkNote(takeWaiting(m, back as PendingLink['link'], text2, false));
        else hold(null);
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

  /**
   * X2c-1: called by the open (useFftOpen) before it dispatches `a`: when a waiting link's file is among the opened, the
   * open and every part of the link are one entry ("Open X with the link's settings"; the link's fs, N and Start win)
   * and true is returned. A file of the link's name that differs is opened as usual, and the note says what differs and
   * offers the link's settings anyway. `list` are the opened datasets (the page-held ones get a fingerprint here).
   */
  const linkOpen = useCallback(async (a: OpenAction, list: readonly ParsedDataset[]): Promise<boolean> => {
    const p = pendingRef.current;
    if (!p || p.link.data.src) return false;
    const metas: DatasetMeta[] = [a.meta, ...(a.more ?? [])];
    if (p.link.data.fp && metas.some((x) => !x.fp && x.name === p.link.data.name)) {
      try {
        // @ts-expect-error TS2835: no extension in import() (CLAUDE.md; components/Viewer3D/Viewer3D.tsx).
        const { fingerprint } = (await import('../../lib/fft/data/fingerprint')) as typeof FpModule;
        metas.forEach((x, i) => {
          const ds = list[i];
          if (!x.fp && ds && pageHolds(ds)) metas[i] = { ...x, fp: fingerprint(ds.data, ds.rows) };
        });
      } catch {
        /* matched by name, rows and size only */
      }
    }
    if (pendingRef.current !== p) return false;
    const hit = p.m.findLinkMatch(p.link, metas, p.m.linkMatches);
    if (!hit) return false;
    if (hit.match.kind !== 'same') {
      setLinkNote(differsNote(hit.meta.name, hit.match, p.link));
      setLinkOffer(true);
      return false;
    }
    const first = hit.meta;
    const action: OpenAction = { type: 'openDataset', meta: first, more: metas.filter((x) => x !== first) };
    const opened = applyDocAction(store.getState().history.present, action);
    dispatch({ type: 'apply', doc: { ...opened, ...p.m.linkFullDoc(opened, p.link, p.m.docFromLink, first) }, label: { key: 'fft.undo.linkOpen', params: { name: first.name } } });
    hold(null);
    setLinkNote(tRef.current('fft.link.opened', { name: first.name }));
    return true;
  }, [store, dispatch, hold]);

  /** X2c-1: "Use the link's settings anyway": every part of the waiting link on the active dataset, one entry. */
  const linkAnyway = useCallback(() => {
    const p = pendingRef.current;
    const doc = store.getState().history.present;
    const meta = doc.datasets.list.find((x) => x.id === doc.datasets.activeId);
    if (!p || !meta) return;
    dispatch({ type: 'apply', doc: p.m.linkFullDoc(doc, p.link, p.m.docFromLink, meta), label: { key: 'fft.undo.linkAnyway', params: { name: meta.name } } });
    hold(null);
    setLinkNote(null);
  }, [store, dispatch, hold]);

  /** X2c-2: the start card's dismiss: the waiting link is forgotten (also its kept copy, so a reload has none) and its note goes. */
  const forgetLink = useCallback(() => {
    hold(null);
    setLinkNote(null);
  }, [hold]);

  /** X2c-1: the read options the waiting link names for `file` (its name, and its size when the link has one). */
  const linkFix = useCallback((file: File): ReadFix | undefined => {
    const d = pendingRef.current?.link.data;
    return d?.fix && !d.src && d.name === file.name && (d.bytes === undefined || d.bytes === file.size) ? d.fix : undefined;
  }, []);

  return { ready, restored, saved, sessionNote, setSessionNote, linkNote, setLinkNote, pendingLink, linkOffer, linkOpen, linkAnyway, forgetLink, linkFix };
}
