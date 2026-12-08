// U2b-1: zoom and pan of the FFT plot (ux.md §4, D17, the plotter's gestures). The view is the store's `view.limits`
// of the tab (outside undo, autosaved with the session); this hook moves it. A gesture draws outside React: each
// wheel step, drag or pinch move asks for one frame, and the frame builds the scene for the new limits and draws it
// (PlotStage's `paint`); the store gets the view once the gesture ends (the pointer is released, the wheel pauses for
// 250 ms), as one entry of the zoom history (lib/fft/plot/view.ts `pushView`; Back B, Forward Shift+B). A plain wheel
// never zooms or pans (R8): it scrolls the page and shows the hint once per visit of the pointer. Double click and R
// are Fit. Tools: Pointer (hover, as before), Zoom box, Pan (also Space held over the plot); two fingers pan and pinch.
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import {
  FIT,
  boxView,
  canStepBack,
  canStepForward,
  createViewHistory,
  dragView,
  fftWheelRule,
  limitsOf,
  pinchView,
  pushView,
  stepView,
  wheelView,
  type Area,
  type Lim,
  type Touch2,
  type ViewFrame,
  type ViewHistory,
} from '../../lib/fft/plot/view';
import type { ViewLimits } from '../../lib/fft/state/doc';
import type { PlotTabId } from '../../lib/fft/types';
import type { ViewScene } from '../../lib/fft/plot/scene';
import { isTextEntry, useStore } from './fftStore';

export type PlotTool = 'pointer' | 'zoom' | 'pan';

/** What PlotStage lends the gestures, renewed every render. */
export interface ViewPainter {
  tab: PlotTabId;
  /** The scene React drew (the stored view, as kept for this result). */
  scene: ViewScene | null;
  /** Builds and draws the scene for `limits` now, outside React; the scene drawn. */
  paint: (limits: ViewLimits | null) => ViewScene | null;
  /** The scene's view frame (scene.ts `sceneFrame`). */
  frame: (scene: ViewScene) => ViewFrame;
}

export interface PlotViewApi {
  tool: PlotTool;
  setTool: (t: PlotTool) => void;
  fit: () => void;
  back: () => void;
  forward: () => void;
  canBack: boolean;
  canForward: boolean;
  /** The limits a gesture shows that the store does not have yet (PlotStage's layout effect draws them), else undefined. */
  liveLimits: () => ViewLimits | null | undefined;
  /** Called by PlotStage after React drew its scene: the live frame is gone unless a gesture still runs. */
  drawn: () => void;
  /** True while a gesture moves the view (the hover stays still). */
  busy: () => boolean;
  /** The canvas's pointer handlers (drag, box, pinch) and double click. */
  handlers: {
    onPointerDown: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
    onPointerMove: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
    onPointerUp: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
    onPointerCancel: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
    onDoubleClick: () => void;
  };
}

const WHEEL_PAUSE = 250;
const HINT_MS = 1800;


type Drag =
  | { kind: 'pan'; id: number; x0: number; y0: number; f: ViewFrame; area: Area }
  | { kind: 'box'; id: number; x0: number; y0: number; x1: number; y1: number; f: ViewFrame; area: Area }
  | { kind: 'pinch'; start: Touch2; ids: [number, number]; f: ViewFrame; area: Area };

