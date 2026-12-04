/**
 * Pure interactive geometry helpers for the Plotter canvas:
 *   - Cursor & marker snapping (freehand, selected trace, closest visible trace)
 *   - Trace hit-testing in screen pixel space (click to select & drag-to-subplot)
 *   - Marker & annotation (textbox / arrow) hit-testing
 *   - Subplot drag-and-drop target resolution (existing lane or "+ New subplot lane")
 */

import { formatDigitalValue } from '../waveforms/vcd';
import { PlotLayout, SubplotRect, mapPxToValue, mapValueToPx } from './layout';
import { sampleAtX } from './measurements';
import {
  CursorSnapMode,
  CursorState,
  FigureConfig,
  PlotAnnotation,
  PlotMarker,
  ResolvedTrace,
  ShadedSpanItem,
  formatEng,
} from './types';

export interface SnappedPoint {
  x: number;
  y: number;
  px: number;
  py: number;
  traceId: string | null;
  traceLabel: string;
  color: string;
  unit: string;
  subplot: number;
  yAxis: 'left' | 'right';
}

export interface TraceHitResult {
  trace: ResolvedTrace;
  subplot: SubplotRect;
  distPx: number;
}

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
  layout: PlotLayout,
  tolerancePx = 9
): CursorHitResult | null {
  if (!cursors.enabled || layout.isHistogram || layout.isXY || layout.subplots.length === 0) {
    return null;
  }
  const first = layout.subplots[0];
  const last = layout.subplots[layout.subplots.length - 1];
  if (py < first.y - 6 || py > last.y + last.height + 6) return null;
  const axPx = mapValueToPx(cursors.a, layout.xDomain, first.x, first.width);
  const bxPx = mapValueToPx(cursors.b, layout.xDomain, first.x, first.width);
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
  layout: PlotLayout,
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
      const pMin = mapValueToPx(min, layout.xDomain, sub.x, sub.width);
      const pMax = mapValueToPx(max, layout.xDomain, sub.x, sub.width);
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

/** Find the subplot rect containing (px, py), or nearest vertical subplot if within X bounds. */
export function findSubplotAtPx(
  px: number,
  py: number,
  layout: PlotLayout
): SubplotRect | null {
  for (const sub of layout.subplots) {
    if (px >= sub.x && px <= sub.x + sub.width && py >= sub.y && py <= sub.y + sub.height) {
      return sub;
    }
  }
  return null;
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
  layout: PlotLayout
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
  layout: PlotLayout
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

/** Find nearest sample index to targetX on a monotonic or semi-monotonic X array. */
function findNearestSampleIndex(x: Float64Array, targetX: number): number {
  const n = x.length;
  if (n === 0) return -1;
  if (n === 1) return 0;

  // Binary search works cleanly for sorted X (standard time/freq sweeps)
  if (x[0] <= x[n - 1]) {
    if (targetX <= x[0]) return 0;
    if (targetX >= x[n - 1]) return n - 1;
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (x[mid] <= targetX) lo = mid;
      else hi = mid;
    }
    return Math.abs(x[lo] - targetX) <= Math.abs(x[hi] - targetX) ? lo : hi;
  }

  // Fallback linear scan for unsorted X
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(x[i] - targetX);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

/** Find the closest sample of a single trace in pixel space around (px, py). */
function closestSampleOnTrace(
  px: number,
  py: number,
  tr: ResolvedTrace,
  sub: SubplotRect,
  layout: PlotLayout
): { x: number; y: number; px: number; py: number; distPx: number } | null {
  const n = Math.min(tr.x.length, tr.y.length);
  if (n === 0) return null;
  const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
  const targetX = mapPxToValue(px, layout.xDomain, sub.x, sub.width);

  // Search a local window around the nearest X index for accuracy & speed on large arrays
  const centerIdx = findNearestSampleIndex(tr.x, targetX);
  const windowHalf = Math.min(n, 48);
  const start = Math.max(0, centerIdx - windowHalf);
  const end = Math.min(n - 1, centerIdx + windowHalf);

  let bestIdx = centerIdx;
  let bestDist = Infinity;
  let bestPx = px;
  let bestPy = py;

  for (let i = start; i <= end; i++) {
    const xv = tr.x[i];
    const yv = tr.y[i];
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
    const spx = mapValueToPx(xv, layout.xDomain, sub.x, sub.width);
    const spy = mapValueToPx(yv, yDom, sub.y, sub.height, true);
    const d = Math.hypot(spx - px, spy - py);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
      bestPx = spx;
      bestPy = spy;
    }
  }

  if (!Number.isFinite(bestDist)) return null;
  return {
    x: tr.x[bestIdx],
    y: tr.y[bestIdx],
    px: bestPx,
    py: bestPy,
    distPx: bestDist,
  };
}

/**
 * Resolve a pointer coordinate (px, py) according to the active snapMode:
 *   - 'free': exact data coordinate at pointer without snapping
 *   - 'selected': snaps to nearest sample on the selected trace
 *   - 'closest': snaps to nearest sample across all visible analog traces in the subplot
 */
export function snapPointToTrace(
  px: number,
  py: number,
  layout: PlotLayout,
  snapMode: CursorSnapMode,
  selectedTraceId: string | null
): SnappedPoint | null {
  if (layout.subplots.length === 0) return null;
  const clampedSub =
    findSubplotAtPx(px, py, layout) ??
    layout.subplots.reduce((best, s) => {
      const cy = s.y + s.height / 2;
      const bcy = best.y + best.height / 2;
      return Math.abs(py - cy) < Math.abs(py - bcy) ? s : best;
    }, layout.subplots[0]);

  const clampedPx = Math.max(clampedSub.x, Math.min(clampedSub.x + clampedSub.width, px));
  const clampedPy = Math.max(clampedSub.y, Math.min(clampedSub.y + clampedSub.height, py));

  const freeX = mapPxToValue(clampedPx, layout.xDomain, clampedSub.x, clampedSub.width);
  const freeY = mapPxToValue(clampedPy, clampedSub.yLeft, clampedSub.y, clampedSub.height, true);

  if (snapMode === 'free' || clampedSub.kind === 'digital' || layout.isHistogram || layout.isXY) {
    return {
      x: freeX,
      y: freeY,
      px: clampedPx,
      py: clampedPy,
      traceId: null,
      traceLabel: '',
      color: '#059669',
      unit: '',
      subplot: clampedSub.index,
      yAxis: 'left',
    };
  }

  if (snapMode === 'selected') {
    // Prefer selected trace in hovered subplot, else find it in any analog subplot
    let targetSub = clampedSub;
    let targetTrace = clampedSub.traces.find(
      (t) => t.config.id === selectedTraceId && t.config.visible && t.kind === 'analog'
    );
    if (!targetTrace && selectedTraceId) {
      for (const s of layout.subplots) {
        if (s.kind !== 'analog') continue;
        const found = s.traces.find((t) => t.config.id === selectedTraceId && t.config.visible);
        if (found) {
          targetSub = s;
          targetTrace = found;
          break;
        }
      }
    }
    if (!targetTrace) {
      targetTrace = clampedSub.traces.find((t) => t.config.visible && t.kind === 'analog');
    }
    if (targetTrace) {
      // For 'selected' mode, snap strictly to the X sample directly under pointer X
      const idx = findNearestSampleIndex(targetTrace.x, freeX);
      if (idx >= 0) {
        const sx = targetTrace.x[idx];
        const sy = targetTrace.y[idx];
        const yDom =
          targetTrace.config.yAxis === 'right' && targetSub.yRight
            ? targetSub.yRight
            : targetSub.yLeft;
        return {
          x: sx,
          y: sy,
          px: mapValueToPx(sx, layout.xDomain, targetSub.x, targetSub.width),
          py: mapValueToPx(sy, yDom, targetSub.y, targetSub.height, true),
          traceId: targetTrace.config.id,
          traceLabel: targetTrace.config.label,
          color: targetTrace.config.color,
          unit: targetTrace.config.unit,
          subplot: targetSub.index,
          yAxis: targetTrace.config.yAxis,
        };
      }
    }
  }

  if (snapMode === 'closest') {
    let best: SnappedPoint | null = null;
    let bestDist = Infinity;
    for (const tr of clampedSub.traces) {
      if (!tr.config.visible || tr.kind !== 'analog') continue;
      const cand = closestSampleOnTrace(clampedPx, clampedPy, tr, clampedSub, layout);
      if (cand && cand.distPx < bestDist) {
        bestDist = cand.distPx;
        best = {
          x: cand.x,
          y: cand.y,
          px: cand.px,
          py: cand.py,
          traceId: tr.config.id,
          traceLabel: tr.config.label,
          color: tr.config.color,
          unit: tr.config.unit,
          subplot: clampedSub.index,
          yAxis: tr.config.yAxis,
        };
      }
    }
    if (best) return best;
  }

  return {
    x: freeX,
    y: freeY,
    px: clampedPx,
    py: clampedPy,
    traceId: null,
    traceLabel: '',
    color: '#059669',
    unit: '',
    subplot: clampedSub.index,
    yAxis: 'left',
  };
}

/** Resolve the effective trace and Y value for cursor A or B given snap settings. */
export function resolveCursorSample(
  xVal: number,
  cursorTraceId: string | null | undefined,
  snapMode: CursorSnapMode | undefined,
  activeTrace: ResolvedTrace | null,
  traces: ResolvedTrace[]
): { trace: ResolvedTrace | null; y: number } {
  let tr: ResolvedTrace | null = activeTrace;
  if (snapMode === 'closest' && cursorTraceId) {
    tr = traces.find((t) => t.config.id === cursorTraceId && t.config.visible) ?? activeTrace;
  }
  if (!tr) return { trace: null, y: Number.NaN };
  return { trace: tr, y: sampleAtX(tr.x, tr.y, xVal) };
}

/** Shortest distance from point (px, py) to line segment (x0, y0)-(x1, y1). */
function pointToSegmentDist(
  px: number,
  py: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x0, py - y0);
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / lenSq));
  return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
}

