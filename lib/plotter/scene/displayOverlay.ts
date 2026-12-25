/**
 * The overlay's items in the display list (E2a): what the page's overlay (engine.ts, overlayRenderer.ts) draws over the
 * plot, without selection, handles, drafts or the crosshair, so exports show it as the screen does: the spans that
 * follow the cursors, the vertical cursors (A and B as `exportShowCursors` asks, the extra ones always) with their
 * pills and snap dots, the horizontal cursors (Y1, Y2 with the ΔY readout, the extra ones), the markers with their
 * callouts, the text boxes and arrows (with heads), and the A and B value badges on the X axis. Every size, colour and
 * font is the overlay's; `toDisplayList(figure, { overlay: true })` appends these after the base layer.
 */
import type { PlotMarker } from '../types';
import { formatEng } from '../types';
import { computeMarkerLabelRect } from '../interaction';
import type { AxisDomain, SubplotRect } from '../layout';
import { figureXToPx, mapValueToPx } from '../layoutMap';
import { BADGE_FONT, layoutBadges } from '../render/badges';
import { MONO_FONT, crisp } from '../render/ctx';
import { shownColor } from '../traceStyle';
import { layoutLaneTags } from '../linkedCursors';
import type { SceneCursor, SceneFigure, SceneFont } from './figure';
import type { DLPath, DLStroke, DLText, DisplayItem } from './list';

const mono = (weight: string, size: number): SceneFont => ({ weight, size, family: MONO_FONT });
const PILL_V = mono('700', 10);
const PILL_H = mono('700', 9.5);
const READOUT = mono('600', 10);
const CAPTION = mono('600', 10.5);
const BADGE = mono('600', 10.5);
const DASH = [5, 3];

const fontOf = (f: SceneFont) => `${f.weight} ${f.size}px ${f.family}`;

/** A closed polygon of a circle (32 sides: under 0.5 % of the radius off the arc). */
function circle(cx: number, cy: number, r: number): Float64Array {
  const n = 32;
  const xy = new Float64Array(2 * n);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI;
    xy[2 * i] = cx + r * Math.cos(a);
    xy[2 * i + 1] = cy + r * Math.sin(a);
  }
  return xy;
}

const line = (x0: number, y0: number, x1: number, y1: number, stroke: DLStroke): DLPath => ({ k: 'path', xy: Float64Array.of(x0, y0, x1, y1), stroke });

function text(t: string, x: number, y: number, font: SceneFont, color: string, align: DLText['align'], extra: Partial<DLText> = {}): DLText {
  return { k: 'text', text: t, x, y, font, color, align, baseline: 'middle', ...extra };
}

type Sub = SubplotRect;

function cursorSpanItems(fig: SceneFigure, out: DisplayItem[]): void {
  const L = fig.layout;
  for (const sp of fig.cursorSpans) {
    const s = L.subplots.find((x) => x.index === sp.subplot);
    if (!s || s.kind !== 'analog') continue;
    const px0 = figureXToPx(sp.min, L.xDomain, s);
    const px1 = figureXToPx(sp.max, L.xDomain, s);
    const left = Math.min(px0, px1);
    const rw = Math.abs(px1 - px0);
    const fill = sp.color || fig.theme.cursorB;
    const alpha = fill.startsWith('#') ? Math.max(0.02, Math.min(0.85, typeof sp.opacity === 'number' ? sp.opacity : 0.16)) : 1;
    const items: DisplayItem[] = [{ k: 'rect', x: left, y: s.y, w: rw, h: s.height, fill, alpha }];
    if (sp.showLabel && sp.label && rw >= 34) {
      items.push({ k: 'text', text: sp.label, x: left + rw / 2, y: s.y + 20, font: { weight: '600', size: 10, family: fig.theme.fontFamily }, color: fig.theme.muted, align: 'center', baseline: 'top', maxWidth: Math.max(20, rw - 10) });
    }
    out.push({ k: 'clip', x: s.x, y: s.y, w: s.width, h: s.height, items });
  }
}

