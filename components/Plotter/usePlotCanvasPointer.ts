import { packetRibbonAt } from '../../lib/plotter/packetView';
import type React from 'react';
import { useRef } from 'react';
import { POINTER_DRAGS } from '../../lib/plotter/session';
import { figurePatchLabel, gestureLabel } from '../../lib/plotter/undoLabels';
import {
  findNearestAnalogSubplotAtY,
  hitTestAnyCursor,
  resolveAnalogSubplot,
  resolveBuiltInYValue,
  updateCursorById,
} from '../../lib/plotter/cursors';
import {
  AxisTextHit,
  SnappedPoint,
  findSubplotAtPx,
  hitTestAnnotation,
  hitTestAxisStrip,
  hitTestAxisText,
  hitTestLegend,
  hitTestLegendItem,
  hitTestMarker,
  hitTestSpan,
  hitTestSubplotDivider,
  resolveBoxZoomRect,
  resolveDropSubplot,
  resolveSpanBounds,
} from '../../lib/plotter/interaction';
import type { AxisDomain, PlotLayout } from '../../lib/plotter/layout';
import { mapPxToValue, pxToFigureX } from '../../lib/plotter/layoutMap';
import {
  ArrowDraft,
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
  PlotAnnotation,
  ShadedSpanItem,
  resolvePlotTheme,
} from '../../lib/plotter/types';
import type { AxisPopoverState } from './AxisPopover';
import type { CanvasMenuState } from './CanvasContextMenu';
import type { DragSink } from './usePlotterSession';
import type { PlotHostLink } from './usePlotHost';
import { contextMenuAt, hoverAt, hoverMove, markerAt, releaseMarkerPin, snapPointOf } from './pointerHover';
import {
  buildYLimitPatch,
  computeAlignmentSnap,
  panDomainByPixels,
  resolveIdleHoverCursor,
} from './canvasPointerHelpers';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { TOUCH_HIT_PX } from '../../lib/plotter/touch';

export interface UsePlotCanvasPointerArgs {
  plotHost: PlotHostLink;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  /** The core's samples at the pointer's X for the axis badges (U4b). */
  hoverSamplesRef: React.MutableRefObject<ReadonlyArray<{ traceId: string; y: number; digitalValue?: string }> | null>;
  layoutRef: React.RefObject<PlotLayout<PageTrace> | null>;
  hoverPxRef: React.MutableRefObject<{ x: number; y: number } | null>;
  hoveredTraceRef: React.MutableRefObject<{ id: string; label: string } | null>;
  markerPreviewRef: React.MutableRefObject<SnappedPoint | null>;
  hoveredDividerYRef: React.MutableRefObject<number | null>;
  zoomBoxRef: React.MutableRefObject<{ x0: number; y0: number; x1: number; y1: number; xOnly?: boolean } | null>;
  arrowDraftRef: React.MutableRefObject<ArrowDraft | null>;
  spanDraftRef: React.MutableRefObject<SpanDraft | null>;
  snapGuidesRef: React.MutableRefObject<SnapGuidesOverlay | null>;
  traceDragRef: React.MutableRefObject<TraceDragOverlay | null>;
  /** X3b: opens the inline editor on a text box, arrow or marker (ItemTextEditor.tsx); `isNew` while placing one. */
  onEditItemText: (item: SelectedCanvasItem, isNew?: boolean) => boolean;
  traces: PageTrace[];
  activeTrace: PageTrace | null;
  selectedTraceId: string | null;
  selectedItem: SelectedCanvasItem | null;
  figure: FigureConfig;
  cursors: CursorState;
  tool: InteractionTool;
  snapMode: CursorSnapMode;
  isSiteDark: SiteShade;
  xUnit: string;
  setCursorStyle: (s: string) => void;
  setContextMenu: (menu: CanvasMenuState | null) => void;
  setAxisPopover: (pop: AxisPopoverState | null) => void;
  setInlineEdit: (hit: AxisTextHit | null) => void;
  setInlineEditVal: (val: string) => void;
  onSelectTrace: (id: string) => void;
  onToggleTraceVisibility?: (traceId: string, soloAlt?: boolean) => void;
  onSelectItem: (item: SelectedCanvasItem | null, additive?: boolean) => void;
  onMoveTraceToSubplot: (traceId: string, targetSubplot: number) => void;
  /** One labelled edit (the label follows from the patch, usePlotterSession.ts). */
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
  onUpdateCursors: (patch: Partial<CursorState>) => void;
  onResetZoom: () => void;
  /** N10: a click on a decoder's ribbon (the decoder and the time under the pointer) selects its packet table row. */
  onPacketHit?: (hit: { decoderId: string; t: number; tol: number }) => void;
  /** Gestures on items and view moves (POINTER_DRAGS in lib/plotter/session.ts). */
  drag: DragSink;
  scheduleOverlayRedraw: () => void;
}

