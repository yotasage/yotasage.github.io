/**
 * The data-reading pointer queries (P3b2, moved from interaction.ts): the subplot under a point, trace hit test,
 * cursor and marker snapping, cursor samples and the hover HUD's samples at X. They read samples, so they run where
 * the arrays are: in the data worker (core.ts answers `hover` and `cursors` with them) and, until P3c moves the page
 * onto replies, on the page through interaction.ts's re-exports.
 */

import { formatDigitalValue } from '../../waveforms/vcd';
import type { PlotLayout, SubplotRect } from '../layout';
import { mapPxToValue, mapValueToPx } from '../layoutMap';
import { traceLength, traceNearestIndex, traceSampleAt, traceTimeAt, traceValueAt } from '../traceData';
import type { CursorSnapMode, ResolvedTrace, TraceInfo } from '../types';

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

/** Find the subplot rect containing (px, py), or nearest vertical subplot if within X bounds. */
export function findSubplotAtPx<T extends TraceInfo>(
  px: number,
  py: number,
  layout: PlotLayout<T>
): SubplotRect<T> | null {
  for (const sub of layout.subplots) {
    if (px >= sub.x && px <= sub.x + sub.width && py >= sub.y && py <= sub.y + sub.height) {
      return sub;
    }
  }
  return null;
}

/** Find nearest sample index to targetX on a monotonic or semi-monotonic X array. */
/** Find the closest sample of a single trace in pixel space around (px, py). */
function closestSampleOnTrace(
  px: number,
  py: number,
  tr: ResolvedTrace,
  sub: SubplotRect,
  layout: PlotLayout
): { x: number; y: number; px: number; py: number; distPx: number } | null {
  const n = traceLength(tr);
  if (n === 0) return null;
  const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
  const targetX = mapPxToValue(px, layout.xDomain, sub.x, sub.width);

  // Search a local window around the nearest X index for accuracy & speed on large arrays
  const centerIdx = traceNearestIndex(tr, targetX);
  const windowHalf = Math.min(n, 48);
  const start = Math.max(0, centerIdx - windowHalf);
  const end = Math.min(n - 1, centerIdx + windowHalf);

  let bestIdx = centerIdx;
  let bestDist = Infinity;
  let bestPx = px;
  let bestPy = py;

  for (let i = start; i <= end; i++) {
    const xv = traceTimeAt(tr, i);
    const yv = traceValueAt(tr, i);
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
    x: traceTimeAt(tr, bestIdx),
    y: traceValueAt(tr, bestIdx),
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
      const idx = traceNearestIndex(targetTrace, freeX);
      if (idx >= 0) {
        const sx = traceTimeAt(targetTrace, idx);
        const sy = traceValueAt(targetTrace, idx);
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
  return { trace: tr, y: traceSampleAt(tr, xVal) };
}

/** Shortest distance from point (px, py) to line segment (x0, y0)-(x1, y1). */
export function pointToSegmentDist(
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
    const n = traceLength(tr);
    if (n < 2) continue;
    const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const centerIdx = traceNearestIndex(tr, targetX);
    const start = Math.max(1, centerIdx - 18);
    const end = Math.min(n - 1, centerIdx + 18);

    let minDist = Infinity;
    for (let i = start; i <= end; i++) {
      const x0 = mapValueToPx(traceTimeAt(tr, i - 1), layout.xDomain, sub.x, sub.width);
      const y0 = mapValueToPx(traceValueAt(tr, i - 1), yDom, sub.y, sub.height, true);
      const x1 = mapValueToPx(traceTimeAt(tr, i), layout.xDomain, sub.x, sub.width);
      const y1 = mapValueToPx(traceValueAt(tr, i), yDom, sub.y, sub.height, true);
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
      const y = traceSampleAt(tr, xVal);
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