function vCursorItems(fig: SceneFigure, showAB: boolean, out: DisplayItem[]): void {
  const L = fig.layout;
  const time = L.subplots.filter((s) => s.kind !== 'fft');
  const extras = fig.cursors.filter((c) => c.orientation === 'v' && c.id !== 'A' && c.id !== 'B');
  if (!(showAB || extras.length > 0) || L.isHistogram || L.isXY || time.length === 0) return;
  const first = time[0];
  const last = time[time.length - 1];
  // F1: eye lanes each show a cursor in their own range (as the canvas, engine.ts); else one line over every lane.
  const columns = first.xPer !== undefined ? time.map((s) => ({ sub: s, topY: s.y, botY: s.y + s.height })) : [{ sub: first, topY: first.y, botY: last.y + last.height }];
  const draw = (c: SceneCursor, color: string) => {
    if (c.value < L.xDomain.min || c.value > L.xDomain.max) return;
    const tag = c.label || c.id.toUpperCase();
    for (const { sub, topY, botY } of columns) {
      const px = crisp(figureXToPx(c.value, L.xDomain, sub));
      out.push(line(px, topY, px, botY, { color, width: 1.5, dash: DASH }));
      const pillW = Math.max(18, Math.ceil(fig.measure(tag, fontOf(PILL_V))) + 10);
      out.push({ k: 'rrect', x: px - pillW / 2, y: topY - 1, w: pillW, h: 16, r: 4, fill: color });
      out.push(text(tag, px, topY + 7, PILL_V, '#ffffff', 'center'));
    }
  };
  if (showAB) {
    const ab = fig.cursors.filter((c) => c.id === 'A' || c.id === 'B');
    for (const c of ab) draw(c, shownColor(fig.theme, c.color));
    for (const c of ab) if (c.sample) snapDot(fig, c, out);
    const a = ab.find((c) => c.id === 'A');
    const b = ab.find((c) => c.id === 'B');
    if (a && b && fig.cursorRows.length > 0) laneTagItems(fig, a.value, b.value, out);
  }
  for (const c of extras) draw(c, c.color);
}

/** The ring and dot where A or B snaps to its trace (`drawCursorSnapDots`). */
function snapDot(fig: SceneFigure, c: SceneCursor, out: DisplayItem[]): void {
  const L = fig.layout;
  const smp = c.sample!;
  if (c.value < L.xDomain.min || c.value > L.xDomain.max) return;
  const s = L.subplots.find((x) => x.traces.some((t) => t.config.id === smp.traceId)) ?? L.subplots[0];
  if (!s || s.kind !== 'analog') return;
  const tr = s.traces.find((t) => t.config.id === smp.traceId);
  if (!tr) return;
  const yDom = smp.axis === 'right' && s.yRight ? s.yRight : s.yLeft;
  const px = figureXToPx(c.value, L.xDomain, s);
  const py = mapValueToPx(smp.y, yDom, s.y, s.height, true);
  if (py < s.y || py > s.y + s.height) return;
  out.push({ k: 'path', xy: circle(px, py, 5.5), close: true, fill: fig.theme.bg, stroke: { color: smp.color, width: 2.4 } });
  out.push({ k: 'path', xy: circle(px, py, 2.5), close: true, fill: shownColor(fig.theme, tr.config.color) });
}

/** N3: each linked lane's value tags at A and B and their dots (`layoutLaneTags`, as the overlay's `drawLaneTags`). */
function laneTagItems(fig: SceneFigure, a: number, b: number, out: DisplayItem[]): void {
  const tags = layoutLaneTags(fig.layout, fig.cursorRows, { a, b }, fig.theme, (t) => fig.measure(t, BADGE_FONT));
  for (const t of tags) if (t.dot) out.push({ k: 'path', xy: circle(t.dot.x, t.dot.y, 3.5), close: true, fill: t.bg, stroke: { color: fig.theme.bg, width: 1.5 } });
  for (const t of tags) {
    out.push({ k: 'rrect', x: t.x, y: t.y, w: t.w, h: t.h, r: 3, fill: t.bg });
    out.push(text(t.text, t.x + t.w / 2, t.y + t.h / 2 + 0.5, BADGE, t.fg, 'center'));
  }
}

