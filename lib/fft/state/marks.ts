// U3a (ux.md §3 and §5): cursors A and B and the pinned markers in the document. Each sits on a bin of the document's
// `binGrid` (the spectrum it was placed on) and its frequency is derived (bin · df). A result on another grid (fs or N
// changed) shows them at the same frequency, re-binned by `marksOn`, and those past its last bin are left out with a
// note; the document itself is re-binned by the next edit of the marks, inside that edit's one undo entry, so undoing
// a setup change gives the marks back exactly. Framework-free: the store's reducer calls `applyMarkAction`, and
// `marksLabel` words their undo entries ("Cursor A: 12.300 kHz → 12.500 kHz", "Pin marker at 24.600 kHz").

import type { HistoryLabel } from '../../plotter/history';
import { fmtSi } from '../format';
import {
  DOC_LIMITS,
  LABELS_MAX,
  LABEL_TABS,
  checkBinGrid,
  cleanText,
  dropPinLabels,
  filterLabels,
  isId,
  isLabelId,
  isLabelOffset,
  type BinGrid,
  type CursorsDoc,
  type FftDoc,
  type FftLabels,
  type LabelOffset,
  type LabelTab,
  type Marker,
} from './doc';

export type CursorId = 'a' | 'b';

/** The document's edits of its marks; each is one undo entry (or a step of a running gesture: a drag). */
export type MarkAction =
  /** Places or moves cursor `which` to `bin` of `grid` (null: removes it) and makes it the active one. */
  | { type: 'cursor'; which: CursorId; bin: number | null; grid: BinGrid; label?: HistoryLabel }
  | { type: 'activeCursor'; which: CursorId; label?: HistoryLabel }
  /** Pins a marker at `bin` of `grid` (none when one is there already or 64 are pinned). */
  | { type: 'pinMarker'; bin: number; grid: BinGrid; name?: string; label?: HistoryLabel }
  /** A marker's name (empty or null: none). */
  | { type: 'renameMarker'; id: string; name: string | null; label?: HistoryLabel }
  | { type: 'removeMarker'; id: string; label?: HistoryLabel }
  /** Every marker at once (a list edit, "Remove all"). */
  | { type: 'markers'; markers: Marker[]; grid: BinGrid; label?: HistoryLabel }
  /** Both cursors at once. */
  | { type: 'cursors'; cursors: CursorsDoc; grid: BinGrid; label?: HistoryLabel }
  /** U8c (D42): a callout of `tab` moved to `at` (its box's top-left minus its pin, CSS px); null: back in its place. */
  | { type: 'label'; tab: LabelTab; id: string; at: LabelOffset | null; label?: HistoryLabel }
  /** U8c: callouts back in their places: `ids` (every one when absent) on `tab` (both tabs when absent). */
  | { type: 'labels'; tab?: LabelTab; ids?: readonly string[]; label?: HistoryLabel };

export const MARK_ACTIONS: readonly MarkAction['type'][] = ['cursor', 'activeCursor', 'pinMarker', 'renameMarker', 'removeMarker', 'markers', 'cursors', 'label', 'labels'];

/** `doc` with `labels` (undefined: the field left out, so a document without moved callouts is as it was). */
function withLabels(doc: FftDoc, labels: FftLabels | undefined): FftDoc {
  if (labels === doc.labels) return doc;
  const out = { ...doc };
  if (labels) out.labels = labels;
  else delete out.labels;
  return out;
}

/** `next` with the callouts of pinned markers not in `keep` (marker ids) dropped: a later pin may take a removed id. */
const keepPinLabels = (next: FftDoc, keep: ReadonlySet<string>): FftDoc => withLabels(next, dropPinLabels(next.labels, keep));

/** The document after a callout action; the same object when nothing changes (so no entry is made). */
function applyLabelAction(doc: FftDoc, a: Extract<MarkAction, { type: 'label' | 'labels' }>): FftDoc {
  if (a.type === 'labels') return withLabels(doc, filterLabels(doc.labels, (tab, id) => (!!a.tab && tab !== a.tab) || (!!a.ids && !a.ids.includes(id))));
  if (!(LABEL_TABS as readonly string[]).includes(a.tab) || !isLabelId(a.id)) return doc;
  if (a.at === null) return withLabels(doc, filterLabels(doc.labels, (tab, id) => tab !== a.tab || id !== a.id));
  // isLabelId keeps the ids off Object.prototype's names.
  const rec = doc.labels?.[a.tab] ?? {};
  const was = rec[a.id];
  if (!isLabelOffset(a.at) || (was ? was[0] === a.at[0] && was[1] === a.at[1] : Object.keys(rec).length >= LABELS_MAX)) return doc;
  return withLabels(doc, { ...doc.labels, [a.tab]: { ...rec, [a.id]: [a.at[0], a.at[1]] } });
}

export const sameGrid = (a: BinGrid | null, b: BinGrid | null): boolean => a === b || (!!a && !!b && a.df === b.df && a.bins === b.bins);