export function usePlotView(
  painter: RefObject<ViewPainter | null>,
  wrapRef: RefObject<HTMLDivElement | null>,
  canvasRef: RefObject<HTMLCanvasElement | null>,
  boxRef: RefObject<HTMLDivElement | null>,
  hintRef: RefObject<HTMLDivElement | null>,
  onStart: () => void,
): PlotViewApi {
  const store = useStore();
  const [tool, setTool] = useState<PlotTool>('pointer');
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const [, setVersion] = useState(0);
  const histories = useRef(new Map<PlotTabId, ViewHistory>());

  // The gesture: the limits on screen (not in the store yet), the frame the next step starts from, and its tab.
  const live = useRef<{ tab: PlotTabId; limits: ViewLimits | null; frame: ViewFrame; scene: ViewScene | null } | null>(null);
  const active = useRef(false);
  const raf = useRef(0);
  const wheelTimer = useRef(0);
  const drag = useRef<Drag | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number; touch: boolean }>());
  const space = useRef(false);
  const over = useRef(false);
  const hinted = useRef(false);
  const hintTimer = useRef(0);

  const history = (tab: PlotTabId): ViewHistory => histories.current.get(tab) ?? createViewHistory(store.getState().view.limits[tab] ?? null);

  /** The frame and area the next step starts from: the live one, else the scene React drew. */
  const current = (): { f: ViewFrame; area: Area; tab: PlotTabId } | null => {
    const p = painter.current;
    if (!p?.scene) return null;
    const l = live.current;
    if (l && l.tab === p.tab) return { f: l.frame, area: (l.scene ?? p.scene).sub, tab: l.tab };
    return { f: p.frame(p.scene), area: p.scene.sub, tab: p.tab };
  };

  /** Shows `x`, `y` (from frame `f`) in the next animation frame; the store is not touched. */
  const show = (tab: PlotTabId, f: ViewFrame, x: Lim, y: Lim) => {
    const frame: ViewFrame = { x: { ...f.x, lim: x }, y: { ...f.y, lim: y } };
    const limits = limitsOf(x, y, frame);
    if (!active.current) {
      active.current = true;
      onStart();
    }
    live.current = { tab, limits, frame, scene: live.current?.tab === tab ? live.current.scene : null };
    if (!raf.current) {
      raf.current = window.requestAnimationFrame(() => {
        raf.current = 0;
        const l = live.current;
        const p = painter.current;
        if (!l || !p || p.tab !== l.tab) return;
        l.scene = p.paint(l.limits);
      });
    }
  };

  /** Puts `limits` into the store for `tab` and the zoom history (one entry). */
  const commit = (tab: PlotTabId, limits: ViewLimits | null) => {
    window.clearTimeout(wheelTimer.current);
    wheelTimer.current = 0;
    active.current = false;
    const h = history(tab);
    histories.current.set(tab, pushView(h, limits));
    store.dispatch({ type: 'view', tab, limits });
    setVersion((v) => v + 1);
  };

  const endGesture = () => {
    const l = live.current;
    if (l && active.current) commit(l.tab, l.limits);
  };

  const setView = (limits: ViewLimits | null, record: boolean) => {
    const p = painter.current;
    if (!p) return;
    window.clearTimeout(wheelTimer.current);
    active.current = false;
    drag.current = null;
    live.current = null;
    if (record) {
      histories.current.set(p.tab, pushView(history(p.tab), limits));
      store.dispatch({ type: 'view', tab: p.tab, limits });
    } else store.dispatch({ type: 'view', tab: p.tab, limits });
    setVersion((v) => v + 1);
  };

  const fit = () => {
    const p = painter.current;
    if (!p) return;
    // An axis the stored view kept can be fitted already on screen (the view no longer made sense): clear it anyway.
    setView(FIT, true);
  };
  const walk = (dir: -1 | 1) => {
    const p = painter.current;
    if (!p) return;
    const h = history(p.tab);
    const r = stepView(h, dir);
    if (!r) return;
    histories.current.set(p.tab, r.history);
    setView(r.view, false);
  };
  const back = () => walk(-1);
  const forward = () => walk(1);

  // The latest actions for the listeners below (they are added once).
  const api = useRef({ fit, back, forward, show, endGesture });
  api.current = { fit, back, forward, show, endGesture };

  const hint = () => {
    const el = hintRef.current;
    if (!el || hinted.current) return;
    hinted.current = true;
    el.hidden = false;
    window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => {
      el.hidden = true;
    }, HINT_MS);
  };

  // The wheel (not passive: a zoom must not also zoom or scroll the page), the pointer's visits and the keys.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const onWheel = (e: WheelEvent) => {
      const canvas = canvasRef.current;
      const cur = current();
      if (!canvas || !cur) return;
      if (fftWheelRule(e) === 'hint') {
        hint();
        return;
      }
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const r = wheelView(cur.f, cur.area, e, e.clientX - rect.left, e.clientY - rect.top);
      if (!r) return;
      api.current.show(cur.tab, cur.f, r[0], r[1]);
      window.clearTimeout(wheelTimer.current);
      wheelTimer.current = window.setTimeout(() => api.current.endGesture(), WHEEL_PAUSE);
    };
    const enter = () => {
      over.current = true;
    };
    const leave = () => {
      over.current = false;
      hinted.current = false;
    };
    wrap.addEventListener('wheel', onWheel, { passive: false });
    wrap.addEventListener('pointerenter', enter);
    wrap.addEventListener('pointerleave', leave);
    return () => {
      wrap.removeEventListener('wheel', onWheel);
      wrap.removeEventListener('pointerenter', enter);
      wrap.removeEventListener('pointerleave', leave);
    };
    // The refs and `current` read live values; the listeners are added once.
  }, []);

  useEffect(() => {
    const canvasCursor = () => {
      const c = canvasRef.current;
      if (c) c.style.cursor = space.current || toolRef.current === 'pan' ? 'grab' : '';
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTextEntry(e.target) || !painter.current?.scene) return;
      if (e.key === ' ' || e.code === 'Space') {
        // Space held over the plot pans with a drag (the plotter's rule), also when a toolbar button has the focus;
        // elsewhere it is the page's own.
        if (!over.current) return;
        e.preventDefault();
        if (!space.current) {
          space.current = true;
          canvasCursor();
        }
        return;
      }
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === 'r' && !e.shiftKey) api.current.fit();
      else if (k === 'b') (e.shiftKey ? api.current.forward : api.current.back)();
      else return;
      e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if ((e.key === ' ' || e.code === 'Space') && space.current) {
        space.current = false;
        canvasCursor();
      }
    };
    const onBlur = () => {
      space.current = false;
      canvasCursor();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useEffect(() => {
    const c = canvasRef.current;
    if (c) c.style.cursor = space.current || tool === 'pan' ? 'grab' : '';
  }, [tool, canvasRef]);

  useEffect(
    () => () => {
      window.cancelAnimationFrame(raf.current);
      window.clearTimeout(wheelTimer.current);
      window.clearTimeout(hintTimer.current);
    },
    [],
  );

  const at = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const placeBox = (d: Extract<Drag, { kind: 'box' }> | null) => {
    const el = boxRef.current;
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
    const cur = current();
    if (!cur) return;
    const p = at(e);
    pointers.current.set(e.pointerId, { ...p, touch });
    const pair = touch ? touchPair() : null;
    if (pair) {
      // Two fingers: pinch and pan from here (a one-finger gesture before ends without a step).
      const ids = [...pointers.current.entries()].filter(([, v]) => v.touch).slice(0, 2).map(([k]) => k) as [number, number];
      drag.current = { kind: 'pinch', start: pair, ids, f: cur.f, area: cur.area };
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
    const mode = space.current || toolRef.current === 'pan' ? 'pan' : toolRef.current === 'zoom' ? 'box' : null;
    if (!mode) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = mode === 'pan'
      ? { kind: 'pan', id: e.pointerId, x0: p.x, y0: p.y, f: cur.f, area: cur.area }
      : { kind: 'box', id: e.pointerId, x0: p.x, y0: p.y, x1: p.x, y1: p.y, f: cur.f, area: cur.area };
    if (mode === 'pan') e.currentTarget.style.cursor = 'grabbing';
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) return;
    const p = at(e);
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { ...p, touch: e.pointerType === 'touch' });
    const tab = painter.current?.tab;
    if (!tab) return;
    if (d.kind === 'pinch') {
      const a = pointers.current.get(d.ids[0]);
      const b = pointers.current.get(d.ids[1]);
      if (!a || !b) return;
      const [x, y] = pinchView(d.f, d.area, d.start, [{ x: a.x, y: a.y }, { x: b.x, y: b.y }]);
      api.current.show(tab, d.f, x, y);
    } else if (d.id === e.pointerId) {
      if (d.kind === 'pan') {
        const [x, y] = dragView(d.f, d.area, p.x - d.x0, p.y - d.y0);
        api.current.show(tab, d.f, x, y);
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
    if (d.kind === 'pinch') {
      if (!d.ids.includes(e.pointerId)) return;
      drag.current = null;
      api.current.endGesture();
      return;
    }
    if (d.id !== e.pointerId) return;
    drag.current = null;
    e.currentTarget.style.cursor = space.current || toolRef.current === 'pan' ? 'grab' : '';
    if (d.kind === 'pan') {
      api.current.endGesture();
      return;
    }
    placeBox(null);
    if (cancelled) return;
    const r = boxView(d.f, d.area, d.x0, d.y0, d.x1, d.y1);
    const tab = painter.current?.tab;
    if (!r || !tab) return;
    api.current.show(tab, d.f, r[0], r[1]);
    api.current.endGesture();
  };

  return {
    tool,
    setTool,
    fit,
    back,
    forward,
    canBack: !!painter.current && canStepBack(history(painter.current.tab)),
    canForward: !!painter.current && canStepForward(history(painter.current.tab)),
    liveLimits: useCallback(() => {
      const l = live.current;
      return l && painter.current?.tab === l.tab ? l.limits : undefined;
    }, [painter]),
    drawn: useCallback(() => {
      if (!active.current) live.current = null;
    }, []),
    busy: useCallback(() => active.current || drag.current !== null, []),
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (e) => finish(e, false),
      onPointerCancel: (e) => finish(e, true),
      onDoubleClick: () => api.current.fit(),
    },
  };
}
