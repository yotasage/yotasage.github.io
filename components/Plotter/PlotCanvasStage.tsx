import { useCallback, useEffect, useRef, useState } from 'react';
import CanvasContextMenu, { CanvasMenuState } from './CanvasContextMenu';
import PlotStageFooter from './PlotStageFooter';
import PlotStageToolbar from './PlotStageToolbar';
import { HoverHudState, usePlotCanvasPointer } from './usePlotCanvasPointer';
import { renderPlotBaseCanvas, renderPlotOverlayCanvas } from '../../lib/plotter/engine';
import { AxisTextHit, SnappedPoint, findSubplotAtPx, snapPointToTrace } from '../../lib/plotter/interaction';
import { PlotLayout, mapPxToValue } from '../../lib/plotter/layout';
import { ArrowDraft, SelectedCanvasItem, TraceDragOverlay } from '../../lib/plotter/overlayRenderer';
import {
  CursorSnapMode,
  CursorState,
  FigureConfig,
  InteractionTool,
  PlotMarker,
  PlotThemeChoice,
  ResolvedTrace,
  formatEng,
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
  isSiteDark: boolean;
  canUndo: boolean;
  canRedo: boolean;
  canZoomBack: boolean;
  canZoomForward: boolean;
  copiedPng: boolean;
  fftStatus: string | null;
  onSelectTrace: (id: string) => void;
  onSelectItem: (item: SelectedCanvasItem | null) => void;
  onMoveTraceToSubplot: (traceId: string, targetSubplot: number) => void;
  onUpdateFigure: (patch: Partial<FigureConfig>, recordHistory?: boolean) => void;
  onUpdateCursors: (patch: Partial<CursorState>) => void;
  onHideTrace: (traceId: string) => void;
  onResetZoom: () => void;
  onClearHomeLimits: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoomBack: () => void;
  onZoomForward: () => void;
  onCopyPng: () => void;
  onOpenExport: () => void;
  onOpenShortcuts: () => void;
  onPinPeaks: () => void;
  onShadeAB: () => void;
  hasFollowShade: boolean;
  onToggleFollowShade: () => void;
  onAnnotateRiseTime: () => void;
  onSendToFft: () => void;
}

