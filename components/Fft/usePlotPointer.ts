// U2b-2 (P49): the plot's pointer gestures, split from ./usePlotView: a drag with the Pan tool or Space held pans, a
// drag with the Zoom box tool draws the box and zooms to it on release, and two fingers pan and pinch (U5b-1: each
// locked to an axis within 20°, view.ts `touchView`). One finger's pan or box starts once it has left the touch slop,
// so a long press (./usePlotTouch) can still take the press back without a step (`abort`). Each move shows its view through the view hook's `show` (outside React); the release
// ends the gesture (`endGesture`, one zoom-history entry). A one-finger touch with the Pointer tool is the hover's tap
// readout (./usePlotHover), not a gesture here. U3b: a press on a cursor's line (./usePlotCursors' grip) drags that
// cursor instead, with any tool and Space held: the line takes precedence over a pan or a box only there.
// U8b (D41 = the INL's D51, the plotter's drag zoom): a right drag box-zooms with every tool, from the plot area both
// axes, from the X axis strip X only, from the Y axis strip (right on Integrated noise) Y only (lib/fft/plot/drag.ts,
// in the scene chunk); a side under 5 px keeps its axis, Alt held on release zooms out (the view into the box). With
// Pointer a plain left drag on the plot area box-zooms too (mouse and pen; a finger stays U5b-1's readout): it stays the
// press of ./usePlotMarkers (a click pins or selects) until it moves 5 px. A middle drag pans, and a left drag on an axis
// strip with Pointer (or a strip press with Pan, Space or the middle button) pans that axis only. The browser's menu is
// kept off over the plot area and the strips, and once after a right drag. Order of a press: a cursor's line, a callout
// (U8c-2, Pointer only: mouse and pen button 0, one finger; dragged by PlotStage's label grip, lib/fft/plot/labelMarks.ts `labelGrip`, one undo entry on the
// release, none on a cancel), a note (U8d-2a, D43: with Pointer, Text and Arrow; the grip of the lazy notes part,
// components/Fft/notes/NotesLayer.tsx, which with Text or Arrow also takes a press on the plot area to place one), an
// axis strip, the box. Both grips share the drag kind `label` (`PressGrip`); with Text or Arrow and no grip yet (the part
// still loading) a press does nothing.
import { useRef, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { TOUCH_SLOP_PX } from '../../lib/plotter/touch';
import { dragView, touchLockAt, touchLockNow, touchView, type Area, type Lim, type Touch2, type TouchLock, type ViewFrame } from '../../lib/fft/plot/view';
import type { DragFrom } from '../../lib/fft/plot/drag';
import type { Scene } from './useScene';
import type { PlotTabId } from '../../lib/fft/types';
import type { CursorGrip } from './usePlotCursors';

export type PlotTool = 'pointer' | 'zoom' | 'pan' | 'text' | 'arrow';

/** U8d-2a: what a press may take (the callouts' grip, lib/fft/plot/labelMarks.ts `labelGrip`, and the notes' grip). */
export interface PressGrip<H = any> { // eslint-disable-line @typescript-eslint/no-explicit-any
  /** What a press at (`x`, `y`) takes, or null. */
  hit(x: number, y: number): H | null;
  start(hit: H, p: { x: number; y: number }): void;
  move(x: number, y: number): void;
  /** The release, or a cancel (`cancelled`). */
  end(cancelled: boolean): void;
  /** A double click at (`x`, `y`): true when the grip took it (else the view fits). */
  reset(x: number, y: number): boolean;
  /** U8d-2b: a finger held still on what the press took (./plotTouch's long press): true when the grip took it (a note's
   *  editor opens; its drag is dropped without an entry). */
  hold?(x: number, y: number): boolean;
}

/** Drag zoom's geometry, from the scene chunk (lib/fft/plot/drag.ts through scene.ts). */
export type DragGeo = Pick<Scene, 'axisStripAt' | 'dragZoomFrom' | 'dragZoomView' | 'boxOutView' | 'DRAG_PX'>;

type At = { f: ViewFrame; area: Area; geo: DragGeo };
type Drag =
  | ({ kind: 'pan'; id: number; x0: number; y0: number; held: boolean; ax: boolean; ay: boolean } & At)
  | ({ kind: 'box'; id: number; x0: number; y0: number; x1: number; y1: number; held: boolean; from: DragFrom; pending: boolean; hint: boolean } & At)
  | { kind: 'pinch'; start: Touch2; ids: [number, number]; f: ViewFrame; area: Area; lock: TouchLock; shown: boolean }
  | { kind: 'cursor'; id: number }
  | { kind: 'label'; id: number; x0: number; y0: number; held: boolean; g: PressGrip };

/** What the gestures read from the view hook (its latest values; the hook renews `actions` every render). */
export interface PointerContext {
  tool: RefObject<PlotTool>;
  space: RefObject<boolean>;
  boxRef: RefObject<HTMLDivElement | null>;
  /** The frame and area the next step starts from, its tab, the drag geometry and whether the Y axis is on the right. */
  current: () => { f: ViewFrame; area: Area; tab: PlotTabId; geo: DragGeo; right: boolean } | null;
  tab: () => PlotTabId | null;
  actions: RefObject<{ show: (tab: PlotTabId, f: ViewFrame, x: Lim, y: Lim) => void; endGesture: () => void; dragHint: () => void }>;
  /** U3b: the cursors' lines (a press on one drags it). */
  grip?: RefObject<CursorGrip | null>;
  /** U8c-2: the callouts (a press on one with Pointer moves it); U8d-2a: the notes (after the callouts). */
  grips: RefObject<PressGrip | null>[];
}

export interface PlotPointer {
  handlers: {
    onPointerDown: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
    onPointerMove: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
    onPointerUp: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
    onPointerCancel: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
  };
  /** U8b: the canvas's context menu, kept off over the plot area and the strips (the browser's elsewhere). */
  onContextMenu: (e: ReactMouseEvent<HTMLCanvasElement>) => void;
  /** True while a drag, box or pinch runs (a Pointer press under 5 px is not one yet). */
  dragging: () => boolean;
  /** U5b-1: what the press does now ('pan', 'box', 'pinch', 'cursor', 'label'), or null. */
  kind: () => Drag['kind'] | null;
  /** U5b-1: drops a one-finger pan or box that has not moved yet (a long press took the finger): no view, no step. */
  abort: () => void;
  /** U8d-2b: a long press on what a held one-finger `label` press took (a note: its editor); true when taken. */
  hold: (x: number, y: number) => boolean;
}

/** The canvas's hand (`data-hand`, read by Fft.module.css's `.plotCanvas`): grab with the Pan tool or Space held. */
const handFor = (c: PointerContext) => (c.space.current || c.tool.current === 'pan' ? 'grab' : '');

/** How long after a right drag's release its context menu is still kept off (Windows opens it on the release). */
const MENU_MS = 600;

export function usePlotPointer(c: PointerContext): PlotPointer {
  const drag = useRef<Drag | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number; touch: boolean }>());
  // U8b: ends the right drag's hold on the context menu, after `ms` (null: none held).
  const menuHold = useRef<((ms: number) => void) | null>(null);

  const at = (e: { clientX: number; clientY: number; currentTarget: Element }) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const placeBox = (d: Extract<Drag, { kind: 'box' }> | null) => {
    const el = c.boxRef.current;
    if (!el) return;
    // The box as it will zoom: an axis it leaves (a strip's start, a side under 5 px) spans the plot.
    const z = d && !d.pending ? d.geo.dragZoomFrom(d.area, d.from, { x: d.x0, y: d.y0 }, { x: d.x1, y: d.y1 }) : null;
    if (!z) {
      el.hidden = true;
      return;
    }
    const r = z.rect;
    el.hidden = false;
    el.style.left = `${r.x0}px`;
    el.style.width = `${r.x1 - r.x0}px`;
    el.style.top = `${r.y0}px`;
    el.style.height = `${r.y1 - r.y0}px`;
  };

  const touchPair = (): Touch2 | null => {
    const t = [...pointers.current.values()].filter((p) => p.touch);
    return t.length >= 2 ? [{ x: t[0].x, y: t[0].y }, { x: t[1].x, y: t[1].y }] : null;
  };

  const take = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const touch = e.pointerType === 'touch';
    const button = touch ? 0 : e.button;
    const prev = drag.current;
    // A Pointer press released off the canvas before it moved 5 px left its press behind: dropped here.
    if (prev?.kind === 'box' && prev.pending) drag.current = null;
    else if (button > 2 || prev?.kind === 'cursor' || (!touch && prev)) return;
    // U8c-2: a second finger takes over from a callout's drag (it goes back), for the pinch.
    if (prev?.kind === 'label') {
      drag.current = null;
      prev.g.end(true);
    }
    const cur = c.current();
    if (!cur) return;
    const p = at(e);
    canvas.current = e.currentTarget;
    const { f, area, geo } = cur;
    const where = geo.axisStripAt(area, p.x, p.y, cur.right);
    if (button === 2) {
      // A right drag zooms with every tool, from the plot area or an axis strip; its menu stays off (onContextMenu).
      if (!where) return;
      take(e);
      holdMenu();
      drag.current = { kind: 'box', id: e.pointerId, x0: p.x, y0: p.y, x1: p.x, y1: p.y, f, area, geo, held: false, from: where, pending: false, hint: true };
      return;
    }
    const strip = where === 'x' || where === 'y';
    const pan = (ax: boolean, ay: boolean, held: boolean) => {
      take(e);
      drag.current = { kind: 'pan', id: e.pointerId, x0: p.x, y0: p.y, f, area, geo, held, ax, ay };
      e.currentTarget.dataset.hand = 'grabbing';
    };
    if (button === 1) {
      // The middle button pans (prevented: no autoscroll), an axis strip that axis only.
      if (where) pan(where !== 'y', where !== 'x', false);
      return;
    }
    pointers.current.set(e.pointerId, { ...p, touch });
    const pair = touch ? touchPair() : null;
    const grip = pair ? null : c.grip?.current;
    const which = grip?.hit(p.x, p.y);
    if (grip && which) {
      take(e);
      e.currentTarget.focus({ preventScroll: true });
      drag.current = { kind: 'cursor', id: e.pointerId };
      placeBox(null);
      grip.start(which);
      return;
    }
    if (pair) {
      // Two fingers: pinch and pan from here (a one-finger gesture before ends without a step: U8d-2b, a callout's or a
      // note's drag, or a note the first finger placed, is cancelled, so the pinch leaves no entry of its own).
      const was = drag.current;
      if (was?.kind === 'label') {
        drag.current = null;
        was.g.end(true);
      }
      const ids = [...pointers.current.entries()].filter(([, v]) => v.touch).slice(0, 2).map(([k]) => k) as [number, number];
      drag.current = { kind: 'pinch', start: pair, ids, f, area, lock: touchLockAt(pair), shown: false };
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
    const tool = c.tool.current;
    // A finger is held until it leaves the slop (a mouse or pen starts at once).
    if (c.space.current || tool === 'pan') return pan(where !== 'y', where !== 'x', touch);
    if (tool === 'zoom') {
      take(e);
      drag.current = { kind: 'box', id: e.pointerId, x0: p.x, y0: p.y, x1: p.x, y1: p.y, f, area, geo, held: touch, from: strip ? where : 'plot', pending: false, hint: false };
      return;
    }
    // U8c-2: with Pointer, a press on a callout (mouse, pen or one finger) moves it (labelMarks.ts `labelGrip`); U8d-2a:
    // then a note (with Pointer, Text and Arrow), or with Text and Arrow the plot area places one.
    for (const r of c.grips) {
      const g = r.current;
      const hit = g?.hit(p.x, p.y);
      if (g && hit) {
        take(e);
        // A finger holds it until it leaves the slop, so a tap on a callout is still the readout's.
        drag.current = { kind: 'label', id: e.pointerId, x0: p.x, y0: p.y, held: touch, g };
        g.start(hit, p);
        return;
      }
    }
    // Text or Arrow before the notes part is here: no box, and no click for ./usePlotMarkers.
    if (tool !== 'pointer') return void (e.currentTarget.dataset.labelPress = '1');
    // Pointer: one finger is the readout's (U5b-1); a mouse or pen pans an axis strip, or box-zooms the plot area once
    // it has moved 5 px (until then the press is ./usePlotMarkers' click: neither prevented nor captured).
    if (touch || !where) return;
    if (strip) return pan(where === 'x', where === 'y', false);
    drag.current = { kind: 'box', id: e.pointerId, x0: p.x, y0: p.y, x1: p.x, y1: p.y, f, area, geo, held: false, from: 'plot', pending: true, hint: true };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) return;
    const p = at(e);
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { ...p, touch: e.pointerType === 'touch' });
    const tab = c.tab();
    if (!tab) return;
    if (d.kind === 'cursor' || d.kind === 'label') {
      if (d.id !== e.pointerId) return;
      if (d.kind === 'cursor') return c.grip?.current?.move(p.x);
      if (d.held && Math.hypot(p.x - d.x0, p.y - d.y0) <= TOUCH_SLOP_PX) return;
      d.held = false;
      d.g.move(p.x, p.y);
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
      const moved = Math.hypot(p.x - d.x0, p.y - d.y0);
      if (d.held) {
        if (moved <= TOUCH_SLOP_PX) return;
        d.held = false;
      }
      if (d.kind === 'pan') {
        const [x, y] = dragView(d.f, d.area, d.ax ? p.x - d.x0 : 0, d.ay ? p.y - d.y0 : 0);
        act.show(tab, d.f, d.ax ? x : d.f.x.lim, d.ay ? y : d.f.y.lim);
        return;
      }
      if (d.pending) {
        // A Pointer press becomes a drag at 5 px; it is the view's from here (its click no longer pins or selects).
        if (!(e.buttons & 1)) drag.current = null;
        if (moved < d.geo.DRAG_PX || !(e.buttons & 1)) return;
        d.pending = false;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      d.x1 = p.x;
      d.y1 = p.y;
      placeBox(d);
    }
  };

  const finish = (e: ReactPointerEvent<HTMLCanvasElement>, cancelled: boolean) => {
    pointers.current.delete(e.pointerId);
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'cursor' || d.kind === 'label') {
      if (d.id !== e.pointerId) return;
      drag.current = null;
      (d.kind === 'cursor' ? c.grip?.current : d.g)?.end(cancelled);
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
    menuHold.current?.(MENU_MS);
    if (d.kind === 'pan') {
      act.endGesture();
      return;
    }
    placeBox(null);
    if (cancelled || d.held || d.pending) return;
    const z = d.geo.dragZoomFrom(d.area, d.from, { x: d.x0, y: d.y0 }, { x: d.x1, y: d.y1 });
    const tab = c.tab();
    if (!z || !tab) return;
    // Alt held on release zooms out: the view now shown is fitted into the box.
    const r = e.altKey ? d.geo.boxOutView(d.f, d.area, z.rect) : d.geo.dragZoomView(d.f, d.area, z);
    act.show(tab, d.f, r[0], r[1]);
    act.endGesture();
    if (d.hint) act.dragHint();
  };

  /** Keeps the next context menu off anywhere (Windows opens it on a right drag's release, maybe off the canvas). */
  const holdMenu = () => {
    menuHold.current?.(0);
    let timer = 0;
    const done = () => {
      window.removeEventListener('contextmenu', off, true);
      window.clearTimeout(timer);
      menuHold.current = null;
    };
    const off = (ev: Event) => {
      ev.preventDefault();
      done();
    };
    window.addEventListener('contextmenu', off, true);
    menuHold.current = (ms) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(done, ms);
    };
  };

  const onContextMenu = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    const cur = c.current();
    const p = at(e);
    if (cur && cur.geo.axisStripAt(cur.area, p.x, p.y, cur.right)) e.preventDefault();
  };

  return {
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (e) => finish(e, false),
      onPointerCancel: (e) => finish(e, true),
    },
    onContextMenu,
    dragging: () => {
      const d = drag.current;
      return d !== null && !(d.kind === 'box' && d.pending) && !(d.kind === 'label' && d.held);
    },
    kind: () => drag.current?.kind ?? null,
    hold: (x, y) => {
      const d = drag.current;
      if (!d || d.kind !== 'label' || !d.held || !d.g.hold?.(x, y)) return false;
      drag.current = null;
      return true;
    },
    abort: () => {
      const d = drag.current;
      if (!d || (d.kind !== 'pan' && d.kind !== 'box') || !d.held) return;
      drag.current = null;
      placeBox(null);
      if (canvas.current) canvas.current.dataset.hand = handFor(c);
    },
  };
}
