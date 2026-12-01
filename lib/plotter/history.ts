/**
 * Pure immutable Undo/Redo state history & Zoom View History stacks
 * for the Plotter & Waveform Viewer.
 */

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

export interface ZoomViewEntry {
  xLim: [number, number] | null;
  yLeftLim: [number, number] | null;
  yRightLim: [number, number] | null;
}

export interface ZoomHistory {
  entries: ZoomViewEntry[];
  index: number;
}

export function createZoomHistory(initial: ZoomViewEntry = { xLim: null, yLeftLim: null, yRightLim: null }): ZoomHistory {
  return { entries: [initial], index: 0 };
}

function samePair(a: [number, number] | null, b: [number, number] | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return Math.abs(a[0] - b[0]) < 1e-18 && Math.abs(a[1] - b[1]) < 1e-18;
}

export function pushZoomView(history: ZoomHistory, next: ZoomViewEntry, limit = 30): ZoomHistory {
  const cur = history.entries[history.index];
  if (
    cur &&
    samePair(cur.xLim, next.xLim) &&
    samePair(cur.yLeftLim, next.yLeftLim) &&
    samePair(cur.yRightLim, next.yRightLim)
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
