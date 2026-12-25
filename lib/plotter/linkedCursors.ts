/**
 * Linked cursors across lanes (N3, ux.md §7): with two or more analog lanes of a time plot stacked on one X axis, the
 * vertical A and B cursors already span every lane; here each lane gets its own values at each cursor, as tags beside
 * the cursor line at the trace's height in the trace's colour (with a dot where the line crosses the trace), and the
 * dock gets each lane's deltas. Framework-free: the page's overlay (engine.ts) and the exports' display list
 * (scene/displayOverlay.ts) both place the tags with `layoutLaneTags`, so PNG, SVG and PDF show what the canvas shows.
 *
 * Rules (notes-N3.md): every visible analog trace of a lane gets a tag at each cursor while the lane's height holds them
 * (`BADGE_H` + 2 px each; the first lane keeps the cursor pills' 18 px free); a lane too low for all of them shows its
 * first visible trace only (the lane's order, as the legend lists it; the same on the canvas and in exports, which
 * know no selection). A's tags sit on A's outer side (away from B), B's on B's, and flip inward at the plot's edge.
 * Eye lanes (each its own X range), histograms, X-Y and spectrograms are not linked. The values are the data core's
 * `cursors` rows (`cursorRowsOf`: `traceSampleAt`, the same interpolation as `sampleAtX`).
 */
import type { PlotLayout, SubplotRect } from './layout';
import { figureXToPx, mapValueToPx } from './layoutMap';
import { measuredTrace } from './measuredRun';
import { traceSampleAt } from './traceData';
import { shownColor } from './traceStyle';
import { type FigureConfig, type PlotThemeTokens, type ResolvedTrace, type TraceInfo, formatEng } from './types';
import { orderedLanes } from './laneGroups';

/** The tags' box height and gap, and the room the first lane keeps for the cursor pills (render/badges.ts sizes). */
export const TAG_H = 16;
const TAG_GAP = 2;
const TAG_PAD = 4;
const PILL_ROOM = 18;
const LINE_GAP = 5;

/** One trace's values at A and B (the data core's `cursors` rows; protocol.ts `CursorRow`). */
export interface CursorValues {
  traceId: string;
  ya: number;
  yb: number;
  dy: number;
  slope: number;
}

/** Every visible analog trace's values at A and B (`traceSampleAt`); ΔY = Y(B) − Y(A), slope = ΔY / (B − A). */
export function cursorRowsOf(traces: ReadonlyArray<ResolvedTrace>, a: number, b: number): CursorValues[] {
  const dx = b - a;
  const out: CursorValues[] = [];
  for (const tr of traces) {
    if (tr.kind !== 'analog' || !tr.config.visible) continue;
    // BL765: of a family, the measured run's.
    const one = measuredTrace(tr);
    const ya = traceSampleAt(one, a);
    const yb = traceSampleAt(one, b);
    const dy = Number.isFinite(ya) && Number.isFinite(yb) ? yb - ya : Number.NaN;
    const slope = Number.isFinite(dy) && Math.abs(dx) > 1e-18 ? dy / dx : Number.NaN;
    out.push({ traceId: tr.config.id, ya, yb, dy, slope });
  }
  return out;
}

/** The lanes linked cursors read on a layout: its analog time lanes when there are two or more, else none. */
export function linkedLanes<T extends TraceInfo>(layout: PlotLayout<T>): SubplotRect<T>[] {
  if (layout.isHistogram || layout.isXY || layout.isEye || layout.isSpectrogram) return [];
  const lanes = layout.subplots.filter((s) => s.kind === 'analog' && s.xPer === undefined && s.traces.some((t) => t.kind === 'analog' && t.config.visible));
  return lanes.length >= 2 ? lanes : [];
}

/** A lane of the dock's table: its index (0-based, as drawn) and its visible analog traces in order. */
export interface LinkedLane<T> {
  lane: number;
  traces: T[];
}

/** The same lanes from the figure and the traces alone (the dock has no layout): `laneGroups`, as the layout groups. */
export function linkedLanesOf<T extends Pick<TraceInfo, 'config' | 'kind'>>(traces: ReadonlyArray<T>, figure: FigureConfig): LinkedLane<T>[] {
  if (figure.mode === 'histogram' || figure.mode === 'eye' || figure.mode === 'xy' || figure.mode === 'spectrogram') return [];
  const visible = traces.filter((t) => t.config.visible);
  const out: LinkedLane<T>[] = [];
  orderedLanes(visible, figure).forEach((list, lane) => {
    const analog = list.filter((t) => t.kind === 'analog');
    // A lane of digital traces only is no analog lane (layout.ts `isDig`).
    if (analog.length > 0) out.push({ lane, traces: analog });
  });
  return out.length >= 2 ? out : [];
}

/** ΔX and 1/ΔX of the cursors (shared by every linked lane: one X axis); 1/ΔX is NaN for ΔX = 0. */
export function cursorDeltaX(a: number, b: number): { dx: number; inv: number } {
  const dx = b - a;
  return { dx, inv: Math.abs(dx) > 1e-18 ? 1 / Math.abs(dx) : Number.NaN };
}

/** A value tag at a cursor in a lane. `value` is the row's number; the box and text are in CSS px of the plot. */
export interface LaneTag {
  lane: number;
  cursor: 'a' | 'b';
  traceId: string;
  value: number;
  text: string;
  bg: string;
  fg: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where the cursor line crosses the trace (null when that is outside the lane). */
  dot: { x: number; y: number } | null;
}