type DragState =
  | { kind: 'vCursor'; cursorId: string; pointerId: number }
  | { kind: 'hCursor'; cursorId: string; pointerId: number; yAxis: 'left' | 'right' }
  | { kind: 'boxZoom'; pointerId: number; x0: number; y0: number; subplotIdx: number; xOnly: boolean; rightButton: boolean }
  | { kind: 'pan'; pointerId: number; startX: number; startY: number; xDom: AxisDomain; yDom: AxisDomain | null; subplotIdx: number; subWidth: number; subHeight: number }
  | { kind: 'axisPan'; pointerId: number; axis: 'x' | 'yLeft' | 'yRight'; subplotIdx: number; startPx: number; startPy: number; domain: AxisDomain; spanPx: number }
  | { kind: 'markerPin'; pointerId: number; id: string; startPx: number; startPy: number }
  | { kind: 'markerLabel'; pointerId: number; id: string; startPx: number; startPy: number; origDx: number; origDy: number }
  | { kind: 'annotBody'; pointerId: number; id: string; startPx: number; startPy: number; origX: number; origY: number; origX2?: number; origY2?: number }
  | { kind: 'annotTip' | 'annotTail'; pointerId: number; id: string }
  | { kind: 'arrowCreate'; pointerId: number; startPx: number; startPy: number; startXVal: number; startYVal: number; subplotIdx: number; yAxis: 'left' | 'right' }
  | { kind: 'spanCreate'; pointerId: number; subplotIdx: number; startXVal: number; curXVal: number }
  | { kind: 'legend'; pointerId: number; startPx: number; startPy: number; origDx: number; origDy: number }
  | { kind: 'divider'; pointerId: number; upperIndex: number; lowerIndex: number; startPy: number; upperH: number; lowerH: number; upperWeight: number; lowerWeight: number }
  | { kind: 'traceDrag'; pointerId: number; traceId: string; traceLabel: string; traceColor: string; sourceSubplot: number; startPx: number; startPy: number; moved: boolean }
  | { kind: 'spanEdge'; pointerId: number; id: string; edge: 'min' | 'max'; orientation: 'v' | 'h'; subplotIdx: number }
  | { kind: 'spanBody'; pointerId: number; id: string; orientation: 'v' | 'h'; subplotIdx: number; startPx: number; startPy: number; origMin: number; origMax: number };

