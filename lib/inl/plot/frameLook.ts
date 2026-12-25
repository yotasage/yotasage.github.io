/**
 * E3 (D86): the Export tab's look on a chart of the frame. The builders never read the look's `FrameInput` fields
 * (title, grid, frame, ticks, label and title scale, marker scale, axis labels, the legend's place, columns and box),
 * so their lists and the 29 goldens stay as they were; `lookFigure` builds the chart at the room the look leaves
 * (a title line above, ticks out and larger labels to the left and below, a legend right of or below the plots) and
 * redraws its frame from what the list holds: each panel's plot rect, its grid lines (`th.grid`, `th.gridMinor`), its
 * minor tick marks (short `th.axis` segments on the left and bottom edges), its tick labels (right of the plot's left
 * edge, below its bottom edge) and its axis labels (the turned y label, the x label below the tick labels). From those
 * it knows every panel's major and minor tick positions (a panel without x labels takes them from a panel with the
 * same x axis), and draws the grid in a clip of the plot, the ticks and the frame over the data, as matplotlib does.
 * Without any of the fields the figure is today's: the chart's list with legend.ts' legend (`listWithLegend`).
 * Only the Export tab and its tests import this file (B-JS: legend.ts and frame.ts are in the page's first load).
 */
import { textItem, type DisplayItem, type DisplayList, type DLText } from '../../plotter/scene/list';
import { hasRichFormatting } from '../../plotter/richText';
import { TICK_PX } from '../chart/results';
import { font, type ChartTheme } from '../chart/theme';
import { textsClearOf } from '../chart/adcWords';
import { fitStack, type StackSlot } from './fitText';
import type { ChartPanel, ChartTrace, FrameInput, FrameLegendPlace, FrameOutput } from './frame';
import { cornerBox, CORNERS, LEGEND, legendEntries, legendItems, legendLayout, legendRoom, occupancy, panelItems, roomItems, type Corner, type LegendEntry, type LegendLayout, type LegendPlace, type LegendRow, type Measure, type MoreLabel, type Rect } from './legend';

/** Sizes in chart units: tick marks (matplotlib's 4 and 2.5 at the tick text's 10), the title (matplotlib's `large`),
 * the axis labels, the gaps around the title and an outside legend, between legend columns, the figure's edge. */
export const LOOK = Object.freeze({ tickMajor: 4, tickMinor: 2.5, titlePx: 12, labelPx: 10.5, titleGap: 7, outGap: 8, colGap: 10, edge: 2, minorGrid: 0.6 });

/** K27b (BL893): a trace of combined figures the legend does not name again (an earlier chart's has its name and
 *  colour). */
export interface StackTrace extends ChartTrace {
  unlisted?: boolean;
}

/** A built chart: its list and frame. */
export interface Built extends FrameOutput {
  list: DisplayList;
}

/** The figure with its look: the list at the asked size, its panels where they are drawn, its legend (null: none). */
export interface LookFigure extends Built {
  legend: LegendLayout | null;
}

const estimate: Measure = (t) => t.length * LEGEND.fontPx * 0.6;
const scaleOf = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) && v > 0 ? Math.min(3, Math.max(0.5, v)) : 1);

/** Whether `f` sets any of the look's fields (else `lookFigure` gives today's figure). */
export const lookSet = (f: FrameInput): boolean =>
  !!f.title || f.grid !== undefined || f.frame !== undefined || f.ticks !== undefined || f.labelScale !== undefined || f.titleScale !== undefined || f.markerScale !== undefined || f.labels !== undefined || f.legend !== undefined;

// ── The legend in columns ─────────────────────────────────────────────────────────────────────────────────────────

interface LegendGrid {
  w: number;
  h: number;
  at(x: number, y: number, corner: LegendLayout['corner']): LegendLayout;
}

/** The legend's entries in `cols` columns, filled column by column as matplotlib's `ncols` (one column: legend.ts' box). */
export function legendGrid(entries: readonly LegendEntry[], cols: number, measure: Measure = estimate): LegendGrid {
  const { pad, row, swatch, gap } = LEGEND;
  const n = entries.length;
  const rows = Math.max(1, Math.ceil(n / Math.max(1, Math.min(cols, n))));
  const used = Math.max(1, Math.ceil(n / rows));
  const colW: number[] = [];
  for (let j = 0; j < used; j++) {
    let tw = 0;
    for (let i = j * rows; i < Math.min(n, (j + 1) * rows); i++) tw = Math.max(tw, measure(entries[i].label));
    colW.push(swatch + gap + tw);
  }
  const w = Math.ceil(pad * 2 + colW.reduce((a, v) => a + v, 0) + (used - 1) * LOOK.colGap);
  const h = pad * 2 + row * rows;
  return {
    w,
    h,
    at(x, y, corner) {
      const left: number[] = [];
      let cx = x + pad;
      for (const cw of colW) {
        left.push(cx);
        cx += cw + LOOK.colGap;
      }
      const out: LegendRow[] = entries.map((e, i) => {
        const j = (i / rows) | 0;
        const ry = y + pad + (i % rows) * row;
        return { ...e, swatch: { x: left[j], y: ry, w: swatch, h: row }, name: { x: left[j] + swatch + gap, y: ry, w: colW[j] - swatch - gap, h: row } };
      });
      return { x, y, w, h, corner, rows: out };
    },
  };
}

