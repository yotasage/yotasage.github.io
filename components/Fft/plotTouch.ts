// U5b-1, loaded on the first touch since U8c-2 (./usePlotTouch, which hands the canvas's events here once it has
// arrived): touch on the plot (ux.md §7, the plotter's ux.md §10 and its components/Plotter/useCanvasTouch.ts). Mouse
// and pen events never come here. On touch:
// - two fingers pan and pinch, each locked to an axis within 20° (./usePlotPointer, view.ts `touchView`), one
//   zoom-history entry per gesture;
// - one finger does the active tool: the Pointer tool (the default) shows the readout where it taps and moves it with
//   the finger (./usePlotHover), drags a callout it lands on (U8c-2), Pan pans and Zoom box draws the box once the
//   finger leaves the slop, and a finger on a cursor's line drags it (./usePlotCursors' grip);
// - a long press (held 500 ms within the slop) places cursor A there with the hover's peak snap (as C does with a
//   mouse), one undo entry, and shows a short ring where it was recognised (no vibration); it takes the finger, so the
//   press neither pans nor opens the tap readout, and a press on a cursor's line or a callout keeps dragging it; on a
//   note (U8d-2b, D43) it opens the note's editor instead (the notes' grip `hold`, with the same ring);
// - a double tap (the second tap within 300 ms and 30 px of the first) puts a moved callout under it back, else is
//   Fit, as a double click; the browser's own double click after touches is left out (./usePlotTouch).
// The first finger, which came while this part loaded, is adopted (`early`): its long press still counts from its
// start, and a tap it ended may still be the first of a double tap. A lazy part imports no module the first load has
// (notes-U8b): lib/plotter/touch's times and distances come from ./usePlotTouch as an argument.
import type { RefObject } from 'react';
import type { EarlyTouch, PEvent, TouchArgs, TouchPart } from './usePlotTouch';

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

export function plotTouch(a: RefObject<TouchArgs>, early: EarlyTouch | null, [LONG_PRESS_MS, TOUCH_SLOP_PX, TAP_MS, DOUBLE_TAP_PX]: readonly number[]): TouchPart {
  const fingers = new Set<number>();
  let press: Press | null = null;
  let timer = 0;
  let lastTap: { t: number; x: number; y: number } | null = null;
  let cueAnim: Animation | null = null;

  const local = (e: PEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const stopTimer = () => {
    window.clearTimeout(timer);
    timer = 0;
  };

  /** The ring at (`x`, `y`): grows and fades once (only fades when the visitor asks for less motion). */
  const cue = (x: number, y: number) => {
    const el = a.current.cueRef.current;
    if (!el) return;
    el.style.setProperty('--cue-x', `${x}px`);
    el.style.setProperty('--cue-y', `${y}px`);
    el.hidden = false;
    el.dataset.count = String(Number(el.dataset.count ?? 0) + 1);
    cueAnim?.cancel();
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const frames = still
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [{ opacity: 1, transform: 'translate(-50%, -50%) scale(0.5)' }, { opacity: 0, transform: 'translate(-50%, -50%) scale(1.4)' }];
    const anim = el.animate?.(frames, { duration: CUE_MS, easing: 'ease-out' });
    cueAnim = anim ?? null;
    const done = () => {
      if (cueAnim === (anim ?? null)) el.hidden = true;
    };
    if (anim) anim.onfinish = done;
    else window.setTimeout(done, CUE_MS);
  };

  const longPress = () => {
    timer = 0;
    const p = press;
    const c = a.current;
    if (!p || p.moved || !p.own || fingers.size !== 1) return;
    // A finger held on a cursor's line or a callout keeps dragging it; a pinch is two fingers. U8d-2b: on a note it
    // opens the note's editor (the notes' grip `hold`; the drag is dropped, no entry).
    const kind = c.press.kind();
    if (kind === 'label' && c.press.hold(p.x0, p.y0)) {
      p.own = false;
      lastTap = null;
      c.hover.cancelTap();
      cue(p.x0, p.y0);
      return;
    }
    if (!c.cursorsOn() || kind === 'cursor' || kind === 'pinch' || kind === 'label') return;
    c.press.abort();
    if (!c.place('a', p.x0, p.y0)) return;
    p.own = false;
    lastTap = null;
    c.hover.cancelTap();
    cue(p.x0, p.y0);
  };

  // The finger that came while this part loaded (the view hook already had its events).
  if (early && !early.many) {
    const moved = Math.hypot(early.x - early.x0, early.y - early.y0) > TOUCH_SLOP_PX;
    if (early.up) {
      if (early.up > 0 && !moved && early.up - early.t0 < TAP_MS) lastTap = { t: early.up, x: early.x0, y: early.y0 };
    } else {
      fingers.add(early.id);
      press = { id: early.id, x0: early.x0, y0: early.y0, t0: early.t0, moved, own: true };
      if (!moved) timer = window.setTimeout(longPress, Math.max(0, LONG_PRESS_MS - (performance.now() - early.t0)));
    }
  }

  const down = (e: PEvent) => {
    const c = a.current;
    // A new touch: fingers whose end never came are gone.
    if (e.isPrimary) fingers.clear();
    fingers.add(e.pointerId);
    if (fingers.size > 1) {
      // Two fingers: the view hook's pinch and pan; no long press, no double tap.
      stopTimer();
      press = null;
      lastTap = null;
      return c.handlers.onPointerDown(e);
    }
    const pt = local(e);
    const now = performance.now();
    const tap = lastTap;
    lastTap = null;
    if (tap && now - tap.t < TAP_MS && Math.hypot(pt.x - tap.x, pt.y - tap.y) < DOUBLE_TAP_PX) {
      // The second tap: a moved callout under it goes back, else Fit; this finger does nothing more.
      press = { id: e.pointerId, x0: pt.x, y0: pt.y, t0: now, moved: true, own: false };
      c.hover.cancelTap();
      c.fit(pt.x, pt.y);
      return;
    }
    press = { id: e.pointerId, x0: pt.x, y0: pt.y, t0: now, moved: false, own: true };
    stopTimer();
    timer = window.setTimeout(longPress, LONG_PRESS_MS);
    c.handlers.onPointerDown(e);
  };

  const move = (e: PEvent) => {
    const c = a.current;
    const p = press;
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

  const end = (e: PEvent, cancelled: boolean) => {
    const c = a.current;
    fingers.delete(e.pointerId);
    // The view hook always hears the end, so it forgets the finger.
    if (cancelled) c.handlers.onPointerCancel(e);
    else c.handlers.onPointerUp(e);
    const p = press;
    if (!p || p.id !== e.pointerId) return;
    press = null;
    stopTimer();
    const now = performance.now();
    if (p.own && !p.moved && !cancelled && now - p.t0 < TAP_MS) lastTap = { t: now, x: p.x0, y: p.y0 };
  };

  return { on: (e, kind) => (kind ? (kind === 1 ? move(e) : end(e, kind === 3)) : down(e)), dispose: stopTimer };
}
