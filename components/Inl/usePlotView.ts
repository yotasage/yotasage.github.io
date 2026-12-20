/**
 * V4b-1 (D36), P4 (D51): zoom and pan on a chart canvas, over V4a's pure view functions (lib/inl/plot/view.ts) and the
 * page's view store (plotViews.ts). The hook listens on the chart's box (the element holding its canvas), in the
 * capture phase, so a gesture it takes never reaches the chart's own handlers (a click that picks a code, the Sweep's
 * range drag):
 *
 * - **Wheel** (docs/plotter/ux.md §2, lib/plotter/wheel.ts): a plain wheel changes nothing and shows the hint;
 *   Ctrl+wheel zooms X, Ctrl+Shift+wheel zooms Y, Shift+wheel pans X, Alt+wheel pans Y, all about the pointer (over an
 *   axis, that axis); not passive, `preventDefault` only with a modifier. One wheel turn is one history entry.
 * - **Drag zoom** (D51, the plotter's right-drag; `dragZoomAxes`): a right-button drag in every tool, the Zoom box
 *   tool's drag, and in Select a plain left drag on empty plot area (mouse and pen; not on the Sweep, `plainDrag`
 *   false, whose plain drag chooses its range) zoom to the box: from the plot both axes, from the x-axis strip x only,
 *   from the y-axis strip y only, across stacked panels x only; Alt zooms out. A Select press stays the chart's until
 *   it moves `DRAG_PX`, so a click still picks its code. One history entry per box; the first of a visit shows the hint.
 *   The browser's menu is suppressed over the plot areas and their axis strips only.
 * - **Context menu** (K13c, BL454): a right click there without a drag (under `DRAG_PX`) opens the chart's menu
 *   (menuStore.ts, drawn by the part `chartMenu`) at the pointer, on release; a right drag still zooms and opens none. A long
 *   press (touch, the browser's menu event) opens it in Select, Shift+F10 or the Menu key on the focused chart at the
 *   centre of the panel last under the pointer. Outside the plot areas and their strips the browser's menu stays.
 * - **Pan**: the Pan tool, Space held or the middle button (one entry per drag); in Select a left drag on an axis
 *   strip pans that axis.
 * - **Double-click** (a double tap) fits; **touch**: two fingers pan and pinch, one finger is the tool (in Select the
 *   page scrolls; the Zoom box tool still zooms).
 *
 * The chart passes `view` (from `usePlotView`) to its builder and calls `drawn(panels, items)` after each frame; the
 * hook works on those panels with the domains asked for since (so wheel events between two frames add up). The box
 * that has a size registers as the chart shown (the keys and the strip act on it).
 */
import { useEffect, useRef, type RefObject } from 'react';
import type { DisplayItem } from '../../lib/plotter/scene/list';
import { panFraction, wheelDelta, wheelRule, zoomFactor, type WheelOver } from '../../lib/plotter/wheel';
import type { ChartPanel, ChartView } from '../../lib/inl/plot/frame';
import { boxZoom, fitAll, MERGE_GAP_MS, ownerOf, panBy, usable, viewOf, zoomAt, type Axis } from '../../lib/inl/plot/view';
import { DRAG_PX, dragFrom, dragZoomAxes } from '../../lib/inl/plot/drag';
import { isMenuKey, keyMenuPoint } from '../../lib/inl/plot/menuKeys';
import { chartMenuOpen, openChartMenu } from './menuStore';
import { changeView, dragHint, dropActive, getTool, noteTool, getViews, setActive, showHint, spaceHeld, subscribeViews, useChartView, type ActiveChart } from './plotViews';

const XY: readonly Axis[] = ['x', 'y'];
/** Two taps within this time and distance are a double tap. */
const TAP_MS = 320;
const TAP_PX = 24;
const BOX_CSS = 'position:absolute;pointer-events:none;border:1px solid var(--pl-accent,#0072B2);background:color-mix(in srgb,var(--pl-accent,#0072B2) 12%,transparent);z-index:2;display:none';