function hCursorItems(fig: SceneFigure, out: DisplayItem[]): void {
  const L = fig.layout;
  const subOf = (i: number | null): Sub | undefined =>
    L.subplots.find((s) => s.kind === 'analog' && s.index === (i ?? 0)) ?? L.subplots.find((s) => s.kind === 'analog');
  const domOf = (s: Sub, axis: 'left' | 'right'): AxisDomain => (axis === 'right' && s.yRight ? s.yRight : s.yLeft);
  const draw = (c: SceneCursor, color: string) => {
    const s = subOf(c.subplot);
    if (!s) return;
    const d = domOf(s, c.axis);
    if (c.value < d.min || c.value > d.max) return;
    const tag = c.label || c.id.toUpperCase();
    const py = crisp(mapValueToPx(c.value, d, s.y, s.height, true));
    out.push(line(s.x, py, s.x + s.width, py, { color, width: 1.4, dash: DASH }));
    const pill = `${tag} ${formatEng(c.value)}`;
    const pillW = Math.max(28, Math.ceil(fig.measure(pill, fontOf(PILL_H))) + 10);
    const bx = s.x + s.width - pillW - 4;
    out.push({ k: 'rrect', x: bx, y: py - 8, w: pillW, h: 16, r: 4, fill: color });
    out.push(text(pill, bx + pillW / 2, py, PILL_H, '#ffffff', 'center'));
  };
  const y1 = fig.cursors.find((c) => c.id === 'Y1');
  const y2 = fig.cursors.find((c) => c.id === 'Y2');
  if (y1 && y2) {
    draw(y1, shownColor(fig.theme, y1.color));
    draw(y2, shownColor(fig.theme, y2.color));
    const s = subOf(y1.subplot);
    if (s && y1.subplot === y2.subplot && y1.axis === y2.axis) {
      const t = `${y1.label}=${formatEng(y1.value)}  ${y2.label}=${formatEng(y2.value)}  ΔY=${formatEng(y2.value - y1.value)}`;
      const tw = fig.measure(t, fontOf(READOUT)) + 14;
      const bx = s.x + s.width - tw - 8;
      const by = s.y + s.height - 26;
      out.push({ k: 'rrect', x: bx, y: by, w: tw, h: 20, r: 4, fill: fig.theme.legendBg, stroke: { color: fig.theme.legendBorder, width: 1 } });
      out.push(text(t, bx + 7, by + 10, READOUT, fig.theme.fg, 'left'));
    }
  }
  for (const c of fig.cursors) if (c.orientation === 'h' && c.id !== 'Y1' && c.id !== 'Y2') draw(c, c.color);
}

type SceneMarker = SceneFigure['markers'][number];

/** A marker's analog lane and its pin in figure units; null on a lane of another kind. */
function markerPin(fig: SceneFigure, m: SceneMarker): { s: Sub; px: number; py: number } | null {
  const L = fig.layout;
  const s = L.subplots.find((x) => x.index === m.subplot) ?? L.subplots[0];
  if (!s || s.kind !== 'analog') return null;
  const yDom = m.axis === 'right' && s.yRight ? s.yRight : s.yLeft;
  return { s, px: figureXToPx(m.x, L.xDomain, s), py: mapValueToPx(m.y, yDom, s.y, s.height, true) };
}

/**
 * A marker's callout as the page places it (`computeMarkerLabelRect`), for every writer (BL714): the box in figure
 * units, its pin, and the corner a writer with a font of its own holds still: `dx`, `dy` from the pin to the box's top
 * left corner, or to its top right corner when `right` (a label never moved that has no room right of its pin is
 * flipped to the pin's left, where its right edge is the fixed one; held at the lane's left edge it is the left again).
 * A moved label's offsets are the marker's own numbers. `dashed` is the leader's.
 */
export function markerCallout(fig: SceneFigure, m: SceneMarker, pin = markerPin(fig, m)): { px: number; py: number; x: number; y: number; w: number; h: number; caption: string; dx: number; dy: number; right: boolean; dashed: boolean } | null {
  if (!pin) return null;
  const { s, px, py } = pin;
  const caption = `${m.label ? `${m.label} ` : ''}(${formatEng(m.x, fig.xUnit)}, ${formatEng(m.y, m.unit)})`;
  const w = fig.measure(caption, fontOf(CAPTION)) + 12;
  const h = 20;
  const { bx, by } = computeMarkerLabelRect({ labelDx: m.labelDx, labelDy: m.labelDy } as PlotMarker, px, py, s, w, h);
  const moved = Number.isFinite(m.labelDx) && Number.isFinite(m.labelDy);
  const right = !moved && bx < px && bx > s.x + 4;
  return { px, py, x: bx, y: by, w, h, caption, dx: moved ? m.labelDx! : right ? bx + w - px : bx - px, dy: moved ? m.labelDy! : by - py, right, dashed: m.leaderDash ?? moved };
}

