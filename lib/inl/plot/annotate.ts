/**
 * V5a (D36): the INL & DNL analyser's annotations on a chart: their display items, hit tests and drags. The plotter's
 * text box and arrow and INL's code marker (annotateForm.ts, re-exported here) are laid out on a built chart's panels
 * at its current view (`noteLayout`): every note in data units goes through the panel's own axis maths (frame.ts'
 * `panelX`/`panelY`, linear or log10), its items inside a clip of its panel's plot rect, text measured in the charts'
 * face (theme.ts `font`). The page draws them between the chart's list and its legend (`withNotes`, then legend.ts'
 * `withLegend`), on screen and in the figure exports alike.
 *
 * Sizes follow the plotter (scene/displayOverlay.ts' `annotationItems`, interaction.ts' `hitTestAnnotation` and
 * `computeMarkerLabelRect`), written out again here: those are private or need a `PlotLayout`.
 *
 * - Text box: its left edge at `x`, centred on `y`; padding 8, font 11.5 (600 unless `fontWeight: 'normal'`), line
 *   1.35 em, at least 36 px of text, border 1.25, background 0.94. Handle: `body` (the box and 4 px around it).
 * - Arrow: from the tail `x2, y2` to the tip `x, y`, 1.8 px, a filled head of 10 px at ±30°; its text in a box
 *   centred above the tail (font 11, line 1.32 em, padding 6 by 4). Handles: `tip` and `tail` (12 px around each), then
 *   `body` (8 px from the shaft, or on its text box).
 * - Code marker: a ring of 5.5 px on the trace's point at the code (`MarkerSource.at`), its label box (20 px high,
 *   font 11) beside it or at the dragged offset, with a leader, dashed while
 *   the label sits in its automatic place and solid once dragged (the rule the FFT and the plotter share, P7). Handles: `body` (12 px around
 *   the ring; a drag moves it along x to the nearest code of its trace) and `label` (the label box and 3 px around
 *   it; a drag sets its offset). A marker whose trace or code is gone is drawn nowhere and listed in `orphans`.
 *
 * Hits count only inside the note's panel (what the clip shows); the last note drawn is hit first.
 */
import type { SceneFont } from '../../plotter/scene/font';
import type { DisplayItem, DisplayList, DLText } from '../../plotter/scene/list';
import { hasRichFormatting, parseScientificRichText } from '../../plotter/richText';
import { font, type ChartTheme } from '../chart/theme';
import type { ArrowNote, InlNote, MarkerNote, NoteKind, TextNote } from './annotateForm';
import { panelX, panelXValue, panelY, panelYValue, plotClip, type ChartPanel } from './frame';
import type { Rect } from './legend';

export * from './annotateForm';

/** The plotter's sizes in px (see the head of this file). */
export const NOTE_LOOK = Object.freeze({
  text: { size: 11.5, pad: 8, border: 1.25, bgOpacity: 0.94, minW: 36, line: 1.35, r: 4 },
  arrow: { width: 1.8, head: 10, headAngle: Math.PI / 6, size: 11, line: 1.32, minW: 24, padX: 6, padY: 4, gap: 4, border: 1, tail: [48, 36] as const },
  marker: { ring: 5.5, ringWidth: 1.8, halo: 4, size: 11, boxH: 20, padX: 6, gapX: 10, gapY: 6, edge: 4, leader: 1.1, dash: [3, 2] as const, outside: 4 },
});

/** Hit sizes in px: around a point handle, from an arrow's shaft, around a text box, around a marker's label. */
export const NOTE_HIT = Object.freeze({ radius: 12, segment: 8, box: 4, label: 3 });

export type NoteHandle = 'body' | 'tip' | 'tail' | 'label';

/** Text width in px in a font (the page passes the canvas' measure; the default is an estimate). */
export type NoteMeasure = (text: string, f: SceneFont) => number;
const estimate: NoteMeasure = (t, f) => t.length * f.size * 0.6;

/** A marker's point in the chart's data units, the value its label shows and the trace's colour. */
export interface MarkerPoint {
  x: number;
  y: number;
  value: number;
  colour?: string;
}