/** The bin of `to` at bin `k` of `from`'s frequency (nearest; halves up), or null past `to`'s last bin. */
export function rebin(k: number, from: BinGrid, to: BinGrid): number | null {
  const j = sameGrid(from, to) ? k : Math.round((k * from.df) / to.df);
  return j >= 0 && j < to.bins ? j : null;
}

/** The marks on a result's grid: re-binned to keep their frequency, those outside it named in `dropped` (the note). */
export interface MarksOnGrid {
  cursors: CursorsDoc;
  markers: Marker[];
  dropped: { cursors: CursorId[]; markers: Marker[] };
}

/** The document's cursors and markers on `grid` (the same objects when `grid` is the document's own). */
export function marksOn(doc: Pick<FftDoc, 'cursors' | 'markers' | 'binGrid'>, grid: BinGrid): MarksOnGrid {
  const from = doc.binGrid;
  if (!from || sameGrid(from, grid)) return { cursors: doc.cursors, markers: doc.markers, dropped: { cursors: [], markers: [] } };
  const cursors: CursorsDoc = { active: doc.cursors.active };
  const dropped: MarksOnGrid['dropped'] = { cursors: [], markers: [] };
  for (const w of ['a', 'b'] as const) {
    const k = doc.cursors[w];
    if (k === undefined) continue;
    const j = rebin(k, from, grid);
    if (j === null) dropped.cursors.push(w);
    else cursors[w] = j;
  }
  const markers: Marker[] = [];
  for (const m of doc.markers) {
    const j = rebin(m.bin, from, grid);
    if (j === null) dropped.markers.push(m);
    else markers.push(j === m.bin ? m : { ...m, bin: j });
  }
  return { cursors, markers, dropped };
}

/** The document with its marks on `grid` (re-binned, those outside dropped) and `binGrid` = `grid`. */
export function onGrid(doc: FftDoc, grid: BinGrid): FftDoc {
  if (sameGrid(doc.binGrid, grid)) return doc;
  const m = marksOn(doc, grid);
  return { ...doc, cursors: m.cursors, markers: m.markers, binGrid: { df: grid.df, bins: grid.bins } };
}

/** The next free marker id ("m1", "m2", …: one more than the highest). */
export function nextMarkerId(markers: readonly Marker[]): string {
  let top = 0;
  for (const m of markers) {
    const n = /^m(\d{1,9})$/.exec(m.id);
    if (n) top = Math.max(top, Number(n[1]));
  }
  return `m${top + 1}`;
}

const nameOf = (v: unknown): string | undefined => {
  const t = cleanText(v, DOC_LIMITS.label);
  return t && t.trim() ? t : undefined;
};

const sameCursors = (a: CursorsDoc, b: CursorsDoc) => a.a === b.a && a.b === b.b && a.active === b.active;

/**
 * The document after a mark action: on the action's grid (the marks re-binned, `onGrid`) with the edit made; the same
 * object when the edit changes nothing the visitor sees or is not valid (so no entry is made).
 */
export function applyMarkAction(doc: FftDoc, a: MarkAction): FftDoc {
  switch (a.type) {
    case 'cursor': {
      const grid = checkBinGrid(a.grid);
      if (!grid || (a.bin !== null && !(Number.isInteger(a.bin) && a.bin >= 0 && a.bin < grid.bins))) return doc;
      const d = onGrid(doc, grid);
      const cursors: CursorsDoc = { ...d.cursors, active: a.which };
      if (a.bin === null) delete cursors[a.which];
      else cursors[a.which] = a.bin;
      // Nothing to see changed: no entry (the document keeps its own grid).
      return sameCursors(cursors, d.cursors) ? doc : { ...d, cursors };
    }
    case 'activeCursor':
      return a.which === doc.cursors.active || (a.which !== 'a' && a.which !== 'b') ? doc : { ...doc, cursors: { ...doc.cursors, active: a.which } };
    case 'pinMarker': {
      const grid = checkBinGrid(a.grid);
      if (!grid || !(Number.isInteger(a.bin) && a.bin >= 0 && a.bin < grid.bins)) return doc;
      const d = onGrid(doc, grid);
      if (d.markers.length >= DOC_LIMITS.markers || d.markers.some((m) => m.bin === a.bin)) return doc;
      const m: Marker = { id: nextMarkerId(d.markers), bin: a.bin };
      const name = nameOf(a.name);
      if (name) m.name = name;
      return keepPinLabels({ ...d, markers: [...d.markers, m] }, new Set(d.markers.map((x) => x.id)));
    }
    case 'renameMarker': {
      const at = doc.markers.findIndex((m) => m.id === a.id);
      if (at < 0) return doc;
      const name = nameOf(a.name);
      const cur = doc.markers[at];
      if (name === cur.name) return doc;
      const next: Marker = { id: cur.id, bin: cur.bin };
      if (name) next.name = name;
      const markers = doc.markers.slice();
      markers[at] = next;
      return { ...doc, markers };
    }
    case 'removeMarker': {
      const markers = doc.markers.filter((m) => m.id !== a.id);
      // U8c: its moved callout goes in the same entry.
      return markers.length === doc.markers.length ? doc : keepPinLabels({ ...doc, markers }, new Set(markers.map((m) => m.id)));
    }
    case 'markers': {
      const grid = checkBinGrid(a.grid);
      if (!grid || !Array.isArray(a.markers)) return doc;
      const seen = new Set<string>();
      const markers: Marker[] = [];
      for (const raw of a.markers.slice(0, DOC_LIMITS.markers)) {
        if (!raw || !isId(raw.id) || seen.has(raw.id) || !(Number.isInteger(raw.bin) && raw.bin >= 0 && raw.bin < grid.bins)) continue;
        seen.add(raw.id);
        const m: Marker = { id: raw.id, bin: raw.bin };
        const name = nameOf(raw.name);
        if (name) m.name = name;
        markers.push(m);
      }
      const d = onGrid(doc, grid);
      return JSON.stringify(markers) === JSON.stringify(d.markers) ? doc : keepPinLabels({ ...d, markers }, seen);
    }
    case 'cursors': {
      const grid = checkBinGrid(a.grid);
      if (!grid || !a.cursors) return doc;
      const d = onGrid(doc, grid);
      const cursors: CursorsDoc = { active: a.cursors.active === 'b' ? 'b' : 'a' };
      for (const w of ['a', 'b'] as const) {
        const k = a.cursors[w];
        if (Number.isInteger(k) && (k as number) >= 0 && (k as number) < grid.bins) cursors[w] = k;
      }
      return sameCursors(cursors, d.cursors) ? doc : { ...d, cursors };
    }
    case 'label':
    case 'labels':
      return applyLabelAction(doc, a);
  }
}