/** Hit-test visible traces in pixel coordinates so users can click-select or drag them. */
export function hitTestTrace(
  px: number,
  py: number,
  layout: PlotLayout,
  thresholdPx = 10
): TraceHitResult | null {
  const sub = findSubplotAtPx(px, py, layout);
  if (!sub || sub.traces.length === 0) return null;

  if (sub.kind === 'digital') {
    const laneH = sub.height / Math.max(1, sub.traces.length);
    const idx = Math.floor((py - sub.y) / laneH);
    const tr = sub.traces[Math.max(0, Math.min(sub.traces.length - 1, idx))];
    return tr ? { trace: tr, subplot: sub, distPx: 0 } : null;
  }

  if (layout.isHistogram || layout.isEye || layout.isXY) {
    const first = sub.traces.find((t) => t.config.visible);
    return first ? { trace: first, subplot: sub, distPx: 0 } : null;
  }

  const targetX = mapPxToValue(px, layout.xDomain, sub.x, sub.width);
  let best: TraceHitResult | null = null;

  for (const tr of sub.traces) {
    if (!tr.config.visible || tr.kind !== 'analog') continue;
    const n = Math.min(tr.x.length, tr.y.length);
    if (n < 2) continue;
    const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const centerIdx = findNearestSampleIndex(tr.x, targetX);
    const start = Math.max(1, centerIdx - 18);
    const end = Math.min(n - 1, centerIdx + 18);

    let minDist = Infinity;
    for (let i = start; i <= end; i++) {
      const x0 = mapValueToPx(tr.x[i - 1], layout.xDomain, sub.x, sub.width);
      const y0 = mapValueToPx(tr.y[i - 1], yDom, sub.y, sub.height, true);
      const x1 = mapValueToPx(tr.x[i], layout.xDomain, sub.x, sub.width);
      const y1 = mapValueToPx(tr.y[i], yDom, sub.y, sub.height, true);
      const d = pointToSegmentDist(px, py, x0, y0, x1, y1);
      if (d < minDist) minDist = d;
    }

    if (minDist <= thresholdPx && (!best || minDist < best.distPx)) {
      best = { trace: tr, subplot: sub, distPx: minDist };
    }
  }

  return best;
}