/** Where a code of a trace is drawn now, and the code of a trace nearest to an x (null: gone). */
export interface MarkerSource {
  at(trace: string, code: number, p?: ChartPanel): MarkerPoint | null;
  nearest(trace: string, x: number): number | null;
  /** K27c (BL598): charts whose keys are not codes (export/pyspec/marks.ts): the key drawn nearest a point in px on
   *  panel `p`, and the key `n` points on (`dir` −1 or 1; null: none that way). */
  closest?(trace: string, p: ChartPanel, px: number, py: number): number | null;
  step?(trace: string, code: number, dir: number, n: number): number | null;
}

export interface NoteOptions {
  measure?: NoteMeasure;
  /** Required for markers: without it every marker is orphaned. */
  source?: MarkerSource | null;
  /** A marker's label from its code and value (the page's `inl.ann.markerLabel` and unit); default `markerText`. K27c
   *  (BL598): with its trace and x, for a key that is not a code; `keyed`: the label words such keys itself. */
  label?: (code: number, value: number, trace: string, x: number) => string;
  keyed?: boolean;
  /** The default label's unit (`LSB`, `V`). */
  unit?: string;
  /** What an empty text box shows (the page's `inl.ann.placeholder`). */
  placeholder?: string;
}

/** One drawn note: its panel, its anchor (text box), tip (arrow) or ring (marker) `a`, its tail `b` (else = `a`), and
 *  its box (text box, arrow text, marker label; null when it has none). */
export interface NoteBox {
  id: string;
  kind: NoteKind;
  panel: ChartPanel;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  rect: Rect | null;
}

export interface NoteLayout {
  boxes: NoteBox[];
  /** The clipped items of every panel with notes, in panel order. */
  items: DisplayItem[];
  /** Markers whose trace or code is gone (kept in the state, drawn nowhere). */
  orphans: string[];
}

export interface NoteHit {
  id: string;
  handle: NoteHandle;
}

const MINUS = '−';

/** A number for a marker's label: 4 significant digits, exponent outside 1e-3 … 1e6, a real minus sign. */
export function noteNumber(v: number): string {
  const a = Math.abs(v);
  const s = a !== 0 && (a < 1e-3 || a >= 1e6) ? v.toExponential(2) : String(Number(v.toPrecision(4)));
  return s.replace('-', MINUS);
}

/** The default label of a marker: `code: value unit`. */
export const markerText = (code: number, value: number, unit = ''): string => `${code}: ${noteNumber(value)}${unit ? ` ${unit}` : ''}`;

/** K14 (BL432): a note's text item, rich (the plotter's scientific rich text: `V_{out}`, `x^2`, `\mu`) when it has
 *  such formatting, so the canvas, the SVG and the PDF draw it as the plotter does (scene/list.ts `textItem`). */
const textOf = (text: string, x: number, y: number, f: SceneFont, color: string, align: DLText['align']): DLText => {
  const it: DLText = { k: 'text', text, x, y, font: f, color, align, baseline: 'middle' };
  if (hasRichFormatting(text)) it.rich = true;
  return it;
};

/** A line's width as it is drawn: rich text as its runs, sub- and superscripts at the plotter's smaller size
 *  (richText.ts `measureRichTextCanvas`: 0.72 of the size, at least 7.5 px). */
export function noteTextWidth(text: string, f: SceneFont, measure: NoteMeasure = estimate): number {
  if (!hasRichFormatting(text)) return measure(text, f);
  let w = 0;
  for (const r of parseScientificRichText(text)) w += measure(r.text, r.script === 'normal' ? f : { ...f, size: Math.max(7.5, f.size * 0.72) });
  return w;
}

function ring(cx: number, cy: number, r: number): Float64Array {
  const n = 24;
  const xy = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI;
    xy[2 * i] = cx + r * Math.cos(a);
    xy[2 * i + 1] = cy + r * Math.sin(a);
  }
  return xy;
}

const inside = (r: Rect, px: number, py: number, pad = 0): boolean => px >= r.x - pad && px <= r.x + r.w + pad && py >= r.y - pad && py <= r.y + r.h + pad;
const ok = (...v: number[]): boolean => v.every(Number.isFinite);

function widest(lines: readonly string[], f: SceneFont, min: number, measure: NoteMeasure): number {
  let w = min;
  for (const l of lines) w = Math.max(w, noteTextWidth(l, f, measure));
  return w;
}

