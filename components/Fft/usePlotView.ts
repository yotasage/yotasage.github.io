// U2b-1: zoom and pan of the FFT plot (ux.md §4, D17, the plotter's gestures). The view is the store's `view.limits`
// of the tab (outside undo, autosaved with the session); this hook moves it. A gesture draws outside React: each
// wheel step, drag or pinch move asks for one frame, and the frame builds the scene for the new limits and draws it
// (PlotStage's `paint`); the store gets the view once the gesture ends (the pointer is released, the wheel pauses for
// 250 ms), as one entry of the zoom history (lib/fft/plot/view.ts `pushView`; Back B, Forward Shift+B). A plain wheel
// never zooms or pans (R8): it scrolls the page and shows the hint once per visit of the pointer. Double click and R
// are Fit. Tools: Pointer (hover, as before), Zoom box, Pan (also Space held over the plot); two fingers pan and pinch
// (./usePlotPointer, U2b-2). U2b-2 (R5): Zoom to tone (T, ±32 bins around f0) and Zoom to band (Shift+T, the analysis
// band), each one zoom-history entry. U8b (D41): drag zoom as the plotter's (./usePlotPointer): the wheel follows the
// plotter's rule (Alt pans Y, Ctrl+Shift zooms Y), and the first drag zoom of a visit shows the drag hint for 2 s in the
// wheel hint's place (`fft-wheel-hint`, its `drag` line; no React `key` on it). U8c-2: a double click on a moved
// callout puts it back (`fitAt`; elsewhere it still fits); U8d-2a: on a note it edits it (the grips' `reset`).
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  FIT,
  bandLimits,
  canStepBack,
  canStepForward,
  clampAxis,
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
import { usePlotPointer, type DragGeo, type PlotPointer, type PlotTool, type PressGrip } from './usePlotPointer';
import type { CursorGrip } from './usePlotCursors';

export type { PlotTool } from './usePlotPointer';

/** What PlotStage lends the gestures, renewed every render. */
export interface ViewPainter {
  tab: PlotTabId;
  /** The scene React drew (the stored view, as kept for this result). */
  scene: ViewScene | null;
  /** Builds and draws the scene for `limits` now, outside React (U8c-2: with these moved callouts); the scene drawn. */
  paint: (limits: ViewLimits | null, labels?: Readonly<Record<string, readonly [number, number]>>) => ViewScene | null;
  /** The scene's view frame (scene.ts `sceneFrame`). */
  frame: (scene: ViewScene) => ViewFrame;
  /** U8b: drag zoom's geometry (the scene chunk's lib/fft/plot/drag.ts). */
  geo: DragGeo;
  /** U2b-2: what Zoom to tone and Zoom to band go to on this tab (null: the tab has no frequency axis). */
  targets: { tone: { f0: number; df: number }; band: [number, number] | null } | null;
  /** X2b-1b: the Y range that fits the scene's shown data over the X range `x` (the scene chunk's `fitYLim`), or null. */
  fitY: (scene: ViewScene, x: Lim) => Lim | null;
}

export interface PlotViewApi {
  tool: PlotTool;
  setTool: (t: PlotTool) => void;
  fit: () => void;
  /** U8c-2: a double click or tap at canvas px: a moved callout there goes back (one undo entry), else Fit. */
  fitAt: (x: number, y: number) => void;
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
  handlers: PlotPointer['handlers'] & { onDoubleClick: (e: { clientX: number; clientY: number; currentTarget: Element }) => void };
  /** U8b: the canvas's context menu (off over the plot area and the strips). */
  onContextMenu: PlotPointer['onContextMenu'];
  /** U5b-1: what the press does now, and dropping a finger's pan or box before it moved (./usePlotTouch's long press). */
  press: Pick<PlotPointer, 'kind' | 'abort' | 'hold'>;
}

const WHEEL_PAUSE = 250;
const HINT_MS = 1800;
/** U8b: the drag hint's time on screen. */
const DRAG_HINT_MS = 2000;

