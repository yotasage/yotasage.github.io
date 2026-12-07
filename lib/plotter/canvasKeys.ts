/**
 * Keyboard access to the plot (U6a, ux.md §11, D31): the canvas's items in Tab order, a selected item moved by
 * arrow keys in pixel steps, the view panned and zoomed in X when nothing is selected, and the plot's text
 * alternative and live readouts. Framework-free; `components/Plotter/useCanvasKeyboard.ts` drives it.
 */
import { listVisibleCursors, resolveAnalogSubplot, updateCursorById } from './cursors';
import type { AxisDomain, PlotLayout, SubplotRect } from './layout';
import { mapPxToValue, mapValueToPx } from './layoutMap';
import type { SelectedCanvasItem } from './overlayRenderer';
import { formatEng } from './types';
import type { CursorState, FigureConfig, TraceInfo } from './types';

type Layout = PlotLayout<TraceInfo>;
type Translate = (key: string, params?: Record<string, string | number>) => string;

/** Every item on the plot in Tab order: cursors (A, B, Y1, Y2, added), markers, text boxes and arrows, regions. */
export function canvasItems(figure: FigureConfig, cursors: CursorState, layout: Layout | null): SelectedCanvasItem[] {
  const out: SelectedCanvasItem[] = [];
  if (layout && layout.subplots.length > 0) for (const c of listVisibleCursors(cursors, layout)) out.push({ kind: 'cursor', id: c.id });
  for (const m of figure.markers) out.push({ kind: 'marker', id: m.id });
  for (const a of figure.annotations) out.push({ kind: 'annotation', id: a.id });
  for (const s of figure.spans) out.push({ kind: 'span', id: s.id });
  return out;
}

/**
 * The item Tab (or Shift+Tab with `back`) moves to from `current`: the next one, `null` for the canvas itself (Shift+Tab
 * from the first item), or `undefined` when the focus leaves the canvas (Tab after the last, Shift+Tab from nothing).
 */
export function nextCanvasItem(items: readonly SelectedCanvasItem[], current: SelectedCanvasItem | null, back: boolean): SelectedCanvasItem | null | undefined {
  const i = current ? items.findIndex((it) => it.kind === current.kind && it.id === current.id) : -1;
  if (back) return i > 0 ? items[i - 1] : i === 0 ? null : undefined;
  return i + 1 < items.length ? items[i + 1] : undefined;
}

const xOf = (layout: Layout, sub: SubplotRect<TraceInfo> | undefined) => {
  const s = sub ?? layout.subplots[0];
  return { dom: layout.xDomain, start: s.x, size: s.width };
};
/** `v` moved by `d` pixels along an axis (Y up when `invert`), so log axes step evenly too. */
const shift = (v: number, d: number, dom: AxisDomain, start: number, size: number, invert = false) =>
  mapPxToValue(mapValueToPx(v, dom, start, size, invert) + (invert ? -d : d), dom, start, size, invert);
const yDom = (sub: SubplotRect<TraceInfo>, axis: 'left' | 'right' | undefined) => (axis === 'right' && sub.yRight ? sub.yRight : sub.yLeft);

export type NudgePatch = { cursors: Partial<CursorState> } | { figure: Partial<FigureConfig> };

/**
 * The patch that moves `item` by `dx` pixels right and `dy` pixels up: a vertical cursor and a vertical region only in
 * X, a horizontal one only in Y, markers, text boxes and arrows in both. Null when the move does not apply.
 */