function textBox(n: TextNote, p: ChartPanel, th: ChartTheme, o: NoteOptions, out: DisplayItem[]): NoteBox | null {
  const T = NOTE_LOOK.text;
  const px = panelX(p, n.x);
  const py = panelY(p, n.y);
  if (!ok(px, py)) return null;
  const f = font(th.sans, n.fontSize ?? T.size, n.fontWeight === 'normal' ? '400' : '600');
  const pad = n.padding ?? T.pad;
  const border = n.borderWidth ?? T.border;
  const bgOpacity = n.bgOpacity ?? T.bgOpacity;
  const lines = (n.text || o.placeholder || 'Note').split('\n');
  const lineH = Math.round(f.size * T.line);
  const w = widest(lines, f, T.minW, o.measure ?? estimate) + pad * 2;
  const h = lines.length * lineH + pad * 1.5;
  const y = py - h / 2;
  if (bgOpacity > 0.01) out.push({ k: 'rrect', x: px, y, w, h, r: T.r, fill: n.bgColor || th.plot, alpha: Math.min(1, bgOpacity) });
  if (border > 0) out.push({ k: 'rrect', x: px, y, w, h, r: T.r, stroke: { color: n.color || th.axis, width: border } });
  const align = n.textAlign ?? 'left';
  const tx = align === 'center' ? px + w / 2 : align === 'right' ? px + w - pad : px + pad;
  const y0 = y + (h - lines.length * lineH) / 2;
  lines.forEach((l, i) => out.push(textOf(l, tx, y0 + (i + 0.5) * lineH, f, n.color || th.ink, align)));
  return { id: n.id, kind: 'textbox', panel: p, ax: px, ay: py, bx: px, by: py, rect: { x: px, y, w, h } };
}

function arrowBox(n: ArrowNote, p: ChartPanel, th: ChartTheme, o: NoteOptions, out: DisplayItem[]): NoteBox | null {
  const A = NOTE_LOOK.arrow;
  const px = panelX(p, n.x);
  const py = panelY(p, n.y);
  const px2 = panelX(p, n.x2 ?? n.x);
  const py2 = panelY(p, n.y2 ?? n.y);
  if (!ok(px, py, px2, py2)) return null;
  const col = n.color || th.ink;
  out.push({ k: 'path', xy: Float64Array.of(px2, py2, px, py), stroke: { color: col, width: A.width } });
  const a = Math.atan2(py - py2, px - px2);
  const s = A.head;
  out.push({
    k: 'path',
    xy: Float64Array.of(px, py, px - s * Math.cos(a - A.headAngle), py - s * Math.sin(a - A.headAngle), px - s * Math.cos(a + A.headAngle), py - s * Math.sin(a + A.headAngle)),
    close: true,
    fill: col,
  });
  let rect: Rect | null = null;
  if (n.text) {
    const f = font(th.sans, n.fontSize ?? A.size, n.fontWeight === 'normal' ? '400' : '600');
    const lines = n.text.split('\n');
    const lineH = Math.round(f.size * A.line);
    const w = widest(lines, f, A.minW, o.measure ?? estimate) + A.padX * 2;
    const h = lines.length * lineH + A.padY * 2;
    rect = { x: px2 - w / 2, y: py2 - h - A.gap, w, h };
    out.push({ k: 'rrect', x: rect.x, y: rect.y, w, h, r: NOTE_LOOK.text.r, fill: n.bgColor || th.plot, stroke: { color: col, width: A.border } });
    lines.forEach((l, i) => out.push(textOf(l, px2, rect!.y + A.padY + (i + 0.5) * lineH, f, col, 'center')));
  }
  return { id: n.id, kind: 'arrow', panel: p, ax: px, ay: py, bx: px2, by: py2, rect };
}

