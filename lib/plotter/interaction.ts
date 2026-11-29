/**
 * Pure interactive geometry helpers for the Plotter canvas:
 *   - Cursor & marker snapping (freehand, selected trace, closest visible trace)
 *   - Trace hit-testing in screen pixel space (click to select & drag-to-subplot)
 *   - Marker & annotation (textbox / arrow) hit-testing
 *   - Subplot drag-and-drop target resolution (existing lane or "+ New subplot lane")
 */

import { PlotLayout, SubplotRect, mapPxToValue, mapValueToPx } from './layout';
import { sampleAtX } from './measurements';
import {
  CursorSnapMode,
  PlotAnnotation,
  PlotMarker,
  ResolvedTrace,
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
    const estChars = Math.max(14, (m.label ? m.label.length + 1 : 0) + 18);
    const estW = estChars * 6.5 + 14;
    const { bx, by, boxW, boxH } = computeMarkerLabelRect(m, mx, my, sub, estW, 20);
    if (px >= bx - 3 && px <= bx + boxW + 3 && py >= by - 3 && py <= by + boxH + 3) {
      return { marker: m, handle: 'label' };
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