export function nudgeCanvasItem(item: SelectedCanvasItem, dx: number, dy: number, figure: FigureConfig, cursors: CursorState, layout: Layout | null): NudgePatch | null {
  if (!layout || layout.subplots.length === 0) return null;
  const subOf = (idx: number) => layout.subplots.find((s) => s.index === idx) ?? layout.subplots[0];
  if (item.kind === 'cursor') {
    const c = listVisibleCursors(cursors, layout).find((d) => d.id === item.id);
    if (!c) return null;
    if (c.orientation === 'v') {
      if (!dx) return null;
      const x = xOf(layout, undefined);
      const v = shift(c.value, dx, x.dom, x.start, x.size);
      if ((c.id === 'a' || c.id === 'b') && cursors.lockDeltaX) return { cursors: { a: cursors.a + v - c.value, b: cursors.b + v - c.value } };
      return { cursors: updateCursorById(cursors, c.id, { value: v }) };
    }
    if (!dy) return null;
    const sub = resolveAnalogSubplot(layout, c.subplot);
    if (!sub) return null;
    return { cursors: updateCursorById(cursors, c.id, { value: shift(c.value, dy, yDom(sub, c.yAxis), sub.y, sub.height, true) }) };
  }
  if (item.kind === 'marker') {
    const m = figure.markers.find((it) => it.id === item.id);
    if (!m) return null;
    const sub = subOf(m.subplot);
    const x = xOf(layout, sub);
    const next = { ...m, x: dx ? shift(m.x, dx, x.dom, x.start, x.size) : m.x, y: dy ? shift(m.y, dy, yDom(sub, m.yAxis), sub.y, sub.height, true) : m.y };
    return { figure: { markers: figure.markers.map((it) => (it.id === m.id ? next : it)) } };
  }
  if (item.kind === 'annotation') {
    const a = figure.annotations.find((it) => it.id === item.id);
    if (!a) return null;
    const sub = subOf(a.subplot);
    const x = xOf(layout, sub);
    const yd = yDom(sub, a.yAxis);
    const mx = (v: number) => (dx ? shift(v, dx, x.dom, x.start, x.size) : v);
    const my = (v: number) => (dy ? shift(v, dy, yd, sub.y, sub.height, true) : v);
    const next = { ...a, x: mx(a.x), y: my(a.y), ...(a.x2 !== undefined ? { x2: mx(a.x2) } : {}), ...(a.y2 !== undefined ? { y2: my(a.y2) } : {}) };
    return { figure: { annotations: figure.annotations.map((it) => (it.id === a.id ? next : it)) } };
  }
  const s = figure.spans.find((it) => it.id === item.id);
  if (!s) return null;
  const sub = subOf(s.subplot);
  let min: number;
  let max: number;
  if (s.orientation === 'v') {
    if (!dx) return null;
    const x = xOf(layout, sub);
    min = shift(s.min, dx, x.dom, x.start, x.size);
    max = shift(s.max, dx, x.dom, x.start, x.size);
  } else {
    if (!dy) return null;
    min = shift(s.min, dy, sub.yLeft, sub.y, sub.height, true);
    max = shift(s.max, dy, sub.yLeft, sub.y, sub.height, true);
  }
  return { figure: { spans: figure.spans.map((it) => (it.id === s.id ? { ...it, min, max, followCursors: false } : it)) } };
}

/**
 * The X limits after a view key with nothing selected: Left/Right pan by a tenth of the plot's width (Shift: half),
 * + and − zoom in and out by 1.25 around the middle. Null for any other key.
 */
export function viewKeyLimits(key: string, shiftKey: boolean, layout: Layout | null): [number, number] | null {
  if (!layout || layout.subplots.length === 0 || layout.isHistogram) return null;
  const x = xOf(layout, undefined);
  const at = (px: number) => mapPxToValue(px, x.dom, x.start, x.size);
  let lo: number;
  let hi: number;
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const d = (key === 'ArrowRight' ? 1 : -1) * x.size * (shiftKey ? 0.5 : 0.1);
    lo = x.start + d;
    hi = x.start + x.size + d;
  } else if (key === '+' || key === '=' || key === '-' || key === '−') {
    const f = key === '-' || key === '−' ? 1.25 : 1 / 1.25;
    lo = x.start + (x.size * (1 - f)) / 2;
    hi = x.start + (x.size * (1 + f)) / 2;
  } else return null;
  const a = at(lo);
  const b = at(hi);
  return Number.isFinite(a) && Number.isFinite(b) && b > a ? [a, b] : null;
}