export interface PlotInputOptions {
  /** The chart key (`chartKey(kind, source)`). */
  key: string;
  /** The box holding the canvas (its top left is the canvas's). */
  wrap: RefObject<HTMLElement | null>;
  /** The axes a pan drag and `+`/`-` change (default both; the Sweep: time only, and its right-drag zooms time). */
  axes?: readonly Axis[];
  /** V4b-2: a press or double-click at this point is not the view's (the chart's legend). */
  skip?: (px: number, py: number) => boolean;
  /** P4: false leaves a plain left drag in Select to the chart (the Sweep's range), on the plot and on its axes. */
  plainDrag?: boolean;
}

/** Drawn panels with the domains the view asks for put in (the frame not drawn yet). */
export function panelsWithView(panels: readonly ChartPanel[], v: ChartView): readonly ChartPanel[] {
  if (!Object.keys(v.panels).length) return panels;
  return panels.map((p) => {
    const x = v.panels[ownerOf(panels, p.id, 'x')]?.x;
    const y = v.panels[p.id]?.y;
    const xs = !!x && usable(x, p.xLog);
    const ys = !!y && usable(y, p.yLog);
    if (!xs && !ys) return p;
    return { ...p, ...(xs ? { x0: x![0], x1: x![1] } : {}), ...(ys ? { y0: y![0], y1: y![1] } : {}) };
  });
}

/** The panel at (px, py) and what part of it the pointer is over. */
function hit(ps: readonly ChartPanel[], px: number, py: number): { p: ChartPanel; over: WheelOver } | null {
  const w = dragFrom(ps, px, py);
  if (w) return { p: w.panel, over: w.from === 'y' ? (px < w.panel.x ? 'yLeft' : 'yRight') : w.from };
  let best: ChartPanel | null = null;
  let bd = Infinity;
  for (const p of ps) {
    const dx = Math.max(p.x - px, 0, px - p.x - p.w);
    const dy = Math.max(p.y - py, 0, py - p.y - p.h);
    if (dx + dy < bd) {
      bd = dx + dy;
      best = p;
    }
  }
  return best ? { p: best, over: 'plot' } : null;
}

/** The panel a keyboard menu points at (its centre is inside it). */
const keyMenuPanel = (ps: readonly ChartPanel[], px: number, py: number): ChartPanel | null =>
  ps.find((p) => px >= p.x && px <= p.x + p.w && py >= p.y && py <= p.y + p.h) ?? null;

const onControl = (t: EventTarget | null) => t instanceof Element && !!t.closest('button,input,select,textarea,a,[role=button]');

interface Drag {
  kind: 'pan' | 'box';
  id: number;
  panel: string;
  x0: number;
  y0: number;
  lx: number;
  ly: number;
  tag: string;
  out: boolean;
  box: HTMLDivElement | null;
  /** The axes a pan moves (on an axis strip: that axis). */
  axes: readonly Axis[];
  /** A box of the time axis only (the Sweep's right-drag). */
  xOnly: boolean;
  /** A plain left drag in Select not yet past `DRAG_PX`: the chart still has the press (a click picks). */
  pending: boolean;
  /** A drag zoom by a gesture of P4 (right-drag, the plain left drag): shows the first drag zoom's hint. */
  hint: boolean;
}

/**
 * The input of a chart canvas (see the file's comment). Returns `drawn(panels, items)` for the chart to call after
 * each frame. For a chart that draws from refs (the Sweep), use this with `subscribeViews`; else `usePlotView`.
 */
