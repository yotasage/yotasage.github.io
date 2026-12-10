/**
 * Removed datasets kept for Undo (BL462, INL step W3b). "Remove file …" takes the dataset out of the page's list and
 * makes one undo entry for its traces; the dataset itself is held here, by that entry's label object (the stack keeps
 * the same `HistoryLabel` object through Undo, Redo and a gesture's commit), until the entry leaves the history.
 * While held, the data core keeps the dataset's samples, so Undo brings it back drawing. `reconcileHeld` is run after
 * every change of the history or the list: it puts a dataset back when its remove is undone, takes it out again on
 * Redo, and drops the record once the entry is gone (fallen off the history's cap, cleared by a new edit after Undo,
 * or a new workspace); a dropped dataset that is not in the list is then freed in the core. The page
 * (components/Plotter/usePlotterData.ts) loads this file on the first Remove and gives the core the held datasets
 * that are not in the list.
 */

import type { DatasetShell } from './data/shell';
import type { HistoryLabel, UndoStack } from './history';

export interface HeldDataset {
  /** The removed dataset's shell (the core keeps its samples while it is held). */
  shell: DatasetShell;
  /** Its place in the list when it was removed, where Undo puts it back. */
  index: number;
  /** The remove's undo label: found by identity in the stack. */
  label: HistoryLabel;
}

/** Where the entry with `label` (by identity) is: done (in the past or the running gesture), undone (in the future), gone. */
export function heldPlace(stack: UndoStack<unknown>, label: HistoryLabel): 'done' | 'undone' | 'gone' {
  if (stack.gesture?.label === label) return 'done';
  for (let i = stack.past.length - 1; i >= 0; i--) if (stack.past[i].label === label) return 'done';
  for (const e of stack.future) if (e.label === label) return 'undone';
  return 'gone';
}

/**
 * The list and the held records after the history `stack` (whose present names the shown traces): a dataset whose
 * remove is undone is in the list, one whose remove is done is not, and a record whose entry is gone is dropped (its
 * dataset put back first if the present's traces still draw it, as after a cancelled gesture). Returns the same
 * arrays when nothing changes.
 */
export function reconcileHeld(
  held: readonly HeldDataset[],
  datasets: DatasetShell[],
  stack: UndoStack<{ traces: ReadonlyArray<{ datasetId: string }> }>
): { held: readonly HeldDataset[]; datasets: DatasetShell[] } {
  if (held.length === 0) return { held, datasets };
  let list = datasets;
  let kept: HeldDataset[] | null = null;
  for (let i = 0; i < held.length; i++) {
    const h = held[i];
    const id = h.shell.id;
    const place = heldPlace(stack, h.label);
    const at = list.findIndex((d) => d.id === id);
    const want = place === 'undone' || (place === 'done' ? false : at >= 0 || stack.present.traces.some((tr) => tr.datasetId === id));
    if (want && at < 0) {
      const next = list.slice();
      next.splice(Math.min(h.index, next.length), 0, h.shell);
      list = next;
    } else if (!want && at >= 0) {
      list = list.filter((d) => d.id !== id);
    }
    if (place === 'gone') kept ??= held.slice(0, i);
    else kept?.push(h);
  }
  return { held: kept ?? held, datasets: list };
}

/** `reconcileHeld` with the page's state: sets what changed (usePlotterData.ts runs it in a layout effect). */
export function syncHeld(
  held: readonly HeldDataset[],
  datasets: DatasetShell[],
  stack: UndoStack<{ traces: ReadonlyArray<{ datasetId: string }> }>,
  setHeld: (held: readonly HeldDataset[]) => void,
  setDatasets: (datasets: DatasetShell[]) => void
): void {
  const next = reconcileHeld(held, datasets, stack);
  if (next.held !== held) setHeld(next.held);
  if (next.datasets !== datasets) setDatasets(next.datasets);
}
