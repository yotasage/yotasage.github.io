import { IconUploadCloud as UploadCloud } from './PlotterIcons';
import { useCallback, useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { createCursorAtPointer } from '../../lib/plotter/cursors';
import { ExtremumDirection, ExtremumKind } from '../../lib/plotter/extrema';
import { renderPlotOverlayCanvas } from '../../lib/plotter/engine';
import { layoutOfSnapshot } from '../../lib/plotter/render/snapshot';
import { loadPlotFontsInDocument } from '../../lib/plotter/render/fonts';
import {
  AxisTextHit,
  SnappedPoint,
  findSubplotAtPx,
  hitTestAxisStrip,
} from '../../lib/plotter/interaction';
import { PlotLayout, mapPxToValue } from '../../lib/plotter/layout';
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
} from '../../lib/plotter/types';
import { keyAction } from '../../lib/plotter/keys';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';
import type { AxisPopoverState } from './AxisPopover';
import type { CanvasMenuState } from './CanvasContextMenu';
import { AxisPopover, CanvasContextMenu, FloatingSelectionBar, MeasureChips } from './lazy';
import type { ChipBox } from './MeasureChips';
import type { RangeScope } from './useAnalysisResults';
import OverviewMinimap from './OverviewMinimap';
import { usePlotCanvasPointer } from './usePlotCanvasPointer';
import { useCanvasTouch } from './useCanvasTouch';
import { useCanvasKeyboard } from './useCanvasKeyboard';
import type { PlotHostLink } from './usePlotHost';
import { hoverAt, markerAt, presentMoved, snapPointOf } from './pointerHover';
import type { StageHistory } from './usePlotterSession';
import type { HistoryLabel } from '../../lib/plotter/history';
import type { PageTrace } from '../../lib/plotter/traceResolve';

interface PlotCanvasStageProps {
  /** The data host: base frames are drawn by its core and presented here (P3c1). */
  plotHost: PlotHostLink;
  traces: PageTrace[];
  activeTrace: PageTrace | null;
  selectedTraceId: string | null;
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
  itemTextInputRef: MutableRefObject<HTMLTextAreaElement | HTMLInputElement | null>;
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
  onOpenCommandPalette: () => void;
  onDropFiles: (files: FileList | File[]) => void;
  onPinPeaks: () => void;
  onShadeAB: () => void;
  hasFollowShade: boolean;
  onToggleFollowShade: () => void;
  onAnnotateRiseTime: () => void;
  onSendToFft: () => void;
  /** The measurement range of the dock, which the chips on the plot share (U4b). */
  rangeScope: RangeScope;
  /** Opens a measurement chip's measurement in the dock's Measurements tab. */
  onOpenMeasure: (meas: string) => void;
}

/** The row the measurement chips take at the plot's bottom (20 px chips, 6 px margin, 4 px air), kept clear by the floating bar. */
const CHIP_ROW_PX = 30;
/** The chips' row in the phone layout (U5a), where every control is a 40 px touch target; `onOpenInspector` is given only there. */
const CHIP_ROW_PHONE_PX = 44;