export default function PlotCanvasStage({
  traces,
  activeTrace,
  selectedTraceId,
  selectedItem,
  figure,
  cursors,
  xUnit,
  isSiteDark,
  canUndo,
  canRedo,
  canZoomBack,
  canZoomForward,
  copiedPng,
  fftStatus,
  onSelectTrace,
  onSelectItem,
  onMoveTraceToSubplot,
  onUpdateFigure,
  onUpdateCursors,
  onHideTrace,
  onResetZoom,
  onClearHomeLimits,
  onUndo,
  onRedo,
  onZoomBack,
  onZoomForward,
  onCopyPng,
  onOpenExport,
  onOpenShortcuts,
  onPinPeaks,
  onShadeAB,
  hasFollowShade,
  onToggleFollowShade,
  onSendToFft,
}: PlotCanvasStageProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const layoutRef = useRef<PlotLayout | null>(null);
  const hoverPxRef = useRef<{ x: number; y: number } | null>(null);
  const hoveredTraceRef = useRef<{ id: string; label: string } | null>(null);
  const markerPreviewRef = useRef<SnappedPoint | null>(null);
  const hoveredDividerYRef = useRef<number | null>(null);
  const zoomBoxRef = useRef<{ x0: number; y0: number; x1: number; y1: number; xOnly?: boolean } | null>(null);
  const arrowDraftRef = useRef<ArrowDraft | null>(null);
  const traceDragRef = useRef<TraceDragOverlay | null>(null);
  const rafRef = useRef<number | null>(null);
  const itemTextInputRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const prePaperThemeRef = useRef<PlotThemeChoice>('auto');

  const [canvasSize, setCanvasSize] = useState({ width: 880, height: 460 });
  const [tool, setTool] = useState<InteractionTool>('cursors');
  const [cursorStyle, setCursorStyle] = useState<string>('default');
  const [hoveredTraceLabel, setHoveredTraceLabel] = useState<string | null>(null);
  const [hoverHud, setHoverHud] = useState<HoverHudState | null>(null);
  const [contextMenu, setContextMenu] = useState<CanvasMenuState | null>(null);
  const [inlineEdit, setInlineEdit] = useState<AxisTextHit | null>(null);
  const [inlineEditVal, setInlineEditVal] = useState('');

  const snapMode: CursorSnapMode = cursors.snapMode ?? 'free';

  // Resize observer keeps canvas crisp and viewport-fitted above the fold on 1440x900
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.max(300, Math.floor(el.clientWidth));
      const maxH = typeof window !== 'undefined' ? Math.max(340, Math.min(540, window.innerHeight - 285)) : 520;
      const h = Math.max(300, Math.min(maxH, Math.round(w / Math.max(0.85, figure.aspectRatio))));
      setCanvasSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [figure.aspectRatio]);

  // Layer 2 (Overlay) redraw scheduled on requestAnimationFrame
  const drawOverlayNow = useCallback(() => {
    const overlayCanvas = overlayCanvasRef.current;
    const layout = layoutRef.current;
    if (!overlayCanvas || !layout) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ctx = overlayCanvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderPlotOverlayCanvas(ctx, layout, traces, figure, cursors, {
      hoverPx: hoverPxRef.current,
      zoomBox: zoomBoxRef.current,
      selectedTraceId,
      hoveredTraceId: hoveredTraceRef.current?.id ?? null,
      selectedItem,
      markerPreview: tool === 'marker' ? markerPreviewRef.current : null,
      arrowDraft: arrowDraftRef.current,
      traceDrag: traceDragRef.current,
      hoveredDividerY: hoveredDividerYRef.current,
      xUnit,
      isSiteDark,
    });
  }, [traces, figure, cursors, selectedTraceId, selectedItem, tool, xUnit, isSiteDark]);

  const scheduleOverlayRedraw = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      drawOverlayNow();
    });
  }, [drawOverlayNow]);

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

  // Layer 1 (Base Plot): redraws only when traces, figure, canvasSize, or site theme changes
  useEffect(() => {
    const canvas = baseCanvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layoutRef.current = renderPlotBaseCanvas(ctx, traces, figure, canvasSize.width, canvasSize.height, {
      isSiteDark,
    });
    drawOverlayNow();
  }, [traces, figure, canvasSize, isSiteDark, drawOverlayNow]);

  useEffect(() => {
    drawOverlayNow();
  }, [drawOverlayNow]);

  // Wheel listener: Ctrl+Wheel zooms X (linear & log), Alt+Wheel zooms Y, Shift+Wheel pans X
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.altKey && !e.shiftKey) return;
      const layout = layoutRef.current;
      if (!layout || layout.subplots.length === 0 || layout.isHistogram) return;
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const sub = findSubplotAtPx(px, py, layout) ?? layout.subplots[0];

      if (e.shiftKey && !e.ctrlKey && !e.altKey) {
        const deltaFrac = (e.deltaY !== 0 ? e.deltaY : e.deltaX) * 0.0012;
        if (layout.xDomain.log) {
          const l0 = Math.log10(Math.max(1e-30, layout.xDomain.min));
          const l1 = Math.log10(Math.max(1e-30, layout.xDomain.max));
          const shift = deltaFrac * (l1 - l0);
          onUpdateFigure({ xLim: [Math.pow(10, l0 + shift), Math.pow(10, l1 + shift)] }, false);
        } else {
          const shift = deltaFrac * (layout.xDomain.max - layout.xDomain.min);
          onUpdateFigure({ xLim: [layout.xDomain.min + shift, layout.xDomain.max + shift] }, false);
        }
        return;
      }

      const factor = e.deltaY > 0 ? 1.18 : 0.85;
      if (e.altKey && sub.kind === 'analog') {
        const clampedPy = Math.max(sub.y, Math.min(sub.y + sub.height, py));
        const yDom = sub.yLeft;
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
          if (layout.subplots.length > 1) {
            onUpdateFigure({
              subplotConfigs: {
                ...(figure.subplotConfigs ?? {}),
                [sub.index]: { ...(figure.subplotConfigs?.[sub.index] ?? {}), yLeftLim: [newMin, newMax] },
              },
            });
          } else {
            onUpdateFigure({ yLeftLim: [newMin, newMax] });
          }
        }
        return;
      }

      if (e.ctrlKey) {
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
        if (newMax > newMin) onUpdateFigure({ xLim: [newMin, newMax] });
      }
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [onUpdateFigure, figure.subplotConfigs]);

  // Tool & item keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const k = e.key.toLowerCase();
      if (k === 'v') {
        setTool('cursors');
        return;
      }
      if (k === 'h') {
        setTool('pan');
        return;
      }
      if (k === 'z') {
        setTool('zoom');
        return;
      }
      if (k === 't') {
        setTool('textbox');
        return;
      }
      if (k === 'a') {
        setTool('arrow');
        return;
      }
      if (k === 'r') {
        e.preventDefault();
        onResetZoom();
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        onOpenShortcuts();
        return;
      }
      if (k === 'm') {
        const pt = hoverPxRef.current;
        const layout = layoutRef.current;
        if (pt && layout && layout.subplots.length > 0) {
          const sub = findSubplotAtPx(pt.x, pt.y, layout);
          if (sub && sub.kind === 'analog') {
            const snapped = snapPointToTrace(pt.x, pt.y, layout, snapMode, selectedTraceId);
            if (snapped) {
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
          }
        }
        setTool('marker');
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedItem) {
        e.preventDefault();
        if (selectedItem.kind === 'marker') {
          onUpdateFigure({ markers: figure.markers.filter((m) => m.id !== selectedItem.id) });
        } else if (selectedItem.kind === 'span') {
          onUpdateFigure({ spans: figure.spans.filter((s) => s.id !== selectedItem.id) });
        } else {
          onUpdateFigure({ annotations: figure.annotations.filter((a) => a.id !== selectedItem.id) });
        }
        onSelectItem(null);
      } else if (e.key === 'Escape') {
        setContextMenu(null);
        setInlineEdit(null);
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
    figure.spans,
    snapMode,
    selectedTraceId,
    onUpdateFigure,
    onSelectItem,
    onResetZoom,
    onOpenShortcuts,
  ]);

  const { handlePointerDown, handlePointerMove, finishDrag, handleDoubleClick } = usePlotCanvasPointer({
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
    isSiteDark,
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

  const isPaperPreview = figure.theme === 'ieee-paper';
  const togglePaperPreview = () => {
    if (isPaperPreview) {
      onUpdateFigure({ theme: prePaperThemeRef.current || 'auto' });
    } else {
      prePaperThemeRef.current = figure.theme;
      onUpdateFigure({ theme: 'ieee-paper' });
    }
  };

  const selectedMarker =
    selectedItem?.kind === 'marker' ? figure.markers.find((m) => m.id === selectedItem.id) ?? null : null;
  const selectedAnnotation =
    selectedItem?.kind === 'annotation'
      ? figure.annotations.find((a) => a.id === selectedItem.id) ?? null
      : null;
  const selectedSpan =
    selectedItem?.kind === 'span' ? figure.spans.find((s) => s.id === selectedItem.id) ?? null : null;

  const hoverReadout = hoverHud
    ? { hx: hoverHud.xVal, hy: hoverHud.samples[0]?.y ?? Number.NaN }
    : null;

  return (
    <div className={styles.stageCard}>
      <PlotStageToolbar
        figure={figure}
        cursors={cursors}
        tool={tool}
        snapMode={snapMode}
        isPaperPreview={isPaperPreview}
        totalPinsAndNotes={figure.markers.length + figure.annotations.length}
        canUndo={canUndo}
        canRedo={canRedo}
        canZoomBack={canZoomBack}
        canZoomForward={canZoomForward}
        copiedPng={copiedPng}
        onToolChange={setTool}
        onTogglePaperPreview={togglePaperPreview}
        onUpdateFigure={onUpdateFigure}
        onUpdateCursors={onUpdateCursors}
        onClearSelection={() => onSelectItem(null)}
        onUndo={onUndo}
        onRedo={onRedo}
        onZoomBack={onZoomBack}
        onZoomForward={onZoomForward}
        onResetZoom={onResetZoom}
        onCopyPng={onCopyPng}
        onOpenExport={onOpenExport}
        onOpenShortcuts={onOpenShortcuts}
      />

      <div ref={wrapRef} className={styles.canvasWrap} style={{ height: `${canvasSize.height}px` }}>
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
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishDrag(e, false)}
          onPointerCancel={(e) => finishDrag(e, true)}
          onPointerLeave={() => {
            hoverPxRef.current = null;
            markerPreviewRef.current = null;
            hoveredTraceRef.current = null;
            hoveredDividerYRef.current = null;
            setHoveredTraceLabel(null);
            setHoverHud(null);
            scheduleOverlayRedraw();
          }}
          onContextMenu={(e) => e.preventDefault()}
          onDoubleClick={handleDoubleClick}
        />

        {hoverHud && !inlineEdit && !contextMenu && hoverHud.samples.length > 0 && (
          <div
            className={styles.hoverHud}
            style={{
              left: `${Math.min(Math.max(12, hoverHud.px + 14), Math.max(12, canvasSize.width - 210))}px`,
              top: `${Math.min(Math.max(12, hoverHud.py - 12), Math.max(12, canvasSize.height - 140))}px`,
            }}
          >
            <div className={styles.hoverHudX}>x = {formatEng(hoverHud.xVal, xUnit)}</div>
            {hoverHud.samples.slice(0, 6).map((s) => (
              <div key={s.traceId} className={styles.hoverHudRow}>
                <span className={styles.hoverHudDot} style={{ background: s.color }} />
                <span className={styles.hoverHudLabel}>{s.label}</span>
                <span className={styles.hoverHudVal}>
                  {s.digitalValue !== undefined ? s.digitalValue : formatEng(s.y, s.unit)}
                </span>
              </div>
            ))}
          </div>
        )}

        {inlineEdit && (
          <input
            type="text"
            autoFocus
            aria-label="Edit axis or title label"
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
      </div>

      <CanvasContextMenu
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
      />

      <PlotStageFooter
        traces={traces}
        activeTrace={activeTrace}
        figure={figure}
        cursors={cursors}
        snapMode={snapMode}
        xUnit={xUnit}
        selectedMarker={selectedMarker}
        selectedAnnotation={selectedAnnotation}
        selectedSpan={selectedSpan}
        itemTextInputRef={itemTextInputRef}
        hoveredTraceLabel={hoveredTraceLabel}
        hoverReadout={hoverReadout}
        fftStatus={fftStatus}
        onSelectTrace={onSelectTrace}
        onUpdateFigure={onUpdateFigure}
        onResetZoom={onResetZoom}
        onClearHomeLimits={onClearHomeLimits}
        onClearSelection={() => onSelectItem(null)}
        onSendToFft={onSendToFft}
      />
    </div>
  );
}
