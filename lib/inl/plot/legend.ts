/**
 * V3a (D35, D36): the legend of a chart on the frame, worked out from its traces: one entry per trace (hidden ones
 * still listed, marked), a box of a swatch and a name per entry, placed in the corner of the panel with the least data
 * (an occupancy grid of the panel's drawn items) or where the visitor put it, with hit rects for the name (hide or
 * show) and the swatch (the colour picker). `legendItems` draws it as display items; V4b puts it on the canvas and in
 * the exports. Charts that draw a legend of their own (Bits, Averaging, Noise, the comparisons) keep it by default;
 * V4b-2: the page asks them to leave it out (`ownLegend: false`) and draws this one, over the room of every panel
 * (`chartLegend`, `withLegend`), on screen, in the figure exports and in the report.
 */
import { dashOf, textItem, type DisplayItem, type DisplayList } from '../../plotter/scene/list';
import type { LineStyle, MarkerShape } from '../../plotter/types';
import { font, type ChartTheme } from '../chart/theme';
import type { ChartPanel, ChartStyle, ChartTrace, FrameOutput, TraceKind } from './frame';

export interface LegendEntry {
  id: string;
  label: string;
  colour: string;
  kind: TraceKind;
  hidden: boolean;
  /** P5a: the style's looks, present only when set (the swatch draws them; `LEGEND.markerMax` caps a marker's size). */
  width?: number;
  dash?: LineStyle;
  marker?: MarkerShape;
  markerSize?: number;
  opacity?: number;
}

/** The entries of `traces` (of one panel when given) in the style's colours, looks and names, hidden ones marked. */
export function legendEntries(traces: readonly ChartTrace[], style?: ChartStyle | null, panel?: string): LegendEntry[] {
  return traces
    .filter((t) => panel === undefined || t.panel === panel)
    .map((t) => {
      const s = style?.traces[t.id];
      const e: LegendEntry = { id: t.id, label: s?.label || t.label, colour: s?.colour || t.colour, kind: t.kind, hidden: !!s?.hidden };
      if (s?.width !== undefined) e.width = s.width;
      if (s?.dash !== undefined) e.dash = s.dash;
      if (s?.marker !== undefined) e.marker = s.marker;
      if (s?.markerSize !== undefined) e.markerSize = s.markerSize;
      if (s?.opacity !== undefined && s.opacity !== 1) e.opacity = s.opacity;
      return e;
    });
}

export type Corner = 'tr' | 'tl' | 'br' | 'bl';
/** The order a tie is broken in. */
export const CORNERS: readonly Corner[] = ['tr', 'tl', 'br', 'bl'];

/** Where the visitor put the legend: a corner, or the box's top-left as a share (0…1) of the room left in the panel. */
export interface LegendPlace {
  corner?: Corner;
  fx?: number;
  fy?: number;
}

/** `share`: the most of the room's height the legend takes (V6a, BL430); more entries fold into a "+ n more" row. */
export const LEGEND = { pad: 6, row: 14, swatch: 16, gap: 5, fontPx: 10, margin: 6, cell: 8, share: 0.5, markerMax: 5 } as const;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LegendRow extends LegendEntry {
  swatch: Rect;
  name: Rect;
}

export interface LegendLayout extends Rect {
  /** The corner it sits in, null when the visitor placed it. */
  corner: Corner | null;
  rows: LegendRow[];
  /** V6a (BL430): the last row when the entries do not fit `LEGEND.share` of the room: how many are left out, its text and rect. */
  more?: { n: number; label: string; rect: Rect };
}

/** V6a (BL430): the words of the "+ n more" row (the page passes its own language's). */
export type MoreLabel = (n: number) => string;
const moreEnglish: MoreLabel = (n) => `+ ${n} more`;

/** Text width in px; the default is an estimate (0.6 em a character), the page passes the canvas's own. */
export type Measure = (text: string) => number;
const estimate: Measure = (t) => t.length * LEGEND.fontPx * 0.6;

/** The data items of a panel: the items of the list's clip over its plot rect (empty when none). */
export function panelItems(items: readonly DisplayItem[], p: Rect): DisplayItem[] {
  for (const it of items) if (it.k === 'clip' && it.x === p.x && it.y === p.y && it.w === p.w && it.h === p.h) return it.items;
  return [];
}

