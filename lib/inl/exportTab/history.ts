/**
 * E1 (D82): a labelled undo stack, generic over the state it keeps (the Export tab keeps `ExportDoc`s). Pure and
 * immutable: every call returns a new stack. `record` keeps the state before an edit with the edit's label (at most
 * `limit` entries, 100 by default; the oldest dropped) and clears the redo side; `undo` and `redo` swap the current
 * state with the top of one side. An optional merge key folds a run of edits (typing in a field, dragging a slider)
 * into one entry: an edit with the same key as the entry on top keeps that entry's older state.
 * Part of the tab's shell (D95).
 */

export interface HistoryEntry<T> {
  state: T;
  label: string;
  merge?: string;
}

export interface History<T> {
  /** Oldest first; the last is undone next. */
  past: readonly HistoryEntry<T>[];
  /** Nearest first. */
  future: readonly HistoryEntry<T>[];
  limit: number;
}

export const HISTORY_LIMIT = 100;

export const emptyHistory = <T>(limit: number = HISTORY_LIMIT): History<T> => ({ past: [], future: [], limit: Math.max(1, Math.floor(limit)) });

/** `h` after an edit labelled `label` that turned `before` into a new state. */
export function record<T>(h: History<T>, before: T, label: string, merge?: string): History<T> {
  const top = h.past[h.past.length - 1];
  if (merge !== undefined && top && top.merge === merge && h.future.length === 0) return h;
  const past = h.past.length >= h.limit ? h.past.slice(h.past.length - h.limit + 1) : h.past.slice();
  past.push(merge === undefined ? { state: before, label } : { state: before, label, merge });
  return { past, future: [], limit: h.limit };
}

export const canUndo = <T>(h: History<T>): boolean => h.past.length > 0;
export const canRedo = <T>(h: History<T>): boolean => h.future.length > 0;
/** The label Undo would undo, or null. */
export const undoLabel = <T>(h: History<T>): string | null => h.past[h.past.length - 1]?.label ?? null;
/** The label Redo would redo, or null. */
export const redoLabel = <T>(h: History<T>): string | null => h.future[0]?.label ?? null;

/** Undo from `current`: the state to show, the stack after and the label undone; null when there is nothing. */
export function undo<T>(h: History<T>, current: T): { state: T; history: History<T>; label: string } | null {
  const top = h.past[h.past.length - 1];
  if (!top) return null;
  return { state: top.state, label: top.label, history: { past: h.past.slice(0, -1), future: [{ state: current, label: top.label }, ...h.future], limit: h.limit } };
}

/** Redo from `current`; null when there is nothing. */
export function redo<T>(h: History<T>, current: T): { state: T; history: History<T>; label: string } | null {
  const top = h.future[0];
  if (!top) return null;
  return { state: top.state, label: top.label, history: { past: [...h.past, { state: current, label: top.label }], future: h.future.slice(1), limit: h.limit } };
}