function markerItems(fig: SceneFigure, out: DisplayItem[]): void {
  const th = fig.theme;
  for (const m of fig.markers) {
    const at = markerPin(fig, m);
    if (!at) continue;
    const { s, px, py } = at;
    if (px < s.x - 4 || px > s.x + s.width + 4 || py < s.y - 4 || py > s.y + s.height + 4) continue;
    const pin = shownColor(th, m.color || th.cursorA);
    const halo = { color: th.bg, width: 1.8 };
    if (m.shape === 'circle') out.push({ k: 'path', xy: circle(px, py, 5.8), close: true, fill: pin, stroke: halo });
    else if (m.shape === 'square') out.push({ k: 'rect', x: px - 5.2, y: py - 5.2, w: 10.4, h: 10.4, fill: pin, stroke: halo });
    else if (m.shape === 'triangle') out.push({ k: 'path', xy: Float64Array.of(px, py - 6.8, px + 6.2, py + 5.2, px - 6.2, py + 5.2), close: true, fill: pin, stroke: halo });
    else if (m.shape === 'cross') {
      const xy = Float64Array.of(px - 5.5, py - 5.5, px + 5.5, py + 5.5, px + 5.5, py - 5.5, px - 5.5, py + 5.5);
      out.push({ k: 'path', xy, segments: true, stroke: { color: th.bg, width: 4 } });
      out.push({ k: 'path', xy, segments: true, stroke: { color: pin, width: 2.2 } });
    } else out.push({ k: 'path', xy: Float64Array.of(px, py - 6.5, px + 6.5, py, px, py + 6.5, px - 6.5, py), close: true, fill: pin, stroke: halo });

    const box = m.showLabel ? markerCallout(fig, m, at) : null;
    if (!box) continue;
    const { x: bx, y: by, w: boxW, h: boxH, caption } = box;
    const ax = Math.max(bx, Math.min(bx + boxW, px));
    const ay = Math.max(by, Math.min(by + boxH, py));
    // The leader runs from the marker to the box's nearest point: dashed when the label was moved off its default
    // place (both offsets set, as computeMarkerLabelRect places it), solid at the default place, unless the marker
    // says which (leaderDash).
    out.push(line(px, py, ax, ay, box.dashed ? { color: pin, width: 1.1, dash: [3, 2] } : { color: pin, width: 1.1 }));
    out.push({ k: 'rrect', x: bx, y: by, w: boxW, h: boxH, r: 4, fill: th.legendBg, stroke: { color: m.color || th.legendBorder, width: 1.1 } });
    out.push(text(caption, bx + 6, by + boxH / 2, CAPTION, th.fg, 'left'));
  }
}

