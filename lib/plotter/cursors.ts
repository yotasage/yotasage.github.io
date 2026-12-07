/**
 * Pure multi-cursor management, hit-testing, and cross-subplot movement helpers
 * for both built-in (A, B, Y1, Y2) and user-spawned (V1.., H1..) cursors.
 */

import type { PlotLayout, SubplotRect } from './layout';
import { mapPxToValue, mapValueToPx, pxToFigureX, figureXToPx } from './layoutMap';
import { CursorState, PlotCursorItem, PlotThemeTokens, TraceInfo } from './types';

export const DEFAULT_Y1_COLOR = '#d97706';
export const DEFAULT_Y2_COLOR = '#7c3aed';

const EXTRA_V_PALETTE = ['#0ea5e9', '#10b981', '#f97316', '#ec4899', '#8b5cf6', '#14b8a6'];
const EXTRA_H_PALETTE = ['#e11d48', '#0284c7', '#059669', '#d97706', '#9333ea', '#0891b2'];

export interface ResolvedCursorDescriptor {
  id: string;
  builtIn: boolean;
  orientation: 'v' | 'h';
  value: number;
  label: string;
  color: string;
  subplot: number;
  yAxis: 'left' | 'right';
}

export interface CursorHitResult {
  cursorId: string;
  orientation: 'v' | 'h';
  subplot: number;
  yAxis: 'left' | 'right';
}

/**
 * Find the analog subplot at vertical coordinate py, or the nearest analog subplot when in a gap. With `px` (F1: eye
 * lanes side by side share their rows) the horizontal distance counts too.
 */
export function findNearestAnalogSubplotAtY<T extends TraceInfo>(py: number, layout: PlotLayout<T>, px?: number): SubplotRect<T> | null {
  const analog = layout.subplots.filter((s) => s.kind === 'analog');
  if (analog.length === 0) return null;
  const dx = (sub: SubplotRect<T>) => (px === undefined ? 0 : px < sub.x ? sub.x - px : px > sub.x + sub.width ? px - sub.x - sub.width : 0);
  for (const sub of analog) {
    if (py >= sub.y && py <= sub.y + sub.height && dx(sub) === 0) return sub;
  }
  let best = analog[0];
  let bestDist = Infinity;
  for (const sub of analog) {
    const dist = Math.max(0, py < sub.y ? sub.y - py : py - (sub.y + sub.height)) + dx(sub);
    if (dist < bestDist) {
      bestDist = dist;
      best = sub;
    }
  }
  return best;
}

/** Resolve the concrete SubplotRect<TraceInfo> for a requested analog subplot index. */
export function resolveAnalogSubplot(layout: PlotLayout<TraceInfo>, subplotIdx: number): SubplotRect<TraceInfo> | null {
  return (
    layout.subplots.find((s) => s.kind === 'analog' && s.index === subplotIdx) ??
    layout.subplots.find((s) => s.kind === 'analog') ??
    null
  );
}

/** Resolve default Y1/Y2 numeric values when not yet initialized. */
export function resolveBuiltInYValue(
  cursors: CursorState,
  which: 'y1' | 'y2',
  sub: SubplotRect<TraceInfo>,
  yAxis: 'left' | 'right'
): number {
  const existing = which === 'y1' ? cursors.y1 : cursors.y2;
  if (typeof existing === 'number' && Number.isFinite(existing)) return existing;
  const dom = yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
  const frac = which === 'y1' ? 0.72 : 0.28;
  return dom.min + (dom.max - dom.min) * frac;
}

