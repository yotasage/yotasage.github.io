/**
 * L6b: the overview (D12): every log as a lane on one time axis (the reference clock, D19), drawn on a canvas from the
 * chart module's display list (lib/inl/chart/overview.ts) by the plotter's canvas writer. The worker sends the
 * readings as min/max per pixel column (lib/inl/overview.ts): once for the whole span, then for each new view, one
 * request at a time (the latest view wins), while the page draws at once from what it holds, so pan and zoom never
 * wait for a reply. A drag chooses the range (or, with Shift or the Leave out mode, a stretch to leave out); the wheel,
 * the view tools and keys zoom and pan through usePlotView.ts (V4b-1: the span is the view's `time` x of `SWEEP_KEY`
 * in the page's view store, each lane's y its own panel's; P4, D51: a right-drag zooms time, `plainDrag` false keeps
 * the plain drag the range's, also on the axes); every choice is an undoable edit of the
 * selection settings, which rerun the pipeline from the selection stage.
 * V1a (D29): the stage's Sweep tab at the stage's full size; while zoomed, a 28 px minimap under the canvas draws the
 * whole-span envelope with the view's window, and a drag on it pans (K8, BL416: a slider; ←/→, Home and End pan). While the tab is hidden the export figure is kept
 * at the print size, so the Export menu always offers it.
 * K16: a lazy part (InlTool.tsx). BL254: while zoomed, each lane's value axis spans the readings shown (Show ▾'s "Values
 * fitted to the view", on by default; a lane's own y zoom wins). BL259: visits are split, merged and their edges moved on
 * the lanes with Alt and by keys (sweepEdits.ts), each one undo entry of the Visits tab's kind.
 */
import { logUnit } from './resultSources';
import { inUnitOf } from '../../lib/inl/unitWords';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { drawDisplayList } from '../../lib/plotter/scene/canvas';
import { laneAt, overviewChart, overviewLayout, timeOfX, type LaneInput, type OverviewLayout } from '../../lib/inl/chart/overview';
import type { ChartView, PanelView } from '../../lib/inl/plot/frame';
import { setDomain, viewOf } from '../../lib/inl/plot/view';
import { changeView, forgetView, getViews, subscribeViews } from './plotViews';
import { usePlotInput } from './usePlotView';
import { useChartLegend } from './useChartLegend';
import { useChartNotes } from './useChartNotes';
import type { ChartTheme } from '../../lib/inl/chart/theme';
import { lowerBound, ownTime, refTime, type OverviewLane } from '../../lib/inl/overview';
import { parsePairLaneId } from '../../lib/inl/pairLane';
import s from '../../styles/InlOverview.module.css';
import { clockText, voltText } from './format';
import OverviewBar from './OverviewBar';
import { setFigure } from './figureRegistry';
import { SWEEP_KEY, absentPairTraces, chartTheme, getBandColour, getFitValues, subscribeBandColour, subscribeFitValues, PAIR_TRACES, laneMetas, lanesKey, laneSteps, pairedVisitOf, sweepInput, sweepLaneInputs, sweepLanes, sweepSpan, SWEEP_COLUMNS, type LaneMeta, type LaneSteps, type PairTrace } from './overviewLanes';
import type { ChartTrace } from '../../lib/inl/plot/frame';
import { EMPTY_SELECTION, type InlSession } from './useInlSession';
import { visitAt, type InlPick, type OverviewFocus } from './warnings';
import { edgeAtPx, editCursor, editableLane, fitLanes, laneOwn, mergeVisit, moveEdge, splitVisit, visitIndexAt, visitKey } from './sweepEdits';

export { SWEEP_KEY };
const TIME_ONLY = ['x'] as const;
let laneMemo: { v: ChartView; out: ChartView } | null = null;
/** The view without its time domain (the page draws the clamped span it holds as fromMs/toMs). */
function laneView(v: ChartView): ChartView {
  if (laneMemo?.v === v) return laneMemo.out;
  const panels: Record<string, PanelView> = { ...v.panels };
  delete panels.time;
  laneMemo = { v, out: { panels } };
  return laneMemo.out;
}

/** L7b (BL252): the band's marks for the pick: 1 for each visit of the picked code, 2 for the picked visit. */
function marksFor(ls: LaneSteps, pick: InlPick): Uint8Array {
  const vs = ls.steps.visits;
  const m = new Uint8Array(vs.length);
  if (pick.code !== null) {
    for (let i = 0; i < vs.length; i++) {
      const a = ls.levels.visits[i];
      if (a && a.level >= 0 && ls.levels.levels[a.level]?.code === pick.code) m[i] = 1;
    }
  }
  const v = visitAt(vs, pick.visitMs);
  if (v >= 0) m[v] = 2;
  return m;
}

/** Columns of the whole-span envelope (drawn while a view's own is on its way, and outside it). */
const FRAME_LOG = 600;
/** V1a (D29): the minimap's height and the view's share of the span below which it shows. */
const MINI_H = 28;
const MINI_ZOOMED = 0.98;