export interface LaneTagCursors {
  a: number;
  b: number;
}

/** White or near-black text on `bg` (badges.ts `inkOn`, repeated to keep this module free of the render layer). */
function ink(bg: string): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(bg.trim());
  if (!m) return '#ffffff';
  const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  const ch = [0, 2, 4].map((k) => {
    const v = parseInt(h.slice(k, k + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.0632 ? '#ffffff' : '#111827';
}

/** Centres for boxes of equal `size` wanting `want` (any order) inside [lo, hi], none overlapping (gap apart). */
function spread(want: number[], size: number, lo: number, hi: number): number[] {
  const order = want.map((_, i) => i).sort((i, j) => want[i] - want[j]);
  const pos = new Array<number>(want.length);
  const half = size / 2;
  let prev = -Infinity;
  for (const i of order) prev = pos[i] = Math.max(want[i], lo + half, prev + size + TAG_GAP);
  let next = Infinity;
  for (let k = order.length - 1; k >= 0; k--) next = pos[order[k]] = Math.min(pos[order[k]], hi - half, next - size - TAG_GAP);
  prev = -Infinity;
  for (const i of order) prev = pos[i] = Math.max(pos[i], lo + half, prev + size + TAG_GAP);
  return pos;
}

/**
 * The tags of every linked lane at A and B (none when the layout has no linked lanes). `rows` are the values by trace;
 * `measure(text)` is the text's width in the badge font (render/badges.ts `BADGE_FONT`).
 */
export function layoutLaneTags<T extends TraceInfo>(
  layout: PlotLayout<T>,
  rows: ReadonlyArray<CursorValues>,
  cursors: LaneTagCursors,
  theme: PlotThemeTokens,
  measure: (text: string) => number
): LaneTag[] {
  const lanes = linkedLanes(layout);
  if (lanes.length === 0) return [];
  const byId = new Map(rows.map((r) => [r.traceId, r]));
  const xd = layout.xDomain;
  const inX = (v: number) => Number.isFinite(v) && v >= Math.min(xd.min, xd.max) && v <= Math.max(xd.min, xd.max);
  const out: LaneTag[] = [];
  const firstIndex = lanes[0].index;
  for (const s of lanes) {
    const top = s.y + (s.index === firstIndex ? PILL_ROOM : TAG_GAP);
    const bottom = s.y + s.height - TAG_GAP;
    const room = Math.max(0, Math.floor((bottom - top + TAG_GAP) / (TAG_H + TAG_GAP)));
    const traces = s.traces.filter((t) => t.kind === 'analog' && t.config.visible && byId.has(t.config.id));
    const shown = traces.length <= room ? traces : room > 0 ? traces.slice(0, 1) : [];
    if (shown.length === 0) continue;
    const pxA = figureXToPx(cursors.a, xd, s);
    const pxB = figureXToPx(cursors.b, xd, s);
    for (const cur of ['a', 'b'] as const) {
      const v = cur === 'a' ? cursors.a : cursors.b;
      if (!inX(v)) continue;
      const px = cur === 'a' ? pxA : pxB;
      const other = cur === 'a' ? pxB : pxA;
      // The outer side (away from the other cursor); A left and B right when both sit on one pixel.
      let left = cur === 'a' ? px <= other : px < other;
      const items = shown.map((tr) => {
        const r = byId.get(tr.config.id)!;
        const value = cur === 'a' ? r.ya : r.yb;
        const dom = tr.config.yAxis === 'right' && s.yRight ? s.yRight : s.yLeft;
        const py = mapValueToPx(value, dom, s.y, s.height, true);
        const text = formatEng(value, tr.config.unit ?? '');
        const bg = shownColor(theme, tr.config.color);
        return { tr, value, py, text, bg, w: Math.ceil(measure(text)) + 2 * TAG_PAD };
      }).filter((it) => Number.isFinite(it.value));
      if (items.length === 0) continue;
      const wMax = Math.max(...items.map((it) => it.w));
      if (left && px - LINE_GAP - wMax < s.x) left = false;
      else if (!left && px + LINE_GAP + wMax > s.x + s.width) left = px - LINE_GAP - wMax >= s.x;
      const centres = spread(items.map((it) => (Number.isFinite(it.py) ? Math.min(bottom, Math.max(top, it.py)) : top)), TAG_H, top, bottom);
      items.forEach((it, i) => {
        const x = left ? px - LINE_GAP - it.w : px + LINE_GAP;
        const inLane = Number.isFinite(it.py) && it.py >= s.y && it.py <= s.y + s.height;
        out.push({
          lane: s.index,
          cursor: cur,
          traceId: it.tr.config.id,
          value: it.value,
          text: it.text,
          bg: it.bg,
          fg: ink(it.bg),
          x,
          y: centres[i] - TAG_H / 2,
          w: it.w,
          h: TAG_H,
          dot: inLane ? { x: px, y: it.py } : null,
        });
      });
    }
  }
  return out;
}

/** The tags as the page's `data-lanetags` attribute writes them (lane|cursor|trace id|value|text|x|y|w), for the harness. */
export function laneTagsText(tags: ReadonlyArray<LaneTag>): string {
  return tags.map((t) => `${t.lane}|${t.cursor}|${t.traceId}|${t.value}|${t.text}|${Math.round(t.x)}|${Math.round(t.y)}|${Math.round(t.w)}`).join(';');
}
