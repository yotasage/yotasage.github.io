/**
 * Pure immutable Undo/Redo state history & Zoom View History stacks
 * for the Plotter & Waveform Viewer.
 */

import { SubplotConfig } from './types';

export interface HistoryStack<T> {
  past: T[];
  present: T;
  future: T[];
  limit: number;
}

export function createHistory<T>(initial: T, limit = 40): HistoryStack<T> {
  return { past: [], present: initial, future: [], limit };
}

export function pushHistory<T>(stack: HistoryStack<T>, next: T): HistoryStack<T> {
  if (Object.is(stack.present, next)) return stack;
  const past = [...stack.past, stack.present];
  if (past.length > stack.limit) past.shift();
  return { past, present: next, future: [], limit: stack.limit };
}

export function undoHistory<T>(stack: HistoryStack<T>): HistoryStack<T> {
  if (stack.past.length === 0) return stack;
  const prev = stack.past[stack.past.length - 1];
  const past = stack.past.slice(0, -1);
  return {
    past,
    present: prev,
    future: [stack.present, ...stack.future],
    limit: stack.limit,
  };
}

export function redoHistory<T>(stack: HistoryStack<T>): HistoryStack<T> {
  if (stack.future.length === 0) return stack;
  const next = stack.future[0];
  const future = stack.future.slice(1);
  return {
    past: [...stack.past, stack.present],
    present: next,
    future,
    limit: stack.limit,
  };
}

export function canUndo<T>(stack: HistoryStack<T>): boolean {
  return stack.past.length > 0;
}

export function canRedo<T>(stack: HistoryStack<T>): boolean {
  return stack.future.length > 0;
}

export type SubplotYLimitsMap = Record<number, [number, number]>;

export interface ZoomViewEntry {
  xLim: [number, number] | null;
  yLeftLim: [number, number] | null;
  yRightLim: [number, number] | null;
  subplotYLimits?: SubplotYLimitsMap | null;
  /** Per-subplot right Y limits (B2; absent in entries made before). */
  subplotYRightLimits?: SubplotYLimitsMap | null;
}

export interface ZoomHistory {
  entries: ZoomViewEntry[];
  index: number;
}

export function extractSubplotYLimits(
  subplotConfigs?: Record<number, SubplotConfig>
): SubplotYLimitsMap | null {
  if (!subplotConfigs) return null;
  const out: SubplotYLimitsMap = {};
  let count = 0;
  for (const [key, cfg] of Object.entries(subplotConfigs)) {
    const lim = cfg?.yLeftLim;
    if (
      lim &&
      Number.isFinite(lim[0]) &&
      Number.isFinite(lim[1]) &&
      lim[1] > lim[0]
    ) {
      out[Number(key)] = [lim[0], lim[1]];
      count++;
    }
  }
  return count > 0 ? out : null;
}

export function hasSubplotYLimits(subplotConfigs?: Record<number, SubplotConfig>): boolean {
  return extractSubplotYLimits(subplotConfigs) !== null;
}

/**
 * Return a new subplotConfigs map with every subplot's `yLeftLim` cleared
 * while preserving labels, height weights, and any other subplot settings.
 */
export function clearSubplotYLimits(
  subplotConfigs?: Record<number, SubplotConfig>
): Record<number, SubplotConfig> | undefined {
  if (!subplotConfigs) return undefined;
  const out: Record<number, SubplotConfig> = {};
  let count = 0;
  for (const [key, cfg] of Object.entries(subplotConfigs)) {
    if (!cfg) continue;
    const { yLeftLim: _removed, ...rest } = cfg;
    void _removed;
    if (Object.values(rest).some((v) => v !== undefined)) {
      out[Number(key)] = rest;
      count++;
    }
  }
  return count > 0 ? out : undefined;
}

/**
 * Apply a saved `subplotYLimits` snapshot onto `subplotConfigs`, clearing Y limits
 * on subplots absent from the snapshot while preserving labels and height weights.
 */