/** K8: where the view's middle is in the span, 0–100 (the minimap slider's value). */
const miniNow = (v: [number, number] | null, span: [number, number] | null): number =>
  v && span && span[1] > span[0] ? Math.round(Math.max(0, Math.min(100, (100 * ((v[0] + v[1]) / 2 - span[0])) / (span[1] - span[0])))) : 50;

/** V1a: the minimap: each lane's whole-span envelope in its own strip, and the view's window over the plot's width. */
function drawMinimap(canvas: HTMLCanvasElement, L: OverviewLayout, span: [number, number], view: [number, number], lanes: readonly { lane: OverviewLane | undefined; colour: string }[], ink: { accent: string; line: string }) {
  const w = canvas.clientWidth;
  if (w < 10) return;
  const dpr = window.devicePixelRatio || 1;
  const W = Math.round(w * dpr);
  const H = Math.round(MINI_H * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, MINI_H);
  const sw = span[1] - span[0];
  const xOf = (t: number) => L.plotX + ((t - span[0]) / sw) * L.plotW;
  const n = Math.max(1, lanes.length);
  const lh = (MINI_H - 4) / n;
  lanes.forEach(({ lane, colour }, k) => {
    if (!lane || !(lane.hi >= lane.lo)) return;
    const y0 = 2 + k * lh;
    const yOf = (v: number) => y0 + lh - 1 - ((v - lane.lo) / (lane.hi - lane.lo || 1)) * (lh - 2);
    ctx.fillStyle = colour;
    if (lane.kind === 'envelope') {
      const cw = (lane.toMs - lane.fromMs) / lane.width;
      for (let i = 0; i < lane.width; i++) {
        const a = lane.min[i];
        const b = lane.max[i];
        if (!(b >= a)) continue;
        const x = xOf(lane.fromMs + i * cw);
        const top = yOf(b);
        ctx.fillRect(x, top, Math.max(1, xOf(lane.fromMs + (i + 1) * cw) - x), Math.max(1, yOf(a) - top));
      }
    } else {
      for (let i = 0; i < lane.t.length; i++) ctx.fillRect(xOf(lane.t[i]), yOf(lane.v[i]), 1, 1);
    }
  });
  const a = Math.max(L.plotX, xOf(view[0]));
  const b = Math.min(L.plotX + L.plotW, xOf(view[1]));
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = ink.accent;
  ctx.fillRect(a, 0, Math.max(2, b - a), MINI_H);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = ink.accent;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(a + 0.75, 0.75, Math.max(2, b - a) - 1.5, MINI_H - 1.5);
  ctx.strokeStyle = ink.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 0.5);
  ctx.lineTo(w, 0.5);
  ctx.stroke();
}

export type DragMode = 'range' | 'exclude' | 'zoom' | 'pan';

interface Held {
  key: string;
  span: [number, number] | null;
  full: Map<string, OverviewLane>;
  view: Map<string, OverviewLane>;
}

declare global {
  interface Window {
    __inlFrames?: number[];
    __inlReplies?: number[];
    __inlOverview?: { ids: string[]; lanes: LaneInput[]; layout: OverviewLayout };
  }
}

/** V6a: the chart's traces with the pair's hidden ones (no lane) after them, for the legend and Traces ▾. */
const withAbsent = (traces: readonly ChartTrace[], absent: readonly ChartTrace[]): ChartTrace[] => (absent.length ? [...traces, ...absent] : traces.slice());

