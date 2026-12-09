/**
 * V4b-1 (D36): zoom and pan on a chart canvas, over V4a's pure view functions (lib/inl/plot/view.ts) and the page's
 * view store (plotViews.ts). The hook listens on the chart's box (the element holding its canvas), in the capture
 * phase, so a gesture it takes never reaches the chart's own handlers (a click that picks a code, the Sweep's range
 * drag):
 *
 * - **Wheel** (docs/plotter/ux.md §2, lib/plotter/wheel.ts): a plain wheel changes nothing and shows the hint;
 *   Ctrl+wheel zooms X, Ctrl+Shift+wheel zooms Y, Shift+wheel pans X, Alt+wheel pans Y, all about the pointer (over an
 *   axis, that axis); not passive, `preventDefault` only with a modifier. One wheel turn is one history entry.
 * - **Drag**: the Pan tool, Space held or the middle button pans (one entry per drag); the Zoom box tool zooms to the
 *   box (Alt: out, the inverse). The Select tool leaves the press to the chart.
 * - **Double-click** (a double tap) fits; **touch**: two fingers pan and pinch, one finger is the tool.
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
import { changeView, dropActive, getTool, noteTool, getViews, setActive, showHint, spaceHeld, subscribeViews, useChartView, type ActiveChart } from './plotViews';

const XY: readonly Axis[] = ['x', 'y'];
/** Two taps within this time and distance are a double tap. */
const TAP_MS = 320;
const TAP_PX = 24;

export interface PlotInputOptions {
  /** The chart key (`chartKey(kind, source)`). */
  key: string;
  /** The box holding the canvas (its top left is the canvas's). */
  wrap: RefObject<HTMLElement | null>;
  /** The axes a pan drag and `+`/`-` change (default both; the Sweep: time only). */
  axes?: readonly Axis[];
  /** V4b-2: a press or double-click at this point is not the view's (the chart's legend). */
  skip?: (px: number, py: number) => boolean;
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
  for (const p of ps) if (px >= p.x && px <= p.x + p.w && py >= p.y && py <= p.y + p.h) return { p, over: 'plot' };
  for (const p of ps) {
    if (py >= p.y && py <= p.y + p.h && px < p.x) return { p, over: 'yLeft' };
    if (py >= p.y && py <= p.y + p.h && px > p.x + p.w) return { p, over: 'yRight' };
  }
  for (const p of ps) if (px >= p.x && px <= p.x + p.w && py > p.y + p.h && py < p.y + p.h + 44) return { p, over: 'x' };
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
    const only = (d: { x: number; y: number }) => ({ x: axes().includes('x') ? d.x : undefined, y: axes().includes('y') ? d.y : undefined });

    let shown = '';
    const look = () => {
      const tool = getTool();
      const tl = spaceHeld() || tool === 'pan' ? 'grab' : tool === 'zoom' ? 'zoom-in' : noteTool(tool) ? 'crosshair' : '';
      const cur = drag?.kind === 'pan' ? 'grabbing' : tl;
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

    const onDown = (e: PointerEvent) => {
      if (onControl(e.target)) return;
      taken = false;
      const p = pos(e);
      if (o.current.skip?.(p.x, p.y)) return;
      if (e.pointerType === 'touch') {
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
      const pan = e.button === 1 || (e.button === 0 && (spaceHeld() || getTool() === 'pan'));
      const box = e.button === 0 && !pan && getTool() === 'zoom';
      if (!pan && !box) return;
      const ps = panels();
      const h = hit(ps, p.x, p.y);
      if (!h) return;
      e.stopPropagation();
      e.preventDefault();
      taken = true;
      lastPanel.current = h.p.id;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* a pointer already gone */
      }
      drag = { kind: pan ? 'pan' : 'box', id: e.pointerId, panel: h.p.id, x0: p.x, y0: p.y, lx: p.x, ly: p.y, tag: `pan:${e.timeStamp}`, out: e.altKey, box: null };
      if (box) {
        const b = document.createElement('div');
        b.dataset.testid = 'inl-zoom-box';
        b.style.cssText = 'position:absolute;pointer-events:none;border:1px solid var(--pl-accent,#0072B2);background:color-mix(in srgb,var(--pl-accent,#0072B2) 12%,transparent);z-index:2;display:none';
        el.appendChild(b);
        drag.box = b;
      }
      look();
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
      if (!drag || e.pointerId !== drag.id) {
        if (!drag) {
          const h = hit(drawnRef.current.panels, p.x, p.y);
          if (h && h.over === 'plot') lastPanel.current = h.p.id;
        }
        return;
      }
      e.stopPropagation();
      if (drag.kind === 'pan') {
        const next = panBy(view(), panels(), drag.panel, only({ x: p.x - drag.lx, y: p.y - drag.ly }));
        drag.lx = p.x;
        drag.ly = p.y;
        changeView(key(), next, { tag: drag.tag, at: e.timeStamp });
        return;
      }
      const pn = drawnRef.current.panels.find((q) => q.id === drag!.panel);
      const b = drag.box;
      if (!b || !pn) return;
      const cl = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
      const x1 = cl(p.x, pn.x, pn.x + pn.w);
      const y1 = cl(p.y, pn.y, pn.y + pn.h);
      const x0 = cl(drag.x0, pn.x, pn.x + pn.w);
      const y0 = cl(drag.y0, pn.y, pn.y + pn.h);
      drag.lx = p.x;
      drag.ly = p.y;
      // A box under the least size on one side zooms the other axis only: it spans the panel on that side.
      const sx = Math.abs(x1 - x0) >= 8;
      const sy = Math.abs(y1 - y0) >= 8;
      const bx = sx ? Math.min(x0, x1) : pn.x;
      const by = sy ? Math.min(y0, y1) : pn.y;
      b.style.display = sx || sy ? 'block' : 'none';
      b.style.left = `${bx}px`;
      b.style.top = `${by}px`;
      b.style.width = `${sx ? Math.abs(x1 - x0) : pn.w}px`;
      b.style.height = `${sy ? Math.abs(y1 - y0) : pn.h}px`;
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
      if (!drag || e.pointerId !== drag.id) return;
      e.stopPropagation();
      const d = drag;
      if (d.kind === 'box' && e.type === 'pointerup') {
        const p = pos(e);
        changeView(key(), boxZoom(view(), panels(), d.panel, { x0: d.x0, y0: d.y0, x1: p.x, y1: p.y }, { out: d.out || e.altKey }));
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
