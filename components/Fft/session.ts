// U1b (D21, P25, P27, P51): the FFT page's session restored on reload and a settings link read on load, as documents
// for the store; the samples the page needs go into its map by id.
import { useCallback, useRef, useState } from 'react';
import type { ParsedDataset, Setup } from '../../lib/fft/types';
import { BUILTIN_PRESETS, type BuiltinPresetId } from '../../lib/fft/data/presets';
import type * as PresetGen from '../../lib/fft/data/presetGen';
import { createDefaultSetup } from '../../lib/fft/metrics/setupDefaults';
import { metaOf, type FftDoc } from '../../lib/fft/state/doc';
import { applyDocAction, type DocAction, type FftStore } from '../../lib/fft/state/store';
import { referencedDatasetIds } from '../../lib/fft/state/history';
import { openFftKv, rememberDataset, type FftKv } from '../../lib/fft/state/storage';
import { heldOnlyByWorker } from '../../lib/fft/worker/client';
import type { Restored } from '../../lib/fft/state/autosave';
import type { DecodedLink, docFromLink } from '../../lib/fft/state/link';
import type { TFunc } from '../../lib/ui/i18n';

export const presetMeta = (ds: ParsedDataset, id: BuiltinPresetId) => metaOf(ds, 'preset', id);

/**
 * X1b-1a: opens datasets as one undo entry; on an empty page (the start screen) the open is the page's start instead,
 * with nothing to undo (as the example the page used to open with): Undo has no empty page to go back to, and the
 * Start button shows the start screen again.
 */
export function dispatchOpen(store: FftStore, a: Extract<DocAction, { type: 'openDataset' }>): void {
  const doc = store.getState().history.present;
  store.dispatch(doc.datasets.list.length ? a : { type: 'load', doc: applyDocAction(doc, a) });
}

/** X1b-1a: an example's generator, off the first load (lib/fft/data/presetGen.ts), fetched when an example is made. */
export type GenPreset = typeof PresetGen.generateBuiltinPreset;
export const loadPresetGen = (): Promise<GenPreset> =>
  // @ts-expect-error TS2835: no extension in import() (CLAUDE.md; components/Viewer3D/Viewer3D.tsx).
  (import('../../lib/fft/data/presetGen') as Promise<typeof PresetGen>).then((m) => m.generateBuiltinPreset);

/** The setup keys a link chose (those that differ from the defaults): they become the visitor's (D18). */
function chosenKeys(setup: Partial<Setup>): (keyof Setup)[] {
  const base = createDefaultSetup() as unknown as Record<string, unknown>;
  const cur = setup as Record<string, unknown>;
  return (Object.keys(cur) as (keyof Setup)[]).filter((k) => JSON.stringify(cur[k]) !== JSON.stringify(base[k]));
}

/**
 * The restored document: its kept files and the examples made again (by `gen`, given when the session names one) go
 * into `map`; a dataset without samples is taken out. X1b-1a: with none left the document has no dataset, and the
 * page shows the start screen (it no longer opens the example).
 */
export function restoredDoc(r: Restored, map: Map<string, ParsedDataset>, gen: GenPreset | null): FftDoc {
  for (const [id, ds] of r.datasets) map.set(id, ds);
  for (const p of r.presets) {
    if (!gen) break;
    const ds = gen(p.presetId);
    map.set(p.id, ds.id === p.id ? ds : { ...ds, id: p.id });
  }
  let doc: FftDoc = r.state.history.present;
  const usable = doc.datasets.list.filter((m) => map.has(m.id));
  if (usable.length !== doc.datasets.list.length) {
    const ids = new Set(usable.map((m) => m.id));
    const d = doc.datasets;
    const activeId = d.activeId && ids.has(d.activeId) ? d.activeId : (usable[usable.length - 1]?.id ?? null);
    doc = { ...doc, datasets: { list: usable, activeId, compareIds: d.compareIds.filter((id) => ids.has(id)) } };
  }
  return doc;
}

/** What the restored session could not bring back, worded (null when everything came back). */
export function restoredNote(r: Restored, t: TFunc): string | null {
  const notes: string[] = [];
  if (r.lost.length) notes.push(t('fft.session.lost', { list: r.lost.map((l) => l.name).join(', ') }));
  if (r.problems.length) notes.push(t('fft.session.problems', { fields: r.problems.join(', ') }));
  return notes.length ? notes.join(' ') : null;
}

