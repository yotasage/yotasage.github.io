// U1b (D21, P25, P27, P51): the FFT page's session restored on reload and a settings link read on load, as documents
// for the store; the samples the page needs go into its map by id.
import { useCallback, useRef, useState } from 'react';
import type { ParsedDataset } from '../../lib/fft/types';
import { BUILTIN_PRESETS, type BuiltinPresetId } from '../../lib/fft/data/presets';
import type * as PresetGen from '../../lib/fft/data/presetGen';
import type { linkOwned } from '../../lib/fft/state/linkPending';
import { metaOf, type FftDoc } from '../../lib/fft/state/doc';
import { applyDocAction, type DocAction, type FftStore } from '../../lib/fft/state/store';
import { referencedDatasetIds } from '../../lib/fft/state/history';
import { FILES, openFftKv, saveDataset, type FftKv } from '../../lib/fft/state/storage';
import type * as RecentModule from '../../lib/fft/state/recent';
import type * as ThumbModule from '../../lib/fft/recentThumb';
import { heldOnlyByWorker, readFileAsync } from '../../lib/fft/worker/client';
import type * as OpenModule from '../../lib/fft/data/open';
import type { OpenUnit, ReadFix } from '../../lib/fft/data/open';
import { fftWaits } from '../../lib/fft/waits';
import type { AnalysisResult } from '../../lib/fft/types';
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
 * makes the example (given when the link names one); X2c-1: `owned` is lib/fft/state/linkPending.ts `linkOwned`.
 */
export function linkDoc(base: FftDoc, link: DecodedLink, map: Map<string, ParsedDataset>, t: TFunc, fromLink: typeof docFromLink, owned: typeof linkOwned, gen: GenPreset | null): { doc: FftDoc; note: string | null } {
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
  // X2c-1: a v3 link's own `owned` (an automatic choice stays automatic); v1 and v2 own the fields they chose.
  return { doc: { ...base, ...fromLink(base, link), owned: owned(base, link), followed: {} }, note: notes.length ? notes.join(' ') : null };
}

/** P51: the link and the `?fs=&f0=&n=` bridge are read once; the address keeps neither, so a reload restores the session. */
export function clearAddress(): void {
  const url = new URL(window.location.href);
  for (const k of ['fs', 'f0', 'n']) url.searchParams.delete(k);
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);
}

/** The page holds every sample of `ds` (not only the worker), so its samples can be kept in IndexedDB. */
export const pageHolds = (ds: ParsedDataset) => ds.data.length > 0 && ds.data.every((c) => c.length === ds.rows) && !heldOnlyByWorker(ds);

/** X1b-1b: the recent files' store (lib/fft/state/recent.ts), off the first load: fetched when a file is kept or read back. */
export const loadRecentModule = (): Promise<typeof RecentModule> =>
  // @ts-expect-error TS2835: no extension in import() (CLAUDE.md; components/Viewer3D/Viewer3D.tsx).
  import('../../lib/fft/state/recent') as Promise<typeof RecentModule>;

/**
 * X2b-1b: the readers' dispatcher (lib/fft/data/open.ts: pairing, pasted text, read problems and their fixes), loaded on
 * the first file, paste or kept file read and when the page is idle (useFftOpen), off the first load (B-JS).
 */
export const loadOpen = (): Promise<typeof OpenModule> =>
  // @ts-expect-error TS2835: no extension in import() (CLAUDE.md; components/Viewer3D/Viewer3D.tsx).
  import('../../lib/fft/data/open');

/**
 * O3c: a file read in the analysis worker with its wait, "Reading X (40 MB)" with the bytes read, cancellable (× on the
 * wait sets `abort.aborted`). Throws what the read throws.
 */
export async function readWaited(unit: OpenUnit, id: string, fix: ReadFix | undefined, at = { index: 1, count: 1 }, abort = { aborted: false }): Promise<ParsedDataset> {
  const f = unit.file;
  const wait = fftWaits.begin(
    { kind: 'read', name: f.name, bytes: f.size + (unit.companion?.size ?? 0), index: at.index, count: at.count },
    { cancel: () => void (abort.aborted = true) },
  );
  try {
    return await readFileAsync(unit, id, { onBytes: (read, total) => wait.progress(total > 0 ? read / total : null, { n: read, of: total, unit: 'bytes' }), signal: abort }, fix);
  } finally {
    wait.end();
  }
}

/**
 * X1b-1b (notes-X1a.md §4): a session dataset whose samples are not kept (a file only the worker held, over 4 MB) is
 * read again from its kept file (store `files`, key = the dataset id) with its wait and its fix, under the same id;
 * null when there is no such file, it fails its check or the read fails (the dataset is then lost, as before).
 */
export async function rereadKept(kv: FftKv, meta: { id: string; name: string }): Promise<ParsedDataset | null> {
  try {
    const raw = await kv.get(FILES, meta.id);
    if (raw === undefined) return null;
    const c = (await loadRecentModule()).checkStoredFile(raw);
    if (c.ok === false) return null;
    const r = c.value;
    const file = new File([r.blob], r.name, { lastModified: r.lastModified, type: r.blob.type });
    if (r.pasted) return await (await loadOpen()).openText(await file.text(), meta.name, meta.id, r.fix);
    const unit: OpenUnit = r.companion ? { file, companion: new File([r.companion.blob], r.companion.name, { type: r.companion.blob.type }) } : { file };
    return await readWaited(unit, meta.id, r.fix);
  } catch {
    return null;
  }
}

