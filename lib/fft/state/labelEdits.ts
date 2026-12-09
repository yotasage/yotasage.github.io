// U8c (D42), moved off the first load by U8d-1: the edits of the moved callouts. The page builds them here (the plot's
// scene chunk re-exports `labelEdit`; MarkersTable and Show ▾ reach it through `loadScene`) and dispatches the store's
// generic `edit` action, so the store's reducer (first load) carries no callout logic. Each is one undo entry with its
// words ("Move label {name}", "Reset label {name}", "Reset label places"), none for a no-op. Framework-free.

import type { HistoryLabel } from '../../plotter/history';
import { LABELS_MAX, LABEL_TABS, filterLabels, type FftDoc, type LabelOffset, type LabelTab } from './doc';
import { isLabelId, isLabelOffset } from './labelsCheck';
import { withLabels } from './marks';
import type { EditAction } from './store';

/** What a callout edit does. */
export type LabelAction =
  /** A callout of `tab` moved to `at` (its box's top-left minus its pin, CSS px); null: back in its place. */
  | { type: 'label'; tab: LabelTab; id: string; at: LabelOffset | null; label?: HistoryLabel }
  /** Callouts back in their places: `ids` (every one when absent) on `tab` (both tabs when absent). */
  | { type: 'labels'; tab?: LabelTab; ids?: readonly string[]; label?: HistoryLabel };

/** The document after a callout action; the same object when nothing changes (so no entry is made). */
export function applyLabelAction(doc: FftDoc, a: LabelAction): FftDoc {
  if (a.type === 'labels') return withLabels(doc, filterLabels(doc.labels, (tab, id) => (!!a.tab && tab !== a.tab) || (!!a.ids && !a.ids.includes(id))));
  if (!(LABEL_TABS as readonly string[]).includes(a.tab) || !isLabelId(a.id)) return doc;
  if (a.at === null) return withLabels(doc, filterLabels(doc.labels, (tab, id) => tab !== a.tab || id !== a.id));
  // isLabelId keeps the ids off Object.prototype's names.
  const rec = doc.labels?.[a.tab] ?? {};
  const was = rec[a.id];
  if (!isLabelOffset(a.at) || (was ? was[0] === a.at[0] && was[1] === a.at[1] : Object.keys(rec).length >= LABELS_MAX)) return doc;
  return withLabels(doc, { ...doc.labels, [a.tab]: { ...rec, [a.id]: [a.at[0], a.at[1]] } });
}

/**
 * The label of what an edit did to the moved callouts (none when nothing): one callout moved or put back,
 * `fft.undo.labelMove` / `fft.undo.labelReset` {name}, else `fft.undo.labelsReset`. A pinned marker's callout that went
 * with its marker is the marker's edit, not one of these. The page passes its own label with the callout's name; this
 * words the rest (a pinned marker by its id: "M1").
 */
export function labelsLabel(before: FftDoc, after: FftDoc): HistoryLabel | null {
  if (before.labels === after.labels) return null;
  const kept = new Set(after.markers.map((m) => m.id));
  const gone = new Set(before.markers.filter((m) => !kept.has(m.id)).map((m) => `pin-${m.id}`));
  const ids = new Set<string>();
  let moved = false;
  for (const tab of LABEL_TABS) {
    const b = before.labels?.[tab] ?? {};
    const a = after.labels?.[tab] ?? {};
    for (const id of new Set([...Object.keys(b), ...Object.keys(a)])) {
      if (gone.has(id)) continue;
      const x = b[id];
      const y = a[id];
      if (x && y && x[0] === y[0] && x[1] === y[1]) continue;
      ids.add(id);
      if (y) moved = true;
    }
  }
  if (ids.size === 0) return null;
  if (ids.size > 1) return { key: 'fft.undo.labelsReset' };
  const id = [...ids][0];
  return { key: moved ? 'fft.undo.labelMove' : 'fft.undo.labelReset', params: { name: id.startsWith('pin-') ? id.slice(4).toUpperCase() : id } };
}

const EDIT: HistoryLabel = Object.freeze({ key: 'fft.undo.edit' });

/** The store action of a callout edit: its own label, or the words of what it changed. */
export const labelEdit = (a: LabelAction): EditAction => ({
  type: 'edit',
  edit: (doc) => applyLabelAction(doc, a),
  label: a.label ?? ((before, after) => labelsLabel(before, after) ?? EDIT),
});
