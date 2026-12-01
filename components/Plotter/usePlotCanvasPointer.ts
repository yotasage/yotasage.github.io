import type React from 'react';
import { useRef } from 'react';
import { CanvasMenuState } from './CanvasContextMenu';
import {
  AxisTextHit,
  HoverTraceSample,
  SnappedPoint,
  findSubplotAtPx,
  hitTestAnnotation,
  hitTestAxisText,
  hitTestCursor,
  hitTestLegend,
  hitTestMarker,
  hitTestSpan,
  hitTestSubplotDivider,
  hitTestTrace,
  resolveBoxZoomRect,
  resolveDropSubplot,
  resolveSpanBounds,
  sampleAllVisibleAtX,
  snapPointToTrace,
} from '../../lib/plotter/interaction';
import { PlotLayout, mapPxToValue } from '../../lib/plotter/layout';
import { ArrowDraft, SelectedCanvasItem, TraceDragOverlay } from '../../lib/plotter/overlayRenderer';
import {
  CursorSnapMode,
  CursorState,
  FigureConfig,
  InteractionTool,
  PlotAnnotation,
  PlotMarker,
  ResolvedTrace,
} from '../../lib/plotter/types';

export interface HoverHudState {
  px: number;
  py: number;
  xVal: number;
  samples: HoverTraceSample[];
}

interface UsePlotCanvasPointerArgs {
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  layoutRef: React.RefObject<PlotLayout | null>;
  hoverPxRef: React.MutableRefObject<{ x: number; y: number } | null>;
  hoveredTraceRef: React.MutableRefObject<{ id: string; label: string } | null>;
  markerPreviewRef: React.MutableRefObject<SnappedPoint | null>;
  hoveredDividerYRef: React.MutableRefObject<number | null>;
  zoomBoxRef: React.MutableRefObject<{ x0: number; y0: number; x1: number; y1: number; xOnly?: boolean } | null>;
  arrowDraftRef: React.MutableRefObject<ArrowDraft | null>;
  traceDragRef: React.MutableRefObject<TraceDragOverlay | null>;
  itemTextInputRef: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  traces: ResolvedTrace[];
  activeTrace: ResolvedTrace | null;
  selectedTraceId: string | null;
  selectedItem: SelectedCanvasItem | null;
  figure: FigureConfig;
  cursors: CursorState;
  tool: InteractionTool;
  snapMode: CursorSnapMode;
  isSiteDark: boolean;
  setCursorStyle: (s: string) => void;
  setHoveredTraceLabel: (label: string | null) => void;
  setHoverHud: (hud: HoverHudState | null) => void;
  setContextMenu: (menu: CanvasMenuState | null) => void;
  setInlineEdit: (hit: AxisTextHit | null) => void;
  setInlineEditVal: (val: string) => void;
  onSelectTrace: (id: string) => void;
  onSelectItem: (item: SelectedCanvasItem | null) => void;
  onMoveTraceToSubplot: (traceId: string, targetSubplot: number) => void;
  onUpdateFigure: (patch: Partial<FigureConfig>, recordHistory?: boolean) => void;
  onUpdateCursors: (patch: Partial<CursorState>) => void;
  onResetZoom: () => void;
  scheduleOverlayRedraw: () => void;
}

type DragState =
  | { kind: 'cursorA'; pointerId: number }
  | { kind: 'cursorB'; pointerId: number }
  | { kind: 'boxZoom'; pointerId: number; x0: number; y0: number; subplotIdx: number; xOnly: boolean; rightButton: boolean }
  | {
      kind: 'pan';
      pointerId: number;
      startX: number;
      startY: number;
      xMin: number;
      xMax: number;
      yMin: number;
      yMax: number;
      subplotIdx: number;
      subWidth: number;
      subHeight: number;
      xLog: boolean;
      yLog: boolean;
    }
  | { kind: 'markerPin'; pointerId: number; id: string }
  | { kind: 'markerLabel'; pointerId: number; id: string; startPx: number; startPy: number; origDx: number; origDy: number }
  | { kind: 'annotBody'; pointerId: number; id: string; startPx: number; startPy: number; origX: number; origY: number; origX2?: number; origY2?: number }
  | { kind: 'annotTip'; pointerId: number; id: string }
  | { kind: 'annotTail'; pointerId: number; id: string }
  | { kind: 'arrowCreate'; pointerId: number; startPx: number; startPy: number; startXVal: number; startYVal: number; subplotIdx: number; yAxis: 'left' | 'right' }
  | { kind: 'legend'; pointerId: number; startPx: number; startPy: number; origDx: number; origDy: number }
  | {
      kind: 'divider';
      pointerId: number;
      upperIndex: number;
      lowerIndex: number;
      startPy: number;
      upperH: number;
      lowerH: number;
      upperWeight: number;
      lowerWeight: number;
    }
  | {
      kind: 'traceDrag';
      pointerId: number;
      traceId: string;
      traceLabel: string;
      traceColor: string;
      sourceSubplot: number;
      startPx: number;
      startPy: number;
      moved: boolean;
    }
  | {
      kind: 'spanEdge';
      pointerId: number;
      id: string;
      edge: 'min' | 'max';
      orientation: 'v' | 'h';
      subplotIdx: number;
    }
  | {
      kind: 'spanBody';
      pointerId: number;
      id: string;
      orientation: 'v' | 'h';
      subplotIdx: number;
      startPx: number;
      startPy: number;
      origMin: number;
      origMax: number;
    };