/** X1b-1b: the file a dataset was read from, kept as a recent file (none for a plotter's send). */
export interface KeptSource {
  file: File;
  companion?: File | null;
  fix?: ReadFix;
  /** Pasted text, kept as a text file and read again as pasted text. */
  pasted?: boolean;
}

type KvSlot = { kv: FftKv | null; ready: Promise<FftKv | null> };

/** The signal channels of a dataset (its columns without the time column). */
const channelsOf = (ds: ParsedDataset) => Math.max(1, ds.columns.length - (ds.defaultTimeCol !== null ? 1 : 0));

/**
 * D21, X1b-1b: every file opened is kept in IndexedDB as a recent file (the file itself, lib/fft/state/recent.ts, also
 * a file only the worker holds), and the samples the page holds are kept besides for a fast restore. A file over
 * 256 MiB is not kept, which is said once per file (`notKept`); a full storage says so (`storageFull`). The writes are
 * made one after another, so files opened together do not write the list over each other. `thumb` sets a remembered
 * file's thumbnail from its first result.
 */
export function useKeptFiles(store: FftStore) {
  const [notKept, setNotKept] = useState<string[]>([]);
  const said = useRef(new Set<string>());
  const [storageFull, setStorageFull] = useState(false);
  const slotRef = useRef<KvSlot | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  /** Files remembered on this page whose first result has not given a thumbnail yet, with their write. */
  const pending = useRef(new Map<string, Promise<unknown>>());
  /** X2c-1: how each file opened on this page was read (a settings link carries the active file's). */
  const fixes = useRef(new Map<string, ReadFix | undefined>());
  const kv = useCallback((): KvSlot => {
    if (!slotRef.current) {
      const slot: KvSlot = { kv: null, ready: Promise.resolve(null) };
      slot.ready = openFftKv().then((k) => (slot.kv = k)).catch(() => null);
      slotRef.current = slot;
    }
    return slotRef.current;
  }, []);
  const remember = useCallback((list: ParsedDataset[], sources?: readonly (KeptSource | undefined)[]) => {
    const keep = () => referencedDatasetIds(store.getState().history);
    const tooBig = (name: string) => {
      if (said.current.has(name)) return;
      said.current.add(name);
      setNotKept((prev) => [...prev, name]);
    };
    list.forEach((ds, i) => {
      const src = sources?.[i];
      if (src) fixes.current.set(ds.id, src.fix);
      const holds = pageHolds(ds);
      if (!holds && !src) return;
      const work = async (k: FftKv | null) => {
        if (!k) return;
        // With the database open the samples are copied at once, before an analysis may move them to the worker.
        const saved = holds ? saveDataset(k, ds).catch(() => setStorageFull(true)) : null;
        if (!src) return saved;
        const m = await loadRecentModule();
        const run = () =>
          m.rememberFile(k, ds, src.file, { companion: src.companion ?? null, fix: src.fix, pasted: src.pasted, channels: channelsOf(ds), fs: ds.defaultFs, keep: keep() });
        const r = await (queue.current = queue.current.then(run, run));
        await saved;
        if (r.ok === false) {
          if (r.reason === 'fft-not-kept') tooBig(ds.name);
          else setStorageFull(true);
        }
      };
      const slot = kv();
      const done = (slot.kv ? work(slot.kv) : slot.ready.then(work)).catch(() => setStorageFull(true));
      if (src) pending.current.set(ds.id, done);
    });
  }, [kv, store]);
  const thumb = useCallback((id: string, result: AnalysisResult) => {
    const done = pending.current.get(id);
    if (!done) return;
    pending.current.delete(id);
    // @ts-expect-error TS2835: no extension in import() (CLAUDE.md; components/Viewer3D/Viewer3D.tsx).
    const th = import('../../lib/fft/recentThumb') as Promise<typeof ThumbModule>;
    void Promise.all([th, loadRecentModule(), kv().ready, done])
      .then(([t, m, k]) => {
        if (!k) return;
        const bytes = t.spectrumThumb(t.thumbSeries(result.spectrum));
        const run = () => m.setRecentThumb(k, id, bytes);
        return (queue.current = queue.current.then(run, run));
      })
      .catch(() => {});
  }, [kv]);
  /** X2c-1: the read options of dataset `id`: this page's, else its kept file's (a restored session), else none. */
  const fixOf = useCallback(async (id: string): Promise<ReadFix | undefined> => {
    if (fixes.current.has(id)) return fixes.current.get(id);
    try {
      const k = await kv().ready;
      const r = k ? await (await loadRecentModule()).loadRecentFile(k, id) : null;
      return r?.ok ? r.value.fix : undefined;
    } catch {
      return undefined;
    }
  }, [kv]);
  return { kv, remember, thumb, fixOf, notKept, setNotKept, storageFull, setStorageFull };
}