export default function PlotCanvasStage({
  plotHost,
  traces,
  activeTrace,
  selectedTraceId,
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
  itemTextInputRef,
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
  onOpenCommandPalette,
  onDropFiles,
  onPinPeaks,
  onShadeAB,
  hasFollowShade,
  onToggleFollowShade,
  onSendToFft,
  rangeScope,
  onOpenMeasure,
}: PlotCanvasStageProps) {
  const { t } = useI18n();
  // Wheel, pinch and minimap moves: the view follows at once, one zoom history entry once they pause (B2b).
  const nudge = history.drag.nudge;
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [chipBox, setChipBox] = useState<ChipBox | null>(null);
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
    const badges = renderPlotOverlayCanvas(ctx, layout, traces, figure, cursors, {
      hoverPx,
      hoverSamples: hoverPx ? hoverSamplesRef.current : null,
      zoomBox: zoomBoxRef.current,
      selectedTraceId,
      selectedItem,
      selectedItems: history.flash.length > 0 ? [...selectedItems, ...history.flash] : selectedItems,
      markerPreview: tool === 'marker' ? markerPreviewRef.current : null,
      cursorSamples: cursorSamplesRef.current,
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
  }, [traces, figure, cursors, selectedTraceId, selectedItem, selectedItems, history.flash, tool, xUnit, isSiteDark]);

  // The snap dots' samples from the core's `cursors` query (P3c2), asked when the cursors or the traces change.
  useEffect(() => {
    const snap = cursors.snapMode ?? 'free';
    if (!cursors.enabled) return;
    const active = traces.find((t) => t.config.id === selectedTraceId) ?? traces.find((t) => t.config.visible) ?? null;
    const msg = { a: cursors.a, b: cursors.b, aTraceId: cursors.aTraceId ?? null, bTraceId: cursors.bTraceId ?? null, snapMode: snap, activeTraceId: active?.config.id ?? null, rows: false };
    void plotHost.cursorQuery.ask('overlay', msg).then((r) => {
      if (!r) return;
      cursorSamplesRef.current = { a: r.a, b: r.b };
      scheduleOverlayRedrawRef.current();
    });
  }, [plotHost, cursors, traces, selectedTraceId]);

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
  const keyboard = useCanvasKeyboard({
    layoutRef, figure, cursors, selectedItem, xUnit, drag: history.drag, t,
    onSelectItem, onUpdateCursors, onInspect: onInspectSelection,
  });  const tracesRef = useRef(traces);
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

  // Wheel listener: direct axis-strip wheel zoom + Ctrl+Wheel X zoom + Alt+Wheel Y zoom + Shift+Wheel pan
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      const layout = layoutRef.current;
      if (!layout || layout.subplots.length === 0 || layout.isHistogram) return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;

      const axisHit = !e.ctrlKey && !e.altKey && !e.shiftKey ? hitTestAxisStrip(px, py, layout) : null;
      if (!axisHit && !e.ctrlKey && !e.altKey && !e.shiftKey) return;

      e.preventDefault();
      const sub =
        (axisHit ? axisHit.subplot : findSubplotAtPx(px, py, layout)) ??
        layout.subplots[0];

      if (e.shiftKey && !e.ctrlKey && !e.altKey) {
        const deltaFrac = (e.deltaY !== 0 ? e.deltaY : e.deltaX) * 0.0012;
        if (layout.xDomain.log) {
          const l0 = Math.log10(Math.max(1e-30, layout.xDomain.min));
          const l1 = Math.log10(Math.max(1e-30, layout.xDomain.max));
          const shift = deltaFrac * (l1 - l0);
          nudge({ xLim: [Math.pow(10, l0 + shift), Math.pow(10, l1 + shift)] });
        } else {
          const shift = deltaFrac * (layout.xDomain.max - layout.xDomain.min);
          nudge({ xLim: [layout.xDomain.min + shift, layout.xDomain.max + shift] });
        }
        return;
      }

      const factor = e.deltaY > 0 ? 1.18 : 0.85;
      const zoomYRight = axisHit?.axis === 'yRight';
      const zoomYLeft = e.altKey || axisHit?.axis === 'yLeft';
      const zoomX = e.ctrlKey || axisHit?.axis === 'x';

      if ((zoomYLeft || zoomYRight) && sub.kind === 'analog') {
        const yDom = zoomYRight && sub.yRight ? sub.yRight : sub.yLeft;
        const clampedPy = Math.max(sub.y, Math.min(sub.y + sub.height, py));
        const anchor = mapPxToValue(clampedPy, yDom, sub.y, sub.height, true);
        let newMin: number;
        let newMax: number;
        if (yDom.log) {
          const la = Math.log10(Math.max(1e-30, anchor));
          const l0 = Math.log10(Math.max(1e-30, yDom.min));
          const l1 = Math.log10(Math.max(1e-30, yDom.max));
          newMin = Math.pow(10, la - (la - l0) * factor);
          newMax = Math.pow(10, la + (l1 - la) * factor);
        } else {
          newMin = anchor - (anchor - yDom.min) * factor;
          newMax = anchor + (yDom.max - anchor) * factor;
        }
        if (newMax > newMin) {
          if (zoomYRight) {
            nudge({ yRightLim: [newMin, newMax] });
          } else if (layout.subplots.length > 1) {
            nudge({
              subplotConfigs: {
                ...(figure.subplotConfigs ?? {}),
                [sub.index]: { ...(figure.subplotConfigs?.[sub.index] ?? {}), yLeftLim: [newMin, newMax] },
              },
            });
          } else {
            nudge({ yLeftLim: [newMin, newMax] });
          }
        }
        return;
      }

      if (zoomX) {
        const clampedPx = Math.max(sub.x, Math.min(sub.x + sub.width, px));
        const anchor = mapPxToValue(clampedPx, layout.xDomain, sub.x, sub.width);
        let newMin: number;
        let newMax: number;
        if (layout.xDomain.log) {
          const la = Math.log10(Math.max(1e-30, anchor));
          const l0 = Math.log10(Math.max(1e-30, layout.xDomain.min));
          const l1 = Math.log10(Math.max(1e-30, layout.xDomain.max));
          newMin = Math.pow(10, la - (la - l0) * factor);
          newMax = Math.pow(10, la + (l1 - la) * factor);
        } else {
          newMin = anchor - (anchor - layout.xDomain.min) * factor;
          newMax = anchor + (layout.xDomain.max - anchor) * factor;
        }
        if (newMax > newMin) nudge({ xLim: [newMin, newMax] });
      }
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [nudge, figure.subplotConfigs]);

  // Tool, Studio & Marker Peak/Pit Jump keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Every key here is looked up in the key table (lib/plotter/keys.ts); V, H and M depend on the pointer (X3).
      const act = keyAction(e);
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (act === 'help.palette') {
        e.preventDefault();
        e.stopPropagation();
        onOpenCommandPalette();
        return;
      }
      if (act === 'file.copyPng') {
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          onCopyPng();
        }
        return;
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // A dialog, menu, list or open select keeps its own keys (type-ahead, Escape) (U6a).
      if ((e.target as Element | null)?.closest?.('[role=dialog],[role=menu],[role=listbox],[role=combobox][aria-expanded=true]')) return;

      // Directional Peak / Pit Marker Jump: [ / ] (Peak Left/Right) and Shift+[ / Shift+] (Pit Left/Right)
      if (selectedItem?.kind === 'marker' && (e.code === 'BracketLeft' || e.code === 'BracketRight')) {
        e.preventDefault();
        const dir: ExtremumDirection = e.code === 'BracketLeft' ? 'left' : 'right';
        const kind: ExtremumKind = e.shiftKey ? 'pit' : 'peak';
        onJumpMarkerExtremum(selectedItem.id, dir, kind);
        return;
      }

      const k = e.key.toLowerCase();
      if (k === 'h' || k === 'v') {
        const pt = hoverPxRef.current;
        const layout = layoutRef.current;
        if (pt && layout && layout.subplots.length > 0) {
          const created = createCursorAtPointer(cursorsRef.current, k, pt.x, pt.y, layout);
          if (created) {
            e.preventDefault();
            onUpdateCursors(created.patch);
            onSelectItem({ kind: 'cursor', id: created.newCursor.id });
            return;
          }
        }
        if (k === 'v') { setTool('cursors'); return; }
        setTool('pan');
        return;
      }
      if (k === 'm') {
        const pt = hoverPxRef.current;
        const layout = layoutRef.current;
        if (pt && layout && layout.subplots.length > 0) {
          const sub = findSubplotAtPx(pt.x, pt.y, layout);
          if (sub && sub.kind === 'analog') {
            // The core's snapped point (the latest move's when the pointer has not moved since, else asked now).
            e.preventDefault();
            void hoverAt(plotHost, { px: pt.x, py: pt.y, snapMode, selectedTraceId, want: { samples: true, snap: true, hit: false } }).then((r) => {
              const snapped = snapPointOf(r?.snap ?? null, tracesRef.current);
              if (!snapped) return setTool('marker');
              const newMarker = markerAt(figure, snapped, '#dc2626');
              onUpdateFigure({ markers: [...figure.markers, newMarker] });
              onSelectItem({ kind: 'marker', id: newMarker.id });
            });
            return;
          }
        }
        setTool('marker');
        return;
      }

      if (act?.startsWith('tool.')) { setTool(act.slice(5) as InteractionTool); return; }
      switch (act) {
        case 'cursors.toggle': e.preventDefault(); onUpdateCursors({ enabled: !cursors.enabled }); return;
        case 'grid.toggle': e.preventDefault(); onUpdateFigure({ showGrid: !figure.showGrid }); return;
        case 'snap.cycle': e.preventDefault(); cycleSnapMode(); return;
        case 'view.fullscreen': e.preventDefault(); setIsFullscreen((v) => !v); return;
        case 'view.fit': e.preventDefault(); onResetZoom(); return;
        case 'help.shortcuts': e.preventDefault(); onOpenShortcuts(); return;
        case 'edit.delete':
          if (selectedItems.length > 0 || selectedItem) {
            e.preventDefault();
            onDeleteSelectedItems();
          }
          return;
        case 'edit.escape':
          setContextMenu(null);
          setAxisPopover(null);
          setInlineEdit(null);
          setIsFullscreen(false);
          onSelectItem(null);
          setTool('cursors');
          return;
        default:
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    selectedItem,
    selectedItems.length,
    figure.markers,
    figure.showGrid,
    cursors.enabled,
    snapMode,
    selectedTraceId,
    cycleSnapMode,
    onUpdateFigure,
    onUpdateCursors,
    onSelectItem,
    onDeleteSelectedItems,
    onJumpMarkerExtremum,
    onResetZoom,
    onOpenShortcuts,
    onOpenCommandPalette,
    onCopyPng,
  ]);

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
    itemTextInputRef,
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
          <div ref={wrapRef} className={studio.canvasViewport}>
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
              activeTrace={activeTrace}
              figure={figure}
              cursors={cursors}
              xUnit={xUnit}
              rangeScope={rangeScope}
              box={chipBox}
              onOpen={onOpenMeasure}
            />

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
          const txt = `${formatEng(m.dataX, xUnit)}, ${formatEng(m.dataY, m.unit)}`;
          void navigator.clipboard?.writeText(txt).catch(() => {});
        }}
        onPinPeaks={onPinPeaks}
        onShadeAB={onShadeAB}
        hasFollowShade={hasFollowShade}
        onToggleFollowShade={onToggleFollowShade}
        onResetZoom={onResetZoom}
        onSendToFft={onSendToFft}
        onHideTrace={onHideTrace}
        onJumpMarkerExtremum={onJumpMarkerExtremum}
      />}

    </div>
  );
}