// ── What the list holds ───────────────────────────────────────────────────────────────────────────────────────────

interface Marks {
  p: ChartPanel;
  xMaj: number[];
  yMaj: number[];
  xMin: number[];
  yMin: number[];
  /** Grid lines drawn in it; its plot rect's index in the list. */
  gridded: boolean;
  rect: number;
  yTicks: number[];
  yLabel: number;
}

const TOL = 0.75;
const near = (a: number, b: number): boolean => Math.abs(a - b) <= TOL;
const put = (a: number[], v: number): void => {
  for (const q of a) if (Math.abs(q - v) < 0.3) return;
  a.push(v);
};
const inY = (p: ChartPanel, y: number): boolean => y >= p.y - TOL && y <= p.y + p.h + TOL;
const inX = (p: ChartPanel, x: number): boolean => x >= p.x - TOL && x <= p.x + p.w + TOL;

/** Calls `seg` on each segment of a `segments` path; false when one finds no panel. */
function eachSegment(xy: Float64Array, seg: (x0: number, y0: number, x1: number, y1: number) => boolean): boolean {
  let all = true;
  for (let i = 0; i + 3 < xy.length; i += 4) if (!seg(xy[i], xy[i + 1], xy[i + 2], xy[i + 3])) all = false;
  return all;
}

/** A copy of `it` moved by (dx, dy). */
export function moved(it: DisplayItem, dx: number, dy: number): DisplayItem {
  switch (it.k) {
    case 'path':
    case 'markers': {
      const xy = new Float64Array(it.xy.length);
      for (let i = 0; i < xy.length; i += 2) {
        xy[i] = it.xy[i] + dx;
        xy[i + 1] = it.xy[i + 1] + dy;
      }
      return { ...it, xy };
    }
    case 'clip':
      return { ...it, x: it.x + dx, y: it.y + dy, items: it.items.map((c) => moved(c, dx, dy)) };
    default:
      return { ...it, x: it.x + dx, y: it.y + dy };
  }
}

const movedRect = (r: Rect, dx: number, dy: number): Rect => ({ x: r.x + dx, y: r.y + dy, w: r.w, h: r.h });

function markersScaled(items: readonly DisplayItem[], s: number): DisplayItem[] {
  return items.map((it) => (it.k === 'markers' ? { ...it, size: it.size * s } : it.k === 'clip' ? { ...it, items: markersScaled(it.items, s) } : it));
}

/** The top of what is drawn above the panels (the panels' tops, texts over them). */
function topFree(c: Built): number {
  let top = Infinity;
  for (const p of c.panels) top = Math.min(top, p.y);
  if (!Number.isFinite(top)) return 0;
  const first = top;
  for (const it of c.list.items) {
    if (it.k !== 'text' || it.rotate || it.y >= first) continue;
    const s = it.font.size;
    top = Math.min(top, it.baseline === 'top' ? it.y : it.baseline === 'middle' ? it.y - s * 0.6 : it.y - s * 1.2);
  }
  return top;
}

/** A text item with new words or size, its rich flag as `textItem` sets it. */
function retext(t: DLText, text: string, size: number): DLText {
  const out: DLText = { ...t, text, font: { ...t.font, size } };
  if (hasRichFormatting(text)) {
    out.rich = true;
    delete out.maxWidth;
  } else delete out.rich;
  return out;
}

/**
 * The chart's items with the look's frame (grid, frame, ticks, labels, scales) in place of its own, and the items
 * drawn over its data (ticks, then frame lines). `out` and the scales as `lookFigure` passes them.
 */
