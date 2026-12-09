// U5b-1 (ux.md §7, the plotter's ux.md §10 and its components/Plotter/useCanvasTouch.ts): touch on the plot. Mouse and
// pen events go to the gestures of ./usePlotView unchanged. On touch:
// - two fingers pan and pinch, each locked to an axis within 20° (./usePlotPointer, view.ts `touchView`), one
//   zoom-history entry per gesture;
// - one finger does the active tool: the Pointer tool (the default) shows the readout where it taps and moves it with
//   the finger (./usePlotHover), Pan pans and Zoom box draws the box once the finger leaves the slop, and a finger on a
//   cursor's line drags it (./usePlotCursors' grip);
// - a long press (held 500 ms within the slop) places cursor A there with the hover's peak snap (as C does with a
//   mouse), one undo entry, and shows a short ring where it was recognised (no vibration); it takes the finger, so the
//   press neither pans nor opens the tap readout, and a press on a cursor's line keeps dragging that line;
// - a double tap (the second tap within 300 ms and 30 px of the first) is Fit, as a double click; the browser's own
//   double click after touches is left out.
import { useEffect, useRef, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { DOUBLE_TAP_PX, LONG_PRESS_MS, TAP_MS, TOUCH_SLOP_PX } from '../../lib/plotter/touch';
import type { CursorId } from '../../lib/fft/state/marks';
import type { PlotViewApi } from './usePlotView';
import type { PlotHover } from './usePlotHover';

type PEvent = ReactPointerEvent<HTMLCanvasElement>;

export interface TouchArgs {
  /** The view hook's canvas handlers (mouse, pen, one finger's tool and two fingers). */
  handlers: PlotViewApi['handlers'];
  /** What the one-finger press does now, and dropping it before it moved. */
  press: PlotViewApi['press'];
  fit: () => void;
  /** The view shows cursors (Spectrum, Integrated noise). */
  cursorsOn: () => boolean;
  /** Places a cursor at canvas px with the hover's peak snap (./usePlotCursors `placeAtPx`). */
  place: (which: CursorId, x: number, y: number) => boolean;
  hover: Pick<PlotHover, 'cancelTap'>;
  /** The ring shown when a long press is recognised. */
  cueRef: RefObject<HTMLDivElement | null>;
}

export interface PlotTouchHandlers {
  onPointerDown: (e: PEvent) => void;
  onPointerMove: (e: PEvent) => void;
  onPointerUp: (e: PEvent) => void;
  onPointerCancel: (e: PEvent) => void;
  onDoubleClick: (e: ReactMouseEvent<HTMLCanvasElement>) => void;
}

interface Press {
  id: number;
  x0: number;
  y0: number;
  t0: number;
  moved: boolean;
  /** False once a long press or a double tap took the finger. */
  own: boolean;
}

const CUE_MS = 450;

export function usePlotTouch(args: TouchArgs): PlotTouchHandlers {
  const a = useRef(args);
  a.current = args;
  const fingers = useRef(new Set<number>());
  const press = useRef<Press | null>(null);
  const timer = useRef(0);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const lastType = useRef('mouse');
  const cueAnim = useRef<Animation | null>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const local = (e: PEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const stopTimer = () => {
    window.clearTimeout(timer.current);
    timer.current = 0;
  };

  /** The ring at (`x`, `y`): grows and fades once (only fades when the visitor asks for less motion). */
  const cue = (x: number, y: number) => {
    const el = a.current.cueRef.current;
    if (!el) return;
    el.style.setProperty('--cue-x', `${x}px`);
    el.style.setProperty('--cue-y', `${y}px`);
    el.hidden = false;
    el.dataset.count = String(Number(el.dataset.count ?? 0) + 1);
    cueAnim.current?.cancel();
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const frames = still
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [{ opacity: 1, transform: 'translate(-50%, -50%) scale(0.5)' }, { opacity: 0, transform: 'translate(-50%, -50%) scale(1.4)' }];
    const anim = el.animate?.(frames, { duration: CUE_MS, easing: 'ease-out' });
    cueAnim.current = anim ?? null;
    const done = () => {
      if (cueAnim.current === (anim ?? null)) el.hidden = true;
    };
    if (anim) anim.onfinish = done;
    else window.setTimeout(done, CUE_MS);
  };

  const longPress = () => {
    timer.current = 0;
    const p = press.current;
    const c = a.current;
    if (!p || p.moved || !p.own || fingers.current.size !== 1 || !c.cursorsOn()) return;
    // A finger held on a cursor's line keeps dragging it; a pinch is two fingers.
    const kind = c.press.kind();
    if (kind === 'cursor' || kind === 'pinch') return;
    c.press.abort();
    if (!c.place('a', p.x0, p.y0)) return;
    p.own = false;
    lastTap.current = null;
    c.hover.cancelTap();
    cue(p.x0, p.y0);
  };

  const onPointerDown = (e: PEvent) => {
    lastType.current = e.pointerType;
    const c = a.current;
    if (e.pointerType !== 'touch') return c.handlers.onPointerDown(e);
    // A new touch: fingers whose end never came are gone.
    if (e.isPrimary) fingers.current.clear();
    fingers.current.add(e.pointerId);
    if (fingers.current.size > 1) {
      // Two fingers: the view hook's pinch and pan; no long press, no double tap.
      stopTimer();
      press.current = null;
      lastTap.current = null;
      return c.handlers.onPointerDown(e);
    }
    const pt = local(e);
    const now = performance.now();
    const tap = lastTap.current;
    lastTap.current = null;
    if (tap && now - tap.t < TAP_MS && Math.hypot(pt.x - tap.x, pt.y - tap.y) < DOUBLE_TAP_PX) {
      // The second tap: Fit; this finger does nothing more.
      press.current = { id: e.pointerId, x0: pt.x, y0: pt.y, t0: now, moved: true, own: false };
      c.hover.cancelTap();
      c.fit();
      return;
    }
    press.current = { id: e.pointerId, x0: pt.x, y0: pt.y, t0: now, moved: false, own: true };
    stopTimer();
    timer.current = window.setTimeout(longPress, LONG_PRESS_MS);
    c.handlers.onPointerDown(e);
  };

  const onPointerMove = (e: PEvent) => {
    const c = a.current;
    if (e.pointerType !== 'touch') return c.handlers.onPointerMove(e);
    const p = press.current;
    if (p && p.id === e.pointerId) {
      if (!p.moved) {
        const pt = local(e);
        if (Math.hypot(pt.x - p.x0, pt.y - p.y0) > TOUCH_SLOP_PX) {
          p.moved = true;
          stopTimer();
        }
      }
      if (!p.own) return;
    }
    c.handlers.onPointerMove(e);
  };

  const onPointerEnd = (e: PEvent, cancelled: boolean) => {
    const c = a.current;
    if (e.pointerType !== 'touch') return cancelled ? c.handlers.onPointerCancel(e) : c.handlers.onPointerUp(e);
    fingers.current.delete(e.pointerId);
    // The view hook always hears the end, so it forgets the finger.
    if (cancelled) c.handlers.onPointerCancel(e);
    else c.handlers.onPointerUp(e);
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    press.current = null;
    stopTimer();
    const now = performance.now();
    if (p.own && !p.moved && !cancelled && now - p.t0 < TAP_MS) lastTap.current = { t: now, x: p.x0, y: p.y0 };
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (e) => onPointerEnd(e, false),
    onPointerCancel: (e) => onPointerEnd(e, true),
    // A double tap is handled at its second touch: the browser's own double click after touches is not used again.
    onDoubleClick: () => {
      if (lastType.current !== 'touch') a.current.handlers.onDoubleClick();
    },
  };
}
