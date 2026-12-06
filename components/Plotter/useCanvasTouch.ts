import type React from 'react';
import { useEffect, useRef } from 'react';
import { createCursorAtPointer } from '../../lib/plotter/cursors';
import { findSubplotAtPx } from '../../lib/plotter/interaction';
import type { AxisDomain, PlotLayout } from '../../lib/plotter/layout';
import type { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import { DOUBLE_TAP_PX, LONG_PRESS_MS, PinchLock, TAP_MS, TOUCH_SLOP_PX, pinchDomain, pinchLock, pinchScale } from '../../lib/plotter/touch';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { CursorState, FigureConfig } from '../../lib/plotter/types';
import { buildYLimitPatch } from './canvasPointerHelpers';
import type { DragSink } from './usePlotterSession';

type PEvent = React.PointerEvent<HTMLCanvasElement>;

/** The canvas's pointer handlers (usePlotCanvasPointer.ts) that touch hands one finger to. */
export interface CanvasPointerHandlers {
  handlePointerDown: (e: PEvent) => void;
  handlePointerMove: (e: PEvent) => void;
  finishDrag: (e: PEvent, cancelled: boolean) => void;
  handleDoubleClick: (e: React.MouseEvent<HTMLCanvasElement>) => void;
  /** Ends the press: its drag goes back to where it began, a pending trace hit starts none. */
  cancelPress: () => void;
  dragKind: () => string | null;
}

export interface CanvasTouchArgs {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  layoutRef: React.RefObject<PlotLayout<PageTrace> | null>;
  figure: FigureConfig;
  cursors: CursorState;
  drag: DragSink;
  pointer: CanvasPointerHandlers;
  onUpdateCursors: (patch: Partial<CursorState>) => void;
  onSelectItem: (item: SelectedCanvasItem | null) => void;
}

interface Pt { x: number; y: number }
interface Press { id: number; x0: number; y0: number; t0: number; moved: boolean; own: boolean }
interface Pinch {
  ids: [number, number];
  p0: [Pt, Pt];
  lock: PinchLock;
  xDom: AxisDomain;
  yDom: AxisDomain | null;
  sub: { index: number; x: number; y: number; width: number; height: number };
  xOn: boolean;
  yOn: boolean;
  viewed: boolean;
}

/**
 * Touch on the plot (U5b, ux.md §10, D30): one finger is the active tool (usePlotCanvasPointer.ts; Cursor by default,
 * so it never pans); two fingers pan and pinch through the same view path as a mouse pan (`drag.view`, so the last
 * frame is moved until the core's frame arrives, never a core frame per move), a pinch along one axis zooms that axis;
 * a long press places a vertical cursor; a double tap is the double click (Fit, or an axis's popover). Mouse and pen
 * events pass through unchanged.
 */
export function useCanvasTouch(args: CanvasTouchArgs) {
  const a = useRef(args);
  a.current = args;
  const pts = useRef(new Map<number, Pt>());
  const press = useRef<Press | null>(null);
  const pinch = useRef<Pinch | null>(null);
  const timer = useRef(0);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const lastType = useRef('mouse');
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const local = (e: { clientX: number; clientY: number }): Pt => {
    const r = a.current.canvasRef.current?.getBoundingClientRect();
    return r ? { x: e.clientX - r.left, y: e.clientY - r.top } : { x: 0, y: 0 };
  };
  const stopTimer = () => {
    window.clearTimeout(timer.current);
    timer.current = 0;
  };

  const longPress = () => {
    timer.current = 0;
    const p = press.current;
    const { layoutRef, pointer, cursors, onUpdateCursors, onSelectItem } = a.current;
    const layout = layoutRef.current;
    if (!p || p.moved || !p.own || pts.current.size !== 1 || !layout) return;
    // A finger held on a cursor line keeps it (to drag it); anywhere else the press ends and a cursor is placed.
    const kind = pointer.dragKind();
    if (kind === 'vCursor' || kind === 'hCursor') return;
    const created = createCursorAtPointer(cursors, 'v', p.x0, p.y0, layout);
    if (!created) return;
    pointer.cancelPress();
    p.own = false;
    lastTap.current = null;
    onUpdateCursors(created.patch);
    onSelectItem({ kind: 'cursor', id: created.newCursor.id });
    try { navigator.vibrate?.(20); } catch { /* not allowed here */ }
  };

  const startPinch = (ids: [number, number]) => {
    const { layoutRef, pointer } = a.current;
    stopTimer();
    if (press.current?.own) pointer.cancelPress();
    press.current = null;
    lastTap.current = null;
    const layout = layoutRef.current;
    const p0: [Pt, Pt] = [{ ...pts.current.get(ids[0])! }, { ...pts.current.get(ids[1])! }];
    if (!layout || layout.subplots.length === 0 || layout.isHistogram) return;
    const cx = (p0[0].x + p0[1].x) / 2;
    const cy = (p0[0].y + p0[1].y) / 2;
    const sub = findSubplotAtPx(cx, cy, layout) ?? layout.subplots.find((s) => s.kind === 'analog') ?? layout.subplots[0];
    pinch.current = {
      ids,
      p0,
      lock: pinchLock(p0[1].x - p0[0].x, p0[1].y - p0[0].y),
      xDom: { ...layout.xDomain },
      yDom: sub.kind === 'analog' ? { ...sub.yLeft } : null,
      sub: { index: sub.index, x: sub.x, y: sub.y, width: sub.width, height: sub.height },
      xOn: false,
      yOn: false,
      viewed: false,
    };
  };

  const movePinch = (g: Pinch) => {
    const p = pts.current.get(g.ids[0]);
    const q = pts.current.get(g.ids[1]);
    if (!p || !q) return;
    const [p0, q0] = g.p0;
    const s = pinchScale(Math.hypot(q0.x - p0.x, q0.y - p0.y), Math.hypot(q.x - p.x, q.y - p.y));
    const sx = g.lock === 'y' ? 1 : s;
    const sy = g.lock === 'x' ? 1 : s;
    const c0 = { x: (p0.x + q0.x) / 2, y: (p0.y + q0.y) / 2 };
    const c1 = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    // An axis joins the gesture once it pans by 2 px or zooms by 1 %, so a pinch along X leaves Y's limits alone.
    g.xOn ||= Math.abs(c1.x - c0.x) >= 2 || Math.abs(sx - 1) > 0.01;
    g.yOn ||= !!g.yDom && (Math.abs(c1.y - c0.y) >= 2 || Math.abs(sy - 1) > 0.01);
    if (!g.xOn && !g.yOn) return;
    const { figure, drag } = a.current;
    const patch: Partial<FigureConfig> = g.xOn ? { xLim: pinchDomain(g.xDom, c0.x, c1.x, sx, g.sub.x, g.sub.width) } : {};
    if (g.yOn && g.yDom) Object.assign(patch, buildYLimitPatch(figure, g.sub.index, 'left', pinchDomain(g.yDom, c0.y, c1.y, sy, g.sub.y, g.sub.height, true)));
    g.viewed = true;
    drag.view(patch);
  };

  const onPointerDown = (e: PEvent) => {
    lastType.current = e.pointerType;
    if (e.pointerType !== 'touch') return a.current.pointer.handlePointerDown(e);
    const pt = local(e);
    if (e.isPrimary) {
      // A new touch: fingers whose end never came are gone, and so is their gesture.
      pts.current.clear();
      if (pinch.current?.viewed) a.current.drag.viewCommit();
      pinch.current = null;
    }
    pts.current.set(e.pointerId, pt);
    if (pinch.current) return;
    if (pts.current.size === 2) {
      e.preventDefault();
      startPinch([...pts.current.keys()] as [number, number]);
      return;
    }
    if (pts.current.size > 2) return;
    const now = performance.now();
    const tap = lastTap.current;
    lastTap.current = null;
    if (tap && now - tap.t < TAP_MS && Math.hypot(pt.x - tap.x, pt.y - tap.y) < DOUBLE_TAP_PX) {
      // The second tap: what a double click does there (Fit, or an axis's popover); this finger does nothing more.
      press.current = { id: e.pointerId, x0: pt.x, y0: pt.y, t0: now, moved: true, own: false };
      a.current.pointer.handleDoubleClick(e);
      return;
    }
    press.current = { id: e.pointerId, x0: pt.x, y0: pt.y, t0: now, moved: false, own: true };
    stopTimer();
    timer.current = window.setTimeout(longPress, LONG_PRESS_MS);
    a.current.pointer.handlePointerDown(e);
  };

  const onPointerMove = (e: PEvent) => {
    if (e.pointerType !== 'touch') return a.current.pointer.handlePointerMove(e);
    if (!pts.current.has(e.pointerId)) return;
    const pt = local(e);
    pts.current.set(e.pointerId, pt);
    const g = pinch.current;
    if (g) {
      if (g.ids.includes(e.pointerId)) movePinch(g);
      return;
    }
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    if (!p.moved && Math.hypot(pt.x - p.x0, pt.y - p.y0) > TOUCH_SLOP_PX) {
      p.moved = true;
      stopTimer();
    }
    if (p.own) a.current.pointer.handlePointerMove(e);
  };

  const onPointerEnd = (e: PEvent, cancelled: boolean) => {
    if (e.pointerType !== 'touch') return a.current.pointer.finishDrag(e, cancelled);
    pts.current.delete(e.pointerId);
    const g = pinch.current;
    if (g) {
      if (g.ids.includes(e.pointerId)) {
        pinch.current = null;
        if (g.viewed) {
          if (cancelled) a.current.drag.cancel();
          else a.current.drag.viewCommit();
        }
      }
      return;
    }
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    press.current = null;
    stopTimer();
    if (p.own) a.current.pointer.finishDrag(e, cancelled);
    const now = performance.now();
    if (p.own && !p.moved && !cancelled && now - p.t0 < TAP_MS) lastTap.current = { t: now, x: p.x0, y: p.y0 };
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (e: PEvent) => onPointerEnd(e, false),
    onPointerCancel: (e: PEvent) => onPointerEnd(e, true),
    // A double tap is handled at its second touch: the browser's own dblclick after touches is not used again.
    onDoubleClick: (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (lastType.current !== 'touch') a.current.pointer.handleDoubleClick(e);
    },
  };
}