/** Resolve a single cursor descriptor by ID ('a', 'b', 'y1', 'y2', or extra cursor id). */
export function resolveCursorDescriptor(
  cursors: CursorState,
  id: string,
  layout: PlotLayout<TraceInfo> | null,
  theme?: Pick<PlotThemeTokens, 'cursorA' | 'cursorB'>
): ResolvedCursorDescriptor | null {
  const colA = cursors.aColor || theme?.cursorA || '#dc2626';
  const colB = cursors.bColor || theme?.cursorB || '#2563eb';
  const fallbackSub = layout ? resolveAnalogSubplot(layout, 0) : null;

  if (id === 'a') {
    if (!cursors.enabled) return null;
    return {
      id: 'a',
      builtIn: true,
      orientation: 'v',
      value: cursors.a,
      label: cursors.aLabel ?? 'A',
      color: colA,
      subplot: 0,
      yAxis: 'left',
    };
  }
  if (id === 'b') {
    if (!cursors.enabled) return null;
    return {
      id: 'b',
      builtIn: true,
      orientation: 'v',
      value: cursors.b,
      label: cursors.bLabel ?? 'B',
      color: colB,
      subplot: 0,
      yAxis: 'left',
    };
  }
  if (id === 'y1') {
    if (!cursors.yEnabled) return null;
    const subplot = cursors.y1Subplot ?? cursors.ySubplot ?? 0;
    const yAxis = cursors.y1Axis ?? 'left';
    const sub = layout ? resolveAnalogSubplot(layout, subplot) : fallbackSub;
    const value = sub
      ? resolveBuiltInYValue(cursors, 'y1', sub, yAxis)
      : (cursors.y1 ?? 0);
    return {
      id: 'y1',
      builtIn: true,
      orientation: 'h',
      value,
      label: cursors.y1Label ?? 'Y1',
      color: cursors.y1Color || DEFAULT_Y1_COLOR,
      subplot: sub?.index ?? subplot,
      yAxis,
    };
  }
  if (id === 'y2') {
    if (!cursors.yEnabled) return null;
    const subplot = cursors.y2Subplot ?? cursors.ySubplot ?? 0;
    const yAxis = cursors.y2Axis ?? 'left';
    const sub = layout ? resolveAnalogSubplot(layout, subplot) : fallbackSub;
    const value = sub
      ? resolveBuiltInYValue(cursors, 'y2', sub, yAxis)
      : (cursors.y2 ?? 0);
    return {
      id: 'y2',
      builtIn: true,
      orientation: 'h',
      value,
      label: cursors.y2Label ?? 'Y2',
      color: cursors.y2Color || DEFAULT_Y2_COLOR,
      subplot: sub?.index ?? subplot,
      yAxis,
    };
  }

  const extra = (cursors.extraCursors ?? []).find((c) => c.id === id);
  if (!extra) return null;
  return {
    id: extra.id,
    builtIn: false,
    orientation: extra.orientation,
    value: extra.value,
    label: extra.label,
    color: extra.color,
    subplot: extra.subplot ?? 0,
    yAxis: extra.yAxis ?? 'left',
  };
}

/** Enumerate all visible vertical and horizontal cursors in hit-test/render order. */
export function listVisibleCursors(
  cursors: CursorState,
  layout: PlotLayout<TraceInfo>,
  theme?: Pick<PlotThemeTokens, 'cursorA' | 'cursorB'>
): ResolvedCursorDescriptor[] {
  const items: ResolvedCursorDescriptor[] = [];
  if (cursors.enabled && !layout.isHistogram && !layout.isXY) {
    const a = resolveCursorDescriptor(cursors, 'a', layout, theme);
    const b = resolveCursorDescriptor(cursors, 'b', layout, theme);
    if (a) items.push(a);
    if (b) items.push(b);
  }
  if (cursors.yEnabled) {
    const y1 = resolveCursorDescriptor(cursors, 'y1', layout, theme);
    const y2 = resolveCursorDescriptor(cursors, 'y2', layout, theme);
    if (y1) items.push(y1);
    if (y2) items.push(y2);
  }
  for (const extra of cursors.extraCursors ?? []) {
    if (extra.orientation === 'v' && (layout.isHistogram || layout.isXY)) continue;
    items.push({
      id: extra.id,
      builtIn: false,
      orientation: extra.orientation,
      value: extra.value,
      label: extra.label,
      color: extra.color,
      subplot: extra.subplot ?? 0,
      yAxis: extra.yAxis ?? 'left',
    });
  }
  return items;
}