export function usePlotCanvasPointer(args: UsePlotCanvasPointerArgs) {
  const {
    overlayCanvasRef,
    layoutRef,
    hoverPxRef,
    hoveredTraceRef,
    markerPreviewRef,
    hoveredDividerYRef,
    zoomBoxRef,
    arrowDraftRef,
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
    setCursorStyle,
    setHoveredTraceLabel,
    setHoverHud,
    setContextMenu,
    setInlineEdit,
    setInlineEditVal,
    onSelectTrace,
    onSelectItem,
    onMoveTraceToSubplot,
    onUpdateFigure,
    onUpdateCursors,
    onResetZoom,
    scheduleOverlayRedraw,
  } = args;

  const dragRef = useRef<DragState | null>(null);
  const rightClickStartRef = useRef<{ clientX: number; clientY: number; px: number; py: number } | null>(null);

  const getLocalPx = (e: React.PointerEvent<HTMLCanvasElement> | React.MouseEvent<HTMLCanvasElement>) => {
    const rect = overlayCanvasRef.current?.getBoundingClientRect();
    if (!rect) return { px: 0, py: 0 };
    return { px: e.clientX - rect.left, py: e.clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const layout = layoutRef.current;
    if (!layout || layout.subplots.length === 0) return;
    setContextMenu(null);

    const { px, py } = getLocalPx(e);
    const canvas = overlayCanvasRef.current;

    // Right mouse button: record start for context menu vs right-drag zoom
    if (e.button === 2) {
      rightClickStartRef.current = { clientX: e.clientX, clientY: e.clientY, px, py };
      const hitSub = findSubplotAtPx(px, py, layout);
      const xOnly = !hitSub;
      const sub = hitSub ?? layout.subplots[0];
      dragRef.current = {
        kind: 'boxZoom',
        pointerId: e.pointerId,
        x0: px,
        y0: py,
        subplotIdx: sub.index,
        xOnly,
        rightButton: true,
      };
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    if (e.button !== 0) return;

    // 1. Subplot divider resize
    const divHit = hitTestSubplotDivider(px, py, layout);
    if (divHit) {
      const upper = layout.subplots.find((s) => s.index === divHit.upperIndex);
      const lower = layout.subplots.find((s) => s.index === divHit.lowerIndex);
      if (upper && lower) {
        dragRef.current = {
          kind: 'divider',
          pointerId: e.pointerId,
          upperIndex: upper.index,
          lowerIndex: lower.index,
          startPy: py,
          upperH: upper.height,
          lowerH: lower.height,
          upperWeight: figure.subplotConfigs?.[upper.index]?.heightWeight ?? 1,
          lowerWeight: figure.subplotConfigs?.[lower.index]?.heightWeight ?? 1,
        };
        canvas?.setPointerCapture(e.pointerId);
        return;
      }
    }

    // 2. Legend drag
    const legendHit = hitTestLegend(px, py, layout, figure);
    if (legendHit && tool === 'cursors') {
      dragRef.current = {
        kind: 'legend',
        pointerId: e.pointerId,
        startPx: px,
        startPy: py,
        origDx: figure.legendOffset?.x ?? 0,
        origDy: figure.legendOffset?.y ?? 0,
      };
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    // 3. Annotation tools (marker, textbox, arrow)
    const sub = findSubplotAtPx(px, py, layout);
    if (tool === 'marker' && sub && sub.kind === 'analog') {
      const snapped = snapPointToTrace(px, py, layout, snapMode, selectedTraceId);
      if (snapped) {
        const idx = figure.markers.length + 1;
        const newMarker: PlotMarker = {
          id: `mk_${Date.now()}_${idx}`,
          x: snapped.x,
          y: snapped.y,
          traceId: snapped.traceId,
          label: `M${idx}`,
          color: snapped.traceId ? snapped.color : '#dc2626',
          subplot: snapped.subplot,
          yAxis: snapped.yAxis,
        };
        onUpdateFigure({ markers: [...figure.markers, newMarker] });
        onSelectItem({ kind: 'marker', id: newMarker.id });
      }
      return;
    }

    if (tool === 'textbox' && sub && sub.kind === 'analog') {
      const xVal = mapPxToValue(px, layout.xDomain, sub.x, sub.width);
      const yVal = mapPxToValue(py, sub.yLeft, sub.y, sub.height, true);
      const newAnnot: PlotAnnotation = {
        id: `an_${Date.now()}`,
        kind: 'textbox',
        x: xVal,
        y: yVal,
        text: 'Note',
        color: '#0f172a',
        subplot: sub.index,
        yAxis: 'left',
      };
      onUpdateFigure({ annotations: [...figure.annotations, newAnnot] });
      onSelectItem({ kind: 'annotation', id: newAnnot.id });
      window.setTimeout(() => itemTextInputRef.current?.focus(), 40);
      return;
    }

    if (tool === 'arrow' && sub && sub.kind === 'analog') {
      const xVal = mapPxToValue(px, layout.xDomain, sub.x, sub.width);
      const yVal = mapPxToValue(py, sub.yLeft, sub.y, sub.height, true);
      dragRef.current = {
        kind: 'arrowCreate',
        pointerId: e.pointerId,
        startPx: px,
        startPy: py,
        startXVal: xVal,
        startYVal: yVal,
        subplotIdx: sub.index,
        yAxis: 'left',
      };
      arrowDraftRef.current = {
        subplot: sub.index,
        yAxis: 'left',
        x2: xVal,
        y2: yVal,
        x: xVal,
        y: yVal,
      };
      canvas?.setPointerCapture(e.pointerId);
      scheduleOverlayRedraw();
      return;
    }

    // 4. Existing marker or annotation hit-test
    const mkHit = hitTestMarker(px, py, figure.markers, layout);
    if (mkHit) {
      const mk = mkHit.marker;
      onSelectItem({ kind: 'marker', id: mk.id });
      if (mkHit.handle === 'label') {
        dragRef.current = {
          kind: 'markerLabel',
          pointerId: e.pointerId,
          id: mk.id,
          startPx: px,
          startPy: py,
          origDx: mk.labelDx ?? 0,
          origDy: mk.labelDy ?? 0,
        };
      } else {
        dragRef.current = { kind: 'markerPin', pointerId: e.pointerId, id: mk.id };
      }
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    const anHit = hitTestAnnotation(px, py, figure.annotations, layout);
    if (anHit) {
      const an = anHit.annotation;
      onSelectItem({ kind: 'annotation', id: an.id });
      if (anHit.handle === 'tip') {
        dragRef.current = { kind: 'annotTip', pointerId: e.pointerId, id: an.id };
      } else if (anHit.handle === 'tail') {
        dragRef.current = { kind: 'annotTail', pointerId: e.pointerId, id: an.id };
      } else {
        dragRef.current = {
          kind: 'annotBody',
          pointerId: e.pointerId,
          id: an.id,
          startPx: px,
          startPy: py,
          origX: an.x,
          origY: an.y,
          origX2: an.x2,
          origY2: an.y2,
        };
      }
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    // 5. Box zoom tool
    if (tool === 'zoom' && sub) {
      dragRef.current = {
        kind: 'boxZoom',
        pointerId: e.pointerId,
        x0: px,
        y0: py,
        subplotIdx: sub.index,
        xOnly: false,
        rightButton: false,
      };
      zoomBoxRef.current = { x0: px, y0: py, x1: px, y1: py, xOnly: false };
      canvas?.setPointerCapture(e.pointerId);
      scheduleOverlayRedraw();
      return;
    }

    // 6. Pan tool
    if (tool === 'pan' && sub) {
      dragRef.current = {
        kind: 'pan',
        pointerId: e.pointerId,
        startX: px,
        startY: py,
        xMin: layout.xDomain.min,
        xMax: layout.xDomain.max,
        yMin: sub.yLeft.min,
        yMax: sub.yLeft.max,
        subplotIdx: sub.index,
        subWidth: sub.width,
        subHeight: sub.height,
        xLog: layout.xDomain.log,
        yLog: sub.yLeft.log,
      };
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    // 7. Cursors A / B drag (strict proximity check — never snap on misclick)
    const curHit = hitTestCursor(px, py, cursors, layout, 9);
    if (curHit) {
      dragRef.current = { kind: curHit, pointerId: e.pointerId };
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    // 7b. Selected fixed span edge resize takes priority over trace hit
    if (selectedItem?.kind === 'span') {
      const selSpan = figure.spans.find((s) => s.id === selectedItem.id);
      if (selSpan && !selSpan.followCursors) {
        const edgeHit = hitTestSpan(px, py, [selSpan], layout, cursors, 8);
        if (edgeHit && (edgeHit.handle === 'min' || edgeHit.handle === 'max')) {
          dragRef.current = {
            kind: 'spanEdge',
            pointerId: e.pointerId,
            id: selSpan.id,
            edge: edgeHit.handle,
            orientation: selSpan.orientation,
            subplotIdx: selSpan.subplot,
          };
          canvas?.setPointerCapture(e.pointerId);
          return;
        }
      }
    }

    // 8. Hit trace -> select & enable drag to another subplot lane
    if (sub && sub.kind === 'analog') {
      const trHit = hitTestTrace(px, py, layout);
      if (trHit) {
        onSelectTrace(trHit.trace.config.id);
        onSelectItem(null);
        dragRef.current = {
          kind: 'traceDrag',
          pointerId: e.pointerId,
          traceId: trHit.trace.config.id,
          traceLabel: trHit.trace.config.label,
          traceColor: trHit.trace.config.color,
          sourceSubplot: trHit.subplot.index,
          startPx: px,
          startPy: py,
          moved: false,
        };
        canvas?.setPointerCapture(e.pointerId);
        return;
      }
    }

    // 9. Hit shaded span -> select & allow edge resize or body move (for fixed spans)
    const spHit = hitTestSpan(px, py, figure.spans, layout, cursors, 7);
    if (spHit) {
      const sp = spHit.span;
      onSelectItem({ kind: 'span', id: sp.id });
      if (!sp.followCursors) {
        if (spHit.handle === 'min' || spHit.handle === 'max') {
          dragRef.current = {
            kind: 'spanEdge',
            pointerId: e.pointerId,
            id: sp.id,
            edge: spHit.handle,
            orientation: sp.orientation,
            subplotIdx: sp.subplot,
          };
        } else {
          const { min, max } = resolveSpanBounds(sp, cursors);
          dragRef.current = {
            kind: 'spanBody',
            pointerId: e.pointerId,
            id: sp.id,
            orientation: sp.orientation,
            subplotIdx: sp.subplot,
            startPx: px,
            startPy: py,
            origMin: min,
            origMax: max,
          };
        }
        canvas?.setPointerCapture(e.pointerId);
      }
      return;
    }

    // 10. Empty plot click: clear selection only (do NOT jump A/B cursors)
    onSelectItem(null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const layout = layoutRef.current;
    if (!layout || layout.subplots.length === 0) return;
    const { px, py } = getLocalPx(e);
    hoverPxRef.current = { x: px, y: py };

    const drag = dragRef.current;
    if (drag) {
      if (drag.kind === 'cursorA' || drag.kind === 'cursorB') {
        const first = layout.subplots[0];
        const clampedPx = Math.max(first.x, Math.min(first.x + first.width, px));
        const xVal = mapPxToValue(clampedPx, layout.xDomain, first.x, first.width);
        let snapTraceId: string | null | undefined;
        if (snapMode === 'closest') {
          const snapped = snapPointToTrace(clampedPx, py, layout, 'closest', selectedTraceId);
          snapTraceId = snapped?.traceId ?? null;
        }
        if (drag.kind === 'cursorA') {
          onUpdateCursors({ a: xVal, ...(snapTraceId !== undefined ? { aTraceId: snapTraceId } : {}) });
        } else {
          onUpdateCursors({ b: xVal, ...(snapTraceId !== undefined ? { bTraceId: snapTraceId } : {}) });
        }
        scheduleOverlayRedraw();
        return;
      }

      if (drag.kind === 'boxZoom') {
        const dist = Math.hypot(px - drag.x0, py - drag.y0);
        if (dist > 5) {
          const resolved = resolveBoxZoomRect(
            drag.x0,
            drag.y0,
            px,
            py,
            drag.subplotIdx,
            drag.xOnly,
            drag.rightButton,
            layout
          );
          if (resolved) {
            zoomBoxRef.current = {
              x0: resolved.x0,
              y0: resolved.y0,
              x1: resolved.x1,
              y1: resolved.y1,
              xOnly: resolved.xOnly,
            };
            scheduleOverlayRedraw();
          }
        }
        return;
      }

      if (drag.kind === 'pan') {
        const dxPx = px - drag.startX;
        const dyPx = py - drag.startY;
        let nextXLim: [number, number];
        if (drag.xLog) {
          const l0 = Math.log10(Math.max(1e-30, drag.xMin));
          const l1 = Math.log10(Math.max(1e-30, drag.xMax));
          const d = -(dxPx / Math.max(1, drag.subWidth)) * (l1 - l0);
          nextXLim = [Math.pow(10, l0 + d), Math.pow(10, l1 + d)];
        } else {
          const d = -(dxPx / Math.max(1, drag.subWidth)) * (drag.xMax - drag.xMin);
          nextXLim = [drag.xMin + d, drag.xMax + d];
        }
        let nextYLim: [number, number];
        if (drag.yLog) {
          const l0 = Math.log10(Math.max(1e-30, drag.yMin));
          const l1 = Math.log10(Math.max(1e-30, drag.yMax));
          const d = (dyPx / Math.max(1, drag.subHeight)) * (l1 - l0);
          nextYLim = [Math.pow(10, l0 + d), Math.pow(10, l1 + d)];
        } else {
          const d = (dyPx / Math.max(1, drag.subHeight)) * (drag.yMax - drag.yMin);
          nextYLim = [drag.yMin + d, drag.yMax + d];
        }
        if (layout.subplots.length > 1) {
          onUpdateFigure(
            {
              xLim: nextXLim,
              subplotConfigs: {
                ...(figure.subplotConfigs ?? {}),
                [drag.subplotIdx]: { ...(figure.subplotConfigs?.[drag.subplotIdx] ?? {}), yLeftLim: nextYLim },
              },
            },
            false
          );
        } else {
          onUpdateFigure({ xLim: nextXLim, yLeftLim: nextYLim }, false);
        }
        return;
      }

      if (drag.kind === 'markerPin') {
        const snapped = snapPointToTrace(px, py, layout, snapMode, selectedTraceId);
        if (snapped) {
          onUpdateFigure(
            {
              markers: figure.markers.map((m) =>
                m.id === drag.id
                  ? { ...m, x: snapped.x, y: snapped.y, traceId: snapped.traceId, subplot: snapped.subplot, yAxis: snapped.yAxis }
                  : m
              ),
            },
            false
          );
        }
        return;
      }

      if (drag.kind === 'markerLabel') {
        const dx = drag.origDx + (px - drag.startPx);
        const dy = drag.origDy + (py - drag.startPy);
        onUpdateFigure(
          {
            markers: figure.markers.map((m) => (m.id === drag.id ? { ...m, labelDx: dx, labelDy: dy } : m)),
          },
          false
        );
        return;
      }

      if (drag.kind === 'annotBody' || drag.kind === 'annotTip' || drag.kind === 'annotTail') {
        const an = figure.annotations.find((a) => a.id === drag.id);
        const sub = layout.subplots.find((s) => s.index === (an?.subplot ?? 0)) ?? layout.subplots[0];
        if (!an || !sub) return;
        const yDom = an.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
        const xVal = mapPxToValue(px, layout.xDomain, sub.x, sub.width);
        const yVal = mapPxToValue(py, yDom, sub.y, sub.height, true);
        if (drag.kind === 'annotTip') {
          onUpdateFigure(
            { annotations: figure.annotations.map((a) => (a.id === drag.id ? { ...a, x: xVal, y: yVal } : a)) },
            false
          );
        } else if (drag.kind === 'annotTail') {
          onUpdateFigure(
            { annotations: figure.annotations.map((a) => (a.id === drag.id ? { ...a, x2: xVal, y2: yVal } : a)) },
            false
          );
        } else {
          const sx0 = mapPxToValue(drag.startPx, layout.xDomain, sub.x, sub.width);
          const sy0 = mapPxToValue(drag.startPy, yDom, sub.y, sub.height, true);
          const dx = xVal - sx0;
          const dy = yVal - sy0;
          onUpdateFigure(
            {
              annotations: figure.annotations.map((a) =>
                a.id === drag.id
                  ? {
                      ...a,
                      x: drag.origX + dx,
                      y: drag.origY + dy,
                      ...(drag.origX2 !== undefined ? { x2: drag.origX2 + dx } : {}),
                      ...(drag.origY2 !== undefined ? { y2: drag.origY2 + dy } : {}),
                    }
                  : a
              ),
            },
            false
          );
        }
        return;
      }

      if (drag.kind === 'arrowCreate') {
        const sub = layout.subplots.find((s) => s.index === drag.subplotIdx) ?? layout.subplots[0];
        if (sub) {
          const xVal = mapPxToValue(px, layout.xDomain, sub.x, sub.width);
          const yVal = mapPxToValue(py, sub.yLeft, sub.y, sub.height, true);
          arrowDraftRef.current = {
            subplot: drag.subplotIdx,
            yAxis: drag.yAxis,
            x2: drag.startXVal,
            y2: drag.startYVal,
            x: xVal,
            y: yVal,
          };
          scheduleOverlayRedraw();
        }
        return;
      }

      if (drag.kind === 'legend') {
        onUpdateFigure(
          {
            legendOffset: {
              x: drag.origDx + (px - drag.startPx),
              y: drag.origDy + (py - drag.startPy),
            },
          },
          false
        );
        return;
      }

      if (drag.kind === 'divider') {
        const delta = py - drag.startPy;
        const totalH = Math.max(80, drag.upperH + drag.lowerH);
        const totalW = drag.upperWeight + drag.lowerWeight;
        const fracUpper = Math.max(0.2, Math.min(0.8, (drag.upperH + delta) / totalH));
        onUpdateFigure(
          {
            subplotConfigs: {
              ...(figure.subplotConfigs ?? {}),
              [drag.upperIndex]: {
                ...(figure.subplotConfigs?.[drag.upperIndex] ?? {}),
                heightWeight: Number((totalW * fracUpper).toFixed(3)),
              },
              [drag.lowerIndex]: {
                ...(figure.subplotConfigs?.[drag.lowerIndex] ?? {}),
                heightWeight: Number((totalW * (1 - fracUpper)).toFixed(3)),
              },
            },
          },
          false
        );
        return;
      }

      if (drag.kind === 'spanEdge') {
        const sub = layout.subplots.find((s) => s.index === drag.subplotIdx) ?? layout.subplots[0];
        if (sub && sub.kind === 'analog') {
          const val =
            drag.orientation === 'v'
              ? mapPxToValue(Math.max(sub.x, Math.min(sub.x + sub.width, px)), layout.xDomain, sub.x, sub.width)
              : mapPxToValue(Math.max(sub.y, Math.min(sub.y + sub.height, py)), sub.yLeft, sub.y, sub.height, true);
          onUpdateFigure(
            {
              spans: figure.spans.map((s) =>
                s.id === drag.id ? (drag.edge === 'min' ? { ...s, min: val } : { ...s, max: val }) : s
              ),
            },
            false
          );
        }
        return;
      }

      if (drag.kind === 'spanBody') {
        const sub = layout.subplots.find((s) => s.index === drag.subplotIdx) ?? layout.subplots[0];
        if (sub && sub.kind === 'analog') {
          let nextMin = drag.origMin;
          let nextMax = drag.origMax;
          if (drag.orientation === 'v') {
            if (layout.xDomain.log) {
              const v0 = mapPxToValue(drag.startPx, layout.xDomain, sub.x, sub.width);
              const v1 = mapPxToValue(px, layout.xDomain, sub.x, sub.width);
              const ratio = v0 > 0 ? v1 / v0 : 1;
              nextMin = drag.origMin * ratio;
              nextMax = drag.origMax * ratio;
            } else {
              const v0 = mapPxToValue(drag.startPx, layout.xDomain, sub.x, sub.width);
              const v1 = mapPxToValue(px, layout.xDomain, sub.x, sub.width);
              const delta = v1 - v0;
              nextMin = drag.origMin + delta;
              nextMax = drag.origMax + delta;
            }
          } else {
            if (sub.yLeft.log) {
              const v0 = mapPxToValue(drag.startPy, sub.yLeft, sub.y, sub.height, true);
              const v1 = mapPxToValue(py, sub.yLeft, sub.y, sub.height, true);
              const ratio = v0 > 0 ? v1 / v0 : 1;
              nextMin = drag.origMin * ratio;
              nextMax = drag.origMax * ratio;
            } else {
              const v0 = mapPxToValue(drag.startPy, sub.yLeft, sub.y, sub.height, true);
              const v1 = mapPxToValue(py, sub.yLeft, sub.y, sub.height, true);
              const delta = v1 - v0;
              nextMin = drag.origMin + delta;
              nextMax = drag.origMax + delta;
            }
          }
          onUpdateFigure(
            {
              spans: figure.spans.map((s) =>
                s.id === drag.id ? { ...s, min: nextMin, max: nextMax } : s
              ),
            },
            false
          );
        }
        return;
      }

      if (drag.kind === 'traceDrag') {
        if (!drag.moved && Math.hypot(px - drag.startPx, py - drag.startPy) > 10) {
          drag.moved = true;
        }
        if (drag.moved) {
          const dropTarget = resolveDropSubplot(py, layout, drag.sourceSubplot);
          traceDragRef.current = {
            traceId: drag.traceId,
            traceLabel: drag.traceLabel,
            traceColor: drag.traceColor,
            pointerPx: { x: px, y: py },
            dropTarget,
          };
          scheduleOverlayRedraw();
        }
        return;
      }
      return;
    }

    // Idle hover: divider cue, marker preview, hovered trace emphasis, and multi-trace Hover HUD
    const divHit = hitTestSubplotDivider(px, py, layout);
    hoveredDividerYRef.current = divHit ? divHit.y : null;

    const sub = findSubplotAtPx(px, py, layout);
    if (sub) {
      const xVal = mapPxToValue(px, layout.xDomain, sub.x, sub.width);
      const samples = sampleAllVisibleAtX(traces, xVal);
      setHoverHud(samples.length > 0 ? { px, py, xVal, samples } : null);

      if (tool === 'marker' && sub.kind === 'analog') {
        markerPreviewRef.current = snapPointToTrace(px, py, layout, snapMode, selectedTraceId);
      } else {
        markerPreviewRef.current = null;
      }

      const trHit = sub.kind === 'analog' ? hitTestTrace(px, py, layout) : null;
      hoveredTraceRef.current = trHit
        ? { id: trHit.trace.config.id, label: trHit.trace.config.label }
        : null;
      setHoveredTraceLabel(trHit ? trHit.trace.config.label : null);

      const curHover = hitTestCursor(px, py, cursors, layout, 9);
      const spHover = hitTestSpan(px, py, figure.spans, layout, cursors, 7);

      if (divHit) setCursorStyle('row-resize');
      else if (tool === 'pan') setCursorStyle('grab');
      else if (tool === 'zoom' || tool === 'marker' || tool === 'arrow') setCursorStyle('crosshair');
      else if (tool === 'textbox') setCursorStyle('text');
      else if (hitTestLegend(px, py, layout, figure)) setCursorStyle('move');
      else if (curHover) setCursorStyle('ew-resize');
      else if (spHover && !spHover.span.followCursors && (spHover.handle === 'min' || spHover.handle === 'max')) {
        setCursorStyle(spHover.span.orientation === 'v' ? 'ew-resize' : 'ns-resize');
      } else if (trHit) setCursorStyle('pointer');
      else if (spHover) setCursorStyle(spHover.span.followCursors ? 'pointer' : 'grab');
      else setCursorStyle('default');
    } else {
      markerPreviewRef.current = null;
      hoveredTraceRef.current = null;
      setHoveredTraceLabel(null);
      setHoverHud(null);
      setCursorStyle(divHit ? 'row-resize' : 'default');
    }
    scheduleOverlayRedraw();
  };

  const finishDrag = (e: React.PointerEvent<HTMLCanvasElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    dragRef.current = null;
    const layout = layoutRef.current;
    const canvas = overlayCanvasRef.current;
    if (drag && canvas?.hasPointerCapture(drag.pointerId)) {
      try {
        canvas.releasePointerCapture(drag.pointerId);
      } catch {
        // Ignore capture release errors
      }
    }

    if (!drag || !layout || cancelled) {
      zoomBoxRef.current = null;
      arrowDraftRef.current = null;
      traceDragRef.current = null;
      rightClickStartRef.current = null;
      scheduleOverlayRedraw();
      return;
    }

    const { px, py } = getLocalPx(e);

    if (drag.kind === 'boxZoom') {
      zoomBoxRef.current = null;
      const rcStart = rightClickStartRef.current;
      rightClickStartRef.current = null;

      const dragDist = Math.hypot(px - drag.x0, py - drag.y0);
      const box =
        dragDist > 5
          ? resolveBoxZoomRect(
              drag.x0,
              drag.y0,
              px,
              py,
              drag.subplotIdx,
              drag.xOnly,
              drag.rightButton,
              layout
            )
          : null;

      if (!box || (Math.abs(box.x1 - box.x0) < 8 && (box.xOnly || Math.abs(box.y1 - box.y0) < 8))) {
        if (rcStart && e.button === 2 && dragDist < 8) {
          const sub = findSubplotAtPx(rcStart.px, rcStart.py, layout) ?? layout.subplots[0];
          if (sub) {
            const snapped = snapPointToTrace(rcStart.px, rcStart.py, layout, 'closest', selectedTraceId);
            const dataX = snapped ? snapped.x : mapPxToValue(rcStart.px, layout.xDomain, sub.x, sub.width);
            const dataY = snapped ? snapped.y : mapPxToValue(rcStart.py, sub.yLeft, sub.y, sub.height, true);
            const matchTrace =
              (snapped?.traceId ? traces.find((t) => t.config.id === snapped.traceId) : null) ?? activeTrace;
            setContextMenu({
              clientX: rcStart.clientX,
              clientY: rcStart.clientY,
              dataX,
              dataY,
              subplot: sub.index,
              yAxis: snapped?.yAxis ?? 'left',
              traceId: matchTrace?.config.id ?? null,
              traceLabel: matchTrace?.config.label ?? null,
              traceColor: matchTrace?.config.color ?? '#dc2626',
              unit: matchTrace?.config.unit ?? '',
            });
          }
        }
        scheduleOverlayRedraw();
        return;
      }

      const sub = layout.subplots.find((s) => s.index === drag.subplotIdx) ?? layout.subplots[0];
      const leftPx = Math.max(sub.x, Math.min(sub.x + sub.width, Math.min(box.x0, box.x1)));
      const rightPx = Math.max(sub.x, Math.min(sub.x + sub.width, Math.max(box.x0, box.x1)));
      const x0Val = mapPxToValue(leftPx, layout.xDomain, sub.x, sub.width);
      const x1Val = mapPxToValue(rightPx, layout.xDomain, sub.x, sub.width);

      if (box.xOnly || sub.kind !== 'analog') {
        if (x1Val > x0Val) onUpdateFigure({ xLim: [x0Val, x1Val] });
      } else {
        const topPx = Math.max(sub.y, Math.min(sub.y + sub.height, Math.min(box.y0, box.y1)));
        const botPx = Math.max(sub.y, Math.min(sub.y + sub.height, Math.max(box.y0, box.y1)));
        const yMaxVal = mapPxToValue(topPx, sub.yLeft, sub.y, sub.height, true);
        const yMinVal = mapPxToValue(botPx, sub.yLeft, sub.y, sub.height, true);
        if (x1Val > x0Val && yMaxVal > yMinVal) {
          if (layout.subplots.length > 1) {
            onUpdateFigure({
              xLim: [x0Val, x1Val],
              subplotConfigs: {
                ...(figure.subplotConfigs ?? {}),
                [sub.index]: { ...(figure.subplotConfigs?.[sub.index] ?? {}), yLeftLim: [yMinVal, yMaxVal] },
              },
            });
          } else {
            onUpdateFigure({ xLim: [x0Val, x1Val], yLeftLim: [yMinVal, yMaxVal] });
          }
        }
      }
      scheduleOverlayRedraw();
      return;
    }

    if (drag.kind === 'arrowCreate') {
      arrowDraftRef.current = null;
      const sub = layout.subplots.find((s) => s.index === drag.subplotIdx) ?? layout.subplots[0];
      if (sub && Math.hypot(px - drag.startPx, py - drag.startPy) > 10) {
        const xTip = mapPxToValue(px, layout.xDomain, sub.x, sub.width);
        const yTip = mapPxToValue(py, sub.yLeft, sub.y, sub.height, true);
        const newArrow: PlotAnnotation = {
          id: `an_${Date.now()}`,
          kind: 'arrow',
          x: xTip,
          y: yTip,
          x2: drag.startXVal,
          y2: drag.startYVal,
          text: 'Callout',
          color: '#dc2626',
          subplot: sub.index,
          yAxis: drag.yAxis,
        };
        onUpdateFigure({ annotations: [...figure.annotations, newArrow] });
        onSelectItem({ kind: 'annotation', id: newArrow.id });
        window.setTimeout(() => itemTextInputRef.current?.focus(), 40);
      }
      scheduleOverlayRedraw();
      return;
    }

    if (drag.kind === 'spanEdge' || drag.kind === 'spanBody') {
      onUpdateFigure(
        {
          spans: figure.spans.map((s) =>
            s.id === drag.id
              ? { ...s, min: Math.min(s.min, s.max), max: Math.max(s.min, s.max) }
              : s
          ),
        },
        true
      );
      scheduleOverlayRedraw();
      return;
    }

    if (drag.kind === 'traceDrag') {
      const overlayDrag = traceDragRef.current;
      traceDragRef.current = null;
      if (drag.moved && overlayDrag?.dropTarget && overlayDrag.dropTarget.targetSubplot !== drag.sourceSubplot) {
        onMoveTraceToSubplot(drag.traceId, overlayDrag.dropTarget.targetSubplot);
      }
      scheduleOverlayRedraw();
      return;
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const layout = layoutRef.current;
    if (!layout) return;
    const { px, py } = getLocalPx(e);

    const textHit = hitTestAxisText(px, py, layout, figure);
    if (textHit) {
      setInlineEdit(textHit);
      setInlineEditVal(textHit.currentText);
      return;
    }

    const mkHit = hitTestMarker(px, py, figure.markers, layout);
    if (mkHit) {
      onSelectItem({ kind: 'marker', id: mkHit.marker.id });
      window.setTimeout(() => itemTextInputRef.current?.focus(), 30);
      return;
    }

    const anHit = hitTestAnnotation(px, py, figure.annotations, layout);
    if (anHit) {
      onSelectItem({ kind: 'annotation', id: anHit.annotation.id });
      window.setTimeout(() => itemTextInputRef.current?.focus(), 30);
      return;
    }

    onResetZoom();
  };

  return {
    handlePointerDown,
    handlePointerMove,
    finishDrag,
    handleDoubleClick,
  };
}