function reframe(c: Built, f: FrameInput, th: ChartTheme, measure: Measure, out: number, ls: number): DisplayItem[] {
  const items = c.list.items;
  const P: Marks[] = c.panels.map((p) => ({ p, xMaj: [], yMaj: [], xMin: [], yMin: [], gridded: false, rect: -1, yTicks: [], yLabel: -1 }));
  const kind = new Int8Array(items.length); // 1 grid, 2 minor ticks, 3 y tick label, 4 x tick label, 5 y label, 6 x label
  const hSeg = (y: number, xa: number, xb: number) => P.find((m) => inY(m.p, y) && xa >= m.p.x - TOL && xb <= m.p.x + m.p.w + TOL);
  const vSeg = (x: number, ya: number, yb: number) => P.find((m) => inX(m.p, x) && ya >= m.p.y - TOL && yb <= m.p.y + m.p.h + TOL);
  items.forEach((it, i) => {
    if (it.k === 'rect' && it.stroke) {
      const m = P.find((q) => q.rect < 0 && near(it.x, q.p.x) && near(it.y, q.p.y) && near(it.w, q.p.w) && near(it.h, q.p.h));
      if (m) m.rect = i;
    } else if (it.k === 'path' && it.segments && it.stroke && it.fill === undefined) {
      const col = it.stroke.color;
      if (col === th.grid || col === th.gridMinor) {
        const minor = col !== th.grid;
        const found: [Marks, 'x' | 'y', number][] = [];
        const all = eachSegment(it.xy, (x0, y0, x1, y1) => {
          const m = near(y0, y1) ? hSeg(y0, Math.min(x0, x1), Math.max(x0, x1)) : near(x0, x1) ? vSeg(x0, Math.min(y0, y1), Math.max(y0, y1)) : undefined;
          if (m) found.push([m, near(y0, y1) ? 'y' : 'x', near(y0, y1) ? y0 : x0]);
          return !!m;
        });
        if (!all || !found.length) return;
        kind[i] = 1;
        for (const [m, a, v] of found) {
          m.gridded = true;
          put(a === 'y' ? (minor ? m.yMin : m.yMaj) : minor ? m.xMin : m.xMaj, v);
        }
      } else if (col === th.axis) {
        const found: [Marks, 'x' | 'y', number][] = [];
        const all = eachSegment(it.xy, (x0, y0, x1, y1) => {
          if (Math.hypot(x1 - x0, y1 - y0) > 5) return false;
          const m = near(y0, y1) ? P.find((q) => inY(q.p, y0) && near(Math.min(x0, x1), q.p.x)) : P.find((q) => inX(q.p, x0) && near(Math.max(y0, y1), q.p.y + q.p.h));
          if (m) found.push([m, near(y0, y1) ? 'y' : 'x', near(y0, y1) ? y0 : x0]);
          return !!m;
        });
        if (!all || !found.length) return;
        kind[i] = 2;
        for (const [m, a, v] of found) put(a === 'y' ? m.yMin : m.xMin, v);
      }
    } else if (it.k === 'text') {
      if (it.rotate) {
        let best: Marks | null = null;
        for (const m of P) if (it.x < m.p.x && inY(m.p, it.y) && (!best || Math.abs(it.y - (m.p.y + m.p.h / 2)) < Math.abs(it.y - (best.p.y + best.p.h / 2)))) best = m;
        if (best && best.yLabel < 0) {
          best.yLabel = i;
          kind[i] = 5;
        }
      } else if (it.align === 'right' && it.baseline === 'middle') {
        const m = P.find((q) => it.x < q.p.x && it.x >= q.p.x - 14 && inY(q.p, it.y));
        if (m) {
          kind[i] = 3;
          m.yTicks.push(i);
          put(m.yMaj, it.y);
        }
      } else if (it.align === 'center' && it.baseline === 'top') {
        const m = P.find((q) => inX(q.p, it.x) && it.y > q.p.y + q.p.h && it.y <= q.p.y + q.p.h + 8);
        if (m) {
          kind[i] = 4;
          put(m.xMaj, it.x);
        } else if (P.some((q) => near(it.x, q.p.x + q.p.w / 2) && it.y > q.p.y + q.p.h + 8 && it.y < q.p.y + q.p.h + 32)) kind[i] = 6;
      }
    }
  });
  // A panel without x positions takes those of a panel with the same x axis (a shared axis, labelled below).
  const same = (a: ChartPanel, b: ChartPanel) => near(a.x, b.x) && near(a.w, b.w) && a.x0 === b.x0 && a.x1 === b.x1 && a.xLog === b.xLog;
  for (const m of P) {
    if (m.xMaj.length) continue;
    const o = P.find((q) => q !== m && q.xMaj.length && same(q.p, m.p));
    if (o) {
      m.xMaj = o.xMaj;
      if (!m.xMin.length) m.xMin = o.xMin;
    }
  }
  const inside = (m: Marks, a: 'x' | 'y', v: number) => (a === 'x' ? v >= m.p.x - TOL && v <= m.p.x + m.p.w + TOL : v >= m.p.y - TOL && v <= m.p.y + m.p.h + TOL);
  const minorOf = (m: Marks, a: 'x' | 'y') => (a === 'x' ? m.xMin : m.yMin).filter((v) => inside(m, a, v) && !(a === 'x' ? m.xMaj : m.yMaj).some((q) => Math.abs(q - v) < 0.6));

  // The grid, in a clip of each gridded panel.
  const grids: DisplayItem[] = [];
  if (f.grid && f.grid !== 'none') {
    for (const m of P) {
      if (!m.gridded) continue;
      const { x, y, w, h } = m.p;
      const lines = (xs: readonly number[], ys: readonly number[]) => {
        const xy: number[] = [];
        for (const v of ys) if (inside(m, 'y', v)) xy.push(x, v, x + w, v);
        for (const v of xs) if (inside(m, 'x', v)) xy.push(v, y, v, y + h);
        return xy;
      };
      const inner: DisplayItem[] = [];
      if (f.grid === 'minor') {
        const xy = lines(minorOf(m, 'x'), minorOf(m, 'y'));
        if (xy.length) inner.push({ k: 'path', xy: Float64Array.from(xy), segments: true, stroke: { color: th.gridMinor, width: LOOK.minorGrid } });
      }
      const xy = lines(m.xMaj, m.yMaj);
      if (xy.length) inner.push({ k: 'path', xy: Float64Array.from(xy), segments: true, stroke: { color: th.grid, width: 1 } });
      if (inner.length) grids.push({ k: 'clip', x, y, w, h, items: inner });
    }
  }

  // Ticks and frame, over the data.
  const over: DisplayItem[] = [];
  const ink = f.frame !== undefined ? th.ink : th.axis;
  if (f.ticks) {
    const sign = f.ticks === 'in' ? 1 : -1;
    const mirror = f.ticks === 'in' && f.frame === 'box';
    for (const [len, width, minor] of [[LOOK.tickMinor, 0.75, true], [LOOK.tickMajor, 1, false]] as const) {
      const xy: number[] = [];
      for (const m of P) {
        const { x, y, w, h } = m.p;
        const xs = minor ? minorOf(m, 'x') : m.xMaj.filter((v) => inside(m, 'x', v));
        const ys = minor ? minorOf(m, 'y') : m.yMaj.filter((v) => inside(m, 'y', v));
        for (const v of xs) {
          xy.push(v, y + h, v, y + h - sign * len);
          if (mirror) xy.push(v, y, v, y + len);
        }
        for (const v of ys) {
          xy.push(x, v, x + sign * len, v);
          if (mirror) xy.push(x + w, v, x + w - len, v);
        }
      }
      if (xy.length) over.push({ k: 'path', xy: Float64Array.from(xy), segments: true, stroke: { color: ink, width } });
    }
  }
  if (f.frame && f.frame !== 'none') {
    for (const m of P) {
      if (m.rect < 0) continue;
      const { x, y, w, h } = m.p;
      if (f.frame === 'box') over.push({ k: 'rect', x, y, w, h, stroke: { color: ink, width: 1 } });
      else over.push({ k: 'path', xy: Float64Array.of(x, y, x, y + h, x + w, y + h), stroke: { color: ink, width: 1 } });
    }
  }

  // The list again: grid in place of the old one, the plot rects without their outline, texts moved and resized.
  const res: DisplayItem[] = [];
  const ms = f.markerScale !== undefined && Number.isFinite(f.markerScale) && f.markerScale > 0 ? f.markerScale : 1;
  const labelOf = (i: number, axis: 'x' | 'y'): string | undefined => {
    if (!f.labels) return undefined;
    const t = items[i] as DLText;
    let m: Marks | undefined;
    if (axis === 'y') m = P.find((q) => q.yLabel === i);
    // The x label's panel: the lowest above it on its centre line.
    else for (const q of P) if (near(t.x, q.p.x + q.p.w / 2) && q.p.y + q.p.h < t.y && (!m || q.p.y > m.p.y)) m = q;
    const v = m ? f.labels[`${m.p.id}.${axis}`] : undefined;
    return typeof v === 'string' && v ? v : undefined;
  };
  let gridAt = f.grid !== undefined ? items.findIndex((_, i) => kind[i] === 1) : -1;
  if (f.grid !== undefined && gridAt < 0 && grids.length) gridAt = Math.max(...P.map((m) => m.rect)) + 1;
  items.forEach((it, i) => {
    if (i === gridAt) res.push(...grids);
    if (kind[i] === 1 && f.grid !== undefined) return;
    if (kind[i] === 2 && f.ticks !== undefined) return;
    if (it.k === 'rect' && f.frame !== undefined && P.some((m) => m.rect === i)) {
      const { stroke: _drop, ...plain } = it;
      res.push(plain);
      return;
    }
    if (it.k === 'clip' && ms !== 1) {
      res.push({ ...it, items: markersScaled(it.items, ms) });
      return;
    }
    if (it.k !== 'text') {
      res.push(it);
      return;
    }
    if (kind[i] === 3) res.push(out ? { ...it, x: it.x - out } : it);
    else if (kind[i] === 4) res.push(out ? { ...it, y: it.y + out } : it);
    else if (kind[i] === 6) res.push(retext(it, labelOf(i, 'x') ?? it.text, it.font.size * ls));
    else if (kind[i] === 5) {
      const text = labelOf(i, 'y') ?? it.text;
      // Larger, but no larger than its room along the panel (the chart squeezes a label at its own size only).
      let size = it.font.size * ls;
      const wide = (measure(text) * size) / LEGEND.fontPx;
      if (it.maxWidth !== undefined && wide > it.maxWidth) size = Math.max(it.font.size, (size * it.maxWidth) / wide);
      const t = retext(it, text, size);
      // Right of the y label: the tick labels' left edge (moved out), less a gap.
      const m = P.find((q) => q.yLabel === i) as Marks;
      let left = Infinity;
      for (const j of m.yTicks) {
        const tk = items[j] as DLText;
        left = Math.min(left, tk.x - out - (measure(tk.text) * tk.font.size) / LEGEND.fontPx);
      }
      if (Number.isFinite(left)) t.x = Math.min(it.x, left - 3 - t.font.size * 0.6);
      res.push(t);
    } else res.push(it);
  });
  if (gridAt >= items.length) res.push(...grids);
  res.push(...over);
  return res;
}

