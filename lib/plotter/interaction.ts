/**
 * Pure interactive geometry helpers for the Plotter canvas:
 *   - Cursor & marker snapping (freehand, selected trace, closest visible trace)
 *   - Trace hit-testing in screen pixel space (click to select & drag-to-subplot)
 *   - Marker & annotation (textbox / arrow) hit-testing
 *   - Subplot drag-and-drop target resolution (existing lane or "+ New subplot lane")
 */

import type { PlotLayout, SubplotRect } from './layout';
import { mapValueToPx, figureXToPx } from './layoutMap';
import { pointToSegmentDist } from './worker/queries';
import {
  CursorState,
  FigureConfig,
  PlotAnnotation,
  PlotMarker,
  TraceInfo,
  ShadedSpanItem,
  formatEng,
} from './types';

// The data-reading queries moved to worker/queries.ts (P3b2); re-exported for the page until P3c.
export {
  findSubplotAtPx,
  hitTestTrace,
  resolveCursorSample,
  sampleAllVisibleAtX,
  snapPointToTrace,
  type HoverTraceSample,
  type SnappedPoint,
  type TraceHitResult,
} from './worker/queries';

export interface MarkerHitResult {
  marker: PlotMarker;
  handle: 'pin' | 'label';
}

export interface AnnotationHitResult {
  annotation: PlotAnnotation;
  handle: 'body' | 'tip' | 'tail';
}

export interface SpanHitResult {
  span: ShadedSpanItem;
  handle: 'body' | 'min' | 'max';
}

export type CursorHitResult = 'cursorA' | 'cursorB';

/** Resolve effective [min, max] bounds and display label for a fixed or cursor-following span. */
export function resolveSpanBounds(
  span: ShadedSpanItem,
  cursors?: CursorState | null,
  xUnit = ''
): { min: number; max: number; label: string; active: boolean } {
  if (span.followCursors && span.orientation === 'v') {
    if (!cursors) {
      return { min: span.min, max: span.max, label: span.label, active: false };
    }
    const lo = Math.min(cursors.a, cursors.b);
    const hi = Math.max(cursors.a, cursors.b);
    const autoLabel = span.label.trim() ? span.label : `Δ=${formatEng(hi - lo, xUnit)}`;
    return { min: lo, max: hi, label: autoLabel, active: cursors.enabled };
  }
  const lo = Math.min(span.min, span.max);
  const hi = Math.max(span.min, span.max);
  return { min: lo, max: hi, label: span.label, active: true };
}

/** Hit-test vertical A/B cursors strictly within a pixel tolerance (prevents accidental misclick jumps). */
export function hitTestCursor(
  px: number,
  py: number,
  cursors: CursorState,
  layout: PlotLayout<TraceInfo>,
  tolerancePx = 9
): CursorHitResult | null {
  if (!cursors.enabled || layout.isHistogram || layout.isXY || layout.subplots.length === 0) {
    return null;
  }
  const first = layout.subplots[0];
  const last = layout.subplots[layout.subplots.length - 1];
  if (py < first.y - 6 || py > last.y + last.height + 6) return null;
  const axPx = figureXToPx(cursors.a, layout.xDomain, first);
  const bxPx = figureXToPx(cursors.b, layout.xDomain, first);
  const distA = Math.abs(px - axPx);
  const distB = Math.abs(px - bxPx);
  if (distA <= tolerancePx || distB <= tolerancePx) {
    return distA <= distB ? 'cursorA' : 'cursorB';
  }
  return null;
}