const num = (v: number, unit = '') => formatEng(v, unit, 4);

/** One item in words for the live region: "Cursor A at 1.25 ms", "Marker M1 at X 2 ms, Y 0.41". */
export function describeCanvasItem(item: SelectedCanvasItem, figure: FigureConfig, cursors: CursorState, layout: Layout | null, xUnit: string, t: Translate): string {
  if (item.kind === 'cursor') {
    const c = layout ? listVisibleCursors(cursors, layout).find((d) => d.id === item.id) : undefined;
    return c ? t('plotter.a11y.cursor', { name: c.label, value: num(c.value, c.orientation === 'v' ? xUnit : '') }) : '';
  }
  if (item.kind === 'marker') {
    const m = figure.markers.find((it) => it.id === item.id);
    if (!m) return '';
    const unit = layout?.subplots.flatMap((sp) => sp.traces).find((tr) => tr.config.id === m.traceId)?.config.unit ?? '';
    return t('plotter.a11y.marker', { name: m.label, x: num(m.x, xUnit), y: num(m.y, unit) });
  }
  if (item.kind === 'annotation') {
    const a = figure.annotations.find((it) => it.id === item.id);
    if (!a) return '';
    return t(a.kind === 'arrow' ? 'plotter.a11y.arrow' : 'plotter.a11y.textbox', { name: a.text.slice(0, 60), x: num(a.x, xUnit), y: num(a.y) });
  }
  const s = figure.spans.find((it) => it.id === item.id);
  if (!s) return '';
  const u = s.orientation === 'v' ? xUnit : '';
  return t('plotter.a11y.span', { name: s.label, from: num(s.min, u), to: num(s.max, u) });
}

/** The live region's text: the selected item, then A, B and ΔX while the A/B cursors are on. */
export function canvasReadout(item: SelectedCanvasItem | null, figure: FigureConfig, cursors: CursorState, layout: Layout | null, xUnit: string, t: Translate): string {
  const parts: string[] = [];
  if (item) parts.push(describeCanvasItem(item, figure, cursors, layout, xUnit, t));
  if (cursors.enabled && layout && !layout.isHistogram && !layout.isXY) {
    parts.push(t('plotter.a11y.cursorsAB', { a: num(cursors.a, xUnit), b: num(cursors.b, xUnit), dx: num(cursors.b - cursors.a, xUnit) }));
  }
  return parts.filter(Boolean).join('. ');
}

/** The plot's text alternative: the traces shown with their lanes' X and Y ranges, then how the keys work. */
export function canvasSummary(layout: Layout | null, xUnit: string, itemCount: number, t: Translate): string {
  const parts: string[] = [];
  const traces = layout ? layout.subplots.flatMap((sub) => sub.traces.filter((tr) => tr.config.visible).map((tr) => ({ tr, sub }))) : [];
  if (!layout || traces.length === 0) parts.push(t('plotter.a11y.noTraces'));
  else {
    parts.push(t('plotter.a11y.summary', { count: traces.length, xmin: num(layout.xDomain.min, xUnit), xmax: num(layout.xDomain.max, xUnit) }));
    for (const { tr, sub } of traces.slice(0, 24)) {
      if (sub.kind === 'digital') { parts.push(t('plotter.a11y.digital', { name: tr.config.label, lane: sub.index + 1 })); continue; }
      const d = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
      parts.push(t('plotter.a11y.trace', { name: tr.config.label, lane: sub.index + 1, ymin: num(d.min, tr.config.unit), ymax: num(d.max, tr.config.unit) }));
    }
  }
  parts.push(t('plotter.a11y.help', { count: itemCount }));
  return parts.join(' ');
}