export function usePlotView(
  painter: RefObject<ViewPainter | null>,
  wrapRef: RefObject<HTMLDivElement | null>,
  canvasRef: RefObject<HTMLCanvasElement | null>,
  boxRef: RefObject<HTMLDivElement | null>,
  hintRef: RefObject<HTMLDivElement | null>,
  onStart: () => void,
  grip?: RefObject<CursorGrip | null>,
  grips: RefObject<PressGrip | null>[] = [],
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
  const dragHinted = useRef(false);
  const hintTimer = useRef(0);

  const history = (tab: PlotTabId): ViewHistory => histories.current.get(tab) ?? createViewHistory(store.getState().view.limits[tab] ?? null);

  /** The frame and area the next step starts from: the live one, else the scene React drew. */
  const current = (): { f: ViewFrame; area: Area; tab: PlotTabId; geo: DragGeo; right: boolean } | null => {
    const p = painter.current;
    if (!p?.scene) return null;
    const l = live.current;
    const s = l && l.tab === p.tab ? (l.scene ?? p.scene) : p.scene;
    // The Y axis on the right (Integrated noise), as scene.ts `sceneFrame` reads it.
    const right = s.figure.yRightLim != null && !!s.sub.yRight;
    if (l && l.tab === p.tab) return { f: l.frame, area: s.sub, tab: l.tab, geo: p.geo, right };
    return { f: p.frame(p.scene), area: p.scene.sub, tab: p.tab, geo: p.geo, right };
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
  /** X2b-1b (Y): Y fitted to the data in the X range shown, one zoom history entry (the plotter's Fit Y to view). */
  const fitY = () => {
    const cur = current();
    const s = painter.current?.scene;
    const y = cur && s && painter.current!.fitY(s, cur.f.x.lim);
    if (!y) return false;
    setView(limitsOf(cur.f.x.lim, clampAxis(y, cur.f.y), cur.f), true);
  };
  /** A wheel step's limits shown now and put into the store and the zoom history when the steps pause (one entry). */
  const wheel = (cur: { f: ViewFrame; tab: PlotTabId }, r: [Lim, Lim]) => {
    api.current.show(cur.tab, cur.f, r[0], r[1]);
    window.clearTimeout(wheelTimer.current);
    wheelTimer.current = window.setTimeout(() => api.current.endGesture(), WHEEL_PAUSE);
  };
  /** X2b-1b (+ and −): X zoomed about the view's centre by one wheel notch (Mod+wheel's step), as a wheel run is kept. */
  const zoomKey = (dir: 1 | -1) => {
    const cur = current();
    const r = cur && wheelView(cur.f, cur.area, { deltaX: 0, deltaY: dir * 100, ctrlKey: true, shiftKey: false, altKey: false }, cur.area.x + cur.area.width / 2, 0);
    if (!r) return false;
    wheel(cur, r);
  };
  const zoomIn = () => zoomKey(-1);
  const zoomOut = () => zoomKey(1);

  // The latest actions for the listeners below (they are added once).
  /** The hint once: the wheel's per visit of the pointer, the drag's per visit of the page (2 s). */
  const hint = (kind: 'wheel' | 'drag' = 'wheel') => {
    const el = hintRef.current;
    const seen = kind === 'drag' ? dragHinted : hinted;
    if (!el || seen.current) return;
    seen.current = true;
    el.dataset.kind = kind;
    for (const line of el.children) (line as HTMLElement).hidden = (line as HTMLElement).dataset.kind !== kind;
    el.hidden = false;
    window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => {
      el.hidden = true;
    }, kind === 'drag' ? DRAG_HINT_MS : HINT_MS);
  };
  const dragHint = () => hint('drag');

  const api = useRef({ fit, back, forward, tone, band, fitY, zoomIn, zoomOut, wheel, show, endGesture, dragHint });
  api.current = { fit, back, forward, tone, band, fitY, zoomIn, zoomOut, wheel, show, endGesture, dragHint };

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
      if (r) api.current.wheel(cur, r);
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

  usePlotKeys(api, () => !!painter.current?.scene, over, space, toolRef, canvasRef, setTool);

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
    grips,
  });
  const fitAt = (x: number, y: number) => {
    if (!grips.some((g) => g.current?.reset(x, y))) api.current.fit();
  };

  return {
    tool,
    setTool,
    fit,
    fitAt,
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
    handlers: {
      ...pointer.handlers,
      onDoubleClick: (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        fitAt(e.clientX - r.left, e.clientY - r.top);
      },
    },
    onContextMenu: pointer.onContextMenu,
    press: { kind: pointer.kind, abort: pointer.abort, hold: pointer.hold },
  };
}