function markerBox(n: MarkerNote, pt: MarkerPoint, p: ChartPanel, th: ChartTheme, o: NoteOptions, out: DisplayItem[]): NoteBox | null {
  const M = NOTE_LOOK.marker;
  const px = panelX(p, pt.x);
  const py = panelY(p, pt.y);
  if (!ok(px, py) || !inside(p, px, py, M.outside)) return null;
  const col = n.color || pt.colour || th.accent;
  const xy = ring(px, py, M.ring);
  out.push({ k: 'path', xy, close: true, stroke: { color: th.plot, width: M.halo } });
  out.push({ k: 'path', xy, close: true, stroke: { color: col, width: M.ringWidth } });
  let rect: Rect | null = null;
  if (n.showLabel !== false) {
    const f = font(th.sans, n.fontSize ?? M.size);
    const value = o.label ? o.label(n.code, pt.value, n.trace, pt.x) : markerText(n.code, pt.value, o.unit);
    const caption = n.text ? `${n.text} · ${value}` : value;
    const w = noteTextWidth(caption, f, o.measure ?? estimate) + M.padX * 2;
    const h = M.boxH;
    const moved = n.labelDx !== undefined && n.labelDy !== undefined;
    let bx: number;
    let by: number;
    if (moved) {
      bx = px + n.labelDx!;
      by = py + n.labelDy!;
    } else {
      bx = px + M.gapX + w <= p.x + p.w - M.edge ? px + M.gapX : Math.max(p.x + M.edge, px - w - M.gapX);
      by = Math.max(p.y + M.edge, py - h - M.gapY);
    }
    rect = { x: bx, y: by, w, h };
    if (!inside(rect, px, py)) {
      const lx = Math.max(bx, Math.min(bx + w, px));
      const ly = Math.max(by, Math.min(by + h, py));
      out.push({ k: 'path', xy: Float64Array.of(px, py, lx, ly), stroke: { color: col, width: M.leader, ...(moved ? {} : { dash: M.dash }) } });
    }
    out.push({ k: 'rrect', x: bx, y: by, w, h, r: NOTE_LOOK.text.r, fill: n.bgColor || th.plot, stroke: { color: col, width: M.leader } });
    out.push(textOf(caption, bx + M.padX, by + h / 2, f, th.ink, 'left'));
  }
  return { id: n.id, kind: 'marker', panel: p, ax: px, ay: py, bx: px, by: py, rect };
}

/**
 * The notes of a chart key laid out on the chart's panels as drawn (the builder's `panels`, at the current view): their
 * items, clipped per panel, and their boxes for `noteHit`. A note whose panel is not among `panels` draws nothing; a
 * marker whose trace or code `o.source` no longer has is listed in `orphans`.
 */
export function noteLayout(notes: readonly InlNote[], panels: readonly ChartPanel[], th: ChartTheme, o: NoteOptions = {}): NoteLayout {
  const boxes: NoteBox[] = [];
  const orphans: string[] = [];
  const per = new Map<string, DisplayItem[]>();
  for (const n of notes) {
    const p = panels.find((q) => q.id === n.subplot);
    if (!p || !(p.w > 0) || !(p.h > 0)) continue;
    let into = per.get(p.id);
    if (!into) per.set(p.id, (into = []));
    let box: NoteBox | null;
    if (n.kind === 'marker') {
      const pt = o.source?.at(n.trace, n.code, p) ?? null;
      if (!pt) {
        orphans.push(n.id);
        continue;
      }
      box = markerBox(n, pt, p, th, o, into);
    } else box = n.kind === 'arrow' ? arrowBox(n, p, th, o, into) : textBox(n, p, th, o, into);
    if (box) boxes.push(box);
  }
  const items: DisplayItem[] = [];
  for (const p of panels) {
    const it = per.get(p.id);
    if (it?.length) items.push(plotClip(p, it));
  }
  return { boxes, items, orphans };
}

/** The list with the notes drawn over it (the list itself without notes); the legend goes on after (legend.ts). */
export function withNotes(list: DisplayList, L: NoteLayout | null): DisplayList {
  return L && L.items.length ? { ...list, items: [...list.items, ...L.items] } : list;
}

function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** The note and handle under a point in px (the last note drawn first), or null. */
export function noteHit(L: NoteLayout, px: number, py: number): NoteHit | null {
  const H = NOTE_HIT;
  for (let i = L.boxes.length - 1; i >= 0; i--) {
    const b = L.boxes[i];
    if (!inside(b.panel, px, py)) continue;
    if (b.kind === 'textbox') {
      if (b.rect && inside(b.rect, px, py, H.box)) return { id: b.id, handle: 'body' };
    } else if (b.kind === 'arrow') {
      if (Math.hypot(px - b.ax, py - b.ay) <= H.radius) return { id: b.id, handle: 'tip' };
      if (Math.hypot(px - b.bx, py - b.by) <= H.radius) return { id: b.id, handle: 'tail' };
      if (segmentDistance(px, py, b.ax, b.ay, b.bx, b.by) <= H.segment || (b.rect && inside(b.rect, px, py, H.label))) return { id: b.id, handle: 'body' };
    } else {
      if (Math.hypot(px - b.ax, py - b.ay) <= H.radius) return { id: b.id, handle: 'body' };
      if (b.rect && inside(b.rect, px, py, H.label)) return { id: b.id, handle: 'label' };
    }
  }
  return null;
}