/** Compute pixel bounding box of a marker's callout textbox (honoring user labelDx/labelDy). */
export function computeMarkerLabelRect(
  marker: PlotMarker,
  px: number,
  py: number,
  sub: SubplotRect,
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
  layout: PlotLayout,
  radiusPx = 12
): MarkerHitResult | null {
  for (let i = markers.length - 1; i >= 0; i--) {
    const m = markers[i];
    const sub =
      layout.subplots.find((s) => s.index === m.subplot) ?? layout.subplots[0];
    if (!sub || sub.kind !== 'analog') continue;
    const yDom = m.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const mx = mapValueToPx(m.x, layout.xDomain, sub.x, sub.width);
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
  layout: PlotLayout,
  radiusPx = 12
): AnnotationHitResult | null {
  for (let i = annotations.length - 1; i >= 0; i--) {
    const ann = annotations[i];
    const sub =
      layout.subplots.find((s) => s.index === ann.subplot) ?? layout.subplots[0];
    if (!sub || sub.kind !== 'analog') continue;
    const yDom = ann.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const ax = mapValueToPx(ann.x, layout.xDomain, sub.x, sub.width);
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
      const bx = mapValueToPx(ann.x2 ?? ann.x, layout.xDomain, sub.x, sub.width);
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
  items: ResolvedTrace[];
  /** Centre of each item's row, measured from `y` (rows of later lanes sit below a separator). */
  itemY: number[];
  /** The lines between lanes, measured from `y`; empty with one lane. */
  separators: number[];
  outsideTop: boolean;
}

/** Compute deterministic pixel bounding box of the figure legend (shared by canvas, SVG, PDF & drag hit-test). */
export function computeLegendBox(
  layout: PlotLayout,
  figure: FigureConfig,
  measureText?: (text: string) => number
): LegendBoxRect | null {
  if (!figure.showLegend || figure.legendPos === 'none') return null;
  // One legend over all lanes, grouped by lane (F14): the visible traces of every analog subplot, in lane order.
  const lanes = layout.subplots.filter((s) => s.kind === 'analog');
  if (lanes.length === 0 && layout.subplots[0]) lanes.push(layout.subplots[0]);
  const groups: { sub: SubplotRect; items: ResolvedTrace[] }[] = [];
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
  const itemY: number[] = [];
  const separators: number[] = [];
  let cy = padY;
  groups.forEach((g, gi) => {
    if (gi > 0) {
      separators.push(cy + sepH * 0.5);
      cy += sepH;
    }
    for (let i = 0; i < g.items.length; i++) {
      itemY.push(cy + rowH * 0.5);
      cy += rowH;
    }
  });
  const maxTextW = Math.max(...items.map((it) => measure(it.config.label)), 32);
  const boxW = Math.min(sub.width * 0.54, maxTextW + 44);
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
  };
}

/** Hit-test the legend box so users can drag it freely on the canvas. */
export function hitTestLegend(
  px: number,
  py: number,
  layout: PlotLayout,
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
  layout: PlotLayout,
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
  layout: PlotLayout,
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
            (layout.subplots.length === 1 ? figure.yLeftLabel : sub.yLeftLabel),
          rect: { x: 8, y: sub.y + sub.height / 2 - 14, width: 180, height: 28 },
        };
      }
      if (sub.yRight && px >= sub.x + sub.width + 28 && px <= layout.width) {
        return {
          kind: 'yRightLabel',
          subplotIndex: sub.index,
          currentText: figure.yRightLabel || sub.yRightLabel,
          rect: { x: Math.max(12, layout.width - 196), y: sub.y + sub.height / 2 - 14, width: 180, height: 28 },
        };
      }
    }
  }
  return null;
}