/** Hit-test all visible vertical and horizontal cursors across all subplots. */
export function hitTestAnyCursor(
  px: number,
  py: number,
  cursors: CursorState,
  layout: PlotLayout<TraceInfo>,
  tolerancePx = 9
): CursorHitResult | null {
  if (layout.subplots.length === 0) return null;
  const visible = listVisibleCursors(cursors, layout);
  const timeSubplots = layout.subplots.filter((s) => s.kind !== 'fft');
  const firstTime = timeSubplots[0];
  const lastTime = timeSubplots[timeSubplots.length - 1];

  let best: { hit: CursorHitResult; dist: number } | null = null;

  for (const cur of visible) {
    if (cur.orientation === 'h') {
      const sub = resolveAnalogSubplot(layout, cur.subplot);
      if (!sub) continue;
      if (px < sub.x - 6 || px > sub.x + sub.width + 6) continue;
      const dom = cur.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
      if (cur.value < dom.min || cur.value > dom.max) continue;
      const cy = mapValueToPx(cur.value, dom, sub.y, sub.height, true);
      const d = Math.abs(py - cy);
      if (d <= tolerancePx && (!best || d < best.dist)) {
        best = {
          dist: d,
          hit: { cursorId: cur.id, orientation: 'h', subplot: sub.index, yAxis: cur.yAxis },
        };
      }
    } else if (firstTime && lastTime) {
      // F1: an eye lane shows the cursor in its own range (the lane under the pointer); else one line over every lane.
      const lane = firstTime.xPer !== undefined ? timeSubplots.find((s) => px >= s.x - 6 && px <= s.x + s.width + 6 && py >= s.y - 6 && py <= s.y + s.height + 6) : firstTime;
      if (!lane) continue;
      const top = lane.y;
      const bottom = lane === firstTime ? lastTime.y + lastTime.height : lane.y + lane.height;
      if (py < top - 6 || py > bottom + 6) continue;
      if (cur.value < layout.xDomain.min || cur.value > layout.xDomain.max) continue;
      const cx = figureXToPx(cur.value, layout.xDomain, lane);
      const tagHalfW = Math.max(12, cur.label.length * 4 + 8);
      const onPill = py >= top - 4 && py <= top + 18 && Math.abs(px - cx) <= tagHalfW;
      const d = onPill ? 0 : Math.abs(px - cx);
      if (d <= tolerancePx && (!best || d < best.dist)) {
        best = {
          dist: d,
          hit: { cursorId: cur.id, orientation: 'v', subplot: 0, yAxis: 'left' },
        };
      }
    }
  }

  return best?.hit ?? null;
}

/** Update any built-in or extra cursor by ID and return a CursorState patch. */
export function updateCursorById(
  cursors: CursorState,
  id: string,
  patch: Partial<Pick<PlotCursorItem, 'value' | 'label' | 'color' | 'subplot' | 'yAxis'>>
): Partial<CursorState> {
  if (id === 'a') {
    const out: Partial<CursorState> = {};
    if (patch.value !== undefined) out.a = patch.value;
    if (patch.label !== undefined) out.aLabel = patch.label;
    if (patch.color !== undefined) out.aColor = patch.color;
    return out;
  }
  if (id === 'b') {
    const out: Partial<CursorState> = {};
    if (patch.value !== undefined) out.b = patch.value;
    if (patch.label !== undefined) out.bLabel = patch.label;
    if (patch.color !== undefined) out.bColor = patch.color;
    return out;
  }
  if (id === 'y1') {
    const out: Partial<CursorState> = {};
    if (patch.value !== undefined) out.y1 = patch.value;
    if (patch.label !== undefined) out.y1Label = patch.label;
    if (patch.color !== undefined) out.y1Color = patch.color;
    if (patch.subplot !== undefined) out.y1Subplot = patch.subplot;
    if (patch.yAxis !== undefined) out.y1Axis = patch.yAxis;
    return out;
  }
  if (id === 'y2') {
    const out: Partial<CursorState> = {};
    if (patch.value !== undefined) out.y2 = patch.value;
    if (patch.label !== undefined) out.y2Label = patch.label;
    if (patch.color !== undefined) out.y2Color = patch.color;
    if (patch.subplot !== undefined) out.y2Subplot = patch.subplot;
    if (patch.yAxis !== undefined) out.y2Axis = patch.yAxis;
    return out;
  }
  return {
    extraCursors: (cursors.extraCursors ?? []).map((c) =>
      c.id === id ? { ...c, ...patch } : c
    ),
  };
}

