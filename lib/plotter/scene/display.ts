/**
 * The display list (E1, architecture.md §10): `toDisplayList(figure)` turns the semantic figure into the primitives
 * of list.ts. This file lays out the frame (background, title, per lane the axes background, grids, spines, ticks and
 * axis labels); displayPlot.ts the lanes' contents, the legend and the hovered trace. Positions already carry the
 * canvas's device-pixel snapping (grid, spines, ticks), which is why the figure knows its `dpr`.
 */
import { mapValueToPx } from '../layoutMap';
import { deviceWidth, snapLine } from '../render/ctx';
import { type SceneAxis, type SceneFigure, type SceneSubplot, fontCss } from './figure';
import { hoveredItems, legendItems, subplotContent } from './displayPlot';
import { spectrogramBarItems } from './displaySpec';
import { captionItems, captionWidth } from './caption';
import { overlayItems } from './displayOverlay';
import { type DLStroke, type DisplayItem, type DisplayList, PointList, textItem } from './list';

export * from './list';

/** A stroke of segments (pairs of points), or nothing when there are none. */
function segmentsItem(pts: PointList, stroke: DLStroke, out: DisplayItem[]): void {
  if (pts.n > 0) out.push({ k: 'path', xy: pts.array(), segments: true, stroke });
}

interface Snaps {
  minorW: number;
  gridW: number;
  spineW: number;
  tickW: number;
  minor: (v: number) => number;
  grid: (v: number) => number;
  spine: (v: number) => number;
  tick: (v: number) => number;
}

function snapsOf(dpr: number): Snaps {
  const minorW = deviceWidth(0.6, dpr);
  const gridW = deviceWidth(0.85, dpr);
  const spineW = deviceWidth(1.1, dpr);
  const tickW = deviceWidth(1, dpr);
  return {
    minorW,
    gridW,
    spineW,
    tickW,
    minor: (v) => snapLine(v, dpr, minorW),
    grid: (v) => snapLine(v, dpr, gridW),
    spine: (v) => snapLine(v, dpr, spineW),
    tick: (v) => snapLine(v, dpr, tickW),
  };
}

/** Grid lines of a lane (the mini FFT lane draws its own). */
function gridItems(fig: SceneFigure, s: SceneSubplot, sn: Snaps, out: DisplayItem[]): void {
  const xd = (s.xOwn ?? fig.x).domain;
  const yd = s.kind === 'analog' && s.yLeft ? s.yLeft.domain : null;
  if (fig.showMinorGrid) {
    const p = new PointList(64);
    for (const mv of xd.minorTicks) {
      const px = sn.minor(mapValueToPx(mv, xd, s.x, s.width));
      p.push(px, s.y);
      p.push(px, s.y + s.height);
    }
    if (yd) {
      for (const mv of yd.minorTicks) {
        const py = sn.minor(mapValueToPx(mv, yd, s.y, s.height, true));
        p.push(s.x, py);
        p.push(s.x + s.width, py);
      }
    }
    segmentsItem(p, { color: fig.theme.minorGrid, width: sn.minorW }, out);
  }
  if (fig.showGrid) {
    const p = new PointList(32);
    for (const tk of xd.ticks) {
      if (tk.minor) continue;
      const px = sn.grid(mapValueToPx(tk.value, xd, s.x, s.width));
      p.push(px, s.y);
      p.push(px, s.y + s.height);
    }
    if (yd) {
      for (const tk of yd.ticks) {
        if (tk.minor) continue;
        const py = sn.grid(mapValueToPx(tk.value, yd, s.y, s.height, true));
        p.push(s.x, py);
        p.push(s.x + s.width, py);
      }
    }
    segmentsItem(p, { color: fig.theme.grid, width: sn.gridW }, out);
  }
}

/**
 * O4b: the day marks of a lane: a thin dashed line at each local midnight in view (under the lane's content), and on
 * the first time lane the weekday and date at its top, right of the line (left of it at the right edge), left out
 * where the marks are closer than the label is wide.
 */