/**
 * The document a `#s=` link gives (one entry, `fft.undo.link`): a link made with an example opens it, its setup's
 * chosen fields become the visitor's; the note says which data the link meant (a link holds no samples). U8d-2a:
 * `fromLink` is lib/fft/state/link.ts `docFromLink` (that module is off the first load, ./useFftSession); X1b-1a: `gen`
 * makes the example (given when the link names one).
 */
export function linkDoc(base: FftDoc, link: DecodedLink, map: Map<string, ParsedDataset>, t: TFunc, fromLink: typeof docFromLink, gen: GenPreset | null): { doc: FftDoc; note: string | null } {
  const notes: string[] = [];
  if (link.data && 'preset' in link.data && (gen || map.has(`preset-${link.data.preset}`))) {
    const id = link.data.preset;
    const pid = `preset-${id}`;
    const ds = map.get(pid) ?? gen!(id);
    map.set(pid, ds);
    base = applyDocAction(base, base.datasets.list.some((m) => m.id === pid) ? { type: 'selectDataset', id: pid } : { type: 'openDataset', meta: presetMeta(ds, id) });
    notes.push(t('fft.link.preset', { name: BUILTIN_PRESETS.some((b) => b.id === id) ? t(`fft.preset.${id}`) : id }));
  } else if (link.data && 'name' in link.data) {
    const rows = link.data.rows;
    notes.push(t('fft.link.file', { name: link.data.name, rows: rows !== undefined ? t('fft.link.rows', { rows }) : '' }));
  }
  if (link.problems.length) notes.push(t('fft.link.problems', { fields: link.problems.join(', ') }));
  const owned = [...new Set([...base.owned, ...chosenKeys(link.setup)])];
  return { doc: { ...base, ...fromLink(base, link), owned, followed: {} }, note: notes.length ? notes.join(' ') : null };
}

/** P51: the link and the `?fs=&f0=&n=` bridge are read once; the address keeps neither, so a reload restores the session. */
export function clearAddress(): void {
  const url = new URL(window.location.href);
  for (const k of ['fs', 'f0', 'n']) url.searchParams.delete(k);
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);
}

/** The page holds every sample of `ds` (not only the worker), so it can be kept in IndexedDB. */
export const pageHolds = (ds: ParsedDataset) => ds.data.length > 0 && ds.data.every((c) => c.length === ds.rows) && !heldOnlyByWorker(ds);

type KvSlot = { kv: FftKv | null; ready: Promise<FftKv | null> };

/**
 * D21: files are kept in IndexedDB (the session's own and the recent list) when the page holds their samples; a file
 * only the worker holds (over 4 MB, read there) cannot be kept, which is said once per file (`notKept`).
 */
export function useKeptFiles(store: FftStore) {
  const [notKept, setNotKept] = useState<string[]>([]);
  const said = useRef(new Set<string>());
  const [storageFull, setStorageFull] = useState(false);
  const slotRef = useRef<KvSlot | null>(null);
  const kv = useCallback((): KvSlot => {
    if (!slotRef.current) {
      const slot: KvSlot = { kv: null, ready: Promise.resolve(null) };
      slot.ready = openFftKv().then((k) => (slot.kv = k)).catch(() => null);
      slotRef.current = slot;
    }
    return slotRef.current;
  }, []);
  const remember = useCallback((list: ParsedDataset[]) => {
    const big: string[] = [];
    for (const ds of list) {
      if (!pageHolds(ds)) {
        if (!said.current.has(ds.name)) big.push(ds.name);
        continue;
      }
      // With the database open the samples are copied at once, before an analysis may move them to the worker.
      const save = (k: FftKv | null) => {
        if (k) void rememberDataset(k, ds, { keep: referencedDatasetIds(store.getState().history) }).catch(() => setStorageFull(true));
      };
      const slot = kv();
      if (slot.kv) save(slot.kv);
      else void slot.ready.then(save);
    }
    if (big.length) {
      for (const n of big) said.current.add(n);
      setNotKept((prev) => [...prev, ...big]);
    }
  }, [kv, store]);
  return { kv, remember, notKept, setNotKept, storageFull, setStorageFull };
}