/** Cells of `LEGEND.cell` px over the panel, 1 where an item draws (lines along their length, rects over their area). */
export function occupancy(p: Rect, items: readonly DisplayItem[], cell: number = LEGEND.cell): { cols: number; rows: number; grid: Uint8Array } {
  const cols = Math.max(1, Math.ceil(p.w / cell));
  const rows = Math.max(1, Math.ceil(p.h / cell));
  const grid = new Uint8Array(cols * rows);
  const mark = (x: number, y: number) => {
    const c = Math.floor((x - p.x) / cell);
    const r = Math.floor((y - p.y) / cell);
    if (c >= 0 && c < cols && r >= 0 && r < rows) grid[r * cols + c] = 1;
  };
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    // Clamped to a little outside the panel, so a far-off point costs no more than the panel's size.
    const n = Math.min(4 * (cols + rows), Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / (cell / 2)));
    if (!Number.isFinite(n)) return;
    for (let i = 0; i <= n; i++) mark(x0 + ((x1 - x0) * i) / Math.max(1, n), y0 + ((y1 - y0) * i) / Math.max(1, n));
  };
  const area = (x: number, y: number, w: number, h: number) => {
    const xa = Math.max(p.x, Math.min(x, x + w));
    const xb = Math.min(p.x + p.w, Math.max(x, x + w));
    const ya = Math.max(p.y, Math.min(y, y + h));
    const yb = Math.min(p.y + p.h, Math.max(y, y + h));
    for (let yy = ya; yy <= yb; yy += cell / 2) for (let xx = xa; xx <= xb; xx += cell / 2) mark(xx, yy);
  };
  const walk = (list: readonly DisplayItem[]) => {
    for (const it of list) {
      if (it.k === 'clip') walk(it.items);
      else if (it.k === 'markers') for (let i = 0; i + 1 < it.xy.length; i += 2) mark(it.xy[i], it.xy[i + 1]);
      else if (it.k === 'text') mark(it.x, it.y);
      else if (it.k === 'rect' || it.k === 'rrect') {
        // A rect over most of the panel is a background or a hover shade, not data.
        if (Math.abs(it.w) * Math.abs(it.h) < 0.5 * p.w * p.h) area(it.x, it.y, it.w, it.h);
      } else if (it.k === 'path') {
        const xy = it.xy;
        const n = xy.length / 2;
        if (it.segments) {
          for (let i = 0; i + 3 < xy.length; i += 4) line(xy[i], xy[i + 1], xy[i + 2], xy[i + 3]);
          continue;
        }
        const starts = it.starts ? Array.from(it.starts) : [0];
        for (let s = 0; s < starts.length; s++) {
          const a = starts[s];
          const b = s + 1 < starts.length ? starts[s + 1] : n;
          for (let i = a; i < b - 1; i++) line(xy[2 * i], xy[2 * i + 1], xy[2 * i + 2], xy[2 * i + 3]);
          if (b - a === 1) mark(xy[2 * a], xy[2 * a + 1]);
        }
      }
    }
  };
  walk(items);
  return { cols, rows, grid };
}

/** The box of size `w`×`h` in a corner of the panel. */
export function cornerBox(p: Rect, corner: Corner, w: number, h: number): Rect {
  const m = LEGEND.margin;
  return { x: corner[1] === 'l' ? p.x + m : p.x + p.w - m - w, y: corner[0] === 't' ? p.y + m : p.y + p.h - m - h, w, h };
}

/** The corner whose box covers the fewest occupied cells (ties in `CORNERS`' order). */
export function emptiestCorner(p: Rect, w: number, h: number, items: readonly DisplayItem[]): Corner {
  const o = occupancy(p, items);
  const cell = LEGEND.cell;
  let best: Corner = CORNERS[0];
  let bestN = Infinity;
  for (const corner of CORNERS) {
    const b = cornerBox(p, corner, w, h);
    const c0 = Math.max(0, Math.floor((b.x - p.x) / cell));
    const c1 = Math.min(o.cols - 1, Math.floor((b.x + b.w - p.x) / cell));
    const r0 = Math.max(0, Math.floor((b.y - p.y) / cell));
    const r1 = Math.min(o.rows - 1, Math.floor((b.y + b.h - p.y) / cell));
    let n = 0;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) n += o.grid[r * o.cols + c];
    if (n < bestN) {
      bestN = n;
      best = corner;
    }
  }
  return best;
}