/** Whether a point is on any note (for the page's `skip` of the pan and zoom tools). */
export const onNote = (L: NoteLayout | null | undefined, px: number, py: number): boolean => !!L && noteHit(L, px, py) !== null;

/** A data value moved by `d` px on an axis (the value itself when the move leaves the axis, as ≤ 0 on a log axis). */
function moved(v: number, d: number, log: boolean, toPx: (v: number) => number, toValue: (px: number) => number): number {
  if (d === 0) return v;
  const r = toValue(toPx(v) + d);
  return Number.isFinite(r) && (!log || r > 0) ? r : v;
}

/**
 * The note dragged by (dx, dy) px from where it was drawn (`b`, its box in the layout at the press), on its panel's
 * axes (linear or log10): `body` moves a text box, an arrow (both ends) or a marker along x to the nearest code of
 * its trace (y follows the data); `tip` and `tail` move one end of an arrow; `label` moves a marker's label box.
 * Pass the note and box of the press with the whole drag so far; a marker's move needs the source.
 */
export function dragNote(n: InlNote, handle: NoteHandle, b: NoteBox, dx: number, dy: number, source?: MarkerSource | null): InlNote {
  const p = b.panel;
  const mx = (v: number) => moved(v, dx, p.xLog, (q) => panelX(p, q), (q) => panelXValue(p, q));
  const my = (v: number) => moved(v, dy, p.yLog, (q) => panelY(p, q), (q) => panelYValue(p, q));
  if (n.kind === 'textbox') return handle === 'body' ? { ...n, x: mx(n.x), y: my(n.y) } : n;
  if (n.kind === 'arrow') {
    const x2 = n.x2 ?? n.x;
    const y2 = n.y2 ?? n.y;
    if (handle === 'tip') return { ...n, x: mx(n.x), y: my(n.y), x2, y2 };
    if (handle === 'tail') return { ...n, x2: mx(x2), y2: my(y2) };
    return handle === 'body' ? { ...n, x: mx(n.x), y: my(n.y), x2: mx(x2), y2: my(y2) } : n;
  }
  if (handle === 'label') {
    if (!b.rect) return n;
    return { ...n, labelDx: b.rect.x - b.ax + dx, labelDy: b.rect.y - b.ay + dy };
  }
  if (handle !== 'body' || !source) return n;
  const pt = source.at(n.trace, n.code, p);
  if (!pt) return n;
  const code = source.closest ? source.closest(n.trace, p, panelX(p, pt.x) + dx, panelY(p, pt.y) + dy) : source.nearest(n.trace, mx(pt.x));
  return code === null || code === n.code ? n : { ...n, code };
}

/**
 * A marker at the pointer: of `traces` (ids of the chart's traces on panel `p`, shown ones), the one whose point at
 * its code nearest to the pointer's x is nearest the pointer in px; null when none has a point in the panel.
 */
export function markerAt(p: ChartPanel, px: number, py: number, traces: readonly string[], source: MarkerSource, id: string, color = ''): MarkerNote | null {
  const x = panelXValue(p, px);
  let best: MarkerNote | null = null;
  let bestD = Infinity;
  for (const trace of traces) {
    const code = !Number.isFinite(x) ? null : source.closest ? source.closest(trace, p, px, py) : source.nearest(trace, x);
    const pt = code === null ? null : source.at(trace, code, p);
    if (!pt || code === null) continue;
    const qx = panelX(p, pt.x);
    const qy = panelY(p, pt.y);
    if (!ok(qx, qy) || !inside(p, qx, qy)) continue;
    const d = Math.hypot(qx - px, qy - py);
    if (d < bestD) {
      bestD = d;
      best = { id, kind: 'marker', subplot: p.id, trace, code, color };
    }
  }
  return best;
}

/**
 * A new text box (its left edge at the pointer) or arrow (its tip at the pointer, its tail at `tail` px or 48 px
 * left and 36 px up, turned back into the panel near an edge) on panel `p`, in data units of the panel as drawn.
 * Markers: `markerAt`.
 */
