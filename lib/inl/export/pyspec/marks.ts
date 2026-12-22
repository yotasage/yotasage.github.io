/**
 * K27c (BL598): markers on the charts without a code axis. A marker keeps one whole number (`MarkerNote.code`); on these
 * charts it is the key of a point on the chart's own terms, and the figure spec says so (`PyPanel.marks`, by trace), so
 * the page, the Export tab's drawn files and the Python and TikZ writers find a marker's point by one rule, as
 * markers.ts does for codes:
 *
 * - `code` (Noise, the Bits chart's residual): the code, drawn at its level or on the code axis;
 * - `visit` (Drift, the Auxiliary chart): the visit's middle in whole ms on its log's own clock, so it stays on the
 *   visit when settings move the visit's ends or put it in another trace (counted, left out): the visit whose span
 *   (`half`) holds the time is taken, first on the marker's trace and then on any other of the panel;
 * - `time` (Drift model): a time in whole ms on the log's own clock; between two points of the curve it is read off the line;
 * - `bit` (Bits): the bit's index, a thermometer segment's `SEGMENT_KEY` + its index;
 * - `tau` (Averaging): the block size m in readings, drawn at its averaging time.
 */
import type { MarkerPoint, MarkerSource } from '../../plot/annotate';
import { panelX, panelY, type ChartPanel } from '../../plot/frame';
import type { PyMarks, PyPanel } from './types';

/** Bits: a segment's key, after every bit's. */
export const SEGMENT_KEY = 1000;
export const bitKey = (c: { kind: string; index: number }): number => (c.kind === 'segment' ? SEGMENT_KEY + c.index : c.index);

/** Adds a series' marker points to its panel (none when the trace is hidden: `s` null). */
export function addMarks(p: PyPanel, s: { trace: string | null; look: { colour: string } } | null, m: Omit<PyMarks, 'colour'>): void {
  if (!s?.trace || !m.key.length) return;
  p.marks = { ...p.marks, [s.trace]: { ...m, colour: s.look.colour } };
}

/** The point of `key` on one trace: its index, or where a `time` falls between two points; null when it has none. */
function onTrace(M: PyMarks, key: number): { i: number; f: number } | null {
  const i = M.key.indexOf(key);
  if (i >= 0) return { i, f: 0 };
  if (M.of === 'time') {
    for (let k = 1; k < M.key.length; k++) if (M.key[k - 1] < key && key < M.key[k]) return { i: k - 1, f: (key - M.key[k - 1]) / (M.key[k] - M.key[k - 1]) };
    return null;
  }
  let best = -1;
  if (M.half) for (let k = 0; k < M.key.length; k++) if (Math.abs(M.key[k] - key) <= M.half[k] && (best < 0 || Math.abs(M.key[k] - key) < Math.abs(M.key[best] - key))) best = k;
  return best >= 0 ? { i: best, f: 0 } : null;
}

/** The traces a marker of `trace` may find its point on: its own, then for a visit the panel's others. */
function group(marks: Readonly<Record<string, PyMarks>>, trace: string): PyMarks[] {
  const own = Object.prototype.hasOwnProperty.call(marks, trace) ? marks[trace] : null;
  const visits = Object.entries(marks).filter(([id, m]) => id !== trace && m.of === 'visit').map(([, m]) => m);
  return own ? (own.of === 'visit' ? [own, ...visits] : [own]) : visits;
}

/** Where a marker's key is on the panel's traces as the spec has them (Python, TikZ). */
export function markPoint(marks: Readonly<Record<string, PyMarks>>, trace: string, key: number): { x: number; y: number; M: PyMarks; i: number } | null {
  for (const M of group(marks, trace)) {
    const at = onTrace(M, key);
    if (!at) continue;
    const mix = (a: readonly number[]) => (at.f ? a[at.i] + at.f * (a[at.i + 1] - a[at.i]) : a[at.i]);
    return { x: mix(M.x), y: mix(M.y), M, i: at.i };
  }
  return null;
}

/** The marker source over a chart's marks (`plain` colours left out, as in markers.ts `specMarkers`). */
export function marksSource(marks: Readonly<Record<string, PyMarks>>, plain: readonly string[] = []): MarkerSource {
  // Bits: a bar's place beside its category is set in px, so it is taken at the panel as drawn.
  const xOf = (M: PyMarks, i: number, x: number, p?: ChartPanel): number => (M.shift && p && p.x1 > p.x0 && p.w > 0 ? M.shift.at[i] + M.shift.by(p.w / (p.x1 - p.x0)) : x);
  const at = (trace: string, key: number, p?: ChartPanel): MarkerPoint | null => {
    const q = markPoint(marks, trace, key);
    if (!q) return null;
    const colour = q.M.colour && !plain.includes(q.M.colour) ? q.M.colour : undefined;
    return { x: xOf(q.M, q.i, q.x, p), y: q.y, value: q.y, ...(colour ? { colour } : {}) };
  };
  /** Every point a marker of `trace` can go to, in the order the arrow keys step through. */
  const points = (trace: string): Array<{ key: number; x: number; y: number; M: PyMarks; i: number }> =>
    group(marks, trace).flatMap((M) => M.key.map((key, i) => ({ key, x: M.x[i], y: M.y[i], M, i }))).sort((a, b) => a.x - b.x || a.key - b.key);
  const best = (trace: string, d: (q: ReturnType<typeof points>[number]) => number): number | null => {
    let key: number | null = null;
    let least = Infinity;
    for (const q of points(trace)) {
      const v = d(q);
      if (v < least) [least, key] = [v, q.key];
    }
    return key;
  };
  return {
    at,
    nearest: (trace, x) => best(trace, (q) => Math.abs(q.x - x)),
    // Along x as for codes; a cloud of points (`cloud`: the auxiliary value, the bars beside each other) by its distance.
    closest: (trace, p, px, py) => best(trace, (q) => {
      const dx = Math.abs(panelX(p, xOf(q.M, q.i, q.x, p)) - px);
      return q.M.cloud ? Math.hypot(dx, panelY(p, q.y) - py) : dx;
    }),
    step: (trace, key, dir, n) => {
      const all = points(trace);
      const now = markPoint(marks, trace, key);
      if (!all.length || !now) return null;
      let i = all.findIndex((q) => q.M === now.M && q.i === now.i);
      // Between two points of a curve the first step goes to the next one.
      if (now.x !== all[i].x && dir < 0) i++;
      const j = Math.max(0, Math.min(all.length - 1, i + dir * n));
      return all[j].key === key ? null : all[j].key;
    },
  };
}