/** The legend's box and rows over panel `p`, in the corner with least of `items` or where `place` puts it. */
export function legendLayout(all: readonly LegendEntry[], p: ChartPanel | Rect, items: readonly DisplayItem[], place?: LegendPlace | null, measure: Measure = estimate, more: MoreLabel = moreEnglish): LegendLayout {
  const { pad, row, swatch, gap } = LEGEND;
  // V6a (BL430): at most `share` of the room's height (never fewer than two rows); the rest as one "+ n more" row.
  const fit = Math.max(2, Math.floor((p.h * LEGEND.share - pad * 2) / row));
  const cut = all.length > fit ? all.length - (fit - 1) : 0;
  const entries = cut ? all.slice(0, fit - 1) : all;
  const moreText = cut ? more(cut) : '';
  let tw = cut ? measure(moreText) - swatch - gap : 0;
  for (const e of entries) tw = Math.max(tw, measure(e.label));
  const w = Math.ceil(pad * 2 + swatch + gap + tw);
  const h = pad * 2 + row * (entries.length + (cut ? 1 : 0));
  let x: number;
  let y: number;
  let corner: Corner | null = null;
  if (place && Number.isFinite(place.fx) && Number.isFinite(place.fy)) {
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    x = p.x + clamp(place.fx!) * Math.max(0, p.w - w);
    y = p.y + clamp(place.fy!) * Math.max(0, p.h - h);
  } else {
    corner = place?.corner ?? emptiestCorner(p, w, h, items);
    ({ x, y } = cornerBox(p, corner, w, h));
  }
  const rows = entries.map((e, i) => {
    const ry = y + pad + i * row;
    return { ...e, swatch: { x: x + pad, y: ry, w: swatch, h: row }, name: { x: x + pad + swatch + gap, y: ry, w: w - pad * 2 - swatch - gap, h: row } };
  });
  return { x, y, w, h, corner, rows, ...(cut ? { more: { n: cut, label: moreText, rect: { x: x + pad, y: y + pad + entries.length * row, w: w - pad * 2, h: row } } } : {}) };
}

const inside = (r: Rect, px: number, py: number) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;

/** The entry and part under a point: `name` hides or shows, `swatch` opens the colour, `more` (id '') the "+ n more" row; null outside the rows. */
export function legendHit(L: LegendLayout, px: number, py: number): { id: string; part: 'swatch' | 'name' | 'more' } | null {
  for (const r of L.rows) {
    if (inside(r.swatch, px, py)) return { id: r.id, part: 'swatch' };
    if (inside(r.name, px, py)) return { id: r.id, part: 'name' };
  }
  if (L.more && inside(L.more.rect, px, py)) return { id: '', part: 'more' };
  return null;
}

/** The legend as display items: the box, then per row its swatch (as the trace draws) and name; hidden rows faded. */
export function legendItems(L: LegendLayout, th: ChartTheme): DisplayItem[] {
  const out: DisplayItem[] = [{ k: 'rrect', x: L.x, y: L.y, w: L.w, h: L.h, r: 4, fill: th.plot, stroke: { color: th.grid, width: 1 }, alpha: 0.92 }];
  for (const r of L.rows) {
    const a = r.hidden ? 0.35 : 1;
    const s = r.swatch;
    const cy = s.y + s.h / 2;
    const op = r.opacity ?? 1;
    const size = Math.min(r.markerSize ?? 3, LEGEND.markerMax);
    const shape: MarkerShape = r.marker && r.marker !== 'none' ? r.marker : 'circle';
    if (r.kind === 'bars' || r.kind === 'band') out.push({ k: 'rect', x: s.x + 2, y: s.y + 3, w: s.w - 4, h: s.h - 6, fill: r.colour, alpha: (r.kind === 'band' ? 0.35 : 0.85) * a * op });
    else if (r.kind === 'points') out.push({ k: 'markers', shape, xy: Float64Array.of(s.x + s.w / 2, cy), size, color: r.colour, alpha: a * op });
    else {
      // P5a: the line's own width and style; a dash of its own (no `dash` in the look) as before.
      const dash = r.dash === undefined ? (r.kind === 'guide' ? [4, 3] : null) : r.dash === 'solid' ? null : dashOf(r.dash);
      out.push({ k: 'path', xy: Float64Array.of(s.x, cy, s.x + s.w, cy), stroke: { color: r.colour, width: r.width ?? (r.kind === 'guide' ? 1 : 1.75), ...(dash ? { dash } : {}) }, alpha: a * op });
      if (r.kind === 'line' && r.marker && r.marker !== 'none') out.push({ k: 'markers', shape: r.marker, xy: Float64Array.of(s.x + s.w / 2, cy), size, color: r.colour, alpha: a * op });
    }
    out.push(textItem(r.label, r.name.x, cy, font(th.sans, LEGEND.fontPx), th.ink, 'left', 'middle', { maxWidth: r.name.w, alpha: a }));
  }
  const m = L.more;
  if (m) out.push(textItem(m.label, m.rect.x, m.rect.y + m.rect.h / 2, font(th.sans, LEGEND.fontPx, '600'), th.ink, 'left', 'middle', { maxWidth: m.rect.w, alpha: 0.75 }));
  return out;
}