export function usePlotCanvasPointer(args: UsePlotCanvasPointerArgs) {
  const {
    plotHost,
    overlayCanvasRef,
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
    onEditItemText,
    traces,
    selectedTraceId,
    selectedItem,
    figure,
    cursors,
    tool,
    snapMode,
    isSiteDark,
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
    onPacketHit,
    drag: history,
    scheduleOverlayRedraw,
  } = args;

  const dragRef = useRef<DragState | null>(null);
  const argsRef = useRef(args);
  argsRef.current = args;
  const downRef = useRef<number | null>(null);
  const rightClickStartRef = useRef<{ clientX: number; clientY: number; px: number; py: number } | null>(null);

  const getLocalPx = (e: React.PointerEvent<HTMLCanvasElement> | React.MouseEvent<HTMLCanvasElement>) => {
    const rect = overlayCanvasRef.current?.getBoundingClientRect();
    if (!rect) return { px: 0, py: 0 };
    return { px: e.clientX - rect.left, py: e.clientY - rect.top };
  };

  const startPan = (e: React.PointerEvent<HTMLCanvasElement>, px: number, py: number, layout: PlotLayout<PageTrace>) => {
    const sub = findSubplotAtPx(px, py, layout) ?? layout.subplots.find((s) => s.kind === 'analog') ?? layout.subplots[0];
    if (!sub) return;
    dragRef.current = {
      kind: 'pan',
      pointerId: e.pointerId,
      startX: px,
      startY: py,
      xDom: { ...layout.xDomain },
      yDom: sub.kind === 'analog' ? { ...sub.yLeft } : null,
      subplotIdx: sub.index,
      subWidth: sub.width,
      subHeight: sub.height,
    };
    setCursorStyle('grabbing');
    overlayCanvasRef.current?.setPointerCapture(e.pointerId);
  };

  /** Closes a gesture or pan: commit at pointer-up, cancel on Escape or pointercancel. */
  const endUndoable = (kind: DragState['kind'], commit: boolean) => {
    const undo = POINTER_DRAGS[kind].undo;
    if (undo === 'gesture') {
      if (commit) history.commit();
      else history.cancel();
    } else if (kind === 'pan' || kind === 'axisPan') {
      if (commit) history.viewCommit();
      else history.cancel();
    }
  };

  /** Escape during a drag: drafts dropped, the item or view back where it was at pointer-down. */
  const abortDrag = () => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    try { overlayCanvasRef.current?.releasePointerCapture(drag.pointerId); } catch { /* not captured */ }
    endUndoable(drag.kind, false);
    zoomBoxRef.current = null;
    arrowDraftRef.current = null;
    spanDraftRef.current = null;
    traceDragRef.current = null;
    snapGuidesRef.current = null;
    rightClickStartRef.current = null;
    setCursorStyle('default');
    scheduleOverlayRedraw();
  };
  /** Esc of the key table (X3a, usePlotKeys.ts): true when a drag was running and is now undone. */
  const cancelGesture = () => {
    if (!dragRef.current) return false;
    abortDrag();
    return true;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    downRef.current = e.pointerId;
    began(dragRef.current, () => pointerDown(e));
  };
  const began = (before: DragState | null, fn: () => void) => {
    fn();
    const d = dragRef.current;
    if (d && d !== before && POINTER_DRAGS[d.kind].undo === 'gesture') {
      const label = gestureLabel(d.kind, 'id' in d ? d.id : null, figure);
      if (label) history.begin(label);
    }
  };

  const pointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const layout = layoutRef.current;
    if (!layout || layout.subplots.length === 0) return;
    setContextMenu(null);
    setAxisPopover(null);

    const { px, py } = getLocalPx(e);
    const canvas = overlayCanvasRef.current;

    // Middle mouse button (button === 1): pan anywhere on the figure & suppress browser autoscroll
    if (e.button === 1) {
      e.preventDefault();
      startPan(e, px, py, layout);
      return;
    }

    // Right mouse button: context menu vs right-drag zoom
    if (e.button === 2) {
      rightClickStartRef.current = { clientX: e.clientX, clientY: e.clientY, px, py };
      const hitSub = findSubplotAtPx(px, py, layout);
      const xOnly = !hitSub;
      const sub = hitSub ?? layout.subplots[0];
      dragRef.current = { kind: 'boxZoom', pointerId: e.pointerId, x0: px, y0: py, subplotIdx: sub.index, xOnly, rightButton: true };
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

    // 2. Interactive legend item click (toggle/solo) or legend box drag
    const legendItem = hitTestLegendItem(px, py, layout, figure);
    if (legendItem && tool === 'cursors' && (legendItem.swatchHit || e.altKey) && onToggleTraceVisibility) {
      onToggleTraceVisibility(legendItem.traceId, e.altKey);
      return;
    }
    if (hitTestLegend(px, py, layout, figure) && tool === 'cursors') {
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

    // 3. Direct axis strip drag (pan single axis)
    const axisHit = hitTestAxisStrip(px, py, layout);
    if (axisHit) {
      const dom =
        axisHit.axis === 'x'
          ? layout.xDomain
          : axisHit.axis === 'yRight' && axisHit.subplot.yRight
            ? axisHit.subplot.yRight
            : axisHit.subplot.yLeft;
      dragRef.current = {
        kind: 'axisPan',
        pointerId: e.pointerId,
        axis: axisHit.axis,
        subplotIdx: axisHit.subplot.index,
        startPx: px,
        startPy: py,
        domain: { ...dom },
        spanPx: axisHit.axis === 'x' ? axisHit.subplot.width : axisHit.subplot.height,
      };
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    const sub = findSubplotAtPx(px, py, layout);
    const theme = resolvePlotTheme(figure.theme, isSiteDark);

    // 4. Creation tools (marker, textbox, arrow, span)
    if (tool === 'marker' && sub && sub.kind === 'analog') {
      void hoverAt(plotHost, { px, py, snapMode, selectedTraceId, want: { samples: true, snap: true, hit: false } }).then((r) => {
        const snapped = snapPointOf(r?.snap ?? null, traces);
        if (!snapped) return;
        const newMarker = markerAt(figure, snapped, theme.cursorA);
        onUpdateFigure({ markers: [...figure.markers, newMarker] });
        onSelectItem({ kind: 'marker', id: newMarker.id });
      });
      return;
    }

    if (tool === 'textbox' && sub && sub.kind === 'analog') {
      const xVal = pxToFigureX(px, layout.xDomain, sub);
      const yVal = mapPxToValue(py, sub.yLeft, sub.y, sub.height, true);
      const newAnnot: PlotAnnotation = {
        id: `an_${Date.now()}`,
        kind: 'textbox',
        x: xVal,
        y: yVal,
        text: 'Note',
        color: theme.fg,
        bgColor: theme.axesBg,
        subplot: sub.index,
        yAxis: 'left',
      };
      // Placing and the first edit of its text are one gesture, so one undo entry (X3b, ItemTextEditor.tsx). No
      // mouse-down follows, so the press does not move the focus from the editor to the canvas.
      e.preventDefault();
      const patch = { annotations: [...figure.annotations, newAnnot] };
      history.begin(figurePatchLabel(figure, patch));
      history.update(patch);
      onSelectItem({ kind: 'annotation', id: newAnnot.id });
      onEditItemText({ kind: 'annotation', id: newAnnot.id }, true);
      return;
    }

    if (tool === 'arrow' && sub && sub.kind === 'analog') {
      const xVal = pxToFigureX(px, layout.xDomain, sub);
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
      arrowDraftRef.current = { subplot: sub.index, yAxis: 'left', x2: xVal, y2: yVal, x: xVal, y: yVal };
      canvas?.setPointerCapture(e.pointerId);
      scheduleOverlayRedraw();
      return;
    }

    if (tool === 'span' && sub && sub.kind === 'analog') {
      const xVal = pxToFigureX(px, layout.xDomain, sub);
      dragRef.current = { kind: 'spanCreate', pointerId: e.pointerId, subplotIdx: sub.index, startXVal: xVal, curXVal: xVal };
      spanDraftRef.current = { subplot: sub.index, x0: xVal, x1: xVal };
      canvas?.setPointerCapture(e.pointerId);
      scheduleOverlayRedraw();
      return;
    }

    // 5. Existing marker or annotation hit-test (supports Shift multi-select)
    const mkHit = hitTestMarker(px, py, figure.markers, layout);
    if (mkHit) {
      const mk = mkHit.marker;
      onSelectItem({ kind: 'marker', id: mk.id }, e.shiftKey);
      dragRef.current =
        mkHit.handle === 'label'
          ? { kind: 'markerLabel', pointerId: e.pointerId, id: mk.id, startPx: px, startPy: py, origDx: mk.labelDx ?? 0, origDy: mk.labelDy ?? 0 }
          : { kind: 'markerPin', pointerId: e.pointerId, id: mk.id, startPx: px, startPy: py };
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    const anHit = hitTestAnnotation(px, py, figure.annotations, layout);
    if (anHit) {
      const an = anHit.annotation;
      onSelectItem({ kind: 'annotation', id: an.id }, e.shiftKey);
      dragRef.current =
        anHit.handle === 'tip'
          ? { kind: 'annotTip', pointerId: e.pointerId, id: an.id }
          : anHit.handle === 'tail'
            ? { kind: 'annotTail', pointerId: e.pointerId, id: an.id }
            : { kind: 'annotBody', pointerId: e.pointerId, id: an.id, startPx: px, startPy: py, origX: an.x, origY: an.y, origX2: an.x2, origY2: an.y2 };
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    // 6. Box zoom or pan tools
    if (tool === 'zoom' && sub) {
      dragRef.current = { kind: 'boxZoom', pointerId: e.pointerId, x0: px, y0: py, subplotIdx: sub.index, xOnly: false, rightButton: false };
      zoomBoxRef.current = { x0: px, y0: py, x1: px, y1: py, xOnly: false };
      canvas?.setPointerCapture(e.pointerId);
      scheduleOverlayRedraw();
      return;
    }
    if (tool === 'pan') {
      startPan(e, px, py, layout);
      return;
    }

    // 7. Vertical (A, B, V*) & Horizontal (Y1, Y2, H*) Cursors — selectable & movable across subplots
    const anyCurHit = hitTestAnyCursor(px, py, cursors, layout, e.pointerType === 'touch' ? TOUCH_HIT_PX : 9);
    if (anyCurHit) {
      if (anyCurHit.orientation === 'h' && (anyCurHit.cursorId === 'y1' || anyCurHit.cursorId === 'y2')) {
        const currentVal = anyCurHit.cursorId === 'y1' ? cursors.y1 : cursors.y2;
        if (currentVal === undefined) {
          const hitSub = resolveAnalogSubplot(layout, anyCurHit.subplot);
          if (hitSub) {
            const initVal = resolveBuiltInYValue(cursors, anyCurHit.cursorId, hitSub, anyCurHit.yAxis);
            onUpdateCursors(updateCursorById(cursors, anyCurHit.cursorId, { value: initVal, subplot: hitSub.index }));
          }
        }
      }
      onSelectItem({ kind: 'cursor', id: anyCurHit.cursorId }, e.shiftKey);
      if (anyCurHit.orientation === 'h') {
        dragRef.current = {
          kind: 'hCursor',
          cursorId: anyCurHit.cursorId,
          pointerId: e.pointerId,
          yAxis: anyCurHit.yAxis,
        };
      } else {
        dragRef.current = {
          kind: 'vCursor',
          cursorId: anyCurHit.cursorId,
          pointerId: e.pointerId,
        };
      }
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    // 8. Selected fixed span edge resize
    if (selectedItem?.kind === 'span') {
      const selSpan = figure.spans.find((s) => s.id === selectedItem.id);
      if (selSpan && !selSpan.followCursors) {
        const edgeHit = hitTestSpan(px, py, [selSpan], layout, cursors, 8);
        if (edgeHit && (edgeHit.handle === 'min' || edgeHit.handle === 'max')) {
          dragRef.current = { kind: 'spanEdge', pointerId: e.pointerId, id: selSpan.id, edge: edgeHit.handle, orientation: selSpan.orientation, subplotIdx: selSpan.subplot };
          canvas?.setPointerCapture(e.pointerId);
          return;
        }
      }
    }

    // 8b. A decoded frame on a decoder's ribbon (N10): its row in the packet table (no drag; cursors and items first).
    if (onPacketHit) {
      const pk = packetRibbonAt(layout, figure.decoders, px, py);
      if (pk) {
        onPacketHit(pk);
        return;
      }
    }

    // 9. Trace hit -> select & drag across subplots (the core's hit test: the latest move's, or asked now); the rest
    // runs when no trace is hit, a drag only while the pointer is still down.
    if (sub && sub.kind === 'analog') {
      const pid = e.pointerId;
      void hoverAt(plotHost, { px, py, snapMode, selectedTraceId, want: { samples: true, snap: false, hit: true } }).then((r) => {
        const tr = r?.hit ? traces.find((t) => t.config.id === r.hit?.traceId) : undefined;
        began(dragRef.current, () => {
          if (!tr) pointerRest(e, px, py, layout);
          else {
            onSelectItem(null); // first: clearing the items also ends a trace's inspection (U2a)
            onSelectTrace(tr.config.id);
          dragRef.current = {
            kind: 'traceDrag',
            pointerId: pid,
            traceId: tr.config.id,
            traceLabel: tr.config.label,
            traceColor: tr.config.color,
            sourceSubplot: sub.index,
            startPx: px,
            startPy: py,
            moved: false,
          };
            try {
              canvas?.setPointerCapture(pid);
            } catch {
              // The pointer is already up.
            }
          }
          if (downRef.current !== pid) dragRef.current = null;
        });
      });
      return;
    }
    pointerRest(e, px, py, layout);
  };

  const pointerRest = (e: React.PointerEvent<HTMLCanvasElement>, px: number, py: number, layout: PlotLayout<PageTrace>) => {
    const canvas = overlayCanvasRef.current;
    // 10. Shaded span hit
    const spHit = hitTestSpan(px, py, figure.spans, layout, cursors, 7);
    if (spHit) {
      const sp = spHit.span;
      onSelectItem({ kind: 'span', id: sp.id }, e.shiftKey);
      if (!sp.followCursors) {
        if (spHit.handle === 'min' || spHit.handle === 'max') {
          dragRef.current = { kind: 'spanEdge', pointerId: e.pointerId, id: sp.id, edge: spHit.handle, orientation: sp.orientation, subplotIdx: sp.subplot };
        } else {
          const { min, max } = resolveSpanBounds(sp, cursors);
          dragRef.current = { kind: 'spanBody', pointerId: e.pointerId, id: sp.id, orientation: sp.orientation, subplotIdx: sp.subplot, startPx: px, startPy: py, origMin: min, origMax: max };
        }
        if (downRef.current === e.pointerId) canvas?.setPointerCapture(e.pointerId);
      }
      return;
    }

    onSelectItem(null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const layout = layoutRef.current;
    if (!layout || layout.subplots.length === 0) return;
    const { px, py } = getLocalPx(e);
    hoverPxRef.current = { x: px, y: py };

    // The HUD, marker preview, hovered trace and drag snapping follow the core's reply (pointerHover.ts).
    hoverMove(plotHost, () => argsRef.current, () => dragRef.current, px, py);

    const drag = dragRef.current;
    if (drag) {
      if (drag.kind === 'vCursor') {
        // F1: in eye lanes the lane nearest the pointer, read on its own X range.
        const lane = (layout.subplots[0].xPer !== undefined ? findNearestAnalogSubplotAtY(py, layout, px) : null) ?? layout.subplots[0];
        const clampedPx = Math.max(lane.x, Math.min(lane.x + lane.width, px));
        const xVal = pxToFigureX(clampedPx, layout.xDomain, lane);
        if ((drag.cursorId === 'a' || drag.cursorId === 'b') && cursors.lockDeltaX) {
          const delta = cursors.b - cursors.a;
          if (drag.cursorId === 'a') onUpdateCursors({ a: xVal, b: xVal + delta });
          else onUpdateCursors({ b: xVal, a: xVal - delta });
        } else if (drag.cursorId === 'a') {
          onUpdateCursors({ a: xVal });
        } else if (drag.cursorId === 'b') {
          onUpdateCursors({ b: xVal });
        } else {
          onUpdateCursors(updateCursorById(cursors, drag.cursorId, { value: xVal }));
        }
        scheduleOverlayRedraw();
        return;
      }

      if (drag.kind === 'hCursor') {
        const sub = findNearestAnalogSubplotAtY(py, layout, px);
        if (sub) {
          const clampedPy = Math.max(sub.y, Math.min(sub.y + sub.height, py));
          const dom = drag.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
          const yVal = mapPxToValue(clampedPy, dom, sub.y, sub.height, true);
          onUpdateCursors(
            updateCursorById(cursors, drag.cursorId, { value: yVal, subplot: sub.index })
          );
          scheduleOverlayRedraw();
        }
        return;
      }

      if (drag.kind === 'boxZoom') {
        if (Math.hypot(px - drag.x0, py - drag.y0) > 5) {
          const resolved = resolveBoxZoomRect(drag.x0, drag.y0, px, py, drag.subplotIdx, drag.xOnly, drag.rightButton, layout);
          if (resolved) {
            zoomBoxRef.current = resolved;
            scheduleOverlayRedraw();
          }
        }
        return;
      }

      if (drag.kind === 'pan') {
        const nextX = panDomainByPixels(drag.xDom, px - drag.startX, drag.subWidth, false);
        if (drag.yDom) {
          const nextY = panDomainByPixels(drag.yDom, py - drag.startY, drag.subHeight, true);
          history.view({ xLim: nextX, ...buildYLimitPatch(figure, drag.subplotIdx, 'left', nextY) });
        } else {
          history.view({ xLim: nextX });
        }
        return;
      }

      if (drag.kind === 'axisPan') {
        if (drag.axis === 'x') {
          history.view({ xLim: panDomainByPixels(drag.domain, px - drag.startPx, drag.spanPx, false) });
        } else {
          const nextY = panDomainByPixels(drag.domain, py - drag.startPy, drag.spanPx, true);
          history.view(buildYLimitPatch(figure, drag.subplotIdx, drag.axis === 'yRight' ? 'right' : 'left', nextY));
        }
        return;
      }

      if (drag.kind === 'markerLabel') {
        history.update(
          {
            markers: figure.markers.map((m) =>
              m.id === drag.id ? { ...m, labelDx: drag.origDx + (px - drag.startPx), labelDy: drag.origDy + (py - drag.startPy) } : m
            ),
          }
        );
        return;
      }

      if (drag.kind === 'annotBody' || drag.kind === 'annotTip' || drag.kind === 'annotTail') {
        const an = figure.annotations.find((a) => a.id === drag.id);
        const sub = layout.subplots.find((s) => s.index === (an?.subplot ?? 0)) ?? layout.subplots[0];
        if (!an || !sub) return;
        const yDom = an.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
        const snap = computeAlignmentSnap(px, py, sub.index, drag.id, figure, layout);
        snapGuidesRef.current = snap.guides;
        const xVal = pxToFigureX(snap.snappedPx, layout.xDomain, sub);
        const yVal = mapPxToValue(snap.snappedPy, yDom, sub.y, sub.height, true);

        if (drag.kind === 'annotTip') {
          history.update({ annotations: figure.annotations.map((a) => (a.id === drag.id ? { ...a, x: xVal, y: yVal } : a)) });
        } else if (drag.kind === 'annotTail') {
          history.update({ annotations: figure.annotations.map((a) => (a.id === drag.id ? { ...a, x2: xVal, y2: yVal } : a)) });
        } else if (drag.kind === 'annotBody') {
          const dx = xVal - pxToFigureX(drag.startPx, layout.xDomain, sub);
          const dy = yVal - mapPxToValue(drag.startPy, yDom, sub.y, sub.height, true);
          history.update(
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
            }
          );
        }
        scheduleOverlayRedraw();
        return;
      }

      if (drag.kind === 'arrowCreate') {
        const sub = layout.subplots.find((s) => s.index === drag.subplotIdx) ?? layout.subplots[0];
        if (sub) {
          arrowDraftRef.current = {
            subplot: drag.subplotIdx,
            yAxis: drag.yAxis,
            x2: drag.startXVal,
            y2: drag.startYVal,
            x: pxToFigureX(px, layout.xDomain, sub),
            y: mapPxToValue(py, sub.yLeft, sub.y, sub.height, true),
          };
          scheduleOverlayRedraw();
        }
        return;
      }

      if (drag.kind === 'spanCreate') {
        const sub = layout.subplots.find((s) => s.index === drag.subplotIdx) ?? layout.subplots[0];
        if (sub) {
          const curX = pxToFigureX(Math.max(sub.x, Math.min(sub.x + sub.width, px)), layout.xDomain, sub);
          drag.curXVal = curX;
          spanDraftRef.current = { subplot: drag.subplotIdx, x0: drag.startXVal, x1: curX };
          scheduleOverlayRedraw();
        }
        return;
      }

      if (drag.kind === 'legend') {
        history.update({ legendOffset: { x: drag.origDx + (px - drag.startPx), y: drag.origDy + (py - drag.startPy) } });
        return;
      }

      if (drag.kind === 'divider') {
        const totalH = Math.max(80, drag.upperH + drag.lowerH);
        const totalW = drag.upperWeight + drag.lowerWeight;
        const fracUpper = Math.max(0.2, Math.min(0.8, (drag.upperH + (py - drag.startPy)) / totalH));
        history.update(
          {
            subplotConfigs: {
              ...(figure.subplotConfigs ?? {}),
              [drag.upperIndex]: { ...(figure.subplotConfigs?.[drag.upperIndex] ?? {}), heightWeight: Number((totalW * fracUpper).toFixed(3)) },
              [drag.lowerIndex]: { ...(figure.subplotConfigs?.[drag.lowerIndex] ?? {}), heightWeight: Number((totalW * (1 - fracUpper)).toFixed(3)) },
            },
          }
        );
        return;
      }

      if (drag.kind === 'spanEdge') {
        const sub = layout.subplots.find((s) => s.index === drag.subplotIdx) ?? layout.subplots[0];
        if (sub && sub.kind === 'analog') {
          const val =
            drag.orientation === 'v'
              ? pxToFigureX(Math.max(sub.x, Math.min(sub.x + sub.width, px)), layout.xDomain, sub)
              : mapPxToValue(Math.max(sub.y, Math.min(sub.y + sub.height, py)), sub.yLeft, sub.y, sub.height, true);
          history.update(
            { spans: figure.spans.map((s) => (s.id === drag.id ? (drag.edge === 'min' ? { ...s, min: val } : { ...s, max: val }) : s)) }
          );
        }
        return;
      }

      if (drag.kind === 'spanBody') {
        const sub = layout.subplots.find((s) => s.index === drag.subplotIdx) ?? layout.subplots[0];
        if (sub && sub.kind === 'analog') {
          const dom = drag.orientation === 'v' ? layout.xDomain : sub.yLeft;
          const v0 = drag.orientation === 'v'
            ? mapPxToValue(drag.startPx, dom, sub.x, sub.width)
            : mapPxToValue(drag.startPy, dom, sub.y, sub.height, true);
          const v1 = drag.orientation === 'v'
            ? mapPxToValue(px, dom, sub.x, sub.width)
            : mapPxToValue(py, dom, sub.y, sub.height, true);
          const nextMin = dom.log && v0 > 0 ? drag.origMin * (v1 / v0) : drag.origMin + (v1 - v0);
          const nextMax = dom.log && v0 > 0 ? drag.origMax * (v1 / v0) : drag.origMax + (v1 - v0);
          history.update({ spans: figure.spans.map((s) => (s.id === drag.id ? { ...s, min: nextMin, max: nextMax } : s)) });
        }
        return;
      }

      if (drag.kind === 'traceDrag') {
        if (!drag.moved && Math.hypot(px - drag.startPx, py - drag.startPy) > 10) drag.moved = true;
        if (drag.moved) {
          traceDragRef.current = {
            traceId: drag.traceId,
            traceLabel: drag.traceLabel,
            traceColor: drag.traceColor,
            pointerPx: { x: px, y: py },
            dropTarget: resolveDropSubplot(py, layout, drag.sourceSubplot),
          };
          scheduleOverlayRedraw();
        }
      }
      return;
    }

    // Idle hover
    const divHit = hitTestSubplotDivider(px, py, layout);
    hoveredDividerYRef.current = divHit ? divHit.y : null;
    const sub = findSubplotAtPx(px, py, layout);
    if (!sub || sub.kind !== 'analog') {
      markerPreviewRef.current = null;
      hoveredTraceRef.current = null;
    }
    setCursorStyle(resolveIdleHoverCursor(px, py, tool, layout, figure, cursors));
    scheduleOverlayRedraw();
  };

  const finishDrag = (e: React.PointerEvent<HTMLCanvasElement>, cancelled: boolean) => {
    downRef.current = null;
    const drag = dragRef.current;
    dragRef.current = null;
    snapGuidesRef.current = null;
    const layout = layoutRef.current;
    const canvas = overlayCanvasRef.current;
    if (drag && canvas?.hasPointerCapture(drag.pointerId)) {
      try {
        canvas.releasePointerCapture(drag.pointerId);
      } catch {
        // Ignore release errors
      }
    }

    if (!drag || !layout || cancelled) {
      // pointercancel: a gesture or pan goes back to where it was at pointer-down (B2b).
      if (drag && cancelled) endUndoable(drag.kind, false);
      zoomBoxRef.current = null;
      arrowDraftRef.current = null;
      spanDraftRef.current = null;
      traceDragRef.current = null;
      rightClickStartRef.current = null;
      setCursorStyle('default');
      scheduleOverlayRedraw();
      return;
    }

    const { px, py } = getLocalPx(e);

    if (drag.kind === 'pan' || drag.kind === 'axisPan' || drag.kind === 'markerPin' || drag.kind === 'markerLabel' || drag.kind === 'annotBody' || drag.kind === 'annotTip' || drag.kind === 'annotTail' || drag.kind === 'legend' || drag.kind === 'divider') {
      // One labelled undo entry if the item moved (none for a click); a pan adds one zoom history entry.
      if (drag.kind === 'markerPin') void releaseMarkerPin(plotHost, () => argsRef.current, drag, px, py, () => endUndoable('markerPin', true));
      else endUndoable(drag.kind, true);
      setCursorStyle(resolveIdleHoverCursor(px, py, tool, layout, figure, cursors));
      scheduleOverlayRedraw();
      return;
    }

    if (drag.kind === 'spanCreate') {
      spanDraftRef.current = null;
      const min = Math.min(drag.startXVal, drag.curXVal);
      const max = Math.max(drag.startXVal, drag.curXVal);
      if (max - min > Math.abs(layout.xDomain.max - layout.xDomain.min) * 0.004) {
        const sp: ShadedSpanItem = {
          id: `sp_${Date.now()}`,
          orientation: 'v',
          min,
          max,
          label: `Region ${figure.spans.length + 1}`,
          color: '#10b981',
          opacity: 0.16,
          subplot: drag.subplotIdx,
        };
        onUpdateFigure({ spans: [...figure.spans, sp] });
        onSelectItem({ kind: 'span', id: sp.id });
      }
      scheduleOverlayRedraw();
      return;
    }

    if (drag.kind === 'boxZoom') {
      zoomBoxRef.current = null;
      const rcStart = rightClickStartRef.current;
      rightClickStartRef.current = null;
      const dragDist = Math.hypot(px - drag.x0, py - drag.y0);
      const box = dragDist > 5 ? resolveBoxZoomRect(drag.x0, drag.y0, px, py, drag.subplotIdx, drag.xOnly, drag.rightButton, layout) : null;

      if (!box || (Math.abs(box.x1 - box.x0) < 8 && (box.xOnly || Math.abs(box.y1 - box.y0) < 8))) {
        if (rcStart && e.button === 2 && dragDist < 8) {
          const sub = findSubplotAtPx(rcStart.px, rcStart.py, layout) ?? layout.subplots[0];
          const mkHit = hitTestMarker(rcStart.px, rcStart.py, figure.markers, layout);
          if (sub) {
            const q = { px: rcStart.px, py: rcStart.py, snapMode: 'closest' as const, selectedTraceId, want: { samples: true, snap: true, hit: false } };
            void hoverAt(plotHost, q).then((r) => setContextMenu(contextMenuAt(argsRef.current, layout, sub, rcStart, snapPointOf(r?.snap ?? null, traces), mkHit?.marker.id)));
          }
        }
        scheduleOverlayRedraw();
        return;
      }

      const sub = layout.subplots.find((s) => s.index === drag.subplotIdx) ?? layout.subplots[0];
      const leftPx = Math.max(sub.x, Math.min(sub.x + sub.width, Math.min(box.x0, box.x1)));
      const rightPx = Math.max(sub.x, Math.min(sub.x + sub.width, Math.max(box.x0, box.x1)));
      const x0Val = pxToFigureX(leftPx, layout.xDomain, sub);
      const x1Val = pxToFigureX(rightPx, layout.xDomain, sub);
      plotHost.animateNext(); // the zoom box's release animates (design.md §8)
      if (box.xOnly || sub.kind !== 'analog') {
        if (x1Val > x0Val) onUpdateFigure({ xLim: [x0Val, x1Val] });
      } else {
        const yMaxVal = mapPxToValue(Math.max(sub.y, Math.min(sub.y + sub.height, Math.min(box.y0, box.y1))), sub.yLeft, sub.y, sub.height, true);
        const yMinVal = mapPxToValue(Math.max(sub.y, Math.min(sub.y + sub.height, Math.max(box.y0, box.y1))), sub.yLeft, sub.y, sub.height, true);
        if (x1Val > x0Val && yMaxVal > yMinVal) {
          onUpdateFigure({ xLim: [x0Val, x1Val], ...buildYLimitPatch(figure, sub.index, 'left', [yMinVal, yMaxVal]) });
        }
      }
      scheduleOverlayRedraw();
      return;
    }

    if (drag.kind === 'arrowCreate') {
      arrowDraftRef.current = null;
      const sub = layout.subplots.find((s) => s.index === drag.subplotIdx) ?? layout.subplots[0];
      if (sub && Math.hypot(px - drag.startPx, py - drag.startPy) > 10) {
        const theme = resolvePlotTheme(figure.theme, isSiteDark);
        const newArrow: PlotAnnotation = {
          id: `an_${Date.now()}`,
          kind: 'arrow',
          x: pxToFigureX(px, layout.xDomain, sub),
          y: mapPxToValue(py, sub.yLeft, sub.y, sub.height, true),
          x2: drag.startXVal,
          y2: drag.startYVal,
          text: 'Callout',
          color: theme.cursorA,
          bgColor: theme.axesBg,
          subplot: sub.index,
          yAxis: drag.yAxis,
        };
        const patch = { annotations: [...figure.annotations, newArrow] };
        history.begin(figurePatchLabel(figure, patch));
        history.update(patch);
        onSelectItem({ kind: 'annotation', id: newArrow.id });
        onEditItemText({ kind: 'annotation', id: newArrow.id }, true);
      }
      scheduleOverlayRedraw();
      return;
    }

    if (drag.kind === 'spanEdge' || drag.kind === 'spanBody') {
      history.update({ spans: figure.spans.map((s) => (s.id === drag.id ? { ...s, min: Math.min(s.min, s.max), max: Math.max(s.min, s.max) } : s)) });
      history.commit();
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
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const layout = layoutRef.current;
    if (!layout) return;
    const { px, py } = getLocalPx(e);

    const axisHit = hitTestAxisStrip(px, py, layout);
    if (axisHit) {
      setAxisPopover({
        axis: axisHit.axis,
        subplot: axisHit.subplot.index,
        xPx: Math.min(layout.width - 255, Math.max(10, px - 60)),
        yPx: Math.min(layout.height - 150, Math.max(10, py - 40)),
      });
      return;
    }

    const textHit = hitTestAxisText(px, py, layout, figure);
    if (textHit) {
      setInlineEdit(textHit);
      setInlineEditVal(textHit.currentText);
      return;
    }

    const mkHit = hitTestMarker(px, py, figure.markers, layout);
    if (mkHit) {
      onSelectItem({ kind: 'marker', id: mkHit.marker.id });
      onEditItemText({ kind: 'marker', id: mkHit.marker.id });
      return;
    }

    const anHit = hitTestAnnotation(px, py, figure.annotations, layout);
    if (anHit) {
      onSelectItem({ kind: 'annotation', id: anHit.annotation.id });
      onEditItemText({ kind: 'annotation', id: anHit.annotation.id });
      return;
    }

    onResetZoom();
  };

  return {
    cancelGesture,
    handlePointerDown,
    handlePointerMove,
    finishDrag,
    handleDoubleClick,
    /** Touch (useCanvasTouch.ts): a second finger or a long press ends the press. */
    cancelPress: () => {
      downRef.current = null;
      abortDrag();
    },
    dragKind: () => dragRef.current?.kind ?? null,
  };
}
