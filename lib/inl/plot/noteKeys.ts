/**
 * K14 (BL434): a chart's notes by keyboard, the plotter's rules (lib/plotter/canvasKeys.ts `nextCanvasItem`,
 * components/Plotter/useCanvasKeyboard.ts) on the analyser's notes: while the chart box has the focus, Tab and
 * Shift+Tab step through its notes in the order they are drawn (entering the box starts from the first, Shift+Tab from
 * the last; the focus leaves after the last), the arrow keys move the selected one by a pixel (Shift: 10) as one undo
 * entry per burst of keys, Enter or F2 edit its text. A code marker steps along its trace's codes with Left and Right
 * (Shift: 10 codes) and moves its label with Up and Down. Framework-free; components/Inl/ChartNotes.tsx drives it.
 */
import type { MarkerSource } from './annotate';

/** The arrow keys as (dx, dy) in screen px directions (y down). */
export const NOTE_ARROWS: Readonly<Record<string, readonly [number, number]>> = Object.freeze({
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
});

/** The step of an arrow key in px (Shift: 10), and in codes for a marker. */
export const noteStep = (shift: boolean): number => (shift ? 10 : 1);

/**
 * The note Tab (Shift+Tab with `back`) selects: `fresh` (the box just got the focus) the first (last); otherwise the
 * next, `null` for the box itself (Shift+Tab from the first: nothing selected), or `undefined` when the focus leaves
 * the box (Tab after the last, Shift+Tab with none selected), as the plotter's `nextCanvasItem`.
 */
export function nextNote(ids: readonly string[], current: string | null, back: boolean, fresh: boolean): string | null | undefined {
  if (!ids.length) return undefined;
  if (fresh) return back ? ids[ids.length - 1] : ids[0];
  const i = current ? ids.indexOf(current) : -1;
  if (back) return i > 0 ? ids[i - 1] : i === 0 ? null : undefined;
  return i + 1 < ids.length ? ids[i + 1] : undefined;
}

/** The code `n` codes with a point from `code` along `trace` (dir −1 or 1), or the last one found on the way; null when
 *  there is none that way (a source with keys of its own steps itself, `MarkerSource.step`). Codes are whole numbers; the search ends at the trace's farthest code. */
export function stepCode(source: MarkerSource, trace: string, code: number, dir: number, n: number): number | null {
  if (source.step) return Number.isFinite(code) ? source.step(trace, code, dir, n) : null;
  const lo = source.nearest(trace, -1e300);
  const hi = source.nearest(trace, 1e300);
  if (lo === null || hi === null || !Number.isFinite(code)) return null;
  const limit = Math.max(Math.abs(lo - code), Math.abs(hi - code));
  let found: number | null = null;
  let left = n;
  for (let k = 1; k <= limit && left > 0; k++) {
    const c = code + dir * k;
    if (source.at(trace, c)) {
      found = c;
      left--;
    }
  }
  return found;
}