export function applySubplotYLimits(
  subplotConfigs: Record<number, SubplotConfig> | undefined,
  yLimits: SubplotYLimitsMap | null | undefined
): Record<number, SubplotConfig> | undefined {
  const base = clearSubplotYLimits(subplotConfigs) ?? {};
  const out: Record<number, SubplotConfig> = { ...base };
  if (yLimits) {
    for (const [key, lim] of Object.entries(yLimits)) {
      if (lim && Number.isFinite(lim[0]) && Number.isFinite(lim[1]) && lim[1] > lim[0]) {
        const idx = Number(key);
        out[idx] = { ...(out[idx] ?? {}), yLeftLim: [lim[0], lim[1]] };
      }
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function zoomEntryFromFigure(figure: {
  xLim: [number, number] | null;
  yLeftLim: [number, number] | null;
  yRightLim: [number, number] | null;
  subplotConfigs?: Record<number, SubplotConfig>;
}): ZoomViewEntry {
  return {
    xLim: figure.xLim,
    yLeftLim: figure.yLeftLim,
    yRightLim: figure.yRightLim,
    subplotYLimits: extractSubplotYLimits(figure.subplotConfigs),
  };
}

export function createZoomHistory(
  initial: ZoomViewEntry = { xLim: null, yLeftLim: null, yRightLim: null, subplotYLimits: null }
): ZoomHistory {
  return { entries: [initial], index: 0 };
}

function samePair(a: [number, number] | null, b: [number, number] | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return Math.abs(a[0] - b[0]) < 1e-18 && Math.abs(a[1] - b[1]) < 1e-18;
}

function sameSubplotYLimits(a?: SubplotYLimitsMap | null, b?: SubplotYLimitsMap | null): boolean {
  const keysA = a ? Object.keys(a) : [];
  const keysB = b ? Object.keys(b) : [];
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    const idx = Number(k);
    if (!samePair(a?.[idx] ?? null, b?.[idx] ?? null)) return false;
  }
  return true;
}

export function pushZoomView(history: ZoomHistory, next: ZoomViewEntry, limit = 30): ZoomHistory {
  const cur = history.entries[history.index];
  if (
    cur &&
    samePair(cur.xLim, next.xLim) &&
    samePair(cur.yLeftLim, next.yLeftLim) &&
    samePair(cur.yRightLim, next.yRightLim) &&
    sameSubplotYLimits(cur.subplotYLimits, next.subplotYLimits) &&
    sameSubplotYLimits(cur.subplotYRightLimits, next.subplotYRightLimits)
  ) {
    return history;
  }
  const sliced = history.entries.slice(0, history.index + 1);
  sliced.push(next);
  if (sliced.length > limit) sliced.shift();
  return { entries: sliced, index: sliced.length - 1 };
}

export function zoomBack(history: ZoomHistory): { history: ZoomHistory; entry: ZoomViewEntry | null } {
  if (history.index <= 0) return { history, entry: null };
  const nextIdx = history.index - 1;
  return {
    history: { entries: history.entries, index: nextIdx },
    entry: history.entries[nextIdx],
  };
}

export function zoomForward(history: ZoomHistory): { history: ZoomHistory; entry: ZoomViewEntry | null } {
  if (history.index >= history.entries.length - 1) return { history, entry: null };
  const nextIdx = history.index + 1;
  return {
    history: { entries: history.entries, index: nextIdx },
    entry: history.entries[nextIdx],
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Labelled undo with gestures (step B2, architecture §4, D3, D4). The plain stack above stays for the page until
// B2b moves it to `session.ts`.
// ---------------------------------------------------------------------------------------------------------------

/** What an undo entry did, as an i18n key with its parameters; the page translates it (D4, D37). */
export interface HistoryLabel {
  key: string;
  params?: Record<string, string | number>;
}

/** One undo step: the state before the edit and the label of the edit. */
export interface UndoEntry<T> {
  state: T;
  label: HistoryLabel;
}

export interface UndoStack<T> {
  /** Oldest first; the last entry is undone first. */
  past: UndoEntry<T>[];
  present: T;
  /** Next first; `future[0].state` is what Redo returns to. */
  future: UndoEntry<T>[];
  limit: number;
  /** The state at pointer-down of a running gesture, and its label; `null` when no gesture runs. */
  gesture: { base: T; label: HistoryLabel } | null;
}

/** Default history limit (architecture §4). */
export const UNDO_LIMIT = 100;

export function createUndoStack<T>(initial: T, limit = UNDO_LIMIT): UndoStack<T> {
  return { past: [], present: initial, future: [], limit: Math.max(1, limit), gesture: null };
}

/**
 * Structural equality for plain data (objects, arrays, numbers, strings; typed arrays by identity). Shared subtrees
 * compare by reference first, so an immutable update costs only the path that changed.
 */
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) return false;
  const aArr = Array.isArray(a);
  if (aArr !== Array.isArray(b)) return false;
  if (aArr) {
    const x = a as unknown[];
    const y = b as unknown[];
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (!sameData(x[i], y[i])) return false;
    return true;
  }
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  // A key holding `undefined` counts as absent, as it does once saved to JSON.
  let nx = 0;
  for (const k in x) {
    if (x[k] === undefined) continue;
    nx++;
    if (!sameData(x[k], y[k])) return false;
  }
  let ny = 0;
  for (const k in y) if (y[k] !== undefined) ny++;
  return nx === ny;
}

function pushEntry<T>(stack: UndoStack<T>, before: T, label: HistoryLabel, next: T): UndoStack<T> {
  const past = stack.past.length >= stack.limit ? stack.past.slice(stack.past.length - stack.limit + 1) : stack.past.slice();
  past.push({ state: before, label });
  return { past, present: next, future: [], limit: stack.limit, gesture: null };
}

/** Ends a running gesture: one entry if the state changed since pointer-down, none otherwise. */
export function commitGesture<T>(stack: UndoStack<T>, equals: (a: T, b: T) => boolean = sameData): UndoStack<T> {
  const g = stack.gesture;
  if (!g) return stack;
  if (equals(g.base, stack.present)) return { ...stack, present: g.base, gesture: null };
  return pushEntry(stack, g.base, g.label, stack.present);
}

/** Pointer-down on an editable item: remembers the present; nothing is pushed. A running gesture is committed first. */
export function beginGesture<T>(stack: UndoStack<T>, label: HistoryLabel, equals?: (a: T, b: T) => boolean): UndoStack<T> {
  const s = stack.gesture ? commitGesture(stack, equals) : stack;
  return { ...s, gesture: { base: s.present, label } };
}

/** A move during a gesture: replaces the present only. Ignored when no gesture runs (a stray move adds nothing). */
export function updateGesture<T>(stack: UndoStack<T>, next: T): UndoStack<T> {
  if (!stack.gesture || Object.is(next, stack.present)) return stack;
  return { ...stack, present: next };
}

/** Escape during a drag: back to the state at pointer-down, no entry. */
export function cancelGesture<T>(stack: UndoStack<T>): UndoStack<T> {
  const g = stack.gesture;
  if (!g) return stack;
  return { ...stack, present: g.base, gesture: null };
}

/** A plain edit: one labelled entry, none when nothing changed. A running gesture is committed first. */
export function pushEdit<T>(
  stack: UndoStack<T>,
  next: T,
  label: HistoryLabel,
  equals: (a: T, b: T) => boolean = sameData
): UndoStack<T> {
  const s = stack.gesture ? commitGesture(stack, equals) : stack;
  if (equals(s.present, next)) return s;
  return pushEntry(s, s.present, label, next);
}

/** Undo: the stack before the last edit and that edit's label. Undo during a gesture cancels the gesture. */
export function undoEdit<T>(stack: UndoStack<T>): { stack: UndoStack<T>; label: HistoryLabel | null } {
  if (stack.gesture) return { stack: cancelGesture(stack), label: stack.gesture.label };
  if (stack.past.length === 0) return { stack, label: null };
  const entry = stack.past[stack.past.length - 1];
  return {
    stack: {
      past: stack.past.slice(0, -1),
      present: entry.state,
      future: [{ state: stack.present, label: entry.label }, ...stack.future],
      limit: stack.limit,
      gesture: null,
    },
    label: entry.label,
  };
}

/** Redo: the stack after the next undone edit and its label. A running gesture is committed first. */
export function redoEdit<T>(
  stack: UndoStack<T>,
  equals?: (a: T, b: T) => boolean
): { stack: UndoStack<T>; label: HistoryLabel | null } {
  const s = stack.gesture ? commitGesture(stack, equals) : stack;
  if (s.future.length === 0) return { stack: s, label: null };
  const entry = s.future[0];
  return {
    stack: {
      past: [...s.past, { state: s.present, label: entry.label }],
      present: entry.state,
      future: s.future.slice(1),
      limit: s.limit,
      gesture: null,
    },
    label: entry.label,
  };
}

/** The label the Undo button's tooltip shows ("Undo Move marker M1"), `null` when there is nothing to undo. */
export function undoLabel<T>(stack: UndoStack<T>): HistoryLabel | null {
  return stack.gesture?.label ?? stack.past[stack.past.length - 1]?.label ?? null;
}

/** The label the Redo button's tooltip shows, `null` when there is nothing to redo. */
export function redoLabel<T>(stack: UndoStack<T>): HistoryLabel | null {
  return stack.gesture ? null : stack.future[0]?.label ?? null;
}
