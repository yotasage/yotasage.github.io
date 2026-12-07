import { IconUploadCloud as UploadCloud } from './PlotterIcons';
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { SendFft } from './useSendFft';
import { createCursorAtPointer } from '../../lib/plotter/cursors';
import { ExtremumDirection, ExtremumKind } from '../../lib/plotter/extrema';
import { renderPlotOverlayCanvas } from '../../lib/plotter/engine';
import { laneTagsText, layoutLaneTags, linkedLanesOf, type CursorValues } from '../../lib/plotter/linkedCursors';
import { BADGE_FONT } from '../../lib/plotter/render/badges';
import { layoutOfSnapshot } from '../../lib/plotter/render/snapshot';
import { loadPlotFontsInDocument } from '../../lib/plotter/render/fonts';
import {
  AxisTextHit,
  SnappedPoint,
  findSubplotAtPx,
} from '../../lib/plotter/interaction';
import type { PlotLayout } from '../../lib/plotter/layout';
import {
  ArrowDraft,
  CanvasOverlayState,
  SelectedCanvasItem,
  SnapGuidesOverlay,
  SpanDraft,
  TraceDragOverlay,
} from '../../lib/plotter/overlayRenderer';
import {
  type SiteShade,
  CursorSnapMode,
  CursorState,
  FigureConfig,
  InteractionTool,
  PlotMarker,
  formatEng,
  resolvePlotTheme,
} from '../../lib/plotter/types';
import { zoomAround } from '../../lib/plotter/wheel';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';
import type { AxisPopoverState } from './AxisPopover';
import type { CanvasMenuState } from './CanvasContextMenu';
import type { LaneBox } from './EyeLanesStage';
import { AxisPopover, CanvasContextMenu, ClockChip, EyeLanesStage, EyeUiStage, SpecStage, LayoutChip, FloatingSelectionBar, ItemTextEditor, MeasureChips, preloadItemTextEditor } from './lazy';
import type { ChipBox } from './MeasureChips';
import type { InsetBox } from './SpecStage';
import type { ClockControls } from './useClockTime';
import type { AlignControls } from './useAlign';
import type { LayoutControls } from './useLayoutChoice';
import { clockOrigin, formatXValue } from '../../lib/plotter/clock';
import { dayMarks } from '../../lib/plotter/dayMarks';
import type { RangeScope } from './useAnalysisResults';
import OverviewMinimap from './OverviewMinimap';
import { usePlotCanvasPointer } from './usePlotCanvasPointer';
import { useCanvasTouch } from './useCanvasTouch';
import { useCanvasKeyboard } from './useCanvasKeyboard';
import { useItemTextEdit } from './useItemTextEdit';
import { useRegisterActions, type PlotActionsRef } from './usePlotKeys';
import { usePlotWheel } from './usePlotWheel';
import { useFitY } from './useFitY';
import type { PlotHostLink } from './usePlotHost';
import { hoverAt, markerAt, presentMoved, snapPointOf } from './pointerHover';
import type { StageHistory } from './usePlotterSession';
import type { HistoryLabel } from '../../lib/plotter/history';
import type { PageTrace } from '../../lib/plotter/traceResolve';

interface PlotCanvasStageProps {
  /** The data host: base frames are drawn by its core and presented here (P3c1). */
  plotHost: PlotHostLink;
  traces: PageTrace[];
  /** The current trace (lib/plotter/currentTrace.ts): the cursor dots and the pointer's snap use it (F2 fix). */
  activeTrace: PageTrace | null;
  selectedItem: SelectedCanvasItem | null;
  selectedItems: SelectedCanvasItem[];
  figure: FigureConfig;
  cursors: CursorState;
  xUnit: string;
  isSiteDark: SiteShade;
  /** Undo, redo, zoom history, the D37 status line and flash, and the drag sink (usePlotterSession.ts). */
  history: StageHistory;
  /** The active canvas tool and fullscreen, kept by the page (usePlotterController) so the toolbar can live in any region (U1a). */
  tool: InteractionTool;
  onToolChange: Dispatch<SetStateAction<InteractionTool>>;
  isFullscreen: boolean;
  onFullscreenChange: Dispatch<SetStateAction<boolean>>;
  /** The Inspector's text field, focused by the canvas's text tool. */
  onSelectTrace: (id: string) => void;
  onToggleTraceVisibility: (traceId: string, soloAlt?: boolean) => void;
  onSelectItem: (item: SelectedCanvasItem | null, additive?: boolean) => void;
  onDeleteSelectedItems: () => void;
  onDuplicateSelected: () => void;
  onJumpMarkerExtremum: (markerId: string, direction: ExtremumDirection, kind: ExtremumKind) => void;
  onMoveTraceToSubplot: (traceId: string, targetSubplot: number) => void;
  onUpdateFigure: (patch: Partial<FigureConfig>, label?: HistoryLabel) => void;
  onUpdateCursors: (patch: Partial<CursorState>) => void;
  /** The floating bar's swatch: opens the Inspector's colour list for the selection (U2b). */
  onOpenInspectorColor: () => void;
  /** On a phone (U5a): the floating bar offers the Inspector sheet with the selection's settings. */
  onOpenInspector?: () => void;
  /** Enter on a selected canvas item (U6a): the Inspector opens on it and takes the focus. */
  onInspectSelection: () => void;
  onHideTrace: (traceId: string) => void;
  onResetZoom: () => void;
  onCopyPng: () => void;
  onOpenShortcuts: () => void;
  /** The key table's actions (X3a): the stage registers its own. */
  actions: PlotActionsRef;
  /** A plain wheel over the plot (D38): the status line shows how to zoom and pan. */
  onWheelHint: () => void;
  /** A short status line note by its i18n key (O1a: nothing to fit). */
  onNotice?: (key: string) => void;
  onDropFiles: (files: FileList | File[]) => void;
  onPinPeaks: () => void;
  onShadeAB: () => void;
  hasFollowShade: boolean;
  onToggleFollowShade: () => void;
  onAnnotateRiseTime: () => void;
  /** Send to FFT (O1d-2): the context menu's Quick and Advanced items. */
  sendFft: SendFft;
  /** The measurement range of the dock, which the chips on the plot share (U4b). */
  rangeScope: RangeScope;
  /** Opens a measurement chip's measurement in the dock's Measurements tab. */
  onOpenMeasure: (meas: string) => void;
  /** O2c: a change the page makes on its own (the eye's measured UI), part of the edit before it. */
  onAmendFigure: (patch: Partial<FigureConfig>) => void;
  /** N10: a click on a decoder's ribbon. */
  onPacketHit?: (hit: { decoderId: string; t: number; tol: number }) => void;
  /** O4a: clock time on X (the chip on the plot and the right-click menu's X axis items). */
  clock?: ClockControls;
  /** O4b: the lane layout chip (LayoutChip.tsx). */
  layoutChoice?: LayoutControls;
  /** N4b: the right-click menu's Align to…, Reset alignment and Add difference. */
  align?: AlignControls;
}