/** Hit-test shaded spans (body and resizable min/max edges for fixed spans). */
export function hitTestSpan(
  px: number,
  py: number,
  spans: ShadedSpanItem[],
  layout: PlotLayout<TraceInfo>,
  cursors?: CursorState | null,
  edgeTolerancePx = 7
): SpanHitResult | null {
  for (let i = spans.length - 1; i >= 0; i--) {
    const sp = spans[i];
    const sub = layout.subplots.find((s) => s.index === sp.subplot);
    if (!sub || sub.kind !== 'analog') continue;
    const { min, max, active } = resolveSpanBounds(sp, cursors);
    if (!active) continue;

    if (sp.orientation === 'v') {
      if (py < sub.y || py > sub.y + sub.height) continue;
      const pMin = figureXToPx(min, layout.xDomain, sub);
      const pMax = figureXToPx(max, layout.xDomain, sub);
      const left = Math.min(pMin, pMax);
      const right = Math.max(pMin, pMax);
      if (!sp.followCursors) {
        const dMin = Math.abs(px - pMin);
        const dMax = Math.abs(px - pMax);
        if (dMin <= edgeTolerancePx || dMax <= edgeTolerancePx) {
          return { span: sp, handle: dMin <= dMax ? 'min' : 'max' };
        }
      }
      if (px >= left && px <= right) {
        return { span: sp, handle: 'body' };
      }
    } else {
      if (px < sub.x || px > sub.x + sub.width) continue;
      const pMin = mapValueToPx(min, sub.yLeft, sub.y, sub.height, true);
      const pMax = mapValueToPx(max, sub.yLeft, sub.y, sub.height, true);
      const top = Math.min(pMin, pMax);
      const bot = Math.max(pMin, pMax);
      if (!sp.followCursors) {
        const dMin = Math.abs(py - pMin);
        const dMax = Math.abs(py - pMax);
        if (dMin <= edgeTolerancePx || dMax <= edgeTolerancePx) {
          return { span: sp, handle: dMin <= dMax ? 'min' : 'max' };
        }
      }
      if (py >= top && py <= bot) {
        return { span: sp, handle: 'body' };
      }
    }
  }
  return null;
}

export interface SubplotDropTarget {
  kind: 'existing' | 'new';
  targetSubplot: number;
  rect: { x: number; y: number; width: number; height: number };
  label: string;
}

export interface ResolvedBoxZoom {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  xOnly: boolean;
  crossedSubplots: boolean;
}

/**
 * Determine whether a drag from startY (originating inside startSubplotIdx)
 * crosses vertically into any other subplot in the layout.
 */
export function doesDragCrossSubplots(
  startY: number,
  currentY: number,
  startSubplotIdx: number,
  layout: PlotLayout<TraceInfo>
): boolean {
  if (layout.subplots.length < 2) return false;
  const minY = Math.min(startY, currentY);
  const maxY = Math.max(startY, currentY);
  for (const other of layout.subplots) {
    if (other.index === startSubplotIdx) continue;
    if (maxY >= other.y && minY <= other.y + other.height) {
      return true;
    }
  }
  return false;
}

/**
 * Resolve the effective zoom box rectangle and whether zoom should be X-axis only.
 * Right-button drags that start outside axes, start in a digital subplot, or cross
 * from one subplot into another zoom strictly along the shared X axis.
 */
export function resolveBoxZoomRect(
  startPx: number,
  startPy: number,
  currentPx: number,
  currentPy: number,
  startSubplotIdx: number,
  baseXOnly: boolean,
  allowCrossSubplotXOnly: boolean,
  layout: PlotLayout<TraceInfo>
): ResolvedBoxZoom | null {
  if (layout.subplots.length === 0) return null;
  const startSub = layout.subplots.find((s) => s.index === startSubplotIdx) ?? layout.subplots[0];
  const crossedSubplots =
    allowCrossSubplotXOnly &&
    !baseXOnly &&
    doesDragCrossSubplots(startPy, currentPy, startSub.index, layout);
  const xOnly = baseXOnly || startSub.kind !== 'analog' || crossedSubplots;

  if (xOnly) {
    const first = layout.subplots[0];
    const last = layout.subplots[layout.subplots.length - 1];
    return {
      x0: Math.max(first.x, Math.min(first.x + first.width, startPx)),
      y0: first.y,
      x1: Math.max(first.x, Math.min(first.x + first.width, currentPx)),
      y1: last.y + last.height,
      xOnly: true,
      crossedSubplots,
    };
  }

  return {
    x0: Math.max(startSub.x, Math.min(startSub.x + startSub.width, startPx)),
    y0: Math.max(startSub.y, Math.min(startSub.y + startSub.height, startPy)),
    x1: Math.max(startSub.x, Math.min(startSub.x + startSub.width, currentPx)),
    y1: Math.max(startSub.y, Math.min(startSub.y + startSub.height, currentPy)),
    xOnly: false,
    crossedSubplots: false,
  };
}

