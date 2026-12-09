// U2b-1: zoom and pan of the FFT plot (ux.md §4, D17, the plotter's gestures). The view is the store's `view.limits`
// of the tab (outside undo, autosaved with the session); this hook moves it. A gesture draws outside React: each
// wheel step, drag or pinch move asks for one frame, and the frame builds the scene for the new limits and draws it
// (PlotStage's `paint`); the store gets the view once the gesture ends (the pointer is released, the wheel pauses for
// 250 ms), as one entry of the zoom history (lib/fft/plot/view.ts `pushView`; Back B, Forward Shift+B). A plain wheel
// never zooms or pans (R8): it scrolls the page and shows the hint once per visit of the pointer. Double click and R
// are Fit. Tools: Pointer (hover, as before), Zoom box, Pan (also Space held over the plot); two fingers pan and pinch
// (./usePlotPointer, U2b-2). U2b-2 (R5): Zoom to tone (T, ±32 bins around f0) and Zoom to band (Shift+T, the analysis
// band), each one zoom-history entry.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  FIT,
  bandLimits,
  canStepBack,
  canStepForward,
  createViewHistory,
  fftWheelRule,
  limitsOf,
  pushView,
  stepView,
  toneLimits,
  wheelView,
  type Area,
  type Lim,
  type ViewFrame,
  type ViewHistory,
} from '../../lib/fft/plot/view';
import type { ViewLimits } from '../../lib/fft/state/doc';
import type { PlotTabId } from '../../lib/fft/types';
import type { ViewScene } from '../../lib/fft/plot/scene';
import { useStore } from './fftStore';
import { usePlotKeys } from './usePlotKeys';
import { usePlotPointer, type PlotPointer, type PlotTool } from './usePlotPointer';
import type { CursorGrip } from './usePlotCursors';

export type { PlotTool } from './usePlotPointer';

/** What PlotStage lends the gestures, renewed every render. */
export interface ViewPainter {
  tab: PlotTabId;
  /** The scene React drew (the stored view, as kept for this result). */
  scene: ViewScene | null;
  /** Builds and draws the scene for `limits` now, outside React; the scene drawn. */
  paint: (limits: ViewLimits | null) => ViewScene | null;
  /** The scene's view frame (scene.ts `sceneFrame`). */
  frame: (scene: ViewScene) => ViewFrame;
  /** U2b-2: what Zoom to tone and Zoom to band go to on this tab (null: the tab has no frequency axis). */
  targets: { tone: { f0: number; df: number }; band: [number, number] | null } | null;
}

export interface PlotViewApi {
  tool: PlotTool;
  setTool: (t: PlotTool) => void;
  fit: () => void;
  back: () => void;
  forward: () => void;
  /** U2b-2: Zoom to tone (T) and Zoom to band (Shift+T); `canTarget` when the tab has a frequency axis. */
  tone: () => void;
  band: () => void;
  canTarget: boolean;
  canBack: boolean;
  canForward: boolean;
  /** The limits a gesture shows that the store does not have yet (PlotStage's layout effect draws them), else undefined. */
  liveLimits: () => ViewLimits | null | undefined;
  /** Called by PlotStage after React drew its scene: the live frame is gone unless a gesture still runs. */
  drawn: () => void;
  /** True while a gesture moves the view (the hover stays still). */
  busy: () => boolean;
  /** The canvas's pointer handlers (drag, box, pinch) and double click. */
  handlers: PlotPointer['handlers'] & { onDoubleClick: () => void };
  /** U5b-1: what the press does now, and dropping a finger's pan or box before it moved (./usePlotTouch's long press). */
  press: Pick<PlotPointer, 'kind' | 'abort'>;
}

const WHEEL_PAUSE = 250;
const HINT_MS = 1800;

export function usePlotView(
  painter: RefObject<ViewPainter | null>,
  wrapRef: RefObject<HTMLDivElement | null>,
  canvasRef: RefObject<HTMLCanvasElement | null>,
  boxRef: RefObject<HTMLDivElement | null>,
  hintRef: RefObject<HTMLDivElement | null>,
  onStart: () => void,
  grip?: RefObject<CursorGrip | null>,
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
  /** Zoom to tone or to band: the frame's limits for it, as one history entry (nothing on a tab without frequencies). */
  const zoomTo = (which: 'tone' | 'band') => {
    const p = painter.current;
    const g = p?.targets;
    if (!p?.scene || !g) return;
    const f = p.frame(p.scene);
    const lim = which === 'tone' ? toneLimits(f, g.tone.f0, g.tone.df) : bandLimits(f, g.band);
    if (which === 'tone' && !lim) return;
    setView(lim, true);
  };
  const tone = () => zoomTo('tone');
  const band = () => zoomTo('band');

  // The latest actions for the listeners below (they are added once).
  const api = useRef({ fit, back, forward, tone, band, show, endGesture });
  api.current = { fit, back, forward, tone, band, show, endGesture };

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

  usePlotKeys(api, () => !!painter.current?.scene, over, space, toolRef, canvasRef);

  useEffect(() => {
    const c = canvasRef.current;
    if (c) c.dataset.hand = space.current || tool === 'pan' ? 'grab' : '';
  }, [tool, canvasRef]);

  useEffect(
    () => () => {
      window.cancelAnimationFrame(raf.current);
      window.clearTimeout(wheelTimer.current);
      window.clearTimeout(hintTimer.current);
    },
    [],
  );

  const pointer = usePlotPointer({
    tool: toolRef,
    space,
    boxRef,
    current,
    tab: () => painter.current?.tab ?? null,
    actions: api,
    grip,
  });

  return {
    tool,
    setTool,
    fit,
    back,
    forward,
    tone,
    band,
    canTarget: !!painter.current?.targets,
    canBack: !!painter.current && canStepBack(history(painter.current.tab)),
    canForward: !!painter.current && canStepForward(history(painter.current.tab)),
    liveLimits: useCallback(() => {
      const l = live.current;
      return l && painter.current?.tab === l.tab ? l.limits : undefined;
    }, [painter]),
    drawn: useCallback(() => {
      if (!active.current) live.current = null;
    }, []),
    busy: () => active.current || pointer.dragging(),
    handlers: { ...pointer.handlers, onDoubleClick: () => api.current.fit() },
    press: { kind: pointer.kind, abort: pointer.abort },
  };
}