export function usePlotInput(opts: PlotInputOptions): (panels: readonly ChartPanel[], items: readonly DisplayItem[]) => void {
  const o = useRef(opts);
  o.current = opts;
  const drawnRef = useRef<{ panels: readonly ChartPanel[]; items: readonly DisplayItem[] }>({ panels: [], items: [] });
  const lastPanel = useRef('');
  const attached = useRef<{ el: HTMLElement; off: () => void } | null>(null);
  const activeRef = useRef<ActiveChart | null>(null);
  if (!activeRef.current) {
    activeRef.current = {
      key: opts.key,
      drawn: () => drawnRef.current,
      panel: () => lastPanel.current,
      axes: opts.axes ?? XY,
    };
  }
  const a = activeRef.current;
  a.key = opts.key;
  a.axes = opts.axes ?? XY;

  useEffect(() => {
    const el = o.current.wrap.current;
    if (el === (attached.current?.el ?? null)) return;
    attached.current?.off();
    attached.current = el ? { el, off: attach(el) } : null;
  });
  useEffect(() => () => {
    attached.current?.off();
    attached.current = null;
  }, []);
  // A new key on the same box (another tab of the same chart component): the strip reads the new key's history.
  useEffect(() => {
    const el = attached.current?.el;
    if (el && el.clientWidth > 0 && el.clientHeight > 0) setActive(a);
  }, [opts.key, a]);

  function attach(el: HTMLElement): () => void {
    const act = activeRef.current!;
    let lastPlain = -Infinity;
    let drag: Drag | null = null;
    let taken = false;
    let menuHold = false;
    /** K13c: a right press on a plot area or strip, until let go: a click opens the menu, a drag zooms. */
    let right: { id: number; x0: number; y0: number; moved: boolean } | null = null;
    const touches = new Map<number, { x: number; y: number }>();
    let pinch: { d: number; cx: number; cy: number; panel: string; tag: string } | null = null;
    let tap = { t: -Infinity, x: 0, y: 0 };

    const pos = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const key = () => o.current.key;
    const view = () => viewOf(getViews(), key());
    const panels = () => panelsWithView(drawnRef.current.panels, view());
    const axes = () => o.current.axes ?? XY;
    const only = (d: { x: number; y: number }, ax: readonly Axis[] = axes()) => ({ x: ax.includes('x') ? d.x : undefined, y: ax.includes('y') ? d.y : undefined });

    let shown = '';
    const look = () => {
      const tool = getTool();
      const tl = spaceHeld() || tool === 'pan' ? 'grab' : tool === 'zoom' ? 'zoom-in' : noteTool(tool) ? 'crosshair' : '';
      const cur = drag?.kind === 'pan' && !drag.pending ? 'grabbing' : tl;
      const sig = `${cur}|${tool}`;
      if (sig === shown) return;
      shown = sig;
      const ta = tool === 'select' ? '' : 'none';
      for (const n of [el, el.querySelector('canvas')]) {
        if (!n) continue;
        n.style.cursor = cur;
        n.style.touchAction = ta;
      }
      el.dataset.tool = tool;
    };

    const onWheel = (e: WheelEvent) => {
      const ps = panels();
      if (!ps.length) return;
      const p = pos(e);
      const h = hit(ps, p.x, p.y);
      if (!h) return;
      const r = wheelRule(e, h.over);
      if (r.kind === 'hint') {
        if (e.timeStamp - lastPlain > MERGE_GAP_MS) showHint();
        lastPlain = e.timeStamp;
        return;
      }
      e.preventDefault();
      lastPanel.current = h.p.id;
      const d = wheelDelta(e);
      const axis: Axis = r.axis === 'x' ? 'x' : 'y';
      // K9 (BL429): a panel without a y view (the Runs map) records nothing for a y wheel.
      if (axis === 'y' && h.p.yFixed) return;
      const next = r.kind === 'zoom'
        ? zoomAt(view(), ps, h.p.id, { [axis]: zoomFactor(d) }, p.x, p.y)
        : panBy(view(), ps, h.p.id, { [axis]: -panFraction(d) * (axis === 'x' ? h.p.w : h.p.h) });
      changeView(key(), next, { tag: `wheel:${axis}`, at: e.timeStamp });
    };

    const endDrag = () => {
      drag?.box?.remove();
      drag = null;
      look();
    };

    /** The press becomes the view's: the chart no longer sees it, and its click is swallowed. */
    const take = (e: PointerEvent, d: Drag) => {
      e.stopPropagation();
      e.preventDefault();
      taken = true;
      d.pending = false;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* a pointer already gone */
      }
      if (d.kind === 'box') {
        const b = document.createElement('div');
        b.dataset.testid = 'inl-zoom-box';
        b.style.cssText = BOX_CSS;
        el.appendChild(b);
        d.box = b;
      }
      look();
    };

    const onDown = (e: PointerEvent) => {
      if (onControl(e.target)) return;
      taken = false;
      menuHold = false;
      const p = pos(e);
      right = null;
      if (e.button === 2 && e.pointerType !== 'touch' && dragFrom(drawnRef.current.panels, p.x, p.y)) {
        right = { id: e.pointerId, x0: p.x, y0: p.y, moved: false };
        menuHold = true;
      }
      if (o.current.skip?.(p.x, p.y)) return;
      const mouse = e.pointerType !== 'touch';
      if (!mouse) {
        touches.set(e.pointerId, p);
        if (touches.size === 2) {
          // Two fingers: pan and pinch (whatever the first finger began is left as it is).
          const [a1, b1] = [...touches.values()];
          const cx = (a1.x + b1.x) / 2;
          const cy = (a1.y + b1.y) / 2;
          const h = hit(panels(), cx, cy);
          endDrag();
          if (h) pinch = { d: Math.hypot(a1.x - b1.x, a1.y - b1.y), cx, cy, panel: h.p.id, tag: `pinch:${e.timeStamp}` };
          taken = true;
          e.stopPropagation();
          e.preventDefault();
          return;
        }
        if (e.timeStamp - tap.t < TAP_MS && Math.hypot(p.x - tap.x, p.y - tap.y) < TAP_PX) {
          tap = { t: -Infinity, x: 0, y: 0 };
          changeView(key(), fitAll());
          taken = true;
          e.stopPropagation();
          e.preventDefault();
          return;
        }
        tap = { t: e.timeStamp, x: p.x, y: p.y };
      }
      const tool = getTool();
      const ps = panels();
      const w = dragFrom(ps, p.x, p.y);
      const strip = w && w.from !== 'plot' ? [w.from] : null;
      const plain = o.current.plainDrag !== false;
      let kind: 'pan' | 'box' | null = null;
      let pAxes = axes();
      let pending = false;
      let hint = false;
      if (e.button === 2) {
        if (!w || !mouse) return;
        kind = 'box';
        hint = true;
        menuHold = true;
      } else if (e.button === 1 || (e.button === 0 && (spaceHeld() || tool === 'pan'))) {
        kind = 'pan';
        if (strip) pAxes = pAxes.filter((x) => x === strip[0]);
      } else if (e.button === 0 && tool === 'zoom') {
        kind = 'box';
      } else if (e.button === 0 && tool === 'select' && mouse && plain && w) {
        if (strip) {
          kind = 'pan';
          pAxes = pAxes.filter((x) => x === strip[0]);
        } else {
          kind = 'box';
          pending = true;
          hint = true;
        }
      }
      if (!kind || !pAxes.length) return;
      const panel = w?.panel ?? hit(ps, p.x, p.y)?.p;
      if (!panel) return;
      lastPanel.current = panel.id;
      const d: Drag = {
        kind, id: e.pointerId, panel: panel.id, x0: p.x, y0: p.y, lx: p.x, ly: p.y, tag: `pan:${e.timeStamp}`, out: e.altKey, box: null,
        axes: pAxes, xOnly: e.button === 2 && !axes().includes('y'), pending, hint,
      };
      drag = d;
      if (!pending) take(e, d);
    };

    const onMove = (e: PointerEvent) => {
      const p = pos(e);
      if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
        touches.set(e.pointerId, p);
        if (pinch && touches.size >= 2) {
          e.stopPropagation();
          const [a1, b1] = [...touches.values()];
          const cx = (a1.x + b1.x) / 2;
          const cy = (a1.y + b1.y) / 2;
          const d = Math.hypot(a1.x - b1.x, a1.y - b1.y);
          let v = panBy(view(), panels(), pinch.panel, only({ x: cx - pinch.cx, y: cy - pinch.cy }));
          if (pinch.d > 8 && d > 8) {
            const k = pinch.d / d;
            const ps = panelsWithView(drawnRef.current.panels, v);
            v = zoomAt(v, ps, pinch.panel, only({ x: k, y: k }), cx, cy);
          }
          changeView(key(), v, { tag: pinch.tag, at: e.timeStamp });
          pinch = { ...pinch, d, cx, cy };
          return;
        }
      }
      if (right && e.pointerId === right.id && !right.moved && Math.hypot(p.x - right.x0, p.y - right.y0) >= DRAG_PX) right.moved = true;
      if (!drag || e.pointerId !== drag.id) {
        if (!drag) {
          const h = hit(drawnRef.current.panels, p.x, p.y);
          if (h && h.over === 'plot') lastPanel.current = h.p.id;
        }
        return;
      }
      if (drag.pending) {
        // A press let go outside the box (no pointerup here): forget it.
        if (!(e.buttons & 1)) {
          drag = null;
          return;
        }
        if (Math.hypot(p.x - drag.x0, p.y - drag.y0) < DRAG_PX) return;
        take(e, drag);
        document.getSelection()?.removeAllRanges();
      }
      e.stopPropagation();
      if (drag.kind === 'pan') {
        const next = panBy(view(), panels(), drag.panel, only({ x: p.x - drag.lx, y: p.y - drag.ly }, drag.axes));
        drag.lx = p.x;
        drag.ly = p.y;
        changeView(key(), next, { tag: drag.tag, at: e.timeStamp });
        return;
      }
      drag.lx = p.x;
      drag.ly = p.y;
      const b = drag.box;
      if (!b) return;
      const z = dragZoomAxes(drawnRef.current.panels, { x: drag.x0, y: drag.y0 }, p, { xOnly: drag.xOnly });
      b.style.display = z ? 'block' : 'none';
      if (!z) return;
      b.style.left = `${z.box.x0}px`;
      b.style.top = `${z.box.y0}px`;
      b.style.width = `${z.box.x1 - z.box.x0}px`;
      b.style.height = `${z.box.y1 - z.box.y0}px`;
    };

    const onUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        touches.delete(e.pointerId);
        if (pinch) {
          e.stopPropagation();
          if (touches.size < 2) pinch = null;
          return;
        }
      }
      const r = right;
      if (r && e.pointerId === r.id) {
        right = null;
        const q = pos(e);
        if (e.type === 'pointerup' && !r.moved && Math.hypot(q.x - r.x0, q.y - r.y0) < DRAG_PX) {
          // A right click: the chart's menu, no zoom.
          e.stopPropagation();
          if (drag?.id === e.pointerId) endDrag();
          menuAt(e.clientX, e.clientY, q.x, q.y, false);
          return;
        }
      }
      if (!drag || e.pointerId !== drag.id) return;
      if (drag.pending) {
        // Under the drag threshold: a click, the chart's.
        drag = null;
        return;
      }
      e.stopPropagation();
      const d = drag;
      if (d.kind === 'box' && e.type === 'pointerup') {
        const ps = panels();
        const z = dragZoomAxes(ps, { x: d.x0, y: d.y0 }, pos(e), { xOnly: d.xOnly });
        if (z) {
          changeView(key(), boxZoom(view(), ps, z.panel, z.box, { out: d.out || e.altKey, axes: z.axes }));
          if (d.hint) dragHint();
        }
      }
      endDrag();
    };

    const onClick = (e: MouseEvent) => {
      if (!taken) return;
      taken = false;
      e.stopPropagation();
      e.preventDefault();
    };
    const onDbl = (e: MouseEvent) => {
      if (onControl(e.target)) return;
      const q = pos(e);
      if (o.current.skip?.(q.x, q.y)) return;
      changeView(key(), fitAll());
    };
    const noAutoscroll = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault();
    };
    // The browser's menu: not over the plot areas and their axis strips (a right-drag zooms there), nor after a
    // right-drag let go elsewhere (Windows opens it on release); everywhere else it stays.
    // K13c: a menu event with no right press before it (a long press, Ctrl+click on a Mac, the keyboard's menu key
    // where its keydown was not seen) opens the chart's menu, unless a drag or a pinch is under way.
    const onMenu = (e: MouseEvent) => {
      const q = pos(e);
      const over = dragFrom(drawnRef.current.panels, q.x, q.y);
      const held = menuHold;
      menuHold = false;
      if (held || over) e.preventDefault();
      const m = chartMenuOpen();
      if (held || !over || (m && m.key === key() && performance.now() - m.at < 1000)) return;
      if (pinch || touches.size > 1 || (drag && !drag.pending)) return;
      menuAt(e.clientX, e.clientY, q.x, q.y, false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (!isMenuKey(e) || e.defaultPrevented || onControl(e.target)) return;
      const pt = keyMenuPoint(panels(), lastPanel.current);
      if (!pt) return;
      e.preventDefault();
      e.stopPropagation();
      const b = el.getBoundingClientRect();
      menuAt(b.left + pt.px, b.top + pt.py, pt.px, pt.py, true);
    };
    const menuAt = (x: number, y: number, px: number, py: number, keyboard: boolean) => {
      const ps = panels();
      const w = dragFrom(ps, px, py);
      const back = document.activeElement instanceof HTMLElement && el.contains(document.activeElement) ? document.activeElement : el;
      openChartMenu({ key: key(), x, y, px, py, panel: w?.panel ?? keyMenuPanel(ps, px, py), keyboard, back });
    };

    // The chart shown is the one whose box has a size (a hidden tab's box has none).
    const ro = new ResizeObserver(() => {
      if (el.clientWidth > 0 && el.clientHeight > 0) setActive(act);
      else dropActive(act);
    });
    ro.observe(el);
    const unsub = subscribeViews(look);
    look();

    const cap = { capture: true };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', onDown, cap);
    el.addEventListener('pointermove', onMove, cap);
    el.addEventListener('pointerup', onUp, cap);
    el.addEventListener('pointercancel', onUp, cap);
    el.addEventListener('click', onClick, cap);
    el.addEventListener('dblclick', onDbl, cap);
    el.addEventListener('mousedown', noAutoscroll, cap);
    el.addEventListener('contextmenu', onMenu, cap);
    el.addEventListener('keydown', onKey);
    return () => {
      ro.disconnect();
      unsub();
      dropActive(act);
      endDrag();
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onDown, cap);
      el.removeEventListener('pointermove', onMove, cap);
      el.removeEventListener('pointerup', onUp, cap);
      el.removeEventListener('pointercancel', onUp, cap);
      el.removeEventListener('click', onClick, cap);
      el.removeEventListener('dblclick', onDbl, cap);
      el.removeEventListener('mousedown', noAutoscroll, cap);
      el.removeEventListener('contextmenu', onMenu, cap);
      el.removeEventListener('keydown', onKey);
    };
  }

  // Stable, so a chart drawing from refs can list it in its callbacks' dependencies.
  const drawnFn = useRef<((panels: readonly ChartPanel[], items: readonly DisplayItem[]) => void) | null>(null);
  drawnFn.current ??= (panels, items) => {
    drawnRef.current = { panels, items };
    // For the harness: each panel as drawn, `id,x,y,w,h,x0,x1,y0,y1,xLog,yLog` joined by `;`.
    const el = attached.current?.el ?? o.current.wrap.current;
    if (el) el.dataset.viewPanels = panels.map((p) => `${p.id},${p.x},${p.y},${p.w},${p.h},${p.x0},${p.x1},${p.y0},${p.y1},${p.xLog ? 1 : 0},${p.yLog ? 1 : 0}`).join(';');
  };
  return drawnFn.current;
}

/** The view of `key` to pass to the chart's builder (a React render when it changes), and the input on `wrap`. */
export function usePlotView(opts: PlotInputOptions): { view: ChartView; drawn: (panels: readonly ChartPanel[], items: readonly DisplayItem[]) => void } {
  const view = useChartView(opts.key);
  const drawn = usePlotInput(opts);
  return { view, drawn };
}