function annotationItems(fig: SceneFigure, out: DisplayItem[]): void {
  const L = fig.layout;
  const th = fig.theme;
  for (const ann of fig.annotations) {
    const s = L.subplots.find((x) => x.index === ann.subplot) ?? L.subplots[0];
    if (!s || s.kind !== 'analog') continue;
    const yDom = ann.yAxis === 'right' && s.yRight ? s.yRight : s.yLeft;
    const px = figureXToPx(ann.x, L.xDomain, s);
    const py = mapValueToPx(ann.y, yDom, s.y, s.height, true);
    const weight = ann.fontWeight === 'normal' ? '400' : '600';
    if (ann.kind === 'textbox') {
      const font: SceneFont = { weight, size: ann.fontSize ?? 11.5, family: th.fontFamily };
      const css = fontOf(font);
      const align = ann.textAlign ?? 'left';
      const pad = ann.padding ?? 8;
      const borderW = ann.borderWidth ?? 1.25;
      const bgOpacity = ann.bgOpacity ?? 0.94;
      const lines = (ann.text || 'Note').split('\n');
      let maxW = 36;
      for (const l of lines) maxW = Math.max(maxW, fig.measure(l, css));
      const lineH = Math.round(font.size * 1.35);
      const boxW = maxW + pad * 2;
      const boxH = lines.length * lineH + pad * 1.5;
      const by = py - boxH / 2;
      if (bgOpacity > 0.01) out.push({ k: 'rrect', x: px, y: by, w: boxW, h: boxH, r: 4, fill: ann.bgColor || th.bg, alpha: Math.max(0, Math.min(1, bgOpacity)) });
      if (borderW > 0) out.push({ k: 'rrect', x: px, y: by, w: boxW, h: boxH, r: 4, stroke: { color: ann.color || th.legendBorder, width: borderW } });
      const tx = align === 'center' ? px + boxW / 2 : align === 'right' ? px + boxW - pad : px + pad;
      const y0 = by + (boxH - lines.length * lineH) / 2;
      lines.forEach((ln, i) => out.push(text(ln, tx, y0 + (i + 0.5) * lineH, font, ann.color || th.fg, align)));
    } else {
      const px2 = figureXToPx(ann.x2 ?? ann.x, L.xDomain, s);
      const py2 = mapValueToPx(ann.y2 ?? ann.y, yDom, s.y, s.height, true);
      const col = ann.color || th.fg;
      out.push(line(px2, py2, px, py, { color: col, width: 1.8 }));
      const a = Math.atan2(py - py2, px - px2);
      const size = 10;
      out.push({
        k: 'path',
        xy: Float64Array.of(px, py, px - size * Math.cos(a - Math.PI / 6), py - size * Math.sin(a - Math.PI / 6), px - size * Math.cos(a + Math.PI / 6), py - size * Math.sin(a + Math.PI / 6)),
        close: true,
        fill: col,
      });
      if (!ann.text) continue;
      const font: SceneFont = { weight, size: ann.fontSize ?? 11, family: th.fontFamily };
      const css = fontOf(font);
      const lines = ann.text.split('\n');
      let maxW = 24;
      for (const l of lines) maxW = Math.max(maxW, fig.measure(l, css));
      const lineH = Math.round(font.size * 1.32);
      const boxW = maxW + 12;
      const boxH = lines.length * lineH + 8;
      const bx = px2 - boxW / 2;
      const by = py2 - boxH - 4;
      out.push({ k: 'rrect', x: bx, y: by, w: boxW, h: boxH, r: 4, fill: ann.bgColor || th.legendBg, stroke: { color: col, width: 1 } });
      lines.forEach((ln, i) => out.push(text(ln, px2, by + 4 + (i + 0.5) * lineH, font, col, 'center')));
    }
  }
}

/** The A and B cursors' X values as badges under the plot (`layoutBadges`; no samples, as in an export). */
function badgeItems(fig: SceneFigure, out: DisplayItem[]): void {
  const a = fig.cursors.find((c) => c.id === 'A');
  const b = fig.cursors.find((c) => c.id === 'B');
  if (!a || !b || fig.layout.isHistogram || fig.layout.isXY) return;
  const badges = layoutBadges(
    fig.layout,
    [],
    fig.theme,
    { hover: null, cursors: { a: a.value, b: b.value, aColor: shownColor(fig.theme, a.color), bColor: shownColor(fig.theme, b.color), aSample: null, bSample: null }, xUnit: fig.xUnit },
    (t) => fig.measure(t, BADGE_FONT)
  );
  for (const g of badges) {
    out.push({ k: 'rrect', x: g.x, y: g.y, w: g.w, h: g.h, r: 3, fill: g.bg });
    out.push(text(g.text, g.x + g.w / 2, g.y + g.h / 2 + 0.5, BADGE, g.fg, 'center'));
  }
}

/** The overlay's items of an export, in the overlay's paint order. */
export function overlayItems(fig: SceneFigure, out: DisplayItem[]): void {
  const showAB = fig.exportCursors && fig.cursors.some((c) => c.id === 'A');
  cursorSpanItems(fig, out);
  vCursorItems(fig, showAB, out);
  hCursorItems(fig, out);
  markerItems(fig, out);
  annotationItems(fig, out);
  if (showAB) badgeItems(fig, out);
}
