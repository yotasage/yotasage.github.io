import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  IconActivity as Activity,
  IconCrosshair as Crosshair,
  IconDownload as Download,
  IconGrid as Grid,
  IconHand as Hand,
  IconLayers as Layers,
  IconMaximize as Maximize2,
  IconSearch as Search,
} from './PlotterIcons';
import { useI18n } from '../../lib/ui/i18n';
import { renderPlotCanvas } from '../../lib/plotter/engine';
import {
  exportMatplotlibZipBundle,
  exportPlotPdf,
  exportPlotPng,
  exportPlotSvg,
  exportPlotTikz,
  exportTracesDelimited,
  triggerDownload,
} from '../../lib/plotter/exporters';
import { PlotLayout, mapPxToValue, mapValueToPx } from '../../lib/plotter/layout';
import { sampleAtX } from '../../lib/plotter/measurements';
import {
  CursorState,
  FigureConfig,
  InteractionTool,
  PLOT_THEMES,
  PlotMode,
  PlotThemeId,
  ResolvedTrace,
  formatEng,
} from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';

interface PlotCanvasStageProps {
  traces: ResolvedTrace[];
  activeTrace: ResolvedTrace | null;
  figure: FigureConfig;
  cursors: CursorState;
  xUnit: string;
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
  onUpdateCursors: (patch: Partial<CursorState>) => void;
  onResetZoom: () => void;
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

export default function PlotCanvasStage({
  traces,
  activeTrace,
  figure,
  cursors,
  xUnit,
  onUpdateFigure,
  onUpdateCursors,
  onResetZoom,
  onSendToFft,
  fftStatus,
}: PlotCanvasStageProps) {
  const { t } = useI18n();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const layoutRef = useRef<PlotLayout | null>(null);

  const [canvasSize, setCanvasSize] = useState({ width: 880, height: 480 });
  const [tool, setTool] = useState<InteractionTool>('cursors');
  const [hoverPx, setHoverPx] = useState<{ x: number; y: number } | null>(null);
  const [zoomBox, setZoomBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(
    null
  );
  const [transparentExport, setTransparentExport] = useState(false);

  const dragRef = useRef<{
    kind: 'cursorA' | 'cursorB' | 'zoom' | 'pan' | null;
    startPx: { x: number; y: number };
    startXDomain: [number, number];
    startYDomain: [number, number];
  }>({ kind: null, startPx: { x: 0, y: 0 }, startXDomain: [0, 1], startYDomain: [0, 1] });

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

  // Draw canvas whenever figure, traces, cursors, or hover/zoom change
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
      { hoverPx, zoomBox }
    );
  }, [traces, figure, cursors, canvasSize, hoverPx, zoomBox]);

  const getLocalPx = (e: React.PointerEvent<HTMLCanvasElement> | React.WheelEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const layout = layoutRef.current;
      if (!layout || layout.subplots.length === 0) return;
      const pt = getLocalPx(e);
      const sub = layout.subplots[0];
      if (pt.x < sub.x || pt.x > sub.x + sub.width) return;

      e.currentTarget.setPointerCapture(e.pointerId);

      // Hit-test cursors A / B first if enabled
      if (cursors.enabled && tool === 'cursors' && !layout.isHistogram && !layout.isXY) {
        const pxA = mapValueToPx(cursors.a, layout.xDomain, sub.x, sub.width);
        const pxB = mapValueToPx(cursors.b, layout.xDomain, sub.x, sub.width);
        const dA = Math.abs(pt.x - pxA);
        const dB = Math.abs(pt.x - pxB);
        if (dA <= 14 || dB <= 14) {
          dragRef.current.kind = dA <= dB ? 'cursorA' : 'cursorB';
          return;
        }
        // Click directly moves nearest cursor
        const clickedX = mapPxToValue(pt.x, layout.xDomain, sub.x, sub.width);
        if (dA <= dB) {
          dragRef.current.kind = 'cursorA';
          onUpdateCursors({ a: clickedX });
        } else {
          dragRef.current.kind = 'cursorB';
          onUpdateCursors({ b: clickedX });
        }
        return;
      }

      if (tool === 'zoom') {
        dragRef.current.kind = 'zoom';
        dragRef.current.startPx = pt;
        setZoomBox({ x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y });
      } else if (tool === 'pan') {
        dragRef.current.kind = 'pan';
        dragRef.current.startPx = pt;
        dragRef.current.startXDomain = [layout.xDomain.min, layout.xDomain.max];
        dragRef.current.startYDomain = [sub.yLeft.min, sub.yLeft.max];
      }
    },
    [cursors, tool, onUpdateCursors]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const layout = layoutRef.current;
      if (!layout || layout.subplots.length === 0) return;
      const pt = getLocalPx(e);
      setHoverPx(pt);

      const sub = layout.subplots[0];
      const drag = dragRef.current;
      if (!drag.kind) return;

      if (drag.kind === 'cursorA' || drag.kind === 'cursorB') {
        const clampedPx = Math.max(sub.x, Math.min(sub.x + sub.width, pt.x));
        const val = mapPxToValue(clampedPx, layout.xDomain, sub.x, sub.width);
        if (drag.kind === 'cursorA') onUpdateCursors({ a: val });
        else onUpdateCursors({ b: val });
      } else if (drag.kind === 'zoom') {
        setZoomBox({ x0: drag.startPx.x, y0: drag.startPx.y, x1: pt.x, y1: pt.y });
      } else if (drag.kind === 'pan' && !layout.xDomain.log) {
        const dxFrac = (pt.x - drag.startPx.x) / Math.max(1, sub.width);
        const spanX = drag.startXDomain[1] - drag.startXDomain[0];
        onUpdateFigure({
          xLim: [drag.startXDomain[0] - dxFrac * spanX, drag.startXDomain[1] - dxFrac * spanX],
        });
      }
    },
    [onUpdateCursors, onUpdateFigure]
  );

  const handlePointerUp = useCallback(() => {
    const layout = layoutRef.current;
    const drag = dragRef.current;
    if (drag.kind === 'zoom' && zoomBox && layout && layout.subplots.length > 0) {
      const sub = layout.subplots[0];
      const x0 = Math.min(zoomBox.x0, zoomBox.x1);
      const x1 = Math.max(zoomBox.x0, zoomBox.x1);
      if (x1 - x0 > 12) {
        const newMin = mapPxToValue(Math.max(sub.x, x0), layout.xDomain, sub.x, sub.width);
        const newMax = mapPxToValue(Math.min(sub.x + sub.width, x1), layout.xDomain, sub.x, sub.width);
        if (newMax > newMin) {
          onUpdateFigure({ xLim: [newMin, newMax] });
        }
      }
    }
    drag.kind = null;
    setZoomBox(null);
  }, [zoomBox, onUpdateFigure]);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLCanvasElement>) => {
      const layout = layoutRef.current;
      if (!layout || layout.subplots.length === 0 || layout.isHistogram) return;
      if (layout.xDomain.log) return;
      e.preventDefault();
      const pt = getLocalPx(e);
      const sub = layout.subplots[0];
      const anchor = mapPxToValue(pt.x, layout.xDomain, sub.x, sub.width);
      const factor = e.deltaY > 0 ? 1.18 : 0.85;
      const newMin = anchor - (anchor - layout.xDomain.min) * factor;
      const newMax = anchor + (layout.xDomain.max - anchor) * factor;
      if (newMax > newMin) {
        onUpdateFigure({ xLim: [newMin, newMax] });
      }
    },
    [onUpdateFigure]
  );

  // Live cursor & hover readout values
  const dx = cursors.b - cursors.a;
  const invDx = Math.abs(dx) > 1e-18 ? Math.abs(1 / dx) : Number.NaN;
  const yA = activeTrace ? sampleAtX(activeTrace.x, activeTrace.y, cursors.a) : Number.NaN;
  const yB = activeTrace ? sampleAtX(activeTrace.x, activeTrace.y, cursors.b) : Number.NaN;
  const dy = yB - yA;

  const hoverReadout = (() => {
    const layout = layoutRef.current;
    if (!hoverPx || !layout || layout.subplots.length === 0) return null;
    const sub = layout.subplots.find(
      (s) =>
        hoverPx.x >= s.x &&
        hoverPx.x <= s.x + s.width &&
        hoverPx.y >= s.y &&
        hoverPx.y <= s.y + s.height
    );
    if (!sub) return null;
    const hx = mapPxToValue(hoverPx.x, layout.xDomain, sub.x, sub.width);
    const hy = mapPxToValue(hoverPx.y, sub.yLeft, sub.y, sub.height, true);
    return { hx, hy };
  })();

  const handleExportPng = async (dpi: 300 | 600) => {
    const blob = await exportPlotPng(traces, figure, cursors, dpi, transparentExport);
    triggerDownload(blob, `figure_${dpi}dpi.png`, 'image/png');
  };

  const handleExportSvg = () => {
    const svg = exportPlotSvg(traces, figure, cursors, 960, transparentExport);
    triggerDownload(svg, 'figure.svg', 'image/svg+xml;charset=utf-8');
  };

  const handleExportPdf = async () => {
    const bytes = await exportPlotPdf(traces, figure, cursors);
    triggerDownload(bytes, 'figure.pdf', 'application/pdf');
  };

  const handleExportTikz = () => {
    const tex = exportPlotTikz(traces, figure);
    triggerDownload(tex, 'figure.tex', 'text/plain;charset=utf-8');
  };

  const handleExportZip = () => {
    const bytes = exportMatplotlibZipBundle(traces, figure, cursors);
    triggerDownload(bytes, 'matplotlib_bundle.zip', 'application/zip');
  };

  const handleExportDelimited = (sep: ',' | '\t') => {
    const txt = exportTracesDelimited(traces, sep, false);
    triggerDownload(txt, sep === '\t' ? 'waveforms.tsv' : 'waveforms.csv', 'text/plain;charset=utf-8');
  };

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
        </div>
      </div>

      {/* Main Matplotlib Figure Canvas */}
      <div ref={wrapRef} className={styles.canvasWrap}>
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          style={{
            width: `${canvasSize.width}px`,
            height: `${canvasSize.height}px`,
            cursor: tool === 'zoom' ? 'crosshair' : tool === 'pan' ? 'grab' : 'default',
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => setHoverPx(null)}
          onDoubleClick={onResetZoom}
          onWheel={handleWheel}
        />
      </div>

      {/* Live Cursor & Crosshair Readout Bar */}
      <div className={styles.readoutBar}>
        <div className={styles.readoutItems}>
          {cursors.enabled ? (
            <>
              <span>
                <span className={styles.cursorTagA}>A:</span> {formatEng(cursors.a, xUnit)}
                {Number.isFinite(yA) ? ` (${formatEng(yA, activeTrace?.config.unit ?? '')})` : ''}
              </span>
              <span>
                <span className={styles.cursorTagB}>B:</span> {formatEng(cursors.b, xUnit)}
                {Number.isFinite(yB) ? ` (${formatEng(yB, activeTrace?.config.unit ?? '')})` : ''}
              </span>
              <span>
                <strong>ΔX:</strong> {formatEng(dx, xUnit)}
                {xUnit === 's' && Number.isFinite(invDx) ? ` (${formatEng(invDx, 'Hz')})` : ''}
              </span>
              {Number.isFinite(dy) && (
                <span>
                  <strong>ΔY:</strong> {formatEng(dy, activeTrace?.config.unit ?? '')}
                </span>
              )}
            </>
          ) : (
            <span>{activeTrace ? `${activeTrace.config.label} · ${activeTrace.x.length.toLocaleString()} pts` : '—'}</span>
          )}
        </div>
        <div>
          {hoverReadout
            ? `x = ${formatEng(hoverReadout.hx, xUnit)} · y = ${formatEng(hoverReadout.hy, activeTrace?.config.unit ?? '')}`
            : 'Double-click to auto-fit · Wheel to zoom'}
        </div>
      </div>

      {/* Publication Export & FFT Hand-Off Bar */}
      <div className={styles.exportBar}>
        <div className={styles.toolbarGroup}>
          <span className={styles.cardTitle} style={{ marginRight: '0.25rem' }}>
            <Download size={12} style={{ verticalAlign: '-1px', marginRight: '4px' }} />
            {t('plotter.export.title')}
          </span>
          <button type="button" className={styles.toolBtn} onClick={() => handleExportPng(300)}>
            {t('plotter.export.png300')}
          </button>
          <button type="button" className={styles.toolBtn} onClick={() => handleExportPng(600)}>
            {t('plotter.export.png600')}
          </button>
          <button type="button" className={styles.toolBtn} onClick={handleExportSvg}>
            {t('plotter.export.svg')}
          </button>
          <button type="button" className={styles.toolBtn} onClick={handleExportPdf}>
            {t('plotter.export.pdf')}
          </button>
          <button type="button" className={styles.toolBtn} onClick={handleExportTikz}>
            {t('plotter.export.tikz')}
          </button>
          <button type="button" className={styles.toolBtn} onClick={handleExportZip}>
            {t('plotter.export.pyZip')}
          </button>
          <button type="button" className={styles.toolBtn} onClick={() => handleExportDelimited(',')}>
            {t('plotter.export.csv')}
          </button>
          <button type="button" className={styles.toolBtn} onClick={() => handleExportDelimited('\t')}>
            {t('plotter.export.tsv')}
          </button>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
            <input
              type="checkbox"
              checked={transparentExport}
              onChange={(e) => setTransparentExport(e.target.checked)}
            />
            {t('plotter.export.transparent')}
          </label>
        </div>

        <button
          type="button"
          className={`${styles.toolBtn} ${styles.toolBtnPrimary}`}
          title={t('plotter.action.sendFftTip')}
          onClick={onSendToFft}
          disabled={!activeTrace}
        >
          <Activity size={13} />
          {fftStatus || t('plotter.action.sendFft')}
        </button>
      </div>
    </div>
  );
}