export function computeMarkerLabelRect(
  marker: PlotMarker,
  px: number,
  py: number,
  sub: SubplotRect<TraceInfo>,
  boxW: number,
  boxH = 20
): { bx: number; by: number; boxW: number; boxH: number } {
  if (
    typeof marker.labelDx === 'number' &&
    Number.isFinite(marker.labelDx) &&
    typeof marker.labelDy === 'number' &&
    Number.isFinite(marker.labelDy)
  ) {
    return { bx: px + marker.labelDx, by: py + marker.labelDy, boxW, boxH };
  }
  const preferRight = px + 10 + boxW <= sub.x + sub.width - 4;
  const bx = preferRight ? px + 10 : Math.max(sub.x + 4, px - boxW - 10);
  const by = Math.max(sub.y + 4, py - boxH - 6);
  return { bx, by, boxW, boxH };
}

/** Hit-test placed trace markers in pixel space, distinguishing the pin from its movable textbox. */
export function hitTestMarker(
  px: number,
  py: number,
  markers: PlotMarker[],
  layout: PlotLayout<TraceInfo>,
  radiusPx = 12
): MarkerHitResult | null {
  for (let i = markers.length - 1; i >= 0; i--) {
    const m = markers[i];
    const sub =
      layout.subplots.find((s) => s.index === m.subplot) ?? layout.subplots[0];
    if (!sub || sub.kind !== 'analog') continue;
    const yDom = m.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const mx = figureXToPx(m.x, layout.xDomain, sub);
    const my = mapValueToPx(m.y, yDom, sub.y, sub.height, true);
    if (Math.hypot(px - mx, py - my) <= radiusPx) {
      return { marker: m, handle: 'pin' };
    }
    if (m.showLabel !== false) {
      const estChars = Math.max(14, (m.label ? m.label.length + 1 : 0) + 18);
      const estW = estChars * 6.5 + 14;
      const { bx, by, boxW, boxH } = computeMarkerLabelRect(m, mx, my, sub, estW, 20);
      if (px >= bx - 3 && px <= bx + boxW + 3 && py >= by - 3 && py <= by + boxH + 3) {
        return { marker: m, handle: 'label' };
      }
    }
  }
  return null;
}

/** Hit-test textboxes (including multi-line) and arrow tips/tails/shafts in pixel space. */
export function hitTestAnnotation(
  px: number,
  py: number,
  annotations: PlotAnnotation[],
  layout: PlotLayout<TraceInfo>,
  radiusPx = 12
): AnnotationHitResult | null {
  for (let i = annotations.length - 1; i >= 0; i--) {
    const ann = annotations[i];
    const sub =
      layout.subplots.find((s) => s.index === ann.subplot) ?? layout.subplots[0];
    if (!sub || sub.kind !== 'analog') continue;
    const yDom = ann.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const ax = figureXToPx(ann.x, layout.xDomain, sub);
    const ay = mapValueToPx(ann.y, yDom, sub.y, sub.height, true);

    if (ann.kind === 'textbox') {
      const fontSize = ann.fontSize ?? 11.5;
      const pad = ann.padding ?? 8;
      const lines = (ann.text || 'Note').split('\n');
      const maxChars = Math.max(...lines.map((l) => l.length), 4);
      const lineH = Math.round(fontSize * 1.35);
      const boxW = Math.max(48, maxChars * (fontSize * 0.62) + pad * 2);
      const boxH = lines.length * lineH + pad * 1.5;
      if (px >= ax - 4 && px <= ax + boxW + 4 && py >= ay - boxH / 2 - 4 && py <= ay + boxH / 2 + 4) {
        return { annotation: ann, handle: 'body' };
      }
    } else {
      const bx = figureXToPx(ann.x2 ?? ann.x, layout.xDomain, sub);
      const by = mapValueToPx(ann.y2 ?? ann.y, yDom, sub.y, sub.height, true);
      if (Math.hypot(px - ax, py - ay) <= radiusPx) {
        return { annotation: ann, handle: 'tip' };
      }
      if (Math.hypot(px - bx, py - by) <= radiusPx) {
        return { annotation: ann, handle: 'tail' };
      }
      if (pointToSegmentDist(px, py, ax, ay, bx, by) <= 8) {
        return { annotation: ann, handle: 'body' };
      }
    }
  }
  return null;
}

