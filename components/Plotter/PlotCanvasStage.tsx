import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  IconArrowUpRight as ArrowUpRight,
  IconCrosshair as Crosshair,
  IconGrid as Grid,
  IconHand as Hand,
  IconLayers as Layers,
  IconMaximize as Maximize2,
  IconPin as Pin,
  IconSearch as Search,
  IconTrash as Trash2,
  IconType as TypeIcon,
} from './PlotterIcons';
import PlotStageFooter from './PlotStageFooter';
import { useI18n } from '../../lib/ui/i18n';
import { renderPlotCanvas } from '../../lib/plotter/engine';
import {
  SnappedPoint,
  computeMarkerLabelRect,
  findSubplotAtPx,
  hitTestAnnotation,
  hitTestMarker,
  hitTestTrace,
  resolveDropSubplot,
  snapPointToTrace,
} from '../../lib/plotter/interaction';
import { PlotLayout, mapPxToValue, mapValueToPx } from '../../lib/plotter/layout';
import {
  ArrowDraft,
  SelectedCanvasItem,
  TraceDragOverlay,
} from '../../lib/plotter/overlayRenderer';
import {
  CursorSnapMode,
  CursorState,
  FigureConfig,
  InteractionTool,
  PLOT_THEMES,
  PlotAnnotation,
  PlotMarker,
  PlotMode,
  PlotThemeId,
  ResolvedTrace,
} from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';

interface PlotCanvasStageProps {
  traces: ResolvedTrace[];
  activeTrace: ResolvedTrace | null;
  selectedTraceId: string | null;
  selectedItem: SelectedCanvasItem | null;
  figure: FigureConfig;
  cursors: CursorState;
  xUnit: string;
  onSelectTrace: (id: string) => void;
  onSelectItem: (item: SelectedCanvasItem | null) => void;
  onMoveTraceToSubplot: (traceId: string, targetSubplot: number) => void;
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
  onUpdateCursors: (patch: Partial<CursorState>) => void;
  onResetZoom: () => void;
  onClearHomeLimits: () => void;
  onSendToFft: () => void;
  fftStatus: string | null;
}

const PLOT_MODES: PlotMode[] = [
  'line',
  'scatter',
  'step',
  'stem',
  'bar',
  'area',
  'histogram',
  'xy',
  'eye',
  'digital',
];

type DragKind =
  | 'cursorA'
  | 'cursorB'
  | 'zoom'
  | 'pan'
  | 'markerDrag'
  | 'markerLabelDrag'
  | 'annotBody'
  | 'annotTip'
  | 'annotTail'
  | 'arrowCreate'
  | 'traceDragPending'
  | 'traceDrag'
  | null;