export function newNote(kind: 'textbox' | 'arrow', p: ChartPanel, px: number, py: number, id: string, o: { text?: string; color?: string; tail?: readonly [number, number] } = {}): TextNote | ArrowNote | null {
  const x = panelXValue(p, px);
  const y = panelYValue(p, py);
  if (!ok(x, y)) return null;
  const base = { id, subplot: p.id, x, y, text: o.text ?? '', color: o.color ?? '', yAxis: 'left' as const };
  if (kind === 'textbox') return { ...base, kind: 'textbox' };
  const [ox, oy] = NOTE_LOOK.arrow.tail;
  const tx = o.tail ? o.tail[0] : px - ox >= p.x ? px - ox : px + ox;
  const ty = o.tail ? o.tail[1] : py - oy >= p.y ? py - oy : py + oy;
  const x2 = panelXValue(p, tx);
  const y2 = panelYValue(p, ty);
  return ok(x2, y2) ? { ...base, kind: 'arrow', x2, y2 } : null;
}

// ── A marker source over plain arrays ─────────────────────────────────────────────────────────────────────────

/** A trace's points by code: `codes` with their `y` (and `x`, default the code; `value` for the label, default `y`).
 *  NaN in `y` is a code without a point. */
export interface MarkerSeries {
  codes: ArrayLike<number>;
  y: ArrayLike<number>;
  x?: ArrayLike<number>;
  value?: ArrayLike<number>;
  colour?: string;
}

function ascending(a: ArrayLike<number>): boolean {
  for (let i = 1; i < a.length; i++) if (!(a[i] >= a[i - 1])) return false;
  return true;
}

/** First index with a[i] >= v in an ascending array. */
function lowerBound(a: ArrayLike<number>, v: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (a[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * A `MarkerSource` over the series of each trace id (the page builds it from the data the chart draws, so a marker
 * follows the values when the analysis changes). Lookups are binary searches when codes and x ascend, else scans.
 */
export function seriesSource(series: Readonly<Record<string, MarkerSeries | null | undefined>>): MarkerSource {
  const order = new Map<string, { codes: boolean; x: boolean }>();
  const get = (trace: string) => {
    const s = Object.prototype.hasOwnProperty.call(series, trace) ? series[trace] : null;
    if (!s) return null;
    let o = order.get(trace);
    if (!o) order.set(trace, (o = { codes: ascending(s.codes), x: s.x ? ascending(s.x) : ascending(s.codes) }));
    return { s, o };
  };
  const xOf = (s: MarkerSeries, i: number) => (s.x ? s.x[i] : s.codes[i]);
  const good = (s: MarkerSeries, i: number) => Number.isFinite(s.y[i]) && Number.isFinite(xOf(s, i)) && Number.isFinite(s.value ? s.value[i] : s.y[i]);
  return {
    at(trace, code) {
      const g = get(trace);
      if (!g) return null;
      const { s, o } = g;
      let i = -1;
      if (o.codes) {
        const j = lowerBound(s.codes, code);
        if (j < s.codes.length && s.codes[j] === code) i = j;
      } else {
        for (let k = 0; k < s.codes.length; k++) if (s.codes[k] === code) i = k;
      }
      if (i < 0 || !good(s, i)) return null;
      return { x: xOf(s, i), y: s.y[i], value: s.value ? s.value[i] : s.y[i], ...(s.colour ? { colour: s.colour } : {}) };
    },
    nearest(trace, x) {
      const g = get(trace);
      if (!g || !Number.isFinite(x)) return null;
      const { s, o } = g;
      const n = s.codes.length;
      let best = -1;
      if (o.x) {
        const xs = s.x ?? s.codes;
        const j = lowerBound(xs, x);
        let l = j - 1;
        while (l >= 0 && !good(s, l)) l--;
        let r = j;
        while (r < n && !good(s, r)) r++;
        if (l >= 0) best = l;
        if (r < n && (best < 0 || Math.abs(xOf(s, r) - x) < Math.abs(xOf(s, l) - x))) best = r;
      } else {
        let bestD = Infinity;
        for (let k = 0; k < n; k++) {
          if (!good(s, k)) continue;
          const d = Math.abs(xOf(s, k) - x);
          if (d < bestD) {
            bestD = d;
            best = k;
          }
        }
      }
      return best < 0 ? null : s.codes[best];
    },
  };
}