function dayMarkItems(fig: SceneFigure, s: SceneSubplot, labels: boolean, sn: Snaps, out: DisplayItem[]): void {
  const xd = fig.x.domain;
  const p = new PointList(16);
  const px: number[] = [];
  for (const m of fig.dayMarks) {
    const x = mapValueToPx(m.value, xd, s.x, s.width);
    if (x < s.x - 0.5 || x > s.x + s.width + 0.5) {
      px.push(NaN);
      continue;
    }
    const sx = sn.tick(x);
    px.push(sx);
    p.push(sx, s.y);
    p.push(sx, s.y + s.height);
  }
  segmentsItem(p, { color: fig.theme.muted, width: sn.tickW, dash: [3, 3] }, out);
  if (!labels) return;
  const font = fig.fonts.tick;
  const css = `${font.weight} ${font.size}px ${font.family}`;
  fig.dayMarks.forEach((m, i) => {
    const x = px[i];
    if (!Number.isFinite(x)) return;
    const w = fig.measure(m.label, css);
    const next = px[i + 1];
    if (Number.isFinite(next) && next - x < w + 12) return;
    const right = x + 4 + w <= s.x + s.width - 2;
    if (!right && x - 4 - w < s.x + 2) return;
    out.push({ k: 'text', text: m.label, x: right ? x + 4 : x - 4, y: s.y + 4, font, color: fig.theme.muted, align: right ? 'left' : 'right', baseline: 'top' });
  });
}

/** A Y axis's tick marks, labels and title. */
function yAxisItems(fig: SceneFigure, s: SceneSubplot, ax: SceneAxis, edge: number, sn: Snaps, out: DisplayItem[]): void {
  const right = ax.side === 'right';
  const dir = (fig.tickDirection === 'in' ? 1 : -1) * (right ? -1 : 1);
  const d = ax.domain;
  const ink = ax.color ?? fig.theme.muted;
  if (ax.showTicks) {
    const p = new PointList(32);
    const labels: DisplayItem[] = [];
    for (const mv of d.minorTicks) {
      const py = sn.tick(mapValueToPx(mv, d, s.y, s.height, true));
      if (py < s.y - 1 || py > s.y + s.height + 1) continue;
      p.push(edge, py);
      p.push(edge + 2.5 * dir, py);
    }
    for (const tk of d.ticks) {
      const py = sn.tick(mapValueToPx(tk.value, d, s.y, s.height, true));
      if (py < s.y - 2 || py > s.y + s.height + 2) continue;
      p.push(edge, py);
      p.push(edge + (tk.minor ? 3.5 : 4.5) * dir, py);
      const lx = right ? s.x + s.width + 8 : s.x - 8;
      labels.push({ k: 'text', text: tk.label, x: lx, y: py, font: fig.fonts.tick, color: ink, align: right ? 'left' : 'right', baseline: 'middle' });
    }
    segmentsItem(p, { color: ax.color ?? fig.theme.spine, width: right ? 1 : sn.tickW }, out);
    for (const l of labels) out.push(l);
  }
  if (ax.showLabel && ax.label) {
    // N5: lanes side by side (the eye's) have their label left of their own box.
    const cx = right ? fig.width - 16 : s.x - fig.layout.marginLeft + 18;
    const f = fig.fonts.label;
    const cy = s.y + s.height / 2;
    // E50 (FFT E1c-2): the room a label has, centred on its lane: to halfway into the gap to the next lane above and
    // below with a label on this side (2 units short of the page's edge past the last), so every label that was
    // drawn whole stays one line.
    // A label within that by `labelBound` fits unmeasured, as it always did (no measure: the canvas records none).
    let top = 2;
    let bottom = fig.height - 2;
    for (const p of fig.subplots) {
      if (p === s || p.x >= s.x + s.width || p.x + p.width <= s.x) continue;
      if (!(right ? p.yRight?.showLabel && p.yRight.label : p.kind === 'fft' || (p.kind === 'analog' && p.yLeft?.showLabel && p.yLeft.label))) continue;
      if (p.y + p.height <= s.y) top = Math.max(top, (p.y + p.height + s.y) / 2);
      else if (p.y >= s.y + s.height) bottom = Math.min(bottom, (s.y + s.height + p.y) / 2);
    }
    const room = 2 * Math.min(cy - top, bottom - cy);
    const lines = labelBound(ax.label, Math.max(f.size, fig.textFloor ?? 0)) <= room ? [ax.label] : yLabelLines(ax.label, s.height, (t) => fig.measure(t, fontCss(f)), room);
    const rotate = right ? Math.PI / 2 : -Math.PI / 2;
    const color = ax.color ?? fig.theme.fg;
    if (lines.length === 1) out.push(textItem(ax.label, cx, cy, f, color, 'center', 'middle', { rotate }));
    else {
      // E50: a label longer than its room is two rotated lines at the same font, side by side: the first
      // where the one line is drawn (its glyphs' tops face out), the second a line pitch inwards, both moved out as
      // far as the page allows when the second would meet the widest tick label.
      const size = Math.max(f.size, fig.textFloor ?? 0);
      const pitch = Math.round(size * 1.2);
      const half = size * 0.6;
      const tickW = ax.showTicks ? Math.max(0, ...d.ticks.map((tk) => fig.measure(tk.label, fontCss(fig.fonts.tick)))) : 0;
      const inner = ax.showTicks ? 8 + tickW + 2 : 4;
      const avail = right ? fig.width - 16 - (s.x + s.width + inner) : s.x - inner - cx;
      const outward = right ? 16 : cx - (s.x - fig.layout.marginLeft);
      const o = Math.max(Math.min(0, avail - pitch - half), -(outward - half - 1));
      const sgn = right ? -1 : 1;
      const maxWidth = Math.max(s.height, room);
      lines.forEach((text, i) => out.push(textItem(text, cx + sgn * (o + i * pitch), cy, f, color, 'center', 'middle', { rotate, maxWidth })));
    }
  }
}