export default function PlotCanvasStage({
  traces,
  activeTrace,
  selectedTraceId,
  selectedItem,
  figure,
  cursors,
  xUnit,
  onSelectTrace,
  onSelectItem,
  onMoveTraceToSubplot,
  onUpdateFigure,
  onUpdateCursors,
  onResetZoom,
  onClearHomeLimits,
  onSendToFft,
  fftStatus,
}: PlotCanvasStageProps) {
  const { t } = useI18n();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const layoutRef = useRef<PlotLayout | null>(null);
  const hoverPxRef = useRef<{ x: number; y: number } | null>(null);
  const itemTextInputRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);

  const [canvasSize, setCanvasSize] = useState({ width: 880, height: 480 });
  const [tool, setTool] = useState<InteractionTool>('cursors');
  const [hoverPx, setHoverPx] = useState<{ x: number; y: number } | null>(null);
  const [hoveredTrace, setHoveredTrace] = useState<{ id: string; label: string } | null>(null);
  const [markerPreview, setMarkerPreview] = useState<SnappedPoint | null>(null);
  const [arrowDraft, setArrowDraft] = useState<ArrowDraft | null>(null);
  const [traceDrag, setTraceDrag] = useState<TraceDragOverlay | null>(null);
  const [zoomBox, setZoomBox] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    xOnly?: boolean;
  } | null>(null);

  const snapMode: CursorSnapMode = cursors.snapMode ?? 'free';

  const dragRef = useRef<{
    kind: DragKind;
    startPx: { x: number; y: number };
    zoomXOnly: boolean;
    startXDomain: [number, number];
    startYDomain: [number, number];
    itemId: string;
    markerLabelStartDx: number;
    markerLabelStartDy: number;
    annotOffsetX: number;
    annotOffsetY: number;
    annotOrigDx: number;
    annotOrigDy: number;
    arrowStart: { x: number; y: number; subplot: number; yAxis: 'left' | 'right' } | null;
    dragTrace: { id: string; label: string; color: string; subplot: number } | null;
    zoomBox: { x0: number; y0: number; x1: number; y1: number; xOnly?: boolean } | null;
  }>({
    kind: null,
    startPx: { x: 0, y: 0 },
    zoomXOnly: false,
    startXDomain: [0, 1],
    startYDomain: [0, 1],
    itemId: '',
    markerLabelStartDx: 0,
    markerLabelStartDy: 0,
    annotOffsetX: 0,
    annotOffsetY: 0,
    annotOrigDx: 0,
    annotOrigDy: 0,
    arrowStart: null,
    dragTrace: null,
    zoomBox: null,
  });

  // Resize observer keeps canvas crisp at native DPR
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.max(300, Math.floor(el.clientWidth));
      const h = Math.max(320, Math.min(620, Math.round(w / Math.max(0.8, figure.aspectRatio))));
      setCanvasSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [figure.aspectRatio]);

  // Native non-passive wheel listener: ONLY zoom when Ctrl is held; otherwise let page scroll normally
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      const layout = layoutRef.current;
      if (!layout || layout.subplots.length === 0 || layout.isHistogram) return;
      if (layout.xDomain.log) return;
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const sub = layout.subplots[0];
      const clampedPx = Math.max(sub.x, Math.min(sub.x + sub.width, px));
      const anchor = mapPxToValue(clampedPx, layout.xDomain, sub.x, sub.width);
      const factor = e.deltaY > 0 ? 1.18 : 0.85;
      const newMin = anchor - (anchor - layout.xDomain.min) * factor;
      const newMax = anchor + (layout.xDomain.max - anchor) * factor;
      if (newMax > newMin) {
        onUpdateFigure({ xLim: [newMin, newMax] });
      }
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [onUpdateFigure]);

  // Keyboard shortcuts: 'M' places a marker while hovering over the figure; Delete removes selected item; Escape clears
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const pt = hoverPxRef.current;
        const layout = layoutRef.current;
        if (!pt || !layout || layout.subplots.length === 0) return;
        const sub = findSubplotAtPx(pt.x, pt.y, layout);
        if (!sub || sub.kind !== 'analog') return;
        const snapped = snapPointToTrace(pt.x, pt.y, layout, snapMode, selectedTraceId);
        if (!snapped) return;
        e.preventDefault();
        const nextIdx = figure.markers.length + 1;
        const newMarker: PlotMarker = {
          id: `mk_${Date.now()}_${nextIdx}`,
          x: snapped.x,
          y: snapped.y,
          traceId: snapped.traceId,
          label: `M${nextIdx}`,
          color: snapped.traceId ? snapped.color : '#dc2626',
          subplot: snapped.subplot,
          yAxis: snapped.yAxis,
        };
        onUpdateFigure({ markers: [...figure.markers, newMarker] });
        onSelectItem({ kind: 'marker', id: newMarker.id });
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedItem) {
        e.preventDefault();
        if (selectedItem.kind === 'marker') {
          onUpdateFigure({ markers: figure.markers.filter((m) => m.id !== selectedItem.id) });
        } else {
          onUpdateFigure({
            annotations: figure.annotations.filter((a) => a.id !== selectedItem.id),
          });
        }
        onSelectItem(null);
      } else if (e.key === 'Escape') {
        onSelectItem(null);
        setTool('cursors');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedItem,
    figure.markers,
    figure.annotations,
    snapMode,
    selectedTraceId,
    onUpdateFigure,
    onSelectItem,
  ]);

  // Draw canvas whenever figure, traces, cursors, or overlays change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvasSize.width * dpr);
    canvas.height = Math.round(canvasSize.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layoutRef.current = renderPlotCanvas(
      ctx,
      traces,
      figure,
      cursors,
      canvasSize.width,
      canvasSize.height,
      {
        hoverPx,
        zoomBox,
        selectedTraceId,
        hoveredTraceId: hoveredTrace?.id ?? null,
        selectedItem,
        markerPreview: tool === 'marker' ? markerPreview : null,
        arrowDraft,
        traceDrag,
        xUnit,
      }
    );
  }, [
    traces,
    figure,
    cursors,
    canvasSize,
    hoverPx,
    zoomBox,
    selectedTraceId,
    hoveredTrace,
    selectedItem,
    tool,
    markerPreview,
    arrowDraft,
    traceDrag,
    xUnit,
  ]);

  const getLocalPx = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const applyCursorAtPoint = useCallback(
    (which: 'A' | 'B', pt: { x: number; y: number }, layout: PlotLayout) => {
      const snapped = snapPointToTrace(pt.x, pt.y, layout, snapMode, selectedTraceId);
      if (!snapped) return;
      if (which === 'A') {
        onUpdateCursors({ a: snapped.x, aTraceId: snapped.traceId });
      } else {
        onUpdateCursors({ b: snapped.x, bTraceId: snapped.traceId });
      }
    },
    [snapMode, selectedTraceId, onUpdateCursors]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const layout = layoutRef.current;
      if (!layout || layout.subplots.length === 0) return;
      const pt = getLocalPx(e);
      const sub0 = layout.subplots[0];
      const lastSub = layout.subplots[layout.subplots.length - 1];
      const drag = dragRef.current;

      // 1. Direct mouse-button overrides (works anywhere on canvas, even outside trace bounds!):
      //    - Right-click drag (button 2) or Shift + Left-click drag:
      //      inside trace bounds -> 2D box zoom; outside trace bounds -> X-axis-only zoom!
      //    - Middle-click drag (button 1) -> Pan
      if (e.button === 2 || (e.button === 0 && e.shiftKey)) {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        const insidePlot = findSubplotAtPx(pt.x, pt.y, layout) !== null;
        const clampedX = Math.max(sub0.x, Math.min(sub0.x + sub0.width, pt.x));
        drag.kind = 'zoom';
        drag.zoomXOnly = !insidePlot;
        drag.startPx = { x: insidePlot ? pt.x : clampedX, y: pt.y };
        const initBox = insidePlot
          ? { x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y, xOnly: false }
          : {
              x0: clampedX,
              y0: sub0.y,
              x1: clampedX,
              y1: lastSub.y + lastSub.height,
              xOnly: true,
            };
        drag.zoomBox = initBox;
        setZoomBox(initBox);
        return;
      }

      if (pt.x < sub0.x || pt.x > sub0.x + sub0.width) return;

      e.currentTarget.setPointerCapture(e.pointerId);

      if (e.button === 1) {
        e.preventDefault();
        drag.kind = 'pan';
        drag.startPx = pt;
        drag.startXDomain = [layout.xDomain.min, layout.xDomain.max];
        drag.startYDomain = [sub0.yLeft.min, sub0.yLeft.max];
        return;
      }
      if (e.button !== 0) return;

      // 2. Explicit Zoom / Pan toolbar modes
      if (tool === 'zoom') {
        const insidePlot = findSubplotAtPx(pt.x, pt.y, layout) !== null;
        drag.kind = 'zoom';
        drag.zoomXOnly = !insidePlot;
        drag.startPx = pt;
        const initBox = insidePlot
          ? { x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y, xOnly: false }
          : { x0: pt.x, y0: sub0.y, x1: pt.x, y1: lastSub.y + lastSub.height, xOnly: true };
        drag.zoomBox = initBox;
        setZoomBox(initBox);
        return;
      }
      if (tool === 'pan') {
        drag.kind = 'pan';
        drag.startPx = pt;
        drag.startXDomain = [layout.xDomain.min, layout.xDomain.max];
        drag.startYDomain = [sub0.yLeft.min, sub0.yLeft.max];
        return;
      }

      // 3. Hit-test existing markers & annotations in compatible modes so users can select/move them
      //    without blocking creation of a different item type (e.g. placing a textbox near a marker callout)
      if (tool === 'cursors' || tool === 'marker') {
        const hitMarker = hitTestMarker(pt.x, pt.y, figure.markers, layout);
        if (hitMarker) {
          const m = hitMarker.marker;
          onSelectItem({ kind: 'marker', id: m.id });
          drag.itemId = m.id;
          drag.startPx = pt;
          if (hitMarker.handle === 'label') {
            const mSub = layout.subplots.find((s) => s.index === m.subplot) ?? sub0;
            const yDom = m.yAxis === 'right' && mSub.yRight ? mSub.yRight : mSub.yLeft;
            const mx = mapValueToPx(m.x, layout.xDomain, mSub.x, mSub.width);
            const my = mapValueToPx(m.y, yDom, mSub.y, mSub.height, true);
            const estChars = Math.max(14, (m.label ? m.label.length + 1 : 0) + 18);
            const { bx, by } = computeMarkerLabelRect(m, mx, my, mSub, estChars * 6.5 + 14, 20);
            drag.kind = 'markerLabelDrag';
            drag.markerLabelStartDx = bx - mx;
            drag.markerLabelStartDy = by - my;
          } else {
            drag.kind = 'markerDrag';
          }
          return;
        }
      }

      if (tool === 'cursors' || tool === 'textbox' || tool === 'arrow') {
        const hitAnnot = hitTestAnnotation(pt.x, pt.y, figure.annotations, layout);
        if (hitAnnot) {
          const ann = hitAnnot.annotation;
          const aSub = layout.subplots.find((s) => s.index === ann.subplot) ?? sub0;
          const yDom = ann.yAxis === 'right' && aSub.yRight ? aSub.yRight : aSub.yLeft;
          const dataX = mapPxToValue(pt.x, layout.xDomain, aSub.x, aSub.width);
          const dataY = mapPxToValue(pt.y, yDom, aSub.y, aSub.height, true);
          onSelectItem({ kind: 'annotation', id: ann.id });
          drag.itemId = ann.id;
          drag.startPx = pt;
          drag.annotOffsetX = ann.x - dataX;
          drag.annotOffsetY = ann.y - dataY;
          drag.annotOrigDx = (ann.x2 ?? ann.x) - ann.x;
          drag.annotOrigDy = (ann.y2 ?? ann.y) - ann.y;
          drag.kind =
            hitAnnot.handle === 'tip'
              ? 'annotTip'
              : hitAnnot.handle === 'tail'
                ? 'annotTail'
                : 'annotBody';
          return;
        }
      }

      // 4. Marker placement tool (snaps using active snapMode!)
      if (tool === 'marker') {
        const snapped = snapPointToTrace(pt.x, pt.y, layout, snapMode, selectedTraceId);
        if (!snapped) return;
        const nextIdx = figure.markers.length + 1;
        const newMarker: PlotMarker = {
          id: `mk_${Date.now()}_${nextIdx}`,
          x: snapped.x,
          y: snapped.y,
          traceId: snapped.traceId,
          label: `M${nextIdx}`,
          color: snapped.traceId ? snapped.color : '#dc2626',
          subplot: snapped.subplot,
          yAxis: snapped.yAxis,
        };
        onUpdateFigure({ markers: [...figure.markers, newMarker] });
        onSelectItem({ kind: 'marker', id: newMarker.id });
        return;
      }

      // 5. Textbox placement tool
      if (tool === 'textbox') {
        const sub = findSubplotAtPx(pt.x, pt.y, layout) ?? sub0;
        if (sub.kind !== 'analog') return;
        const xVal = mapPxToValue(pt.x, layout.xDomain, sub.x, sub.width);
        const yVal = mapPxToValue(pt.y, sub.yLeft, sub.y, sub.height, true);
        const theme = PLOT_THEMES[figure.theme] ?? PLOT_THEMES['mpl-grid'];
        const newAnnot: PlotAnnotation = {
          id: `ann_${Date.now()}`,
          kind: 'textbox',
          x: xVal,
          y: yVal,
          text: 'Note',
          color: theme.fg,
          bgColor: theme.axesBg,
          bgOpacity: 0.92,
          fontSize: 11.5,
          fontWeight: 'bold',
          textAlign: 'left',
          borderWidth: 1.2,
          padding: 8,
          subplot: sub.index,
          yAxis: 'left',
        };
        onUpdateFigure({ annotations: [...figure.annotations, newAnnot] });
        onSelectItem({ kind: 'annotation', id: newAnnot.id });
        setTimeout(() => itemTextInputRef.current?.select(), 20);
        return;
      }

      // 6. Arrow placement tool (drag tail -> tip)
      if (tool === 'arrow') {
        const sub = findSubplotAtPx(pt.x, pt.y, layout) ?? sub0;
        if (sub.kind !== 'analog') return;
        const xVal = mapPxToValue(pt.x, layout.xDomain, sub.x, sub.width);
        const yVal = mapPxToValue(pt.y, sub.yLeft, sub.y, sub.height, true);
        drag.kind = 'arrowCreate';
        drag.startPx = pt;
        drag.arrowStart = { x: xVal, y: yVal, subplot: sub.index, yAxis: 'left' };
        setArrowDraft({
          subplot: sub.index,
          yAxis: 'left',
          x2: xVal,
          y2: yVal,
          x: xVal,
          y: yVal,
        });
        return;
      }

      // 7. Default 'cursors' mode:
      //    a) Grab Cursor A or B if clicking directly on its line/handle
      if (cursors.enabled && !layout.isHistogram && !layout.isXY) {
        const pxA = mapValueToPx(cursors.a, layout.xDomain, sub0.x, sub0.width);
        const pxB = mapValueToPx(cursors.b, layout.xDomain, sub0.x, sub0.width);
        const dA = Math.abs(pt.x - pxA);
        const dB = Math.abs(pt.x - pxB);
        const nearTop = pt.y <= sub0.y + 22;
        const hitThreshold = nearTop ? 16 : 9;
        if (dA <= hitThreshold || dB <= hitThreshold) {
          onSelectItem(null);
          const which = dA <= dB ? 'A' : 'B';
          drag.kind = which === 'A' ? 'cursorA' : 'cursorB';
          applyCursorAtPoint(which, pt, layout);
          return;
        }
      }

      //    b) Click or drag directly on a plotted trace to select it or move it to another subplot
      const hitTr = hitTestTrace(pt.x, pt.y, layout, 10);
      if (hitTr) {
        onSelectItem(null);
        onSelectTrace(hitTr.trace.config.id);
        if (hitTr.subplot.kind === 'analog' && !layout.isHistogram && !layout.isEye && !layout.isXY) {
          drag.kind = 'traceDragPending';
          drag.startPx = pt;
          drag.dragTrace = {
            id: hitTr.trace.config.id,
            label: hitTr.trace.config.label,
            color: hitTr.trace.config.color,
            subplot: hitTr.subplot.index,
          };
        }
        return;
      }

      //    c) Clicking empty plot background moves nearest cursor (if enabled)
      onSelectItem(null);
      if (cursors.enabled && !layout.isHistogram && !layout.isXY) {
        const pxA = mapValueToPx(cursors.a, layout.xDomain, sub0.x, sub0.width);
        const pxB = mapValueToPx(cursors.b, layout.xDomain, sub0.x, sub0.width);
        const which = Math.abs(pt.x - pxA) <= Math.abs(pt.x - pxB) ? 'A' : 'B';
        drag.kind = which === 'A' ? 'cursorA' : 'cursorB';
        applyCursorAtPoint(which, pt, layout);
      }
    },
    [
      tool,
      figure.markers,
      figure.annotations,
      figure.theme,
      cursors,
      snapMode,
      selectedTraceId,
      onUpdateFigure,
      onSelectTrace,
      onSelectItem,
      applyCursorAtPoint,
    ]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const layout = layoutRef.current;
      if (!layout || layout.subplots.length === 0) return;
      const pt = getLocalPx(e);
      hoverPxRef.current = pt;
      setHoverPx(pt);

      const sub0 = layout.subplots[0];
      const lastSub = layout.subplots[layout.subplots.length - 1];
      const drag = dragRef.current;

      if (!drag.kind) {
        if (tool === 'marker') {
          setMarkerPreview(snapPointToTrace(pt.x, pt.y, layout, snapMode, selectedTraceId));
        } else if (markerPreview) {
          setMarkerPreview(null);
        }
        if (tool === 'cursors') {
          const hit = hitTestTrace(pt.x, pt.y, layout, 9);
          setHoveredTrace((prev) =>
            prev?.id === hit?.trace.config.id
              ? prev
              : hit
                ? { id: hit.trace.config.id, label: hit.trace.config.label }
                : null
          );
        } else if (hoveredTrace) {
          setHoveredTrace(null);
        }
        return;
      }

      if (drag.kind === 'cursorA' || drag.kind === 'cursorB') {
        applyCursorAtPoint(drag.kind === 'cursorA' ? 'A' : 'B', pt, layout);
      } else if (drag.kind === 'zoom') {
        const nextBox = drag.zoomXOnly
          ? {
              x0: drag.startPx.x,
              y0: sub0.y,
              x1: Math.max(sub0.x, Math.min(sub0.x + sub0.width, pt.x)),
              y1: lastSub.y + lastSub.height,
              xOnly: true,
            }
          : { x0: drag.startPx.x, y0: drag.startPx.y, x1: pt.x, y1: pt.y, xOnly: false };
        drag.zoomBox = nextBox;
        setZoomBox(nextBox);
      } else if (drag.kind === 'pan' && !layout.xDomain.log) {
        const dxFrac = (pt.x - drag.startPx.x) / Math.max(1, sub0.width);
        const spanX = drag.startXDomain[1] - drag.startXDomain[0];
        onUpdateFigure({
          xLim: [drag.startXDomain[0] - dxFrac * spanX, drag.startXDomain[1] - dxFrac * spanX],
        });
      } else if (drag.kind === 'markerLabelDrag') {
        const nextDx = drag.markerLabelStartDx + (pt.x - drag.startPx.x);
        const nextDy = drag.markerLabelStartDy + (pt.y - drag.startPx.y);
        onUpdateFigure({
          markers: figure.markers.map((m) =>
            m.id === drag.itemId ? { ...m, labelDx: nextDx, labelDy: nextDy } : m
          ),
        });
      } else if (drag.kind === 'markerDrag') {
        const snapped = snapPointToTrace(pt.x, pt.y, layout, snapMode, selectedTraceId);
        if (snapped) {
          onUpdateFigure({
            markers: figure.markers.map((m) =>
              m.id === drag.itemId
                ? {
                    ...m,
                    x: snapped.x,
                    y: snapped.y,
                    traceId: snapped.traceId,
                    color: snapped.traceId ? snapped.color : m.color,
                    subplot: snapped.subplot,
                    yAxis: snapped.yAxis,
                  }
                : m
            ),
          });
        }
      } else if (drag.kind === 'annotBody' || drag.kind === 'annotTip' || drag.kind === 'annotTail') {
        const ann = figure.annotations.find((a) => a.id === drag.itemId);
        if (!ann) return;
        const aSub = layout.subplots.find((s) => s.index === ann.subplot) ?? sub0;
        if (aSub.kind !== 'analog') return;
        const yDom = ann.yAxis === 'right' && aSub.yRight ? aSub.yRight : aSub.yLeft;
        const dataX = mapPxToValue(pt.x, layout.xDomain, aSub.x, aSub.width);
        const dataY = mapPxToValue(pt.y, yDom, aSub.y, aSub.height, true);

        onUpdateFigure({
          annotations: figure.annotations.map((a) => {
            if (a.id !== drag.itemId) return a;
            if (drag.kind === 'annotBody') {
              const nx = dataX + drag.annotOffsetX;
              const ny = dataY + drag.annotOffsetY;
              return a.kind === 'arrow'
                ? { ...a, x: nx, y: ny, x2: nx + drag.annotOrigDx, y2: ny + drag.annotOrigDy }
                : { ...a, x: nx, y: ny };
            }
            if (drag.kind === 'annotTip') {
              return { ...a, x: dataX, y: dataY };
            }
            return { ...a, x2: dataX, y2: dataY };
          }),
        });
      } else if (drag.kind === 'arrowCreate' && drag.arrowStart) {
        const aSub = layout.subplots.find((s) => s.index === drag.arrowStart!.subplot) ?? sub0;
        const xVal = mapPxToValue(pt.x, layout.xDomain, aSub.x, aSub.width);
        const yVal = mapPxToValue(pt.y, aSub.yLeft, aSub.y, aSub.height, true);
        setArrowDraft({
          subplot: drag.arrowStart.subplot,
          yAxis: drag.arrowStart.yAxis,
          x2: drag.arrowStart.x,
          y2: drag.arrowStart.y,
          x: xVal,
          y: yVal,
        });
      } else if (drag.kind === 'traceDragPending' && drag.dragTrace) {
        if (Math.hypot(pt.x - drag.startPx.x, pt.y - drag.startPx.y) > 10) {
          drag.kind = 'traceDrag';
          const dropTarget = resolveDropSubplot(pt.y, layout, drag.dragTrace.subplot);
          setTraceDrag({
            traceId: drag.dragTrace.id,
            traceLabel: drag.dragTrace.label,
            traceColor: drag.dragTrace.color,
            pointerPx: pt,
            dropTarget,
          });
        }
      } else if (drag.kind === 'traceDrag' && drag.dragTrace) {
        const dropTarget = resolveDropSubplot(pt.y, layout, drag.dragTrace.subplot);
        setTraceDrag({
          traceId: drag.dragTrace.id,
          traceLabel: drag.dragTrace.label,
          traceColor: drag.dragTrace.color,
          pointerPx: pt,
          dropTarget,
        });
      }
    },
    [
      tool,
      snapMode,
      selectedTraceId,
      markerPreview,
      hoveredTrace,
      figure.markers,
      figure.annotations,
      applyCursorAtPoint,
      onUpdateFigure,
    ]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const layout = layoutRef.current;
      const drag = dragRef.current;
      const activeBox = drag.zoomBox ?? zoomBox;

      if (drag.kind === 'zoom' && activeBox && layout && layout.subplots.length > 0) {
        const sub = layout.subplots[0];
        const x0 = Math.min(activeBox.x0, activeBox.x1);
        const x1 = Math.max(activeBox.x0, activeBox.x1);
        const y0 = Math.min(activeBox.y0, activeBox.y1);
        const y1 = Math.max(activeBox.y0, activeBox.y1);
        if (x1 - x0 > 10) {
          const newMinX = mapPxToValue(Math.max(sub.x, x0), layout.xDomain, sub.x, sub.width);
          const newMaxX = mapPxToValue(Math.min(sub.x + sub.width, x1), layout.xDomain, sub.x, sub.width);
          const patch: Partial<FigureConfig> = {};
          if (newMaxX > newMinX) patch.xLim = [newMinX, newMaxX];
          if (
            !drag.zoomXOnly &&
            layout.subplots.length === 1 &&
            sub.kind === 'analog' &&
            !sub.yRight &&
            !layout.isHistogram &&
            !layout.isEye &&
            y1 - y0 > 26
          ) {
            const newMaxY = mapPxToValue(Math.max(sub.y, y0), sub.yLeft, sub.y, sub.height, true);
            const newMinY = mapPxToValue(Math.min(sub.y + sub.height, y1), sub.yLeft, sub.y, sub.height, true);
            if (newMaxY > newMinY) patch.yLeftLim = [newMinY, newMaxY];
          }
          if (patch.xLim || patch.yLeftLim) onUpdateFigure(patch);
        }
      } else if (drag.kind === 'arrowCreate' && drag.arrowStart && layout) {
        const aSub = layout.subplots.find((s) => s.index === drag.arrowStart!.subplot) ?? layout.subplots[0];
        const theme = PLOT_THEMES[figure.theme] ?? PLOT_THEMES['mpl-grid'];
        let tipX = arrowDraft?.x ?? drag.arrowStart.x;
        let tipY = arrowDraft?.y ?? drag.arrowStart.y;
        let tailX = drag.arrowStart.x;
        let tailY = drag.arrowStart.y;

        // If user clicked without dragging, generate a neat short arrow pointing at the clicked spot
        if (
          Math.abs(tipX - tailX) <= 1e-18 &&
          Math.abs(tipY - tailY) <= 1e-18 &&
          aSub &&
          aSub.kind === 'analog'
        ) {
          tipX = drag.arrowStart.x;
          tipY = drag.arrowStart.y;
          tailX = mapPxToValue(drag.startPx.x + 48, layout.xDomain, aSub.x, aSub.width);
          tailY = mapPxToValue(drag.startPx.y - 36, aSub.yLeft, aSub.y, aSub.height, true);
        }

        const newArrow: PlotAnnotation = {
          id: `ann_${Date.now()}`,
          kind: 'arrow',
          x: tipX,
          y: tipY,
          x2: tailX,
          y2: tailY,
          text: '',
          color: theme.cursorA,
          subplot: drag.arrowStart.subplot,
          yAxis: drag.arrowStart.yAxis,
        };
        onUpdateFigure({ annotations: [...figure.annotations, newArrow] });
        onSelectItem({ kind: 'annotation', id: newArrow.id });
        setTimeout(() => itemTextInputRef.current?.focus(), 20);
      } else if (drag.kind === 'traceDrag' && drag.dragTrace && traceDrag?.dropTarget) {
        const target = traceDrag.dropTarget;
        if (target.kind === 'new' || target.targetSubplot !== drag.dragTrace.subplot) {
          onMoveTraceToSubplot(drag.dragTrace.id, target.targetSubplot);
        }
      }

      drag.kind = null;
      drag.zoomXOnly = false;
      drag.zoomBox = null;
      drag.arrowStart = null;
      drag.dragTrace = null;
      setZoomBox(null);
      setArrowDraft(null);
      setTraceDrag(null);
    },
    [
      zoomBox,
      arrowDraft,
      traceDrag,
      figure.theme,
      figure.annotations,
      onUpdateFigure,
      onSelectItem,
      onMoveTraceToSubplot,
    ]
  );

  const handlePointerCancel = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const drag = dragRef.current;
    drag.kind = null;
    drag.zoomXOnly = false;
    drag.zoomBox = null;
    drag.arrowStart = null;
    drag.dragTrace = null;
    setZoomBox(null);
    setArrowDraft(null);
    setTraceDrag(null);
  }, []);

  const hoverReadout = (() => {
    const layout = layoutRef.current;
    if (!hoverPx || !layout || layout.subplots.length === 0) return null;
    const sub = findSubplotAtPx(hoverPx.x, hoverPx.y, layout);
    if (!sub) return null;
    const hx = mapPxToValue(hoverPx.x, layout.xDomain, sub.x, sub.width);
    const hy = mapPxToValue(hoverPx.y, sub.yLeft, sub.y, sub.height, true);
    return { hx, hy };
  })();

  const selectedMarker =
    selectedItem?.kind === 'marker'
      ? figure.markers.find((m) => m.id === selectedItem.id) ?? null
      : null;
  const selectedAnnotation =
    selectedItem?.kind === 'annotation'
      ? figure.annotations.find((a) => a.id === selectedItem.id) ?? null
      : null;

  const totalPinsAndNotes = figure.markers.length + figure.annotations.length;

  const canvasCursor = traceDrag
    ? 'grabbing'
    : tool === 'zoom' || tool === 'marker' || tool === 'arrow'
      ? 'crosshair'
      : tool === 'textbox'
        ? 'text'
        : tool === 'pan'
          ? 'grab'
          : hoveredTrace
            ? 'pointer'
            : 'default';

  return (
    <div className={styles.stageCard}>
      {/* Top Toolbar */}
      <div className={styles.stageToolbar}>
        <div className={styles.toolbarGroup}>
          <select
            aria-label="Plot type"
            className={styles.select}
            style={{ width: 'auto' }}
            value={figure.mode}
            onChange={(e) => onUpdateFigure({ mode: e.target.value as PlotMode })}
          >
            {PLOT_MODES.map((m) => (
              <option key={m} value={m}>
                {t(`plotter.mode.${m}` as Parameters<typeof t>[0])}
              </option>
            ))}
          </select>

          <select
            aria-label="Plot theme"
            className={styles.select}
            style={{ width: 'auto' }}
            value={figure.theme}
            onChange={(e) => onUpdateFigure({ theme: e.target.value as PlotThemeId })}
          >
            {Object.values(PLOT_THEMES).map((th) => (
              <option key={th.id} value={th.id}>
                {th.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            className={`${styles.toolBtn} ${tool === 'cursors' ? styles.toolBtnActive : ''}`}
            onClick={() => {
              setTool('cursors');
              if (!cursors.enabled) onUpdateCursors({ enabled: true });
            }}
          >
            <Crosshair size={13} />
            {t('plotter.tool.cursors')}
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${tool === 'marker' ? styles.toolBtnActive : ''}`}
            onClick={() => setTool('marker')}
          >
            <Pin size={13} />
            {t('plotter.tool.marker')}
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${tool === 'textbox' ? styles.toolBtnActive : ''}`}
            onClick={() => setTool('textbox')}
          >
            <TypeIcon size={13} />
            {t('plotter.tool.textbox')}
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${tool === 'arrow' ? styles.toolBtnActive : ''}`}
            onClick={() => setTool('arrow')}
          >
            <ArrowUpRight size={13} />
            {t('plotter.tool.arrow')}
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${tool === 'zoom' ? styles.toolBtnActive : ''}`}
            onClick={() => setTool('zoom')}
          >
            <Search size={13} />
            {t('plotter.tool.zoom')}
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${tool === 'pan' ? styles.toolBtnActive : ''}`}
            onClick={() => setTool('pan')}
          >
            <Hand size={13} />
            {t('plotter.tool.pan')}
          </button>
        </div>

        <div className={styles.toolbarGroup}>
          <select
            aria-label={t('plotter.snap.label')}
            className={styles.select}
            style={{ width: 'auto' }}
            value={snapMode}
            onChange={(e) =>
              onUpdateCursors({
                snapMode: e.target.value as CursorSnapMode,
                aTraceId: e.target.value === 'free' ? null : cursors.aTraceId,
                bTraceId: e.target.value === 'free' ? null : cursors.bTraceId,
              })
            }
          >
            <option value="free">{t('plotter.snap.free')}</option>
            <option value="selected">{t('plotter.snap.selected')}</option>
            <option value="closest">{t('plotter.snap.closest')}</option>
          </select>

          <button
            type="button"
            className={`${styles.toolBtn} ${cursors.enabled ? styles.toolBtnActive : ''}`}
            onClick={() => onUpdateCursors({ enabled: !cursors.enabled })}
          >
            {t('plotter.action.toggleCursors')}
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${figure.xScale === 'log' ? styles.toolBtnActive : ''}`}
            onClick={() =>
              onUpdateFigure({ xScale: figure.xScale === 'log' ? 'linear' : 'log', xLim: null })
            }
          >
            {t('plotter.action.logX')}
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${figure.yLeftScale === 'log' ? styles.toolBtnActive : ''}`}
            onClick={() =>
              onUpdateFigure({
                yLeftScale: figure.yLeftScale === 'log' ? 'linear' : 'log',
                yLeftLim: null,
              })
            }
          >
            {t('plotter.action.logY')}
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${figure.showGrid ? styles.toolBtnActive : ''}`}
            onClick={() => onUpdateFigure({ showGrid: !figure.showGrid })}
          >
            <Grid size={13} />
            {t('plotter.action.grid')}
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${figure.subplotMode === 'stacked' ? styles.toolBtnActive : ''}`}
            onClick={() =>
              onUpdateFigure({
                subplotMode: figure.subplotMode === 'stacked' ? 'single' : 'stacked',
              })
            }
          >
            <Layers size={13} />
            {figure.subplotMode === 'stacked'
              ? t('plotter.action.stacked')
              : t('plotter.action.single')}
          </button>
          <button type="button" className={styles.toolBtn} onClick={onResetZoom}>
            <Maximize2 size={13} />
            {t('plotter.action.resetZoom')}
          </button>
          {totalPinsAndNotes > 0 && (
            <button
              type="button"
              className={styles.toolBtn}
              onClick={() => {
                onUpdateFigure({ markers: [], annotations: [] });
                onSelectItem(null);
              }}
            >
              <Trash2 size={13} />
              {t('plotter.annot.clearAll')} ({totalPinsAndNotes})
            </button>
          )}
        </div>
      </div>

      {/* Main Matplotlib Figure Canvas */}
      <div ref={wrapRef} className={styles.canvasWrap}>
        <canvas
          ref={canvasRef}
          data-testid="plotter-canvas"
          className={styles.canvas}
          style={{
            width: `${canvasSize.width}px`,
            height: `${canvasSize.height}px`,
            cursor: canvasCursor,
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onPointerLeave={() => {
            hoverPxRef.current = null;
            setHoverPx(null);
            setMarkerPreview(null);
            setHoveredTrace(null);
          }}
          onContextMenu={(e) => e.preventDefault()}
          onDoubleClick={onResetZoom}
        />
      </div>

      <PlotStageFooter
        traces={traces}
        activeTrace={activeTrace}
        figure={figure}
        cursors={cursors}
        snapMode={snapMode}
        xUnit={xUnit}
        selectedMarker={selectedMarker}
        selectedAnnotation={selectedAnnotation}
        itemTextInputRef={itemTextInputRef}
        hoveredTraceLabel={hoveredTrace?.label ?? null}
        hoverReadout={hoverReadout}
        fftStatus={fftStatus}
        onUpdateFigure={onUpdateFigure}
        onResetZoom={onResetZoom}
        onClearHomeLimits={onClearHomeLimits}
        onClearSelection={() => onSelectItem(null)}
        onSendToFft={onSendToFft}
      />
    </div>
  );
}