export default function Overview({ x, fullscreen, onFullscreen, pick, onPick, focus, onOpenVisits }: {
  x: InlSession;
  fullscreen: boolean;
  onFullscreen(on: boolean): void;
  /** L7b: the pick shown on the bands, a click on a band picks its visit and code, and a stretch to show. */
  pick: InlPick | null;
  onPick(p: Omit<InlPick, 'seq'>): void;
  focus: OverviewFocus | null;
  /** Enter on the canvas: the picked code's visits in the dock. */
  onOpenVisits(): void;
}) {
  const { t } = useI18n();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  // V4b-1: zoom and pan through the page's view store (wheel, tools, keys, Back/Forward), drawn from refs.
  // V4b-2: the legend of the lanes (kind `sweep`), redrawn by the frame loop while it is dragged.
  const redrawRef = useRef<(() => void) | null>(null);
  const lg = useChartLegend({ key: SWEEP_KEY, kind: 'sweep', wrap: boxRef, redraw: () => redrawRef.current?.() });
  const lgRef = useRef(lg);
  lgRef.current = lg;
  // V5b: text and arrows on the lanes (no markers: the Sweep's x is time, it has no codes to pin one to).
  const nt = useChartNotes({ key: SWEEP_KEY, wrap: boxRef, markers: false, legendSkip: lg.skip, redraw: () => redrawRef.current?.() });
  const ntRef = useRef(nt);
  ntRef.current = nt;
  const drawnView = usePlotInput({ key: SWEEP_KEY, wrap: boxRef, axes: TIME_ONLY, plainDrag: false, skip: (px, py) => lg.skip(px, py) || nt.skip(px, py) });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<DragMode>('range');
  const colourBy = useSyncExternalStore(subscribeBandColour, getBandColour, getBandColour);
  const fitValues = useSyncExternalStore(subscribeFitValues, getFitValues, getFitValues);
  const fitRef = useRef(fitValues);
  fitRef.current = fitValues;
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [loaded, setLoaded] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const zoomedRef = useRef(false);
  const miniRef = useRef<HTMLCanvasElement | null>(null);
  const miniInk = useRef<{ accent: string; line: string } | null>(null);
  // V2b (D34): with an accepted pair, A − B is the main lane and P, N and the common mode are traces to show.
  const logMetas = useMemo(() => laneMetas(x), [x]);
  // V6a: which of them are shown is the Sweep's looks (plotLooks.ts: P, N and the common mode hidden until shown), so
  // the legend and Traces ▾ are the one place; a hidden one has no lane and is listed by `absent`.
  const pairStyle = lg.style.traces;
  const traces = useMemo(() => Object.fromEntries(PAIR_TRACES.map((k) => [k, !pairStyle[k]?.hidden])) as Record<PairTrace, boolean>,
    [pairStyle]);
  const cmName = useCallback((p: string, n: string) => t('inl.ov.cm', { p, n }), [t]);
  const metas = useMemo(() => sweepLanes(x, logMetas, traces, cmName), [x, logMetas, traces, cmName]);
  const absent = useMemo(() => absentPairTraces(x, logMetas, metas, cmName), [x, logMetas, metas, cmName]);
  const key = lanesKey(x, metas);
  const runWord = useCallback((n: number) => t('inl.ov.run', { n }), [t]);
  const steps = useMemo(() => metas.map((m) => {
    const ls = laneSteps(x, m, colourBy, runWord);
    if (ls && pick && pick.log === m.src) ls.bands.marks = marksFor(ls, pick);
    return ls;
  }), [metas, x, colourBy, runWord, pick]);

  // Everything a frame reads, kept in refs so pan, zoom and hover draw without a React render.
  const held = useRef<Held>({ key: '', span: null, full: new Map(), view: new Map() });
  const viewRef = useRef<[number, number] | null>(null);
  const hoverRef = useRef<number | null>(null);
  const dragRef = useRef<{ kind: DragMode; x0: number; t0: number; lane: number; from: number; to: number; view: [number, number]; moved: boolean } | null>(null);
  // BL259: an Alt press on a lane: a split (edge −1) or an edge's merge or move, decided on release.
  const editRef = useRef<{ lane: number; edge: number; x0: number; t0: number; moved: boolean } | null>(null);
  const layoutRef = useRef<OverviewLayout | null>(null);
  const themeRef = useRef<ChartTheme | null>(null);
  const frameRef = useRef(0);
  const live = useRef({ x, metas, logMetas, steps, size, mode, absent });
  live.current = { x, metas, logMetas, steps, size, mode, absent };
  const idsRef = useRef('');
  const inflight = useRef<{ busy: boolean; again: boolean }>({ busy: false, again: false });

  const lanesFor = useCallback((): LaneInput[] => {
    const { x: xs, metas: ms, steps: st } = live.current;
    return sweepLaneInputs(xs, ms, st, held.current.full, held.current.view, t);
  }, [t]);

  const draw = useCallback(() => {
    frameRef.current = 0;
    const canvas = canvasRef.current;
    const v = viewRef.current;
    const { w, h } = live.current.size;
    if (!canvas || !v) return;
    if (w < 10 || h < 10) {
      // V1a: the Sweep tab is hidden; the export figure is kept at the print size from the whole span's columns.
      if (held.current.full.size) setFigure('overview', 'overview');
      return;
    }
    const t0 = performance.now();
    if (!themeRef.current && wrapRef.current) themeRef.current = chartTheme(wrapRef.current);
    const dpr = window.devicePixelRatio || 1;
    const W = Math.round(w * dpr);
    const H = Math.round(h * dpr);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    let lanes = lanesFor();
    const L = overviewLayout(w, h, lanes.length);
    // BL254: while zoomed, each lane's value axis fitted to the readings shown (unless Show ▾ turned it off).
    const span1 = held.current.span;
    const fitted = fitRef.current && !!span1 && v[1] - v[0] < (span1[1] - span1[0]) * MINI_ZOOMED;
    if (fitted) lanes = fitLanes(lanes, v[0], v[1], Math.max(1, Math.round(L.plotW)));
    layoutRef.current = L;
    const d = dragRef.current;
    const timed = live.current.metas.every((m) => m.timed);
    const view = laneView(viewOf(getViews(), SWEEP_KEY));
    const chart = overviewChart({
      ...sweepInput({ fromMs: v[0], toMs: v[1], timed, lanes }, themeRef.current!, w, h, view, lgRef.current.style, lgRef.current.names), hoverX: d ? null : hoverRef.current,
      drag: d && d.kind !== 'pan' && d.moved ? { fromMs: d.from, toMs: d.to, kind: d.kind } : null,
    }, L);
    const list = chart.list;
    drawnView(chart.panels, list.items);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const look = lgRef.current;
    const notes = ntRef.current;
    const { absent } = live.current;
    drawDisplayList(ctx, { ...list, items: [...list.items, ...notes.draw({ th: themeRef.current!, panels: chart.panels, traces: chart.traces, style: look.style }), ...look.draw({ ...chart, traces: withAbsent(chart.traces, absent) }, list.items, themeRef.current!)] });
    // L9a, E7a: the chart button's slot holds the Sweep (the Export tab builds the figure from its own input).
    setFigure('overview', 'overview');
    // V1a (D29): the minimap while zoomed.
    const span0 = held.current.span;
    const isZoomed = !!span0 && v[1] - v[0] < (span0[1] - span0[0]) * MINI_ZOOMED;
    if (isZoomed !== zoomedRef.current) {
      zoomedRef.current = isZoomed;
      setZoomed(isZoomed);
    }
    const mini = miniRef.current;
    if (isZoomed && span0 && mini && wrapRef.current) {
      if (!miniInk.current) {
        const cs = getComputedStyle(wrapRef.current);
        miniInk.current = { accent: cs.getPropertyValue('--pl-accent').trim() || '#0072B2', line: cs.getPropertyValue('--pl-line').trim() || '#888' };
      }
      mini.setAttribute('aria-valuenow', String(miniNow(v, span0)));
      drawMinimap(mini, L, span0, v, live.current.metas.map((m) => ({ lane: held.current.full.get(m.id), colour: m.colour })), miniInk.current);
    }
    const frames = (window.__inlFrames ??= []);
    frames.push(performance.now() - t0);
    if (frames.length > FRAME_LOG) frames.splice(0, frames.length - FRAME_LOG);
    const wrap = wrapRef.current;
    if (wrap) {
      wrap.dataset.from = String(v[0]);
      wrap.dataset.to = String(v[1]);
      wrap.dataset.plotX = String(L.plotX);
      wrap.dataset.plotW = String(L.plotW);
      wrap.dataset.lanes = String(lanes.length);
      wrap.dataset.fitted = fitted ? '1' : '0';
      wrap.dataset.edits = Object.values(live.current.x.edit.visitEdits).reduce((n, e) => n + e.length, 0).toString();
      wrap.dataset.bands = lanes.map((l) => l.bands?.startMs.length ?? 0).join(',');
      wrap.dataset.runs = lanes.map((l) => l.runs.length).join(',');
      wrap.dataset.marks = lanes.map((l) => (l.bands?.marks ? l.bands.marks.reduce((a, q) => a + (q ? 1 : 0), 0) : 0)).join(',');
      wrap.dataset.kind = lanes.map((l) => l.sources[0]?.kind ?? '').join(',');
      wrap.dataset.traces = live.current.metas.map((m) => m.trace ?? 'log').join(',');
      // V2b: the lanes as drawn (references, nothing copied), for the harness to compare with the core's values.
      window.__inlOverview = { ids: live.current.metas.map((m) => m.id), lanes, layout: L };
    }
  }, [lanesFor, drawnView]);

  const schedule = useCallback(() => {
    if (!frameRef.current) frameRef.current = requestAnimationFrame(draw);
  }, [draw]);
  redrawRef.current = schedule;
  // V4b-2: a look changed (hidden, colour, legend place): drawn again.
  useEffect(() => schedule(), [lg.style, lg.place, lg.names, fitValues, schedule]);
  // V5b: the notes changed (added, moved, selected): drawn again.
  useEffect(() => schedule(), [nt.draw, schedule]);

  /** Asks the worker for the current view's columns (one request at a time; the latest view wins). */
  const fetchView = useCallback(() => {
    const f = inflight.current;
    if (f.busy) {
      f.again = true;
      return;
    }
    const v = viewRef.current;
    const L = layoutRef.current ?? overviewLayout(live.current.size.w, live.current.size.h, live.current.metas.length);
    const ms = live.current.metas;
    if (!v || !ms.length || live.current.size.w < 10) return;
    f.busy = true;
    const k = held.current.key;
    const asked = performance.now();
    void live.current.x.overview(v[0], v[1], Math.max(1, Math.min(8192, Math.round(L.plotW))), ms.map((m) => ({ log: m.id, clock: m.clock }))).then((r) => {
      f.busy = false;
      const replies = (window.__inlReplies ??= []);
      replies.push(performance.now() - asked);
      if (replies.length > FRAME_LOG) replies.splice(0, replies.length - FRAME_LOG);
      if (r && held.current.key === k) {
        held.current.view = new Map(r.lanes.map((l) => [l.log, l]));
        schedule();
      }
      if (f.again) {
        f.again = false;
        fetchView();
      }
    });
  }, [schedule]);

  /** Draws and fetches the span `v` (kept within 20 ms and four spans); false when it is the one drawn already. */
  const applyView = useCallback((v: readonly [number, number]): boolean => {
    const span = held.current.span;
    let [a, b] = v;
    const min = 20;
    if (b - a < min) {
      const c = (a + b) / 2;
      a = c - min / 2;
      b = c + min / 2;
    }
    if (span) {
      const w = span[1] - span[0];
      if (b - a > w * 4) [a, b] = [span[0] - w * 1.5, span[1] + w * 1.5];
    }
    const cur = viewRef.current;
    if (cur && cur[0] === a && cur[1] === b) return false;
    viewRef.current = [a, b];
    schedule();
    fetchView();
    return true;
  }, [schedule, fetchView]);

  /** V4b-1: a view of the Sweep asked for here (pan mode, minimap, zoom buttons, a warning's focus) goes through the store. */
  const setView = useCallback((v: [number, number], gesture?: { tag: string; at: number }) => {
    const span = held.current.span;
    const fit = !!span && Math.abs(v[0] - span[0]) < 1e-6 && Math.abs(v[1] - span[1]) < 1e-6;
    changeView(SWEEP_KEY, setDomain(viewOf(getViews(), SWEEP_KEY), [], 'time', 'x', fit ? null : v), gesture);
    applyView(v);
  }, [applyView]);

  // The store's view (the wheel, the tools, the keys, Back and Forward) drawn: the time span, or the lanes' y only.
  useEffect(() => {
    let seen = viewOf(getViews(), SWEEP_KEY);
    return subscribeViews(() => {
      const v = viewOf(getViews(), SWEEP_KEY);
      if (v === seen) return;
      seen = v;
      const span = held.current.span;
      if (!span) return;
      const tx = v.panels.time?.x;
      if (!applyView(tx ? [tx[0], tx[1]] : span)) schedule();
    });
  }, [applyView, schedule]);

  // The whole span, read again when the logs, their parts or the shown clock change; the view kept when only the clock moved.
  useEffect(() => {
    const ms = live.current.metas;
    held.current = { key, span: held.current.span, full: new Map(), view: new Map() };
    if (!ms.length) return;
    let gone = false;
    void (async () => {
      const specs = ms.map((m) => ({ log: m.id, clock: m.clock }));
      const span = await sweepSpan(live.current.x, ms, specs);
      if (gone || !span) return;
      const full = await live.current.x.overview(span[0], span[1], SWEEP_COLUMNS, specs);
      if (gone || !full || held.current.key !== key) return;
      const ids = ms.map((m) => m.id).join('\u0000');
      // The view stays when only the clock moved and the visitor had zoomed or panned; a view showing the whole span follows it.
      const prev = held.current.span;
      const v = viewRef.current;
      const wasWhole = !prev || !v || (Math.abs(v[0] - prev[0]) < 1 && Math.abs(v[1] - prev[1]) < 1);
      const sameLogs = !wasWhole && ids === idsRef.current && v[1] > span[0] && v[0] < span[1];
      held.current.full = new Map(full.lanes.map((l) => [l.log, l]));
      held.current.span = span;
      idsRef.current = ids;
      setLoaded(true);
      if (sameLogs) {
        schedule();
        fetchView();
      } else {
        // Other logs: the Sweep starts fitted again, with no history.
        forgetView(SWEEP_KEY);
        if (!applyView(span)) {
          // The same span over other lanes: draw them and ask for their columns in view.
          schedule();
          fetchView();
        }
      }
    })();
    return () => {
      gone = true;
    };
  }, [key, schedule, fetchView, applyView]);

  useEffect(schedule, [schedule, x.edit, x.result, steps]);

  // Size and colours.
  useEffect(() => {
    const el = canvasRef.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.floor(r.width), h: Math.floor(r.height) });
    });
    ro.observe(el);
    const mo = new MutationObserver(() => {
      themeRef.current = null;
      miniInk.current = null;
      schedule();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ds-theme', 'data-theme', 'class', 'style'] });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [schedule]);
  useEffect(() => {
    schedule();
    fetchView();
  }, [size, schedule, fetchView]);
  useEffect(() => {
    if (zoomed) schedule();
  }, [zoomed, schedule]);
  useEffect(() => () => {
    cancelAnimationFrame(frameRef.current);
    setFigure('overview', null);
  }, []);

  // ── Pointer, wheel and hover ──
  const posOf = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { px: e.clientX - r.left, py: e.clientY - r.top };
  };

  const commitRange = useCallback((a: number, b: number) => {
    // The range is every log's (V2b: the same from any lane, A − B included).
    const { x: xs, logMetas: ms } = live.current;
    const timed = ms.every((m) => m.timed);
    const selections = { ...xs.edit.selections };
    for (const m of ms) {
      const cur = selections[m.id] ?? EMPTY_SELECTION;
      selections[m.id] = { ...cur, fromMs: ownTime(a, m.clock, m.first), toMs: ownTime(b, m.clock, m.first) };
    }
    const multi = new Date(a).toDateString() !== new Date(b).toDateString();
    xs.commit(t('inl.undo.range', { from: clockText(a, timed, multi), to: clockText(b, timed, multi) }), { ...xs.edit, selections });
  }, [t]);

  const commitExclusion = useCallback((a: number, b: number, lane: number) => {
    // A stretch of a lane leaves out its logs' readings (V2b: both of the pair from A − B or the common mode).
    const { x: xs, metas: lanes, logMetas: ms } = live.current;
    const timed = ms.every((m) => m.timed);
    const selections = { ...xs.edit.selections };
    const which = lane >= 0 && lanes[lane] ? ms.filter((m) => lanes[lane].logs.includes(m.id)) : ms;
    for (const m of which) {
      const cur = selections[m.id] ?? EMPTY_SELECTION;
      selections[m.id] = { ...cur, exclusions: [...cur.exclusions, [ownTime(a, m.clock, m.first), ownTime(b, m.clock, m.first)]] };
    }
    const what = `${which.map((m) => m.name).join(', ')} ${clockText(a, timed, false)} – ${clockText(b, timed, false)}`;
    xs.commit(t('inl.undo.exclude', { what }), { ...xs.edit, selections });
  }, [t]);

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const v = viewRef.current;
    const L = layoutRef.current;
    if (!v || !L || e.button !== 0) return;
    const { px, py } = posOf(e);
    // BL259: Alt on a log's lane edits its visits: on an edge a merge (click) or a move (drag), else a split.
    if (e.altKey) {
      const k = laneAt(L, py);
      const st = live.current.steps[k];
      if (editableLane(live.current.metas[k]) && st) {
        const tm = timeOfX(L, v[0], v[1], px);
        editRef.current = { lane: k, edge: edgeAtPx(st, L, v, px), x0: px, t0: tm, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
        e.preventDefault();
        hideTip();
        return;
      }
    }
    const kind: DragMode = e.shiftKey ? 'exclude' : live.current.mode;
    const t0 = timeOfX(L, v[0], v[1], px);
    dragRef.current = { kind, x0: px, t0, lane: laneAt(L, py), from: t0, to: t0, view: [v[0], v[1]], moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
    hideTip();
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const { px, py } = posOf(e);
    const d = dragRef.current;
    const L = layoutRef.current;
    const ed = editRef.current;
    if (ed && L) {
      if (Math.abs(px - ed.x0) >= 4) ed.moved = true;
      // The moved edge's place is the hover line.
      if (ed.edge >= 0) {
        hoverRef.current = Math.max(L.plotX, Math.min(L.plotX + L.plotW, px));
        schedule();
      }
      return;
    }
    edgeCursor(e.currentTarget, e.altKey, px, py);
    if (d && L) {
      if (Math.abs(px - d.x0) >= 4) d.moved = true;
      if (d.kind === 'pan') {
        const dt = ((px - d.x0) / L.plotW) * (d.view[1] - d.view[0]);
        setView([d.view[0] - dt, d.view[1] - dt], { tag: 'ov-pan', at: e.timeStamp });
      } else {
        d.to = timeOfX(L, d.view[0], d.view[1], Math.max(L.plotX, Math.min(L.plotX + L.plotW, px)));
        schedule();
      }
      return;
    }
    hoverRef.current = px;
    showTip(px, py);
    schedule();
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const ed = editRef.current;
    editRef.current = null;
    if (ed) {
      endEdit(ed, posOf(e).px);
      return;
    }
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (!d.moved && d.kind !== 'pan') pickAt(d.t0, d.lane);
    if (d.kind !== 'pan' && d.moved) {
      const a = Math.min(d.from, d.to);
      const b = Math.max(d.from, d.to);
      if (d.kind === 'range') commitRange(a, b);
      // K13b (BL453): the Zoom mode's drag is a view of the stretch (Back gives the view before), no edit.
      else if (d.kind === 'zoom') setView([a, b], { tag: 'ov-zoom', at: e.timeStamp });
      else commitExclusion(a, b, d.lane);
    }
    schedule();
  };

  /** BL259: the Alt press released: a split where it was, an edge merged (no move) or moved to the release. */
  function endEdit(ed: { lane: number; edge: number; x0: number; t0: number; moved: boolean }, px: number) {
    const v = viewRef.current;
    const L = layoutRef.current;
    const m = live.current.metas[ed.lane];
    const st = live.current.steps[ed.lane];
    hoverRef.current = null;
    schedule();
    if (!v || !L || !editableLane(m) || !st) return;
    const xs = live.current.x;
    if (ed.edge >= 0) {
      if (!ed.moved) mergeVisit(xs, t, m, st, ed.edge);
      else moveEdge(xs, t, m, st, ed.edge, laneOwn(m, timeOfX(L, v[0], v[1], Math.max(L.plotX, Math.min(L.plotX + L.plotW, px)))));
      return;
    }
    if (ed.moved) return;
    const i = visitIndexAt(st, ed.t0);
    if (i >= 0) splitVisit(xs, t, m, st, i, laneOwn(m, ed.t0));
  }

  /** BL259: with Alt held, the cursor tells an edge (move or merge) from a visit (split) on a log's lane. */
  function edgeCursor(c: HTMLCanvasElement, alt: boolean, px: number, py: number) {
    const v = viewRef.current;
    const L = layoutRef.current;
    const k = L ? laneAt(L, py) : -1;
    const cur = alt && v && L && editableLane(live.current.metas[k]) ? editCursor(live.current.steps[k], L, v, px) : '';
    if (c.style.cursor !== cur) c.style.cursor = cur;
  }

  /** A click on a lane picks the visit under it and its code (BL252). */
  function pickAt(tm: number, k: number) {
    const st: LaneSteps | null = live.current.steps[k];
    const m = live.current.metas[k];
    if (!st || !m) return;
    const b = st.bands;
    const i = lowerBound(b.endMs, b.endMs.length, tm);
    if (i >= b.startMs.length || b.startMs[i] > tm) return;
    const a = st.levels.visits[i];
    const vis = st.steps.visits[i];
    const code = a && a.level >= 0 ? st.levels.levels[a.level]?.code ?? null : null;
    onPick({ log: m.src, code, visitMs: (vis.startMs + vis.endMs) / 2, run: a && a.run >= 0 ? a.run : null });
  }

  // L7b: a warning or a table's "Show" zooms to a stretch of one log (its own clock → the reference clock).
  useEffect(() => {
    if (!focus) return;
    const m = live.current.metas.find((q) => q.src === focus.log);
    if (!m) return;
    setView([refTime(focus.fromMs, m.clock, m.first), refTime(focus.toMs, m.clock, m.first)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.seq]);

  const onLeave = () => {
    hoverRef.current = null;
    hideTip();
    schedule();
  };

  function hideTip() {
    if (tipRef.current) tipRef.current.hidden = true;
  }

  function showTip(px: number, py: number) {
    const tip = tipRef.current;
    const v = viewRef.current;
    const L = layoutRef.current;
    if (!tip || !v || !L) return;
    const k = laneAt(L, py);
    const ms = live.current.metas;
    if (k < 0 || !ms[k] || px < L.plotX || px > L.plotX + L.plotW) {
      tip.hidden = true;
      return;
    }
    const m = ms[k];
    const tm = timeOfX(L, v[0], v[1], px);
    const lines = [`${m.name} · ${clockText(tm, m.timed, false)}`];
    const src = [held.current.view.get(m.id), held.current.full.get(m.id)].find((q) => q && q.fromMs <= tm && q.toMs > tm);
    if (src) {
      if (src.kind === 'points') {
        const i = Math.min(src.t.length - 1, lowerBound(src.t, src.t.length, tm));
        const j = i > 0 && Math.abs(src.t[i - 1] - tm) < Math.abs(src.t[i] - tm) ? i - 1 : i;
        if (j >= 0 && src.v[j] === src.v[j]) lines.push(`${voltText(src.v[j])}${src.flagged[j] ? ` · ${t('inl.ov.hoverFlagged', { n: 1 })}` : ''}`);
      } else {
        const c = Math.floor(((tm - src.fromMs) / (src.toMs - src.fromMs)) * src.width);
        const a = src.min[c];
        const b = src.max[c];
        if (a === a) lines.push(`${a === b ? voltText(a) : `${voltText(a)} … ${voltText(b)}`}${src.flagged[c] ? ` · ${t('inl.ov.hoverFlagged', { n: src.flagged[c] })}` : ''}`);
      }
    }
    const st: LaneSteps | null = live.current.steps[k];
    const pairDiff = parsePairLaneId(m.id)?.kind === 'diff';
    if (st) {
      const b = st.bands;
      const i = lowerBound(b.endMs, b.endMs.length, tm);
      if (i < b.startMs.length && b.startMs[i] <= tm) {
        const a = st.levels.visits[i];
        const code = a && a.level >= 0 ? st.levels.levels[a.level]?.code : undefined;
        const vis = st.steps.visits[i];
        // K9 (BL424): on A − B, the paired visit's difference, its SE and its code instead of P's visit level.
        const pv = pairedVisitOf(live.current.x, m.id, i);
        if (pv) lines.push(`${t('inl.ov.hoverVisit', { n: i + 1 })}${Number.isFinite(pv.code) ? ` · ${t('inl.ov.hoverCode', { code: pv.code })}` : ''} · ${inUnitOf(logUnit(live.current.x, live.current.x.pairKey?.split('|')[0] ?? ''), t('inl.ov.hoverDiff', { d: voltText(pv.diff), se: voltText(pv.diffSe) }))}`);
        else if (pairDiff) lines.push(`${t('inl.ov.hoverVisit', { n: i + 1 })} · ${t('inl.ov.hoverUnpaired')}`);
        else lines.push(`${t('inl.ov.hoverVisit', { n: i + 1 })}${code !== undefined ? ` · ${t('inl.ov.hoverCode', { code })}` : ''} · ${inUnitOf(logUnit(live.current.x, m.id), voltText(vis.mean))}`);
      } else lines.push(t('inl.ov.hoverNoVisit'));
    }
    tip.textContent = lines.join('\n');
    tip.hidden = false;
    const left = px + 14 + 220 > L.plotX + L.plotW ? Math.max(0, px - 14 - 220) : px + 14;
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(Math.max(0, py - 10))}px)`;
  }

  // V1a (D29): a press or drag on the minimap centres the view there, keeping its width.
  const miniPan = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const v = viewRef.current;
    const span = held.current.span;
    const L = layoutRef.current;
    if (!v || !span || !L) return;
    const r = e.currentTarget.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left - L.plotX) / L.plotW));
    const c = span[0] + f * (span[1] - span[0]);
    const half = (v[1] - v[0]) / 2;
    setView([c - half, c + half], { tag: 'ov-minimap', at: e.timeStamp });
  };
  // K8 (BL416): ←/→ on the focused minimap move the view a tenth of its width (Shift: a whole width), Home and End to
  // the span's ends; the view keeps its width and stays inside the span.
  const miniKey = (e: ReactKeyboardEvent<HTMLCanvasElement>) => {
    const v = viewRef.current;
    const span = held.current.span;
    if (!v || !span || e.ctrlKey || e.metaKey || e.altKey) return;
    const w = v[1] - v[0];
    let a: number;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') a = v[0] + (e.key === 'ArrowRight' ? 1 : -1) * w * (e.shiftKey ? 1 : 0.1);
    else if (e.key === 'Home') a = span[0];
    else if (e.key === 'End') a = span[1] - w;
    else return;
    e.preventDefault();
    a = Math.max(span[0], Math.min(span[1] - w, a));
    setView([a, a + w], { tag: 'ov-minimap', at: e.timeStamp });
  };


  return (
    <section className={s.overview} ref={wrapRef} data-testid="inl-overview" data-fullscreen={fullscreen ? '' : undefined} aria-label={t('inl.ov.title')}>
      <OverviewBar
        x={x}
        metas={logMetas}
        mode={mode}
        onMode={setMode}
        fullscreen={fullscreen}
        onFullscreen={onFullscreen}
      />
      <div ref={boxRef} className={s.canvasBox} data-busy={x.busy ? '' : undefined}>
        <canvas
          ref={canvasRef}
          className={s.canvas}
          data-testid="inl-overview-canvas"
          data-mode={mode}
          role="img"
          aria-label={t('inl.ov.chart')}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={onLeave}
          tabIndex={0}
          aria-keyshortcuts="ArrowLeft ArrowRight Enter Escape S M [ ]"
          onKeyDown={(e) => {
            // BL259: with a visit picked on a log's lane, S splits it at its middle, M merges it with the next, [ and ] move its end.
            if (pick && pick.visitMs !== null && !e.ctrlKey && !e.metaKey && !e.altKey) {
              const k = live.current.metas.findIndex((m) => m.src === pick.log && editableLane(m));
              const st = live.current.steps[k];
              const i = st ? visitAt(st.steps.visits, pick.visitMs) : -1;
              if (st && i >= 0 && visitKey(live.current.x, t, live.current.metas[k], st, i, e)) {
                e.preventDefault();
                return;
              }
            }
            // L7b (BL252): with a code picked, the arrow keys step to the next code and Enter opens its visits.
            if (!pick || pick.code === null) return;
            if (e.key === 'Enter') onOpenVisits();
            else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              const k = live.current.metas.findIndex((m) => m.src === pick.log);
              const codes = (live.current.steps[k]?.levels.levels ?? []).map((q) => q.code).sort((a, b) => a - b);
              const at = codes.indexOf(pick.code);
              const next = codes[Math.max(0, Math.min(codes.length - 1, at + (e.key === 'ArrowRight' ? 1 : -1)))];
              if (next !== undefined && next !== pick.code) onPick({ log: pick.log, code: next, visitMs: null, run: null });
            } else return;
            e.preventDefault();
          }}
        />
        <div ref={tipRef} className={s.tip} hidden data-testid="inl-overview-tip" />
        {!loaded && <div className={s.loading}>{t('inl.ov.loading')}</div>}
        {x.busy && loaded && <div className={s.busy}>{t('inl.ov.busy')}</div>}
      </div>
      {lg.popover}
      {nt.overlay}
      {zoomed && (
        <canvas
          ref={miniRef}
          className={s.minimap}
          data-testid="inl-ov-minimap"
          role="slider"
          tabIndex={0}
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={miniNow(viewRef.current, held.current.span)}
          aria-keyshortcuts="ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight Home End"
          aria-label={t('inl.ov.minimap')}
          title={t('inl.ov.minimap')}
          onKeyDown={miniKey}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            miniPan(e);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) miniPan(e);
          }}
        />
      )}
    </section>
  );
}

export type { LaneMeta };
