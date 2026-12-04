/**
 * Undo labels for the page's figure edits and the items an Undo or Redo touched (D4, D37; step B2b).
 *
 * Panels hand the page plain `FigureConfig` patches; `figurePatchLabel` names such a patch from what it changes
 * (a marker added, two items deleted, a region edited, …) so every edit has a label without each panel naming its
 * own. `changedCanvasItems` finds the markers, annotations and regions that differ between two documents, which the
 * page flashes after Undo and Redo. Framework-free.
 */

import type { HistoryLabel } from './history';
import type { SelectedCanvasItem } from './overlayRenderer';
import { PointerDragKind, dragLabel, editLabel } from './session';
import type { FigureConfig, PlotAnnotation, PlotMarker, ShadedSpanItem } from './types';

type Item = PlotMarker | PlotAnnotation | ShadedSpanItem;

const LIMIT_KEYS = new Set(['xLim', 'yLeftLim', 'yRightLim', 'homeXLim', 'homeYLeftLim']);

function itemName(item: Item): string {
  if ('label' in item && item.label) return item.label;
  if ('text' in item && item.text) return item.text.length > 24 ? `${item.text.slice(0, 23)}…` : item.text;
  return '';
}

interface ListDiff<T> {
  added: T[];
  removed: T[];
  edited: T[];
}

function diffList<T extends { id: string }>(prev: readonly T[] | undefined, next: readonly T[] | undefined): ListDiff<T> {
  const before = prev ?? [];
  const after = next ?? [];
  if (before === after) return { added: [], removed: [], edited: [] };
  const byId = new Map<string, T>();
  for (const it of before) byId.set(it.id, it);
  const added: T[] = [];
  const edited: T[] = [];
  const seen = new Set<string>();
  for (const it of after) {
    seen.add(it.id);
    const old = byId.get(it.id);
    if (!old) added.push(it);
    else if (old !== it && JSON.stringify(old) !== JSON.stringify(it)) edited.push(it);
  }
  const removed = before.filter((it) => !seen.has(it.id));
  return { added, removed, edited };
}

/** The label of a `FigureConfig` patch applied to `prev` (the merged figure the panel saw). */
export function figurePatchLabel(prev: FigureConfig, patch: Partial<FigureConfig>): HistoryLabel {
  const markers = 'markers' in patch ? diffList(prev.markers, patch.markers) : null;
  const annots = 'annotations' in patch ? diffList(prev.annotations, patch.annotations) : null;
  const spans = 'spans' in patch ? diffList(prev.spans, patch.spans) : null;

  const removed: Item[] = [...(markers?.removed ?? []), ...(annots?.removed ?? []), ...(spans?.removed ?? [])];
  if (removed.length > 1) return editLabel('plotter.edit.deleteItems', { count: removed.length });
  if (removed.length === 1) return editLabel('plotter.edit.deleteItem', { name: itemName(removed[0]) });

  if (markers && markers.added.length > 1) return editLabel('plotter.edit.addMarkers', { count: markers.added.length });
  if (markers && markers.added.length === 1) return editLabel('plotter.edit.addMarker', { name: markers.added[0].label });
  if (annots && annots.added.length > 0) {
    return editLabel(annots.added[0].kind === 'arrow' ? 'plotter.edit.addArrow' : 'plotter.edit.addTextBox');
  }
  if (spans && spans.added.length > 0) return editLabel('plotter.edit.addSpan', { name: spans.added[0].label });

  if (markers && markers.edited.length > 0) return editLabel('plotter.edit.editMarker', { name: markers.edited[0].label });
  if (annots && annots.edited.length > 0) return editLabel('plotter.edit.editAnnotation');
  if (spans && spans.edited.length > 0) return editLabel('plotter.edit.editSpan', { name: spans.edited[0].label });

  const keys = Object.keys(patch);
  if (keys.length > 0 && keys.every((k) => k === 'legendOffset')) return editLabel('plotter.edit.moveLegend');
  if (keys.some((k) => LIMIT_KEYS.has(k))) return editLabel('plotter.edit.setLimits');
  return editLabel('plotter.edit.figure');
}

/** The canvas items (markers, annotations, regions) that differ between two figures, for the D37 flash. */
export function changedCanvasItems(a: FigureConfig | undefined, b: FigureConfig | undefined): SelectedCanvasItem[] {
  if (!a || !b || a === b) return [];
  const out: SelectedCanvasItem[] = [];
  const collect = (kind: SelectedCanvasItem['kind'], d: ListDiff<{ id: string }>) => {
    // Items present after the step flash; removed ones are gone and cannot.
    for (const it of [...d.added, ...d.edited]) out.push({ kind, id: it.id });
  };
  collect('marker', diffList(a.markers, b.markers));
  collect('annotation', diffList(a.annotations, b.annotations));
  collect('span', diffList(a.spans, b.spans));
  return out;
}

/** The undo label of a canvas gesture at pointer-down, named after its marker or region. */
export function gestureLabel(kind: PointerDragKind, id: string | null, figure: FigureConfig): HistoryLabel | null {
  const name =
    kind === 'markerPin' || kind === 'markerLabel'
      ? figure.markers.find((m) => m.id === id)?.label
      : kind === 'spanEdge' || kind === 'spanBody'
        ? figure.spans.find((sp) => sp.id === id)?.label
        : undefined;
  return dragLabel(kind, { name: name ?? '' });
}