/** O4a: the width the clock chip (ClockChip.tsx) takes from the measurement chips' row. */
const CLOCK_CHIP_RESERVE = 132;
/** O4b: the width the layout chip (LayoutChip.tsx) takes from the row, left of the clock chip. */
const LAYOUT_CHIP_RESERVE = 128;
/** The row the measurement chips take at the plot's bottom (20 px chips, 6 px margin, 4 px air), kept clear by the floating bar. */
const CHIP_ROW_PX = 30;
/** The chips' row in the phone layout (U5a), where every control is a 40 px touch target; `onOpenInspector` is given only there. */
const CHIP_ROW_PHONE_PX = 44;

export default function PlotCanvasStage({
  plotHost,
  traces,
  activeTrace,
  selectedItem,
  selectedItems,
  figure,
  cursors,
  xUnit,
  isSiteDark,
  history,
  tool,
  onToolChange: setTool,
  isFullscreen,
  onFullscreenChange: setIsFullscreen,
  onSelectTrace,
  onToggleTraceVisibility,
  onSelectItem,
  onDeleteSelectedItems,
  onDuplicateSelected,
  onJumpMarkerExtremum,
  onMoveTraceToSubplot,
  onUpdateFigure,
  onUpdateCursors,
  onOpenInspectorColor,
  onOpenInspector,
  onInspectSelection,
  onHideTrace,
  onResetZoom,
  onCopyPng,
  onOpenShortcuts,
  actions,
  onWheelHint,
  onNotice,
  onDropFiles,
  onPinPeaks,
  onShadeAB,
  hasFollowShade,
  onToggleFollowShade,
  sendFft,
  rangeScope,
  onOpenMeasure,
  onAmendFigure,
  onPacketHit,
  clock,
  layoutChoice,
  align,
}: PlotCanvasStageProps) {
  // The current trace's id (F2 fix): the overlay, the cursor dots and the pointer's snap name the trace the Inspector,
  // the trace list and the status line name, also when the chosen trace was removed.
  const selectedTraceId = activeTrace?.config.id ?? null;
  const { t } = useI18n();
  // Wheel, pinch and minimap moves: the view follows at once, one zoom history entry once they pause (B2b).
  const nudge = history.drag.nudge;
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [chipBox, setChipBox] = useState<ChipBox | null>(null);
  // N5: the eye's lanes when there are several (each lane's chips and busy note sit in its own box).
  const [eyeLaneBoxes, setEyeLaneBoxes] = useState<LaneBox[] | null>(null);
  // N7b: the FFT inset's box and frequency axis (the harmonic marks, SpecStage.tsx).
  const [insetBox, setInsetBox] = useState<InsetBox | null>(null);
  const hoverSamplesRef = useRef<ReadonlyArray<{ traceId: string; y: number; digitalValue?: string }> | null>(null);
  const layoutRef = useRef<PlotLayout<PageTrace> | null>(null);
  const hoverPxRef = useRef<{ x: number; y: number } | null>(null);
  const hoveredTraceRef = useRef<{ id: string; label: string } | null>(null);
  // The hovered trace's emphasis is drawn by the base layer (P3b1); it is redrawn when the hovered trace changes.
  const [baseHoverId, setBaseHoverId] = useState<string | null>(null);
  const baseHoverIdRef = useRef<string | null>(null);
  // The plot's self-hosted faces are loaded before the first plot is drawn or measured (F51).
  const [fontsReady, setFontsReady] = useState(false);
  useEffect(() => {
    let live = true;
    void loadPlotFontsInDocument(document.fonts).then(() => {
      if (live) setFontsReady(true);
    });
    return () => {
      live = false;
    };
  }, []);
  const markerPreviewRef = useRef<SnappedPoint | null>(null);
  const cursorSamplesRef = useRef<CanvasOverlayState['cursorSamples']>(null);
  // N3: every visible analog trace's values at A and B (the core's cursor rows), for the linked lanes' tags.
  const cursorRowsRef = useRef<CursorValues[] | null>(null);
  const scheduleOverlayRedrawRef = useRef(() => {});
  const hoveredDividerYRef = useRef<number | null>(null);
  const zoomBoxRef = useRef<{ x0: number; y0: number; x1: number; y1: number; xOnly?: boolean } | null>(null);
  const arrowDraftRef = useRef<ArrowDraft | null>(null);
  const spanDraftRef = useRef<SpanDraft | null>(null);
  const snapGuidesRef = useRef<SnapGuidesOverlay | null>(null);
  const traceDragRef = useRef<TraceDragOverlay | null>(null);
  const rafRef = useRef<number | null>(null);
  const dragDepthRef = useRef(0);

  const [canvasSize, setCanvasSize] = useState({ width: 880, height: 520 });
  const [cursorStyle, setCursorStyle] = useState<string>('default');
  const [contextMenu, setContextMenu] = useState<CanvasMenuState | null>(null);
  const [axisPopover, setAxisPopover] = useState<AxisPopoverState | null>(null);
  const [inlineEdit, setInlineEdit] = useState<AxisTextHit | null>(null);
  const [inlineEditVal, setInlineEditVal] = useState('');
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  const snapMode: CursorSnapMode = cursors.snapMode ?? 'free';

  const cycleSnapMode = useCallback(() => {
    const order: CursorSnapMode[] = ['free', 'selected', 'closest'];
    const next = order[(order.indexOf(snapMode) + 1) % order.length];
    onUpdateCursors({ snapMode: next });
  }, [snapMode, onUpdateCursors]);

  // Observe fluid CSS viewport container directly (no 540px ceiling)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.max(160, Math.floor(el.clientWidth));
      const h = Math.max(120, Math.floor(el.clientHeight));
      setCanvasSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };
    // While a pointer gesture runs on the canvas, a change of the stage's size (the inline bar of the item just
    // selected appears under it, U1b's shell lets the canvas flex) waits for the pointer's release, so the gesture
    // keeps the frame it started on; the canvas keeps its pixel size meanwhile (clipped by the viewport).
    let held = false;
    let pending = false;
    const onResize = () => { if (held) pending = true; else update(); };
    const down = () => { held = true; };
    const up = () => { held = false; if (pending) { pending = false; update(); } };
    update();
    const ro = new ResizeObserver(onResize);
    ro.observe(el);
    el.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('resize', onResize);
    return () => {
      ro.disconnect();
      el.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      window.removeEventListener('resize', onResize);
    };
  }, [isFullscreen]);

  // Layer 2 (Overlay) redraw scheduled on requestAnimationFrame
  const drawOverlayNow = useCallback(() => {
    const overlayCanvas = overlayCanvasRef.current;
    const layout = layoutRef.current;
    if (!overlayCanvas || !layout) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ctx = overlayCanvas.getContext('2d');
    if (!ctx) return;
    const hoverId = hoveredTraceRef.current?.id ?? null;
    if (hoverId !== baseHoverIdRef.current) {
      baseHoverIdRef.current = hoverId;
      setBaseHoverId(hoverId);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const hoverPx = hoverPxRef.current;
    // N3: each linked lane's values at A and B (linkedCursors.ts), placed with the badges' font.
    ctx.font = BADGE_FONT;
    const rows = cursorRowsRef.current;
    const laneTags = cursors.enabled && cursors.laneValues !== false && rows ? layoutLaneTags(layout, rows, cursors, resolvePlotTheme(figure.theme, isSiteDark), (s) => ctx.measureText(s).width) : [];
    const lt = laneTagsText(laneTags);
    if (overlayCanvas.dataset.lanetags !== lt) overlayCanvas.dataset.lanetags = lt;
    const badges = renderPlotOverlayCanvas(ctx, layout, traces, figure, cursors, {
      hoverPx,
      hoverSamples: hoverPx ? hoverSamplesRef.current : null,
      zoomBox: zoomBoxRef.current,
      selectedTraceId,
      selectedItem,
      selectedItems: history.flash.length > 0 ? [...selectedItems, ...history.flash] : selectedItems,
      markerPreview: tool === 'marker' ? markerPreviewRef.current : null,
      cursorSamples: cursorSamplesRef.current,
      laneTags,
      arrowDraft: arrowDraftRef.current,
      spanDraft: spanDraftRef.current,
      snapGuides: snapGuidesRef.current,
      traceDrag: traceDragRef.current,
      hoveredDividerY: hoveredDividerYRef.current,
      xUnit,
      isSiteDark,
    });
    // The badges' values and boxes for the harness and assistive tech reading the canvas (U4b).
    const said = badges.map((b) => `${b.axis}|${b.of}|${b.text}|${Math.round(b.x)}|${Math.round(b.y)}|${Math.round(b.w)}|${b.bg}`).join(';');
    if (overlayCanvas.dataset.badges !== said) overlayCanvas.dataset.badges = said;
    // O4a: the X tick labels, for the harness (clock time or seconds).
    const xt = layout.xDomain.ticks.map((tk) => tk.label).join('|');
    if (overlayCanvas.dataset.xticks !== xt) overlayCanvas.dataset.xticks = xt;
    // O4b: the day marks the scene draws (the same rule), for the harness.
    const dm = figure.xDayMarks === false ? '' : dayMarks(layout.xDomain.min, layout.xDomain.max, layout.xDomain.timeOrigin).map((m) => m.label).join('|');
    if (overlayCanvas.dataset.daymarks !== dm) overlayCanvas.dataset.daymarks = dm;
  }, [traces, figure, cursors, selectedTraceId, selectedItem, selectedItems, history.flash, tool, xUnit, isSiteDark]);

  // The snap dots' samples from the core's `cursors` query (P3c2), asked when the cursors or the traces change.
  // N3: with linked lanes (two or more analog lanes) it also asks every visible analog trace's values (the rows).
  const linked = linkedLanesOf(traces, figure).length > 0;
  useEffect(() => {
    const snap = cursors.snapMode ?? 'free';
    if (!cursors.enabled) return;
    const msg = { a: cursors.a, b: cursors.b, aTraceId: cursors.aTraceId ?? null, bTraceId: cursors.bTraceId ?? null, snapMode: snap, activeTraceId: selectedTraceId, rows: linked };
    void plotHost.cursorQuery.ask('overlay', msg).then((r) => {
      if (!r) return;
      cursorSamplesRef.current = { a: r.a, b: r.b };
      cursorRowsRef.current = linked ? r.rows : null;
      scheduleOverlayRedrawRef.current();
    });
  }, [plotHost, cursors, traces, selectedTraceId, linked]);

  // Ref holds latest drawOverlayNow so Layer 1 (base canvas) NEVER re-renders on overlay-only changes
  const drawOverlayNowRef = useRef(drawOverlayNow);
  drawOverlayNowRef.current = drawOverlayNow;

  const scheduleOverlayRedraw = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      drawOverlayNowRef.current();
    });
  }, []);
  scheduleOverlayRedrawRef.current = scheduleOverlayRedraw;

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Resize backing stores ONLY when canvasSize changes
  useEffect(() => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(canvasSize.width * dpr);
    const ph = Math.round(canvasSize.height * dpr);
    for (const ref of [baseCanvasRef, overlayCanvasRef]) {
      const c = ref.current;
      if (c && (c.width !== pw || c.height !== ph)) {
        c.width = pw;
        c.height = ph;
      }
    }
  }, [canvasSize]);

  // Only tie base-canvas re-render to cursor values when Mini-FFT uses the A↔B cursor window
  const miniFftCursorKey =
    figure.miniFft?.enabled && figure.miniFft.window === 'cursors' && cursors.enabled
      ? `${cursors.a}:${cursors.b}`
      : '';
  const cursorsRef = useRef(cursors);
  cursorsRef.current = cursors;

  // Layer 1 (Base Plot): drawn by the data host's core (P3c1) and presented here with the overlay on the frame's layout.
  // A new frame is asked for ONLY when traces, figure, canvasSize, site theme, Mini-FFT cursor window or hovered trace
  // changes; the host keeps one in flight and sends the newest request when it returns.
  // Inline editing of text boxes, arrow labels and marker labels (X3b): one undo entry per edit.
  const itemText = useItemTextEdit(figure);
  const itemFieldRef = useRef<HTMLTextAreaElement | null>(null);
  const itemCommitRef = useRef<(() => void) | null>(null);
  const keyboard = useCanvasKeyboard({
    layoutRef, figure, cursors, selectedItem, xUnit, drag: history.drag, t,
    onSelectItem, onUpdateCursors, onInspect: onInspectSelection, onEditText: (item) => itemText.open(item),
  });
  const tracesRef = useRef(traces);
  tracesRef.current = traces;
  useEffect(() => {
    plotHost.setPresenter((image, snap, moved) => {
      const canvas = baseCanvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0);
      const layout = layoutOfSnapshot(snap, new Map(tracesRef.current.map((tr) => [tr.config.id, tr])));
      // During a gesture the last frame is moved to the current X view until its own frame arrives (P3c2); the
      // overlay is drawn on the current view, so cursors and the moved traces agree.
      if (moved) presentMoved(ctx, image, layout, moved.from, moved.to, image.width / Math.max(1, snap.width));
      layoutRef.current = layout;
      drawOverlayNowRef.current();
      keyboard.refreshSummary();
      // The plot area of the lowest time lane, where the measurement chips sit (changes only with the layout).
      const lanes = layout.subplots.filter((sp) => sp.kind !== 'fft');
      const lane = lanes[lanes.length - 1];
      const box = lane ? { left: lane.x, bottom: lane.y + lane.height, width: lane.width } : null;
      setChipBox((prev) => (prev && box && prev.left === box.left && prev.bottom === box.bottom && prev.width === box.width) || prev === box ? prev : box);
      const eb = layout.isEye && lanes.length > 1 ? lanes.map((sp) => ({ left: sp.x, top: sp.y, bottom: sp.y + sp.height, width: sp.width, traceId: sp.traces[0]?.config.id ?? null })) : null;
      setEyeLaneBoxes((prev) => (JSON.stringify(prev) === JSON.stringify(eb) ? prev : eb));
      const fft = layout.subplots.find((sp) => sp.kind === 'fft');
      const ib = fft?.fftXDomain ? { x: fft.x, y: fft.y, width: fft.width, height: fft.height, f: fft.fftXDomain } : null;
      setInsetBox((p) => (p && ib && p.x === ib.x && p.y === ib.y && p.width === ib.width && p.height === ib.height && p.f.min === ib.f.min && p.f.max === ib.f.max) || p === ib ? p : ib);
    });
    return () => plotHost.setPresenter(null);
  }, [plotHost]);
  // View jumps animate over --pl-dur (0 with reduced motion, the tokens); a pointer press or a wheel on the stage (the
  // canvas and the minimap) ends one at once. Read when asked: the stage's element may mount after this effect.
  useEffect(() => {
    plotHost.animDuration = () => {
      const el = wrapRef.current;
      if (!el) return 0;
      const v = getComputedStyle(el).getPropertyValue('--pl-dur').trim();
      const n = parseFloat(v);
      return Number.isFinite(n) ? (v.endsWith('ms') ? n : n * 1000) : 0;
    };
    const stop = (e: Event) => {
      const area = wrapRef.current?.parentElement;
      if (area && e.target instanceof Node && area.contains(e.target)) plotHost.cancelAnimation();
    };
    window.addEventListener('pointerdown', stop, true);
    window.addEventListener('wheel', stop, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', stop, true);
      window.removeEventListener('wheel', stop, true);
      plotHost.animDuration = () => 0;
    };
  }, [plotHost]);
  useEffect(() => {
    if (!fontsReady) return;
    plotHost.requestFrame({
      size: { w: canvasSize.width, h: canvasSize.height },
      dpr: Math.min(window.devicePixelRatio || 1, 2),
      hoveredTraceId: baseHoverId,
      cursors: cursorsRef.current,
    });
  }, [plotHost, traces, figure, canvasSize, isSiteDark, miniFftCursorKey, baseHoverId, fontsReady]);

  // Layer 2 redraw on overlay state updates
  useEffect(() => {
    drawOverlayNow();
  }, [drawOverlayNow]);

  // The wheel (X3a, D38): every action needs a modifier; a plain wheel shows the hint (usePlotWheel.ts).
  usePlotWheel({ canvasRef: overlayCanvasRef, layoutRef, figure, nudge, onHint: onWheelHint });

  const pointer = usePlotCanvasPointer({
    plotHost,
    overlayCanvasRef,
    hoverSamplesRef,
    layoutRef,
    hoverPxRef,
    hoveredTraceRef,
    markerPreviewRef,
    hoveredDividerYRef,
    zoomBoxRef,
    arrowDraftRef,
    spanDraftRef,
    snapGuidesRef,
    traceDragRef,
    onEditItemText: itemText.open,
    onPacketHit,
    traces,
    activeTrace,
    selectedTraceId,
    selectedItem,
    figure,
    cursors,
    tool,
    snapMode,
    isSiteDark,
    xUnit,
    setCursorStyle,
    setContextMenu,
    setAxisPopover,
    setInlineEdit,
    setInlineEditVal,
    onSelectTrace,
    onToggleTraceVisibility,
    onSelectItem,
    onMoveTraceToSubplot,
    onUpdateFigure,
    onUpdateCursors,
    onResetZoom,
    drag: history.drag,
    scheduleOverlayRedraw,
  });

  // Touch (U5b): one finger the active tool, two fingers pan and pinch, long press a cursor, double tap Fit.
  const touch = useCanvasTouch({ canvasRef: overlayCanvasRef, layoutRef, figure, cursors, drag: history.drag, pointer, onUpdateCursors, onSelectItem });

  // The stage's actions of the key table (X3a): the one key handler (usePlotKeys.ts) and the site palette run these.
  // Keys that place something use the pointer when it is over the plot, else the centre of the first plot.
  const placeAt = () => {
    const layout = layoutRef.current;
    if (!layout || layout.subplots.length === 0 || layout.isHistogram) return null;
    const pt = hoverPxRef.current;
    if (pt && findSubplotAtPx(pt.x, pt.y, layout)) return { pt, layout };
    const sub = layout.subplots.find((p) => p.kind === 'analog') ?? layout.subplots[0];
    return { pt: { x: sub.x + sub.width / 2, y: sub.y + sub.height / 2 }, layout };
  };
  const cursorHere = (k: 'v' | 'h') => {
    const at = placeAt();
    const created = at ? createCursorAtPointer(cursorsRef.current, k, at.pt.x, at.pt.y, at.layout) : null;
    if (!created) return false;
    onUpdateCursors(created.patch);
    onSelectItem({ kind: 'cursor', id: created.newCursor.id });
  };
  const markerHere = () => {
    const at = placeAt();
    const sub = at ? findSubplotAtPx(at.pt.x, at.pt.y, at.layout) : null;
    if (!at || !sub || sub.kind !== 'analog') return false;
    // The core's snapped point (the latest move's when the pointer has not moved since, else asked now).
    void hoverAt(plotHost, { px: at.pt.x, py: at.pt.y, snapMode, selectedTraceId, want: { samples: true, snap: true, hit: false } }).then((r) => {
      const snapped = snapPointOf(r?.snap ?? null, tracesRef.current);
      if (!snapped) return;
      const newMarker = markerAt(figure, snapped, '#dc2626');
      onUpdateFigure({ markers: [...figure.markers, newMarker] });
      onSelectItem({ kind: 'marker', id: newMarker.id });
    });
  };
  const zoomKey = (f: number) => {
    const layout = layoutRef.current;
    const d = layout && !layout.isHistogram && layout.subplots.length > 0 ? layout.xDomain : null;
    const lim = d ? zoomAround(d.min, d.max, d.log ? Math.sqrt(d.min * d.max) : (d.min + d.max) / 2, f, d.log) : null;
    if (!lim) return false;
    nudge({ xLim: lim });
  };
  const jump = (kind: ExtremumKind) => (e?: KeyboardEvent) => {
    if (selectedItem?.kind !== 'marker' || !e) return false;
    const dir: ExtremumDirection = e.code === 'BracketLeft' || e.key === '[' || e.key === '{' ? 'left' : 'right';
    onJumpMarkerExtremum(selectedItem.id, dir, kind);
  };
  const spaceFrom = useRef<InteractionTool | null>(null);
  const fitY = useFitY({ plotHost, traces, activeTrace, figure, layoutRef, onSetView: history.onSetView, onNotice });
  useRegisterActions(actions, {
    ...fitY,
    'tool.cursors': () => setTool('cursors'),
    'tool.zoom': () => setTool('zoom'),
    'tool.pan': () => setTool('pan'),
    'tool.marker': () => setTool('marker'),
    'tool.textbox': () => setTool('textbox'),
    'tool.arrow': () => setTool('arrow'),
    'tool.span': () => setTool('span'),
    // Space held (D28): Pan from any tool; the tool comes back on release.
    'tool.spacePan': (held) => {
      if (held && spaceFrom.current === null && tool !== 'pan') {
        spaceFrom.current = tool;
        setTool('pan');
        setCursorStyle('grab'); // at once, not at the next pointer move
      } else if (!held && spaceFrom.current !== null) {
        setTool(spaceFrom.current);
        spaceFrom.current = null;
        setCursorStyle('default');
      }
    },
    'cursor.vAtPointer': () => cursorHere('v'),
    'cursor.hAtPointer': () => cursorHere('h'),
    'marker.atPointer': markerHere,
    'cursors.toggle': () => onUpdateCursors({ enabled: !cursorsRef.current.enabled }),
    'grid.toggle': () => onUpdateFigure({ showGrid: !figure.showGrid }),
    'snap.cycle': () => cycleSnapMode(),
    'view.fullscreen': () => setIsFullscreen((v) => !v),
    'view.fit': () => onResetZoom(),
    'view.zoomIn': () => zoomKey(1 / 1.25),
    'view.zoomOut': () => zoomKey(1.25),
    'help.shortcuts': () => onOpenShortcuts(),
    'file.copyPng': () => onCopyPng(),
    'edit.delete': () => {
      if (selectedItems.length === 0 && !selectedItem) return false;
      onDeleteSelectedItems();
    },
    // Esc: cancel the running gesture (restores the state from pointer-down), else clear the selection (ux.md §3).
    'edit.escape': () => {
      if (pointer.cancelGesture()) return;
      setContextMenu(null);
      setAxisPopover(null);
      setInlineEdit(null);
      setIsFullscreen(false);
      onSelectItem(null);
      setTool('cursors');
      return false;
    },
    'marker.peak': jump('peak'),
    'marker.pit': jump('pit'),
  });


  const commitInlineEdit = () => {
    if (!inlineEdit) return;
    if (inlineEdit.kind === 'title') onUpdateFigure({ title: inlineEditVal });
    else if (inlineEdit.kind === 'xLabel') onUpdateFigure({ xLabel: inlineEditVal });
    else if (inlineEdit.kind === 'yRightLabel') onUpdateFigure({ yRightLabel: inlineEditVal });
    else if (inlineEdit.kind === 'yLeftLabel') {
      if ((layoutRef.current?.subplots.length ?? 1) > 1) {
        onUpdateFigure({
          subplotConfigs: {
            ...(figure.subplotConfigs ?? {}),
            [inlineEdit.subplotIndex]: {
              ...(figure.subplotConfigs?.[inlineEdit.subplotIndex] ?? {}),
              yLeftLabel: inlineEditVal,
            },
          },
        });
      } else {
        onUpdateFigure({ yLeftLabel: inlineEditVal });
      }
    }
    setInlineEdit(null);
  };

  return (
    <div
      className={studio.studioStageCard}
      data-testid="plotter-canvas-stage"
      onDragEnter={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          dragDepthRef.current += 1;
          setIsDraggingFiles(true);
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDragLeave={() => {
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setIsDraggingFiles(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepthRef.current = 0;
        setIsDraggingFiles(false);
        if (e.dataTransfer.files?.length) onDropFiles(e.dataTransfer.files);
      }}
    >
      <div className={studio.stageBodyRow}>
        <div className={studio.canvasColumn}>
          <div
            ref={wrapRef}
            className={studio.canvasViewport}
            // A click away from the inline editor commits it before the click acts (X3b).
            onPointerDownCapture={(e) => {
              preloadItemTextEditor();
              if (e.target !== itemFieldRef.current) itemCommitRef.current?.();
            }}
            onFocusCapture={preloadItemTextEditor}
            onPointerEnter={preloadItemTextEditor}
          >
            <canvas
              ref={baseCanvasRef}
              className={styles.canvasBase}
              style={{ width: `${canvasSize.width}px`, height: `${canvasSize.height}px` }}
            />
            <canvas
              ref={overlayCanvasRef}
              data-testid="plotter-canvas"
              className={styles.canvasOverlay}
              style={{ width: `${canvasSize.width}px`, height: `${canvasSize.height}px`, cursor: cursorStyle }}
              onMouseDown={(e) => {
                if (e.button === 1) e.preventDefault();
              }}
              onAuxClick={(e) => {
                if (e.button === 1) e.preventDefault();
              }}
              onPointerDown={touch.onPointerDown}
              onPointerMove={touch.onPointerMove}
              onPointerUp={touch.onPointerUp}
              onPointerCancel={touch.onPointerCancel}
              onPointerLeave={() => {
                hoverPxRef.current = null;
                markerPreviewRef.current = null;
                hoveredTraceRef.current = null;
                hoveredDividerYRef.current = null;
                hoverSamplesRef.current = null;
                scheduleOverlayRedraw();
              }}
              onContextMenu={(e) => e.preventDefault()}
              onDoubleClick={touch.onDoubleClick}
              tabIndex={0}
              role="application"
              aria-label={figure.title ? t('plotter.a11y.plotTitled', { title: figure.title }) : t('plotter.a11y.plot')}
              aria-describedby="plotter-canvas-summary"
              onKeyDown={keyboard.onKeyDown}
              onKeyUp={keyboard.onKeyUp}
              onFocus={keyboard.onFocus}
              onBlur={keyboard.onBlur}
            />
            {/* The plot's text alternative and live readouts (U6a): written by useCanvasKeyboard, not by React. */}
            <div id="plotter-canvas-summary" ref={keyboard.summaryRef} data-testid="plotter-canvas-summary" hidden />
            <div ref={keyboard.liveRef} className={studio.srOnly} role="status" aria-live="polite" aria-atomic="true" aria-label={t('plotter.a11y.readouts')} data-testid="plotter-canvas-live" />

            {/* Contextual Floating Selection Bar */}
            {selectedItem && <FloatingSelectionBar
              layout={layoutRef.current}
              figure={figure}
              cursors={cursors}
              isSiteDark={isSiteDark}
              selectedItem={selectedItem}
              selectedCount={selectedItems.length}
              onOpenColor={onOpenInspectorColor}
              onOpenInspector={onOpenInspector}
              onDuplicateSelected={onDuplicateSelected}
              onDeleteSelected={onDeleteSelectedItems}
              reserveBottom={onOpenInspector ? CHIP_ROW_PHONE_PX : CHIP_ROW_PX}
            />}

            {/* Measurement chips along the bottom of the plot (U4b, D18) */}
            <MeasureChips
              plotHost={plotHost}
              traces={traces}
              activeTrace={activeTrace}
              figure={figure}
              cursors={cursors}
              xUnit={xUnit}
              rangeScope={rangeScope}
              box={chipBox && (clock?.shown || layoutChoice?.shown) ? { ...chipBox, width: Math.max(0, chipBox.width - (clock?.shown ? CLOCK_CHIP_RESERVE : 0) - (layoutChoice?.shown ? LAYOUT_CHIP_RESERVE : 0)) } : chipBox}
              onOpen={onOpenMeasure}
              onUpdateCursors={onUpdateCursors}
            />

            {/* O4a: clock time on X where it shows: the axis switch, the alignment and the note */}
            {clock?.shown && <ClockChip clock={clock} box={chipBox} />}

            {/* O4b: the lane layout the plotter picked on opening, and the way out of it */}
            {layoutChoice?.shown && <LayoutChip layout={layoutChoice} box={chipBox && clock?.shown ? { ...chipBox, width: Math.max(0, chipBox.width - CLOCK_CHIP_RESERVE) } : chipBox} />}

            {/* O2c: the eye's measured unit interval, its busy note and its chips (Eye mode only) */}
            {figure.mode === 'eye' && (
              <EyeUiStage plotHost={plotHost} traces={traces} figure={figure} xUnit={xUnit} box={eyeLaneBoxes?.[0] ?? chipBox} onAmendFigure={onAmendFigure} onUpdateFigure={onUpdateFigure} onOpen={onOpenMeasure} />
            )}
            {/* N5: the eye's other lanes (their measured UI, busy notes and chips) */}
            {figure.mode === 'eye' && (figure.eye.lanes?.length ?? 0) > 0 && (
              <EyeLanesStage plotHost={plotHost} traces={traces} figure={figure} xUnit={xUnit} boxes={eyeLaneBoxes ?? []} onAmendFigure={onAmendFigure} onOpen={onOpenMeasure} />
            )}

            {/* N7b: Spectrogram mode's busy note and chips; the harmonic marks on the FFT inset */}
            {(figure.mode === 'spectrogram' || (figure.miniFft?.enabled && insetBox)) && (
              <SpecStage plotHost={plotHost} traces={traces} figure={figure} cursors={cursors} box={chipBox} inset={insetBox} onUpdateFigure={onUpdateFigure} onOpen={onOpenMeasure} />
            )}

            {/* Quick Axis Popover */}
            {axisPopover && (
              <AxisPopover
                popover={axisPopover}
                figure={figure}
                xUnit={xUnit}
                onUpdateFigure={(patch) => onUpdateFigure(patch)}
                onClose={() => setAxisPopover(null)}
              />
            )}

            {/* Inline Canvas Title / Axis Label Editor */}
            {inlineEdit && (
              <input
                type="text"
                autoFocus
                aria-label={t('plotter.a11y.editLabel')}
                className={styles.inlineCanvasInput}
                style={{
                  left: `${Math.max(6, Math.min(canvasSize.width - 190, inlineEdit.rect.x))}px`,
                  top: `${Math.max(4, Math.min(canvasSize.height - 32, inlineEdit.rect.y))}px`,
                  width: `${Math.min(canvasSize.width - 16, Math.max(140, inlineEdit.rect.width))}px`,
                }}
                value={inlineEditVal}
                onChange={(e) => setInlineEditVal(e.target.value)}
                onBlur={commitInlineEdit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitInlineEdit();
                  else if (e.key === 'Escape') setInlineEdit(null);
                }}
              />
            )}

            {itemText.edit && (
              <ItemTextEditor
                key={`${itemText.edit.kind}:${itemText.edit.id}`}
                edit={itemText.edit}
                figure={figure}
                layout={layoutRef.current}
                theme={resolvePlotTheme(figure.theme, isSiteDark)}
                width={canvasSize.width}
                height={canvasSize.height}
                t={t}
                fieldRef={itemFieldRef}
                commitRef={itemCommitRef}
                drag={history.drag}
                onUpdateFigure={onUpdateFigure}
                onSelectItem={onSelectItem}
                onDone={(byKey) => {
                  itemText.close();
                  if (byKey) keyboard.refocus(overlayCanvasRef.current);
                }}
              />
            )}

            {/* Full-canvas File Drop Overlay */}
            {isDraggingFiles && (
              <div className={studio.dropOverlay}>
                <UploadCloud size={28} />
                <div className={studio.dropOverlayTitle}>{t('plotter.studio.dropFilesTitle')}</div>
                <div className={studio.dropOverlaySub}>{t('plotter.studio.dropFilesSub')}</div>
              </div>
            )}
          </div>

          <OverviewMinimap
            plotHost={plotHost}
            traces={traces}
            figure={figure}
            isSiteDark={isSiteDark}
            onChangeXLim={(xLim) => nudge({ xLim })}
          />

        </div>
      </div>

      {contextMenu && <CanvasContextMenu
        menu={contextMenu}
        xUnit={xUnit}
        clock={clock}
        xTimeOrigin={clockOrigin(figure)}
        cursorsEnabled={cursors.enabled}
        onClose={() => setContextMenu(null)}
        onAddMarkerHere={(m) => {
          const nextIdx = figure.markers.length + 1;
          const newMarker: PlotMarker = {
            id: `mk_${Date.now()}_${nextIdx}`,
            x: m.dataX,
            y: m.dataY,
            traceId: m.traceId,
            label: `M${nextIdx}`,
            color: m.traceColor,
            subplot: m.subplot,
            yAxis: m.yAxis,
          };
          onUpdateFigure({ markers: [...figure.markers, newMarker] });
          onSelectItem({ kind: 'marker', id: newMarker.id });
        }}
        onCopyCoords={(m) => {
          const txt = `${formatXValue(m.dataX, xUnit, clockOrigin(figure))}, ${formatEng(m.dataY, m.unit)}`;
          void navigator.clipboard?.writeText(txt).catch(() => {});
        }}
        onPinPeaks={onPinPeaks}
        onShadeAB={onShadeAB}
        hasFollowShade={hasFollowShade}
        onToggleFollowShade={onToggleFollowShade}
        onResetZoom={onResetZoom}
        sendFft={sendFft}
        onHideTrace={onHideTrace}
        align={align}
        onJumpMarkerExtremum={onJumpMarkerExtremum}
      />}

    </div>
  );
}
