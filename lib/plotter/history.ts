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
    sameSubplotYLimits(cur.subplotYLimits, next.subplotYLimits)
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