/** A bin's frequency as a label shows it ("12.3 kHz"); "—" when not placed. */
export function binText(bin: number | undefined, grid: BinGrid | null): string {
  return bin === undefined || !grid ? '—' : fmtSi(bin * grid.df, 'Hz', 5);
}

const CURSOR_NAME: Record<CursorId, string> = { a: 'A', b: 'B' };

/**
 * The labels of what an edit did to the marks (none when they are the same once `before` is on `after`'s grid):
 * `fft.undo.cursor` {cursor, from, to}, `fft.undo.cursors` {count}, `fft.undo.cursorActive` {from, to},
 * `fft.undo.markerPin` {f}, `fft.undo.markerRename` {f, from, to}, `fft.undo.markerRemove` {f, name},
 * `fft.undo.markers` {count}.
 */
export function marksLabel(before: FftDoc, after: FftDoc): HistoryLabel[] {
  const out: HistoryLabel[] = [];
  const bg = before.binGrid;
  const ag = after.binGrid;
  const b0 = bg && ag ? marksOn(before, ag) : { cursors: before.cursors, markers: before.markers };
  const moved = (['a', 'b'] as const).filter((w) => b0.cursors[w] !== after.cursors[w]);
  if (moved.length === 1) {
    const w = moved[0];
    out.push({ key: 'fft.undo.cursor', params: { cursor: CURSOR_NAME[w], from: binText(before.cursors[w], bg), to: binText(after.cursors[w], ag) } });
  } else if (moved.length === 2) {
    out.push({ key: 'fft.undo.cursors', params: { count: (after.cursors.a !== undefined ? 1 : 0) + (after.cursors.b !== undefined ? 1 : 0) } });
  } else if (before.cursors.active !== after.cursors.active) {
    out.push({ key: 'fft.undo.cursorActive', params: { from: CURSOR_NAME[before.cursors.active], to: CURSOR_NAME[after.cursors.active] } });
  }
  if (JSON.stringify(b0.markers) !== JSON.stringify(after.markers)) {
    const was = new Map(b0.markers.map((m) => [m.id, m]));
    const now = new Map(after.markers.map((m) => [m.id, m]));
    const added = after.markers.filter((m) => !was.has(m.id));
    const removed = b0.markers.filter((m) => !now.has(m.id));
    const changed = after.markers.filter((m) => was.has(m.id) && JSON.stringify(was.get(m.id)) !== JSON.stringify(m));
    const one = added.length + removed.length + changed.length === 1;
    if (one && added.length) out.push({ key: 'fft.undo.markerPin', params: { f: binText(added[0].bin, ag) } });
    else if (one && removed.length) {
      const m = before.markers.find((x) => x.id === removed[0].id) ?? removed[0];
      out.push({ key: 'fft.undo.markerRemove', params: { f: binText(m.bin, bg), name: m.name ?? binText(m.bin, bg) } });
    } else if (one && changed[0].bin === was.get(changed[0].id)?.bin) {
      const m = changed[0];
      out.push({ key: 'fft.undo.markerRename', params: { f: binText(m.bin, ag), from: was.get(m.id)?.name ?? '—', to: m.name ?? '—' } });
    } else out.push({ key: 'fft.undo.markers', params: { count: after.markers.length } });
  }
  return out;
}