/**
 * E50 (FFT E1c-2): `text`'s width at `size` as no face of the figures sets it wider: caption.ts's widths (at or above
 * DejaVu Sans, which are above Inter, Helvetica, STIX Two and Times at the labels' weight) but at least the monospace
 * 0.6 em, and 1 em for CJK and wider scripts.
 */
function labelBound(text: string, size: number): number {
  let em = 0;
  for (const ch of text) em += ch >= '⺀' ? 1 : Math.max(0.6, captionWidth(ch, 1));
  return em * size;
}

/**
 * E50 (FFT E1c-2): an axis label's lines in a lane `room` long with `most` units around its middle: the label whole
 * when it fits `most`, else two lines broken at the space (outside braces) that makes the longer of them shortest
 * with both fitting the lane, else both fitting `most`, else the longest first line that fits `most` and the rest,
 * ending in "…" only when it is still too long.
 */
export function yLabelLines(label: string, room: number, measure: (t: string) => number, most = room): string[] {
  if (measure(label) <= Math.max(room, most)) return [label];
  const cuts: number[] = [];
  let depth = 0;
  for (let i = 0; i < label.length; i++) {
    const c = label[i];
    if (c === '{') depth++;
    else if (c === '}') depth = Math.max(0, depth - 1);
    else if (c === ' ' && depth === 0) cuts.push(i);
  }
  if (cuts.length === 0) return [label];
  const pairs: { a: string; b: string; wa: number; wb: number; i: number }[] = [];
  for (const i of cuts) {
    const a = label.slice(0, i).trimEnd();
    const b = label.slice(i + 1).trimStart();
    if (a && b) pairs.push({ a, b, wa: measure(a), wb: measure(b), i });
  }
  const top = Math.max(room, most);
  for (const r of room < top ? [room, top] : [room]) {
    let best: string[] | null = null;
    let bestW = Infinity;
    for (const p of pairs) {
      const w = Math.max(p.wa, p.wb);
      if (w <= r && w < bestW) {
        bestW = w;
        best = [p.a, p.b];
      }
    }
    if (best) return best;
  }
  let at = cuts[0];
  for (const p of pairs) if (p.wa <= top) at = p.i;
  const a = label.slice(0, at).trimEnd();
  const rest = [...label.slice(at + 1).trimStart()];
  let b = rest.join('');
  while (rest.length > 1 && measure(b) > top) {
    rest.pop();
    b = `${rest.join('').trimEnd()}…`;
  }
  return [a, b];
}

function xAxisItems(fig: SceneFigure, s: SceneSubplot, last: boolean, sy1: number, sn: Snaps, out: DisplayItem[]): void {
  const ax = s.xOwn ?? fig.x;
  const d = ax.domain;
  const dir = fig.tickDirection === 'in' ? 1 : -1;
  if (ax.showTicks) {
    const p = new PointList(32);
    const labels: DisplayItem[] = [];
    for (const mv of d.minorTicks) {
      const px = sn.tick(mapValueToPx(mv, d, s.x, s.width));
      if (px < s.x - 1 || px > s.x + s.width + 1) continue;
      p.push(px, sy1);
      p.push(px, sy1 - 2.5 * dir);
    }
    for (const tk of d.ticks) {
      const px = sn.tick(mapValueToPx(tk.value, d, s.x, s.width));
      if (px < s.x - 2 || px > s.x + s.width + 2) continue;
      p.push(px, sy1);
      p.push(px, sy1 - (tk.minor ? 3.5 : 4.5) * dir);
      labels.push({ k: 'text', text: tk.label, x: px, y: s.y + s.height + 8, font: fig.fonts.tick, color: fig.theme.muted, align: 'center', baseline: 'top' });
    }
    segmentsItem(p, { color: fig.theme.spine, width: sn.tickW }, out);
    for (const l of labels) out.push(l);
  }
  if (ax.showLabel && ax.label) {
    const labelY = last || (s.xOwn && s.y + s.height + fig.layout.marginBottom >= fig.height - 1) ? fig.height - 8 - (fig.layout.caption?.room ?? 0) : s.y + s.height + 32;
    const f = fig.fonts.label;
    const item = textItem(ax.label, s.x + s.width / 2, labelY, f, fig.theme.fg, 'center', 'bottom');
    // Rich runs are placed by their middle (the canvas renderer's rule since the engine).
    if (item.rich) item.y = labelY - f.size * 0.5;
    out.push(item);
  }
}