export interface HoverTraceSample {
  traceId: string;
  label: string;
  color: string;
  unit: string;
  y: number;
  digitalValue?: string;
}

/** Sample all visible traces at a given X coordinate for the multi-trace floating hover HUD. */
export function sampleAllVisibleAtX(traces: ResolvedTrace[], xVal: number): HoverTraceSample[] {
  const out: HoverTraceSample[] = [];
  for (const tr of traces) {
    if (!tr.config.visible) continue;
    if (tr.kind === 'digital' && tr.digital) {
      const dig = tr.digital;
      let rawVal = dig.values[0] ?? '0';
      for (let i = 0; i < dig.times.length; i++) {
        if (dig.times[i] <= xVal) rawVal = dig.values[i];
        else break;
      }
      const radix = tr.config.radix ?? dig.radix ?? 'hex';
      out.push({
        traceId: tr.config.id,
        label: tr.config.label,
        color: tr.config.color,
        unit: '',
        y: Number.NaN,
        digitalValue: dig.width > 1 ? formatDigitalValue(rawVal, dig.width, radix) : rawVal,
      });
    } else {
      const y = sampleAtX(tr.x, tr.y, xVal);
      if (Number.isFinite(y)) {
        out.push({
          traceId: tr.config.id,
          label: tr.config.label,
          color: tr.config.color,
          unit: tr.config.unit,
          y,
        });
      }
    }
  }
  return out;
}

/**
 * Resolve which subplot lane (or new bottom lane) a dragged trace will drop into.
 */
export function resolveDropSubplot(
  py: number,
  layout: PlotLayout,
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
  layout: PlotLayout,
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
  subplot: SubplotRect;
}

/** Hit-test the numeric axis tick strips for direct pan/wheel-zoom and axis popover double-click. */
export function hitTestAxisStrip(
  px: number,
  py: number,
  layout: PlotLayout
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
  layout: PlotLayout,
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