/** Create a new horizontal ('h') or vertical ('v') cursor at the pointer's canvas coordinates. */
export function createCursorAtPointer(
  cursors: CursorState,
  orientation: 'v' | 'h',
  px: number,
  py: number,
  layout: PlotLayout<TraceInfo>
): { patch: Partial<CursorState>; newCursor: PlotCursorItem } | null {
  const existing = cursors.extraCursors ?? [];
  const sameKindCount = existing.filter((c) => c.orientation === orientation).length;
  const uid = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;

  if (orientation === 'v') {
    if (layout.isHistogram || layout.isXY) return null;
    const sub = layout.subplots.find(
      (s) => s.kind !== 'fft' && px >= s.x && px <= s.x + s.width && py >= s.y && py <= s.y + s.height
    );
    if (!sub) return null;
    const xVal = pxToFigureX(px, layout.xDomain, sub);
    const newCursor: PlotCursorItem = {
      id: `cur_v_${uid}`,
      orientation: 'v',
      value: xVal,
      label: `V${sameKindCount + 1}`,
      color: EXTRA_V_PALETTE[sameKindCount % EXTRA_V_PALETTE.length],
    };
    return {
      patch: { extraCursors: [...existing, newCursor] },
      newCursor,
    };
  }

  const sub = layout.subplots.find(
    (s) => s.kind === 'analog' && px >= s.x && px <= s.x + s.width && py >= s.y && py <= s.y + s.height
  );
  if (!sub) return null;
  const yVal = mapPxToValue(py, sub.yLeft, sub.y, sub.height, true);
  const newCursor: PlotCursorItem = {
    id: `cur_h_${uid}`,
    orientation: 'h',
    value: yVal,
    label: `H${sameKindCount + 1}`,
    color: EXTRA_H_PALETTE[sameKindCount % EXTRA_H_PALETTE.length],
    subplot: sub.index,
    yAxis: 'left',
  };
  return {
    patch: { extraCursors: [...existing, newCursor] },
    newCursor,
  };
}

/** Delete an extra cursor, or hide the corresponding built-in pair when a built-in cursor is deleted. */
export function removeCursorById(cursors: CursorState, id: string): Partial<CursorState> {
  if (id === 'a' || id === 'b') return { enabled: false };
  if (id === 'y1' || id === 'y2') return { yEnabled: false };
  return {
    extraCursors: (cursors.extraCursors ?? []).filter((c) => c.id !== id),
  };
}

/** Batch-remove multiple cursor IDs cleanly and return the updated CursorState. */
export function removeCursorsByIds(cursors: CursorState, ids: string[]): CursorState {
  let next = cursors;
  for (const id of ids) {
    next = { ...next, ...removeCursorById(next, id) };
  }
  return next;
}

/** Duplicate any cursor (built-in or extra) into extraCursors with a small offset. */
export function duplicateCursorById(
  cursors: CursorState,
  id: string,
  layout: PlotLayout<TraceInfo> | null
): { patch: Partial<CursorState>; newCursor: PlotCursorItem } | null {
  const desc = resolveCursorDescriptor(cursors, id, layout);
  if (!desc) return null;
  const existing = cursors.extraCursors ?? [];
  const sameKindCount = existing.filter((c) => c.orientation === desc.orientation).length;
  const uid = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;

  let offset = 0;
  if (layout) {
    if (desc.orientation === 'v') {
      offset = (layout.xDomain.max - layout.xDomain.min) * 0.05;
    } else {
      const sub = resolveAnalogSubplot(layout, desc.subplot);
      if (sub) {
        const dom = desc.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
        offset = (dom.max - dom.min) * 0.06;
      }
    }
  }

  const newCursor: PlotCursorItem = {
    id: `cur_${desc.orientation}_${uid}`,
    orientation: desc.orientation,
    value: desc.value + offset,
    label: desc.builtIn
      ? `${desc.orientation === 'v' ? 'V' : 'H'}${sameKindCount + 1}`
      : `${desc.label} copy`,
    color: desc.color,
    ...(desc.orientation === 'h' ? { subplot: desc.subplot, yAxis: desc.yAxis } : {}),
  };
  return {
    patch: { extraCursors: [...existing, newCursor] },
    newCursor,
  };
}