// ── The figure ────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The figure of `make` (a builder at a width and height) at `W` × `H` with the look of `f`; the legend's words through
 * `measure` and `more` as the page's. A first build at the whole size tells the room a title and a legend outside the
 * plots need. With look fields the legend is never folded into "+ n more": `auto` puts it in the emptiest corner when
 * it fits there, else above the plots in as many columns as fit the width (as the Python figure's `place_legend`).
 */
export function lookFigure(make: (w: number, h: number) => Built, f: FrameInput, th: ChartTheme, W: number, H: number, measure: Measure = estimate, more?: MoreLabel, strict = false, above = false): LookFigure {
  const looked = lookSet(f);
  let place: FrameLegendPlace | 'above' = above ? 'above' : (f.legend?.place ?? 'auto');
  const auto = place === 'auto';
  const cols = Math.max(1, Math.min(6, Math.floor(f.legend?.columns ?? 1) || 1));
  const ls = scaleOf(f.labelScale);
  const titlePx = LOOK.titlePx * scaleOf(f.titleScale);
  const out = f.ticks === 'out' ? LOOK.tickMajor : 0;
  const grow = Math.max(0, (ls - 1) * LOOK.labelPx * 1.2);
  const title = f.title && f.title.trim() ? f.title : '';
  let padL = Math.ceil(out + grow);
  let padB = Math.ceil(grow);
  let padT = 0;
  let padR = 0;
  let g: LegendGrid | null = null;
  // E4d: the plain chart at the whole size, built once; it is the figure itself when the look leaves no room around it.
  let probe: Built | null = null;
  let need = 0;
  const plain = looked || cols !== 1;
  if (title || place === 'outside-right' || place === 'below' || place === 'auto' || above) {
    probe = make(W, H);
    const room = legendRoom(probe.panels);
    const entries = place !== 'none' && room ? lookEntries(probe.traces, f, looked) : [];
    if (entries.length && room) {
      if (place === 'auto') {
        // E4d: no corner of the room or of a panel free of data and texts: above the plots.
        const pi = textItems(probe, f, th, measure, out, ls, looked);
        const box = plain ? legendGrid(entries, cols, measure) : legendLayout(entries, room, roomItems(probe.list.items, probe.panels), null, measure, more);
        if (!freeSpot(probe, pi, box.w, box.h, plain ? null : (box as LegendLayout), measure, strict)) place = 'above';
      }
      if (place === 'outside-right') padR = Math.max(0, Math.ceil(legendGrid(entries, cols, measure).w + LOOK.outGap + LOOK.edge - (W - room.x - room.w)));
      else if (place === 'below') padB = Math.ceil(out + grow + fitGrid(entries, cols, W, measure).h + 4 + LOOK.edge);
      else if (place === 'above') g = fitGrid(entries, 6, W, measure);
    }
    need = (title ? titlePx * 1.2 + LOOK.titleGap : 0) + (g ? g.h + 4 : 0);
    if (need) padT = Math.max(0, Math.ceil(LOOK.edge + need - topFree(probe)));
  }
  const rw = Math.max(40, W - padL - padR);
  let rh = Math.max(40, H - padT - padB);
  let c = probe && rw === W && rh === H ? probe : make(rw, rh);
  if (need && probe && topFree(c) < topFree(probe) - TOL) {
    // K28 (BL820): the smaller chart has a text over its top plot that the first build had in it: its room too.
    padT = Math.ceil(padT + topFree(probe) - topFree(c));
    rh = Math.max(40, H - padT - padB);
    c = make(rw, rh);
  }
  const items = parted(textItems(c, f, th, measure, out, ls, looked), c.panels, measure);
  const tf = topFree(c);

  // The legend, worked out on the chart's own list (its data clips), in the chart's units.
  const room = legendRoom(c.panels);
  const entries = place !== 'none' && room ? lookEntries(c.traces, f, looked) : [];
  let L: LegendLayout | null = null;
  if (entries.length && room) {
    if (place === 'outside-right') L = legendGrid(entries, cols, measure).at(room.x + room.w + LOOK.outGap, room.y, null);
    else if (place === 'below' || place === 'above') {
      const b = place === 'below' ? fitGrid(entries, cols, W, measure) : fitGrid(entries, 6, W, measure);
      const x = Math.min(rw + padR - LOOK.edge - b.w, Math.max(LOOK.edge - padL, room.x + room.w / 2 - b.w / 2));
      L = b.at(x, place === 'below' ? rh + out + grow + 4 : tf - 4 - b.h, null);
    } else {
      const at: LegendPlace | null = typeof place === 'object' ? place : place === 'auto' || place === 'none' ? null : { corner: place };
      if (!plain) {
        L = legendLayout(entries, room, roomItems(c.list.items, c.panels), at, measure, more);
        // E4d: today's corner when it covers no text, else the first place free of data and texts.
        const spot = place === 'auto' ? freeSpot(c, items, L.w, L.h, L, measure, strict) : null;
        if (strict && place === 'auto' && !spot) return lookFigure(make, f, th, W, H, measure, more, true, true);
        if (spot && (spot.x !== L.x || spot.y !== L.y)) L = shiftLegend(L, spot.x - L.x, spot.y - L.y, spot.corner);
      } else {
        const b = legendGrid(entries, cols, measure);
        if (at && Number.isFinite(at.fx) && Number.isFinite(at.fy)) {
          const cl = (v: number) => Math.min(1, Math.max(0, v));
          L = b.at(room.x + cl(at.fx as number) * Math.max(0, room.w - b.w), room.y + cl(at.fy as number) * Math.max(0, room.h - b.h), null);
        } else {
          const spot = at?.corner ? null : freeSpot(c, items, b.w, b.h, null, measure);
          if (strict && auto && !spot) return lookFigure(make, f, th, W, H, measure, more, true, true);
          const corner = at?.corner ?? spot?.corner ?? dataCorner(room, b.w, b.h, c).corner;
          const r = spot ?? cornerBox(room, corner, b.w, b.h);
          L = b.at(r.x, r.y, corner);
        }
      }
      // E4d: a legend the visitor placed stays there, but whole inside the figure.
      const dx = Math.min(0, rw + padR - LOOK.edge - (L.x + L.w)) || Math.max(0, LOOK.edge - padL - L.x);
      const dy = Math.min(0, rh + padB - LOOK.edge - (L.y + L.h)) || Math.max(0, LOOK.edge - padT - L.y);
      if (dx || dy) L = shiftLegend(L, dx, dy, L.corner);
    }
  }
  let legend = L ? legendItems(L, th) : [];
  if (L && f.legend?.frame === false) legend = legend.slice(1);

  const all = [...textsClearOf(items, c.texts, L), ...legend];
  if (!padL && !padT && !padR && !padB && !title) return { list: { width: c.list.width, height: c.list.height, items: all }, traces: c.traces, panels: c.panels, legend: L };
  // Moved to the room the look left; the background over the whole figure.
  const res: DisplayItem[] = all.map((it, i) => {
    if (i === 0 && it.k === 'rect' && it.x === 0 && it.y === 0 && near(it.w, rw) && near(it.h, rh)) return { ...it, w: W, h: H };
    return moved(it, padL, padT);
  });
  if (title) {
    const cx = room ? room.x + room.w / 2 + padL : W / 2;
    const half = Math.min(cx, W - cx) - LOOK.edge;
    const bottom = (place === 'above' && L ? L.y : tf) + padT - LOOK.titleGap;
    res.push(textItem(title, cx, bottom, font(th.sans, titlePx), th.ink, 'center', 'bottom', { maxWidth: Math.max(20, 2 * half) }));
  }
  const panels = c.panels.map((p) => ({ ...p, x: p.x + padL, y: p.y + padT }));
  if (L) L = shiftLegend(L, padL, padT, L.corner);
  return { list: { width: W, height: H, items: res }, traces: c.traces, panels, legend: L };
}

/**
 * E4c: the turned y labels of panels stacked in a column. The builders squeeze a label to its panel's height, so two
 * never touch; where one would be squeezed and panels next to each other have the same label, they share one,
 * centred over them and fitted to their room (fitText.ts' fitStack, one line: shrunk to the tick labels' size, then
 * until it fits). Every other label is left as it is.
 */
function fitYLabels(items: readonly DisplayItem[], panels: readonly ChartPanel[], measure: Measure): DisplayItem[] {
  const turned = (it: DisplayItem): it is DLText => it.k === 'text' && !!it.text && it.rotate !== undefined && Math.abs(Math.abs(it.rotate) - Math.PI / 2) < 1e-6;
  const labelOf = new Map<number, number>();
  items.forEach((it, i) => {
    if (!turned(it)) return;
    let best = -1;
    panels.forEach((p, j) => {
      if (it.x < p.x && it.y >= p.y - TOL && it.y <= p.y + p.h + TOL && (best < 0 || p.x - it.x < panels[best].x - it.x)) best = j;
    });
    if (best >= 0 && !labelOf.has(best)) labelOf.set(best, i);
  });
  if (!labelOf.size) return items as DisplayItem[];
  const out: (DisplayItem | null)[] = items.slice();
  const columns = new Map<number, number[]>();
  panels.forEach((p, j) => {
    const key = [...columns.keys()].find((x) => near(x, p.x)) ?? p.x;
    columns.set(key, [...(columns.get(key) ?? []), j]);
  });
  for (const col of columns.values()) {
    col.sort((a, b) => panels[a].y - panels[b].y);
    const text = (j: number) => (labelOf.has(j) ? (items[labelOf.get(j) as number] as DLText) : null);
    const size = Math.max(...col.map((j) => text(j)?.font.size ?? 0));
    if (!(size > 0)) continue;
    const width = (t: string, z: number) => (measure(t) * z) / LEGEND.fontPx;
    const slotsOf = (merge: boolean): { slots: StackSlot[]; members: number[][] } => {
      const slots: StackSlot[] = [];
      const members: number[][] = [];
      for (const j of col) {
        const t = text(j)?.text ?? '';
        const prev = members[members.length - 1];
        if (merge && t && prev && slots[slots.length - 1].text === t && prev[prev.length - 1] !== undefined) {
          prev.push(j);
          slots[slots.length - 1].bottom = panels[j].y + panels[j].h;
        } else {
          slots.push({ top: panels[j].y, bottom: panels[j].y + panels[j].h, text: t });
          members.push([j]);
        }
      }
      return { slots, members };
    };
    let { slots, members } = slotsOf(false);
    let fits = fitStack(slots, width, size, TICK_PX, 0, false);
    const short = fits.some((q, k) => q && (q.size < (text(members[k][0])?.font.size ?? size) - 1e-9 || width(q.lines[0], q.size) > q.room + 1e-9));
    // Labels that do not fit keep the builder's squeeze to their panel (they never touch) unless panels with the same
    // label can share one.
    if (!short || members.length === slotsOf(true).members.length) continue;
    ({ slots, members } = slotsOf(true));
    fits = fitStack(slots, width, size, TICK_PX, 0, false);
    fits.forEach((q, k) => {
      const ms = members[k];
      const t0 = text(ms[0]);
      if (!q || !t0) return;
      const at = labelOf.get(ms[0]) as number;
      const y = (slots[k].top + slots[k].bottom) / 2;
      out[at] = { ...t0, y: ms.length > 1 ? y : t0.y, font: { ...t0.font, size: Math.min(t0.font.size, q.size) }, maxWidth: Math.max(1, q.room) };
      for (const j of ms.slice(1)) if (labelOf.has(j)) out[labelOf.get(j) as number] = null;
    });
  }
  return out.filter((it): it is DisplayItem => it !== null);
}

/**
 * The legend's entries; with look fields each swatch also as its trace is drawn where the style sets nothing (its
 * width, line style and markers; a guide of markers alone, as missing codes, as markers).
 */
function lookEntries(all: readonly ChartTrace[], f: FrameInput, looked: boolean): LegendEntry[] {
  const traces = all.some((t: StackTrace) => t.unlisted) ? all.filter((t: StackTrace) => !t.unlisted) : all;
  const es = legendEntries(traces, f.style);
  if (!looked) return es;
  return es.map((e, i) => {
    const d = traces[i].drawn;
    if (!d) return e;
    const o: LegendEntry = { ...e };
    if (o.kind === 'guide' && d.width === undefined && d.marker && d.marker !== 'none') o.kind = 'points';
    if (o.width === undefined && d.width !== undefined) o.width = d.width;
    if (o.dash === undefined && d.dash !== undefined) o.dash = d.dash;
    if (o.marker === undefined && d.marker !== undefined && d.marker !== 'none') o.marker = d.marker;
    if (o.markerSize === undefined && d.markerSize !== undefined) o.markerSize = d.markerSize;
    return o;
  });
}

/** A straight line across most of a panel (a guide, the zero line): not data a legend must keep clear of. */
const across = (it: DisplayItem, p: ChartPanel): boolean =>
  it.k === 'path' && !it.segments && it.xy.length === 4 && ((near(it.xy[1], it.xy[3]) && Math.abs(it.xy[2] - it.xy[0]) >= 0.9 * p.w) || (near(it.xy[0], it.xy[2]) && Math.abs(it.xy[3] - it.xy[1]) >= 0.9 * p.h));

/** The corner of `room` where a w × h legend covers the fewest cells of data (guides left out), and how many. */
function dataCorner(room: Rect, w: number, h: number, c: Built): { corner: Corner; n: number } {
  const items: DisplayItem[] = [];
  for (const p of c.panels) for (const it of panelItems(c.list.items, p)) if (!across(it, p)) items.push(it);
  const o = occupancy(room, items);
  let best: { corner: Corner; n: number } = { corner: CORNERS[0], n: Infinity };
  for (const corner of CORNERS) {
    const n = cellsIn(o, room, cornerBox(room, corner, w, h));
    if (n < best.n) best = { corner, n };
  }
  return best;
}

/** The legend in at most `cols` columns, fewer while it is wider than the figure (below or above the plots). */
function fitGrid(entries: readonly LegendEntry[], cols: number, W: number, measure: Measure): LegendGrid {
  let k = Math.min(cols, entries.length);
  let g = legendGrid(entries, k, measure);
  while (k > 1 && g.w > W - 2 * LOOK.edge) g = legendGrid(entries, --k, measure);
  return g;
}

// ── E4d: the legend and the tick labels clear of the figure's texts ──────────────────────────────────────────────

/** The chart's items with the look (frame, ticks, labels) and its y labels fitted: what the legend keeps clear of. */
function textItems(c: Built, f: FrameInput, th: ChartTheme, measure: Measure, out: number, ls: number, looked: boolean): DisplayItem[] {
  return fitYLabels(looked ? reframe(c, f, th, measure, out, ls) : c.list.items, c.panels, measure);
}

/** A text item's box (y down): its width by `measure` scaled to its size (at most `maxWidth`), 1.2 em high, turned with it. */
export function textBox(t: DLText, measure: Measure = estimate): Rect {
  const w = Math.min((measure(t.text) * t.font.size) / LEGEND.fontPx, t.maxWidth ?? Infinity);
  const h = t.font.size * 1.2;
  const u0 = t.align === 'left' ? 0 : t.align === 'right' ? -w : -w / 2;
  const v0 = t.baseline === 'top' ? 0 : t.baseline === 'bottom' ? -h : -h / 2;
  if (!t.rotate) return { x: t.x + u0, y: t.y + v0, w, h };
  const cs = Math.cos(t.rotate);
  const sn = Math.sin(t.rotate);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [u, v] of [[u0, v0], [u0 + w, v0], [u0, v0 + h], [u0 + w, v0 + h]]) {
    const x = t.x + u * cs - v * sn;
    const y = t.y + u * sn + v * cs;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Do two boxes overlap (by more than `pad` kept clear)? */
export const meets = (a: Rect, b: Rect, pad = 0): boolean => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

/** The boxes of every text of `items`, in clips too (tick and axis labels, panel headers, notes, the builders' texts). */
export function textBoxes(items: readonly DisplayItem[], measure: Measure = estimate, out: Rect[] = []): Rect[] {
  for (const it of items) {
    if (it.k === 'clip') textBoxes(it.items, measure, out);
    else if (it.k === 'text' && it.text.trim()) out.push(textBox(it, measure));
  }
  return out;
}

/**
 * E4d: where an automatic w × h legend goes: the first corner of the room, then of each panel, that covers no text and
 * no data (guides across a panel are not data); null: none is free, the legend goes above. `first` (the place legend.ts
 * picked by data alone, the figure without look fields) is tried first, and kept when nothing is free but it covers
 * no text (data under it, as on the page); `strict` (BL802: a stack, which has no page to match): not kept, above.
 */
function freeSpot(c: Built, items: readonly DisplayItem[], w: number, h: number, first: Rect | null, measure: Measure, strict = false): (Rect & { corner: Corner }) | null {
  const room = legendRoom(c.panels);
  if (!room) return null;
  const texts = textBoxes(items, measure);
  const clear = (b: Rect) => !texts.some((t) => meets(b, t, 1));
  const data: DisplayItem[] = [];
  for (const p of c.panels) for (const it of panelItems(c.list.items, p)) if (!across(it, p)) data.push(it);
  const o = occupancy(room, data);
  // The figure without look fields keeps today's corner when it is free, and when nothing is but it covers no text.
  const kept = first && clear(first) ? { x: first.x, y: first.y, w, h, corner: (first as LegendLayout).corner ?? CORNERS[0] } : null;
  if (kept && !cellsIn(o, room, kept)) return kept;
  const m = 2 * LEGEND.margin;
  const rects: Rect[] = [room, ...(c.panels.length > 1 ? c.panels : [])];
  for (const r of rects) {
    if (w > r.w - m || h > r.h - m) continue;
    for (const corner of CORNERS) {
      const b = cornerBox(r, corner, w, h);
      if (clear(b) && !cellsIn(o, room, b)) return { ...b, corner };
    }
  }
  return strict ? null : kept;
}

/** The occupied cells of `o` (over `room`) under box `b`. */
function cellsIn(o: { cols: number; rows: number; grid: Uint8Array }, room: Rect, b: Rect): number {
  const cell = LEGEND.cell;
  const c0 = Math.max(0, Math.floor((b.x - room.x) / cell));
  const c1 = Math.min(o.cols - 1, Math.floor((b.x + b.w - room.x) / cell));
  const r0 = Math.max(0, Math.floor((b.y - room.y) / cell));
  const r1 = Math.min(o.rows - 1, Math.floor((b.y + b.h - room.y) / cell));
  let n = 0;
  for (let r = r0; r <= r1; r++) for (let q = c0; q <= c1; q++) n += o.grid[r * o.cols + q];
  return n;
}

/** The legend moved by (dx, dy), rows and "+ n more" with it. */
function shiftLegend(L: LegendLayout, dx: number, dy: number, corner: Corner | null): LegendLayout {
  return { ...L, x: L.x + dx, y: L.y + dy, corner, rows: L.rows.map((r) => ({ ...r, swatch: movedRect(r.swatch, dx, dy), name: movedRect(r.name, dx, dy) })), ...(L.more ? { more: { ...L.more, rect: movedRect(L.more.rect, dx, dy) } } : {}) };
}

/**
 * E4d: tick labels that meet at a panel's lower left corner (the x axis' first label and the y axis' lowest): the y
 * label is left out, as matplotlib's `prune`.
 */
function parted(items: readonly DisplayItem[], panels: readonly ChartPanel[], measure: Measure): DisplayItem[] {
  const drop = new Set<number>();
  for (const p of panels) {
    const xs: Rect[] = [];
    const ys: [number, Rect][] = [];
    items.forEach((it, i) => {
      if (it.k !== 'text' || it.rotate || !it.text.trim()) return;
      if (it.align === 'center' && it.baseline === 'top' && it.y >= p.y + p.h - TOL && it.y <= p.y + p.h + 16 && inX(p, it.x) && it.x <= p.x + p.w / 2) xs.push(textBox(it, measure));
      else if (it.align === 'right' && it.baseline === 'middle' && it.x <= p.x + TOL && it.x >= p.x - 16 && inY(p, it.y) && it.y >= p.y + p.h / 2) ys.push([i, textBox(it, measure)]);
    });
    for (const [i, b] of ys) if (xs.some((x) => meets(x, b))) drop.add(i);
  }
  return drop.size ? items.filter((_, i) => !drop.has(i)) : (items as DisplayItem[]);
}
