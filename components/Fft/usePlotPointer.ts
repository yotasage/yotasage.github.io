// U2b-2 (P49): the plot's pointer gestures, split from ./usePlotView: a drag with the Pan tool or Space held pans, a
// drag with the Zoom box tool draws the box and zooms to it on release, and two fingers pan and pinch (U5b-1: each
// locked to an axis within 20°, view.ts `touchView`). One finger's pan or box starts once it has left the touch slop,
// so a long press (./usePlotTouch) can still take the press back without a step (`abort`). Each move shows its view through the view hook's `show` (outside React); the release
// ends the gesture (`endGesture`, one zoom-history entry). A one-finger touch with the Pointer tool is the hover's tap
// readout (./usePlotHover), not a gesture here. U3b: a press on a cursor's line (./usePlotCursors' grip) drags that
// cursor instead, with any tool and Space held: the line takes precedence over a pan or a box only there.
import { useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { TOUCH_SLOP_PX } from '../../lib/plotter/touch';
import { boxView, dragView, touchLockAt, touchLockNow, touchView, type Area, type Lim, type Touch2, type TouchLock, type ViewFrame } from '../../lib/fft/plot/view';
import type { PlotTabId } from '../../lib/fft/types';
import type { CursorGrip } from './usePlotCursors';

export type PlotTool = 'pointer' | 'zoom' | 'pan';

type Drag =
  | { kind: 'pan'; id: number; x0: number; y0: number; f: ViewFrame; area: Area; held: boolean }
  | { kind: 'box'; id: number; x0: number; y0: number; x1: number; y1: number; f: ViewFrame; area: Area; held: boolean }
  | { kind: 'pinch'; start: Touch2; ids: [number, number]; f: ViewFrame; area: Area; lock: TouchLock; shown: boolean }
  | { kind: 'cursor'; id: number };

/** What the gestures read from the view hook (its latest values; the hook renews `actions` every render). */
export interface PointerContext {
  tool: RefObject<PlotTool>;
  space: RefObject<boolean>;
  boxRef: RefObject<HTMLDivElement | null>;
  /** The frame and area the next step starts from, and its tab. */
  current: () => { f: ViewFrame; area: Area; tab: PlotTabId } | null;
  tab: () => PlotTabId | null;
  actions: RefObject<{ show: (tab: PlotTabId, f: ViewFrame, x: Lim, y: Lim) => void; endGesture: () => void }>;
  /** U3b: the cursors' lines (a press on one drags it). */
  grip?: RefObject<CursorGrip | null>;
}

export interface PlotPointer {
  handlers: {
    onPointerDown: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
    onPointerMove: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
    onPointerUp: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
    onPointerCancel: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
  };
  /** True while a drag, box or pinch runs. */
  dragging: () => boolean;
  /** U5b-1: what the press does now ('pan', 'box', 'pinch', 'cursor'), or null. */
  kind: () => Drag['kind'] | null;
  /** U5b-1: drops a one-finger pan or box that has not moved yet (a long press took the finger): no view, no step. */
  abort: () => void;
}

/** The canvas's hand (`data-hand`, read by Fft.module.css's `.plotCanvas`): grab with the Pan tool or Space held. */
const handFor = (c: PointerContext) => (c.space.current || c.tool.current === 'pan' ? 'grab' : '');

export function usePlotPointer(c: PointerContext): PlotPointer {
  const drag = useRef<Drag | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number; touch: boolean }>());

  const at = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const placeBox = (d: Extract<Drag, { kind: 'box' }> | null) => {
    const el = c.boxRef.current;
    if (!el) return;
    if (!d) {
      el.hidden = true;
      return;
    }
    const cl = (v: number, a: number, s: number) => Math.max(a, Math.min(a + s, v));
    const x0 = cl(d.x0, d.area.x, d.area.width), x1 = cl(d.x1, d.area.x, d.area.width);
    const y0 = cl(d.y0, d.area.y, d.area.height), y1 = cl(d.y1, d.area.y, d.area.height);
    // A flat box zooms X only (view.ts BOX_MIN): drawn over the plot's height, as it will zoom.
    const flat = Math.abs(y1 - y0) < 5;
    el.hidden = false;
    el.style.left = `${Math.min(x0, x1)}px`;
    el.style.width = `${Math.abs(x1 - x0)}px`;
    el.style.top = `${flat ? d.area.y : Math.min(y0, y1)}px`;
    el.style.height = `${flat ? d.area.height : Math.abs(y1 - y0)}px`;
  };

  const touchPair = (): Touch2 | null => {
    const t = [...pointers.current.values()].filter((p) => p.touch);
    return t.length >= 2 ? [{ x: t[0].x, y: t[0].y }, { x: t[1].x, y: t[1].y }] : null;
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const touch = e.pointerType === 'touch';
    if (!touch && e.button !== 0) return;
    if (drag.current?.kind === 'cursor') return;
    const cur = c.current();
    if (!cur) return;
    const p = at(e);
    canvas.current = e.currentTarget;
    pointers.current.set(e.pointerId, { ...p, touch });
    const pair = touch ? touchPair() : null;
    const grip = pair ? null : c.grip?.current;
    const which = grip?.hit(p.x, p.y);
    if (grip && which) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.focus({ preventScroll: true });
      drag.current = { kind: 'cursor', id: e.pointerId };
      placeBox(null);
      grip.start(which);
      return;
    }
    if (pair) {
      // Two fingers: pinch and pan from here (a one-finger gesture before ends without a step).
      const ids = [...pointers.current.entries()].filter(([, v]) => v.touch).slice(0, 2).map(([k]) => k) as [number, number];
      drag.current = { kind: 'pinch', start: pair, ids, f: cur.f, area: cur.area, lock: touchLockAt(pair), shown: false };
      placeBox(null);
      for (const id of ids) {
        try {
          e.currentTarget.setPointerCapture(id);
        } catch {
          /* the pointer is gone */
        }
      }
      return;
    }
    const mode = c.space.current || c.tool.current === 'pan' ? 'pan' : c.tool.current === 'zoom' ? 'box' : null;
    if (!mode) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    // A finger is held until it leaves the slop (a mouse or pen starts at once).
    const held = touch;
    drag.current = mode === 'pan'
      ? { kind: 'pan', id: e.pointerId, x0: p.x, y0: p.y, f: cur.f, area: cur.area, held }
      : { kind: 'box', id: e.pointerId, x0: p.x, y0: p.y, x1: p.x, y1: p.y, f: cur.f, area: cur.area, held };
    if (mode === 'pan') e.currentTarget.dataset.hand = 'grabbing';
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) return;
    const p = at(e);
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { ...p, touch: e.pointerType === 'touch' });
    const tab = c.tab();
    if (!tab) return;
    if (d.kind === 'cursor') {
      if (d.id === e.pointerId) c.grip?.current?.move(p.x);
      return;
    }
    const act = c.actions.current;
    if (d.kind === 'pinch') {
      const a = pointers.current.get(d.ids[0]);
      const b = pointers.current.get(d.ids[1]);
      if (!a || !b) return;
      const now: Touch2 = [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
      d.lock = touchLockNow(d.lock, d.start, now);
      const [x, y] = touchView(d.f, d.area, d.start, now, d.lock);
      // Nothing moved yet (a pinch inside the slop on both axes): no live view, so no zoom-history entry.
      if (x === d.f.x.lim && y === d.f.y.lim && !d.shown) return;
      d.shown = true;
      act.show(tab, d.f, x, y);
    } else if (d.id === e.pointerId) {
      if (d.held) {
        if (Math.hypot(p.x - d.x0, p.y - d.y0) <= TOUCH_SLOP_PX) return;
        d.held = false;
      }
      if (d.kind === 'pan') {
        const [x, y] = dragView(d.f, d.area, p.x - d.x0, p.y - d.y0);
        act.show(tab, d.f, x, y);
      } else {
        d.x1 = p.x;
        d.y1 = p.y;
        placeBox(d);
      }
    }
  };

  const finish = (e: ReactPointerEvent<HTMLCanvasElement>, cancelled: boolean) => {
    pointers.current.delete(e.pointerId);
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'cursor') {
      if (d.id !== e.pointerId) return;
      drag.current = null;
      c.grip?.current?.end(cancelled);
      return;
    }
    const act = c.actions.current;
    if (d.kind === 'pinch') {
      if (!d.ids.includes(e.pointerId)) return;
      drag.current = null;
      act.endGesture();
      return;
    }
    if (d.id !== e.pointerId) return;
    drag.current = null;
    e.currentTarget.dataset.hand = handFor(c);
    if (d.kind === 'pan') {
      act.endGesture();
      return;
    }
    placeBox(null);
    if (cancelled || d.held) return;
    const r = boxView(d.f, d.area, d.x0, d.y0, d.x1, d.y1);
    const tab = c.tab();
    if (!r || !tab) return;
    act.show(tab, d.f, r[0], r[1]);
    act.endGesture();
  };

  return {
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (e) => finish(e, false),
      onPointerCancel: (e) => finish(e, true),
    },
    dragging: () => drag.current !== null,
    kind: () => drag.current?.kind ?? null,
    abort: () => {
      const d = drag.current;
      if (!d || (d.kind !== 'pan' && d.kind !== 'box') || !d.held) return;
      drag.current = null;
      placeBox(null);
      if (canvas.current) canvas.current.dataset.hand = handFor(c);
    },
  };
}