// ── V4b-2: one legend per chart ────────────────────────────────────────────────────────────────────────────────

/** The room a chart's legend sits in: the box around every panel (null without panels). */
export function legendRoom(panels: readonly ChartPanel[]): Rect | null {
  if (!panels.length) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of panels) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x + p.w);
    y1 = Math.max(y1, p.y + p.h);
  }
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** The data items of every panel (what the legend keeps clear of). */
export function roomItems(items: readonly DisplayItem[], panels: readonly ChartPanel[]): DisplayItem[] {
  const out: DisplayItem[] = [];
  // K24b: beside a panel of a few dots (`sparse`) shades do not count, and each dot counts for the room around it.
  const sparse = panels.some((p) => p.sparse);
  const r = LEGEND.cell * 2;
  for (const p of panels)
    for (const it of panelItems(items, p)) {
      if (!sparse || it.k !== 'rect') out.push(it);
      if (p.sparse && it.k === 'markers') for (let i = 0; i + 1 < it.xy.length; i += 2) out.push({ k: 'rect', x: it.xy[i] - r, y: it.xy[i + 1] - r, w: 2 * r, h: 2 * r, fill: '' });
    }
  return out;
}

/** The legend of a built chart: every trace, in the room of its panels, in the corner with least data or at `place`. */
export function chartLegend(c: FrameOutput, items: readonly DisplayItem[], style?: ChartStyle | null, place?: LegendPlace | null, measure?: Measure, more?: MoreLabel): LegendLayout | null {
  const room = legendRoom(c.panels);
  if (!room || !c.traces.length) return null;
  return legendLayout(legendEntries(c.traces, style), room, roomItems(items, c.panels), place, measure, more);
}

/** The list with the legend drawn over it (the list itself when there is none). */
export function withLegend(list: DisplayList, L: LegendLayout | null, th: ChartTheme): DisplayList {
  return L ? { ...list, items: [...list.items, ...legendItems(L, th)] } : list;
}

/** A built chart's list with its legend (figure exports and the report). */
export function listWithLegend(c: FrameOutput & { list: DisplayList }, th: ChartTheme, style?: ChartStyle | null, place?: LegendPlace | null, measure?: Measure, more?: MoreLabel): DisplayList {
  return withLegend(c.list, chartLegend(c, c.list.items, style, place, measure, more), th);
}

/** Where a legend dragged by (dx, dy) px from layout `L` ends, as the share of the room left (`fx`, `fy` in 0…1). */
export function draggedPlace(L: Rect, room: Rect, dx: number, dy: number): LegendPlace {
  const share = (v: number, free: number) => (free > 0 ? Math.min(1, Math.max(0, v / free)) : 0);
  return { fx: share(L.x + dx - room.x, room.w - L.w), fy: share(L.y + dy - room.y, room.h - L.h) };
}

/** Whether a point is on the legend's box. */
export const onLegend = (L: Rect | null | undefined, px: number, py: number): boolean => !!L && inside(L, px, py);