function spineItem(fig: SceneFigure, s: SceneSubplot, sn: Snaps, out: DisplayItem[]): [number, number, number, number] {
  const sx0 = sn.spine(s.x);
  const sy0 = sn.spine(s.y);
  const sx1 = sn.spine(s.x + s.width);
  const sy1 = sn.spine(s.y + s.height);
  const stroke = { color: fig.theme.spine, width: sn.spineW };
  if (fig.despine) {
    const xy = s.yRight ? [sx0, sy0, sx0, sy1, sx1, sy1, sx1, sy0, sx1, sy1] : [sx0, sy0, sx0, sy1, sx1, sy1];
    out.push({ k: 'path', xy: Float64Array.from(xy), starts: s.yRight ? [0, 3] : undefined, stroke });
  } else {
    out.push({ k: 'rect', x: sx0, y: sy0, w: sx1 - sx0, h: sy1 - sy0, stroke });
  }
  return [sx0, sy0, sx1, sy1];
}

export interface DisplayListOptions {
  /** Also the overlay's items as an export shows them (cursors, markers, annotations; displayOverlay.ts, E2a). */
  overlay?: boolean;
}

/** The display list of a semantic figure. */
export function toDisplayList(fig: SceneFigure, opts: DisplayListOptions = {}): DisplayList {
  const out: DisplayItem[] = [];
  const { width, height, theme } = fig;
  const sn = snapsOf(fig.dpr);
  out.push(fig.background === null ? { k: 'rect', x: 0, y: 0, w: width, h: height, clear: true } : { k: 'rect', x: 0, y: 0, w: width, h: height, fill: fig.background });

  if (fig.title) {
    const L = fig.layout;
    const narrow = width < 520;
    const f = fig.title.font;
    const font = narrow ? { ...f, size: Math.max(12, f.size - 1.5) } : f;
    const tx = narrow ? width / 2 : L.marginLeft + (width - L.marginLeft - L.marginRight) / 2;
    const maxWidth = Math.max(120, Math.min(tx - 10, width - tx - 10) * 2);
    out.push(textItem(fig.title.text, tx, 22, font, theme.fg, 'center', 'middle', { maxWidth }));
  }

  const lastIdx = fig.subplots.length - 1;
  const firstTime = fig.subplots.findIndex((s) => s.kind !== 'fft');
  fig.subplots.forEach((s, idx) => {
    out.push({ k: 'rect', x: s.x, y: s.y, w: s.width, h: s.height, fill: theme.axesBg });
    if (s.kind !== 'fft') gridItems(fig, s, sn, out);
    if (s.kind !== 'fft' && fig.dayMarks.length > 0) dayMarkItems(fig, s, idx === firstTime, sn, out);
    subplotContent(fig, s, out);
    if (s.content === 'spectrogram') spectrogramBarItems(fig, s, out);
    const [sx0, , sx1, sy1] = spineItem(fig, s, sn, out);
    if (s.kind === 'analog' && s.yLeft) yAxisItems(fig, s, s.yLeft, sx0, sn, out);
    if (s.yRight) yAxisItems(fig, s, s.yRight, sx1, sn, out);
    if (s.xAxis) xAxisItems(fig, s, idx === lastIdx, sy1, sn, out);
  });

  legendItems(fig, out);
  hoveredItems(fig, out);
  if (opts.overlay) overlayItems(fig, out);
  captionItems(fig, out);
  if (fig.textFloor !== undefined) raiseText(out, fig.textFloor);
  return { width, height, items: out };
}

/** CP3: every text item below `floor` units drawn at `floor` (a preset's text size; its boxes were measured so). */
function raiseText(items: DisplayItem[], floor: number): void {
  for (const it of items) {
    if (it.k === 'text' && it.font.size < floor) it.font = { ...it.font, size: floor };
    else if (it.k === 'clip') raiseText(it.items, floor);
  }
}