export interface LegendBoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
  rowH: number;
  padX: number;
  padY: number;
  /** Every visible trace of every analog lane, lane by lane (F14). */
  items: TraceInfo[];
  /** Centre of each item's row, measured from `y` (rows of later lanes sit below a separator). */
  itemY: number[];
  /** The lines between lanes, measured from `y`; empty with one lane. */
  separators: number[];
  outsideTop: boolean;
  /**
   * FFT E1c-2 (E51): the lines of each entry too long for the widest box (the subplot's width less 20), wrapped at
   * spaces; `undefined` for an entry on one line. Absent when no entry wraps (every legend that fitted before).
   */
  lines?: (string[] | undefined)[];
  /** The distance between a wrapped entry's lines (with `lines`). */
  lineH?: number;
}

/** E51: the longest line one word may make before it is broken by characters (the text item squeezes it ≤ 10 %). */
const LEGEND_SQUEEZE = 1.1;

/**
 * E51: `text` broken at spaces into lines at most `room` wide by `measure`; a word over `room × 1.1` is broken where
 * it must be, a shorter one keeps its line (the text item's `maxWidth` condenses it by at most 10 %).
 */
export function wrapLegendText(text: string, room: number, measure: (s: string) => number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (let word of words) {
    const joined = line ? `${line} ${word}` : word;
    if (measure(joined) <= room) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    while (measure(word) > room * LEGEND_SQUEEZE) {
      const chars = [...word];
      let n = 1;
      while (n < chars.length && measure(chars.slice(0, n + 1).join('')) <= room) n++;
      lines.push(chars.slice(0, n).join(''));
      word = chars.slice(n).join('');
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : [text];
}

/**
 * F1: the eye's lanes when there are several (each has a legend of its own, in its own box, naming its trace; the
 * figure's legend position and offset apply to each); null otherwise.
 */
export function eyeLegendLanes<T extends TraceInfo>(layout: PlotLayout<T>): SubplotRect<T>[] | null {
  if (!layout.isEye) return null;
  const lanes = layout.subplots.filter((s) => s.kind === 'analog' && s.xPer !== undefined);
  return lanes.length > 1 ? lanes : null;
}

/**
 * Compute deterministic pixel bounding box of the figure legend (shared by canvas, SVG, PDF & drag hit-test). With
 * several eye lanes, the first lane's legend, or `only`'s (F1: `eyeLegendLanes`).
 */
export function computeLegendBox(
  layout: PlotLayout<TraceInfo>,
  figure: FigureConfig,
  measureText?: (text: string) => number,
  only?: SubplotRect<TraceInfo>
): LegendBoxRect | null {
  if (!figure.showLegend || figure.legendPos === 'none') return null;
  // One legend over all lanes, grouped by lane (F14): the visible traces of every analog subplot, in lane order.
  const eyeLanes = only ? null : eyeLegendLanes(layout);
  const lanes = only ? [only] : eyeLanes ? [eyeLanes[0]] : layout.subplots.filter((s) => s.kind === 'analog');
  if (lanes.length === 0 && layout.subplots[0]) lanes.push(layout.subplots[0]);
  const groups: { sub: SubplotRect<TraceInfo>; items: TraceInfo[] }[] = [];
  for (const lane of lanes) {
    const vis = lane.traces.filter((t) => t.config.visible);
    if (vis.length > 0) groups.push({ sub: lane, items: vis });
  }
  if (groups.length === 0) return null;
  const items = groups.flatMap((g) => g.items);
  const sub = groups[0].sub;
  const last = groups[groups.length - 1].sub;

  const fontSize = Math.max(9, Math.min(16, (figure.fontSize ?? 11.5)));
  const measure = measureText ?? ((s: string) => s.length * fontSize * 0.58);

  if (figure.legendPos === 'outside-top') {
    const totalW = items.reduce((acc, it) => acc + measure(it.config.label) + 32, 0);
    const baseX = Math.max(sub.x, sub.x + (sub.width - totalW) * 0.5);
    const baseY = sub.y - 24;
    const dx = figure.legendOffset?.x ?? 0;
    const dy = figure.legendOffset?.y ?? 0;
    return {
      x: baseX + dx,
      y: baseY + dy,
      width: Math.min(sub.width, totalW),
      height: 20,
      rowH: 18,
      padX: 8,
      padY: 4,
      items,
      itemY: items.map(() => 10),
      separators: [],
      outsideTop: true,
    };
  }

  const rowH = Math.round(fontSize * 1.56);
  const padX = 10;
  const padY = 7;
  const sepH = Math.round(rowH * 0.5);
  const widths = items.map((it) => measure(it.config.label));
  const maxTextW = Math.max(...widths, 32);
  let boxW = Math.min(sub.width * 0.54, maxTextW + 44);
  // E51 (FFT E1c-2): a box too narrow for its widest entry grows up to the subplot's width less 20; an entry still
  // too wide wraps at spaces onto more rows. A legend that fitted keeps its box and rows exactly.
  let lines: (string[] | undefined)[] | undefined;
  const lineH = Math.round(fontSize * 1.2);
  if (maxTextW + 44 > boxW) {
    const most = Math.max(boxW, sub.width - 20);
    boxW = Math.min(most, maxTextW + 44);
    const room = boxW - 44;
    if (maxTextW > room) {
      let widest = 32;
      lines = items.map((it, i) => {
        if (widths[i] <= room) {
          widest = Math.max(widest, widths[i]);
          return undefined;
        }
        const ls = wrapLegendText(it.config.label, room, measure);
        for (const l of ls) widest = Math.max(widest, measure(l));
        return ls;
      });
      boxW = Math.min(most, widest + 44);
    }
  }
  const itemY: number[] = [];
  const separators: number[] = [];
  let cy = padY;
  let k = 0;
  groups.forEach((g, gi) => {
    if (gi > 0) {
      separators.push(cy + sepH * 0.5);
      cy += sepH;
    }
    for (let i = 0; i < g.items.length; i++) {
      const n = lines?.[k++]?.length ?? 1;
      const h = rowH + (n - 1) * lineH;
      itemY.push(cy + h * 0.5);
      cy += h;
    }
  });
  const boxH = cy + padY;
  const top = sub.y;
  const bottom = last.y + last.height;

  let bx = sub.x + sub.width - boxW - 10;
  let by = top + 10;
  if (figure.legendPos === 'upper-left') bx = sub.x + 10;
  else if (figure.legendPos === 'lower-left') {
    bx = sub.x + 10;
    by = bottom - boxH - 10;
  } else if (figure.legendPos === 'lower-right') {
    by = bottom - boxH - 10;
  }

  const dx = figure.legendOffset?.x ?? 0;
  const dy = figure.legendOffset?.y ?? 0;
  return {
    x: bx + dx,
    y: by + dy,
    width: boxW,
    height: boxH,
    rowH,
    padX,
    padY,
    items,
    itemY,
    separators,
    outsideTop: false,
    ...(lines ? { lines, lineH } : {}),
  };
}

/** Hit-test the legend box so users can drag it freely on the canvas. */
export function hitTestLegend(
  px: number,
  py: number,
  layout: PlotLayout<TraceInfo>,
  figure: FigureConfig
): LegendBoxRect | null {
  const box = computeLegendBox(layout, figure);
  if (!box) return null;
  if (px >= box.x - 4 && px <= box.x + box.width + 4 && py >= box.y - 4 && py <= box.y + box.height + 4) {
    return box;
  }
  return null;
}

/** Hit-test horizontal dividers between stacked subplots for live height resizing. */
export function hitTestSubplotDivider(
  px: number,
  py: number,
  layout: PlotLayout<TraceInfo>,
  tolerancePx = 7
): { upperIndex: number; lowerIndex: number; y: number } | null {
  if (layout.subplots.length < 2) return null;
  for (let i = 0; i < layout.subplots.length - 1; i++) {
    const upper = layout.subplots[i];
    const lower = layout.subplots[i + 1];
    if (px < upper.x || px > upper.x + upper.width) continue;
    const midY = 0.5 * (upper.y + upper.height + lower.y);
    if (Math.abs(py - midY) <= tolerancePx) {
      return { upperIndex: upper.index, lowerIndex: lower.index, y: midY };
    }
  }
  return null;
}

export interface AxisTextHit {
  kind: 'title' | 'xLabel' | 'yLeftLabel' | 'yRightLabel';
  subplotIndex: number;
  currentText: string;
  rect: { x: number; y: number; width: number; height: number };
}

/** Hit-test title, X label, or Y labels for inline double-click editing directly on the canvas. */
export function hitTestAxisText(
  px: number,
  py: number,
  layout: PlotLayout<TraceInfo>,
  figure: FigureConfig
): AxisTextHit | null {
  const plotLeft = layout.marginLeft;
  const plotW = Math.max(80, layout.width - layout.marginLeft - layout.marginRight);

  // Title region at top
  if (py <= Math.max(36, layout.marginTop) && px >= plotLeft && px <= plotLeft + plotW) {
    return {
      kind: 'title',
      subplotIndex: 0,
      currentText: figure.title,
      rect: { x: plotLeft + plotW * 0.15, y: 6, width: plotW * 0.7, height: 28 },
    };
  }

  // Bottom X-axis label region
  const last = layout.subplots[layout.subplots.length - 1];
  if (last && py >= last.y + last.height + 16 && py <= layout.height && px >= last.x && px <= last.x + last.width) {
    return {
      kind: 'xLabel',
      subplotIndex: last.index,
      currentText: figure.xLabel,
      rect: { x: last.x + last.width * 0.25, y: layout.height - 28, width: last.width * 0.5, height: 24 },
    };
  }

  // Left & Right Y-axis label regions
  for (const sub of layout.subplots) {
    if (sub.kind !== 'analog') continue;
    if (py >= sub.y && py <= sub.y + sub.height) {
      if (px >= 0 && px <= Math.max(34, layout.marginLeft - 28)) {
        return {
          kind: 'yLeftLabel',
          subplotIndex: sub.index,
          currentText:
            figure.subplotConfigs?.[sub.index]?.yLeftLabel ??
            (layout.subplots.length === 1 ? figure.yLeftLabel : sub.yLeftLabelRaw ?? sub.yLeftLabel),
          rect: { x: 8, y: sub.y + sub.height / 2 - 14, width: 180, height: 28 },
        };
      }
      if (sub.yRight && px >= sub.x + sub.width + 28 && px <= layout.width) {
        return {
          kind: 'yRightLabel',
          subplotIndex: sub.index,
          currentText: figure.yRightLabel || (sub.yRightLabelRaw ?? sub.yRightLabel),
          rect: { x: Math.max(12, layout.width - 196), y: sub.y + sub.height / 2 - 14, width: 180, height: 28 },
        };
      }
    }
  }
  return null;
}

/**
 * Resolve which subplot lane (or new bottom lane) a dragged trace will drop into.
 */
export function resolveDropSubplot(
  py: number,
  layout: PlotLayout<TraceInfo>,
  sourceSubplot: number
): SubplotDropTarget | null {
  if (layout.subplots.length === 0) return null;
  const last = layout.subplots[layout.subplots.length - 1];
  const analogSubs = layout.subplots.filter((s) => s.kind === 'analog');
  const maxExisting = analogSubs.reduce((m, s) => Math.max(m, s.index), 0);

  // Bottom strip of the last subplot (or below it) creates a new subplot lane (up to 4 lanes: 0..3)
  const newLaneHeight = Math.min(54, Math.max(34, last.height * 0.24));
  const newLaneTop = last.y + last.height - newLaneHeight;
  if (maxExisting < 3 && py >= newLaneTop) {
    return {
      kind: 'new',
      targetSubplot: maxExisting + 1,
      rect: { x: last.x, y: newLaneTop, width: last.width, height: newLaneHeight },
      label: `+ New subplot (Lane ${maxExisting + 2})`,
    };
  }

  for (const sub of layout.subplots) {
    if (sub.kind !== 'analog') continue;
    if (py >= sub.y && py <= sub.y + sub.height) {
      return {
        kind: 'existing',
        targetSubplot: sub.index,
        rect: { x: sub.x, y: sub.y, width: sub.width, height: sub.height },
        label:
          sub.index === sourceSubplot
            ? `Keep in Lane ${sub.index + 1}`
            : `Drop into Lane ${sub.index + 1}`,
      };
    }
  }

  return null;
}

/** Hit-test horizontal Y1/Y2 cursors within pixel tolerance. */
export function hitTestYCursor(
  px: number,
  py: number,
  cursors: CursorState,
  layout: PlotLayout<TraceInfo>,
  tolerancePx = 9
): 'y1' | 'y2' | null {
  if (!cursors.yEnabled || layout.subplots.length === 0) return null;
  const sub =
    layout.subplots.find((s) => s.kind === 'analog' && s.index === (cursors.ySubplot ?? 0)) ??
    layout.subplots.find((s) => s.kind === 'analog');
  if (!sub || px < sub.x - 6 || px > sub.x + sub.width + 6) return null;
  const y1 = cursors.y1 ?? sub.yLeft.min + (sub.yLeft.max - sub.yLeft.min) * 0.72;
  const y2 = cursors.y2 ?? sub.yLeft.min + (sub.yLeft.max - sub.yLeft.min) * 0.28;
  const py1 = mapValueToPx(y1, sub.yLeft, sub.y, sub.height, true);
  const py2 = mapValueToPx(y2, sub.yLeft, sub.y, sub.height, true);
  const d1 = Math.abs(py - py1);
  const d2 = Math.abs(py - py2);
  if (d1 <= tolerancePx || d2 <= tolerancePx) {
    return d1 <= d2 ? 'y1' : 'y2';
  }
  return null;
}

export interface AxisStripHit {
  axis: 'x' | 'yLeft' | 'yRight';
  subplot: SubplotRect<TraceInfo>;
}

/** Hit-test the numeric axis tick strips for direct pan/wheel-zoom and axis popover double-click. */
export function hitTestAxisStrip(
  px: number,
  py: number,
  layout: PlotLayout<TraceInfo>
): AxisStripHit | null {
  if (layout.subplots.length === 0) return null;
  const lastTime =
    [...layout.subplots].reverse().find((s) => s.kind !== 'fft') ?? layout.subplots[layout.subplots.length - 1];
  if (
    lastTime &&
    px >= lastTime.x &&
    px <= lastTime.x + lastTime.width &&
    py >= lastTime.y + lastTime.height &&
    py <= lastTime.y + lastTime.height + 24
  ) {
    return { axis: 'x', subplot: lastTime };
  }
  for (const sub of layout.subplots) {
    if (sub.kind !== 'analog') continue;
    if (py >= sub.y && py <= sub.y + sub.height) {
      if (px >= Math.max(0, sub.x - 48) && px < sub.x) {
        return { axis: 'yLeft', subplot: sub };
      }
      if (sub.yRight && px > sub.x + sub.width && px <= sub.x + sub.width + 48) {
        return { axis: 'yRight', subplot: sub };
      }
    }
  }
  return null;
}

/** Hit-test an individual trace row inside the legend box (distinguishing swatch vs label). */
export function hitTestLegendItem(
  px: number,
  py: number,
  layout: PlotLayout<TraceInfo>,
  figure: FigureConfig
): { traceId: string; swatchHit: boolean } | null {
  const box = computeLegendBox(layout, figure);
  if (!box || box.outsideTop) return null;
  if (px < box.x || px > box.x + box.width || py < box.y || py > box.y + box.height) return null;
  const half = box.rowH * 0.5;
  const row = box.itemY.findIndex((cy) => Math.abs(py - box.y - cy) <= half);
  if (row < 0) return null;
  const swatchHit = px <= box.x + box.padX + 22;
  return { traceId: box.items[row].config.id, swatchHit };
}

