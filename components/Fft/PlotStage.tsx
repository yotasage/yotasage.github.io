// The interactive Matplotlib-look plot stage, its toolbar part (PlotToolbar, through a portal into the shell's toolbar
// row), the figures' Export menu, the hover readout and the Window figures in the dock (U1c-2b; the headline figures
// moved to Results' list). U1c-3a (D22): the Compare overlays, the other shown datasets' spectra, over the Spectrum view.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { AnalysisResult, PlotTabId, PlotThemeId, ResolvedWindowKind, SpectrumScale, YAxisUnit } from '../../lib/fft/types';
import type { BibEntry } from '../../lib/bibtex';
import {
  buildPlotSpec,
  layoutPlot,
  renderPlotToCanvas,
  snapHoverPoint,
  type HoverReadout,
} from '../../lib/fft/plot/engine';
import type * as Exporters from '../../lib/fft/plot/exporters';
import { formatSi } from '../../lib/fft/metrics/analyze';
import { seriesFor, seriesNow } from '../../lib/fft/worker/client';
import { seriesView } from '../../lib/fft/worker/core';
import type { SeriesData } from '../../lib/fft/worker/protocol';
import styles from '../../styles/Fft.module.css';
import r from '../../styles/FftPanels.module.css';
import { WindowFigures } from './lazy';
import { into } from './portal';
import PlotToolbar from './PlotToolbar';
import ToolbarMenu from './ToolbarMenu';
import type { DockHost } from './dock';
import type { CompareOverlays } from './useFftAnalysis';
import { useOverlaySeries } from './useOverlaySeries';

/** The figure writers (and fflate) load at the first save (P2); TS2835 as in ./lazy.tsx. */
// @ts-expect-error TS2835: TypeScript wants an extension Turbopack does not resolve (CLAUDE.md).
const loadExporters = () => import('../../lib/fft/plot/exporters') as Promise<typeof Exporters>;

export type WindowViewId = 'shape' | 'response';

export interface PlotHosts {
  toolbar: HTMLElement | null;
  readout: HTMLElement | null;
  exports: HTMLElement | null;
  /** U1c-2b: the dock, whose Window figures tab shows the window's figure strip. */
  dock?: DockHost;
}

export interface PlotStageProps {
  /** P1b: where the plot's width (pixel columns) is kept for the next analysis's reduced series. */
  columnsRef?: { current: number };
  result: AnalysisResult;
  plotTab: PlotTabId;
  yUnit: YAxisUnit;
  /** D6: dBFS, dBV and dBm as tone level or power per bin (ASD and NSD are always density). */
  scale: SpectrumScale;
  onChangeScale: (s: SpectrumScale) => void;
  xScale: 'linear' | 'log';
  plotTheme: PlotThemeId;
  showMarkers: boolean;
  showIdealFloor: boolean;
  showNoiseFloor: boolean;
  onChangePlotTab: (tab: PlotTabId) => void;
  onChangeYUnit: (u: YAxisUnit) => void;
  onChangeXScale: (s: 'linear' | 'log') => void;
  onChangePlotTheme: (th: PlotThemeId) => void;
  onToggleMarkers: () => void;
  onToggleIdealFloor: () => void;
  onToggleNoiseFloor: () => void;
  /** The Window tab's view, its compare window (null: none), the Time tab's windowed overlay and the Spectrum tab's
   * "Window at f0" curve (plan docs/plotter/fft-window.md). */
  windowView: WindowViewId;
  windowCompare: ResolvedWindowKind | null;
  windowed: boolean;
  windowAtF0: boolean;
  onChangeWindowView: (v: WindowViewId) => void;
  onChangeWindowCompare: (k: ResolvedWindowKind | null) => void;
  onToggleWindowed: () => void;
  onToggleWindowAtF0: () => void;
  /** references.bib entries, for the figure strip's source (Harris 1978). */
  references: BibEntry[];
  /** U1b: the Undo and Redo buttons at the end of the toolbar (U1c moves them to the studio's toolbar). */
  toolbarEnd?: ReactNode;
  /**
   * U1c-1: the studio shell's places for the parts that are not the plot: the plot tabs and choices go to the toolbar
   * row, the hover readout to the status line, the figure exports to the toolbar row and the Window figures to the
   * dock (U1c-2b). Without it (or a place still null) each part stays around the canvas.
   */
  hosts?: PlotHosts;
  /** U1c-3a: the Compare overlays drawn over the Spectrum view (none while Compare's toggle is off). */
  overlays?: CompareOverlays;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export default function PlotStage({
  result,
  plotTab,
  yUnit,
  scale,
  onChangeScale,
  xScale,
  plotTheme,
  showMarkers,
  showIdealFloor,
  showNoiseFloor,
  onChangePlotTab,
  onChangeYUnit,
  onChangeXScale,
  onChangePlotTheme,
  onToggleMarkers,
  onToggleIdealFloor,
  onToggleNoiseFloor,
  windowView,
  windowCompare,
  windowed,
  windowAtF0,
  onChangeWindowView,
  onChangeWindowCompare,
  onToggleWindowed,
  onToggleWindowAtF0,
  references,
  columnsRef,
  toolbarEnd,
  hosts,
  overlays,
}: PlotStageProps) {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [canvasW, setCanvasW] = useState(760);
  // P10 (U1c-1): in the shell the plot fills the stage, so its height follows the stage too; alone it keeps the old
  // proportion (0.62 of the width, 320–540 px).
  const [boxH, setBoxH] = useState(0);
  const [hover, setHover] = useState<HoverReadout | null>(null);
  const [exportBusy, setExportBusy] = useState<string | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    // While a splitter is dragged the shell sets data-dragging and only moves CSS variables: the canvas keeps its
    // picture (stretched by CSS) and takes the new size once the drag pauses, so a drag never asks for a new series
    // per pixel (U1c-1, the plotter's rule).
    let frame = 0;
    let pause = 0;
    const apply = () => {
      frame = 0;
      const w = Math.round(el.clientWidth);
      const h = Math.round(el.clientHeight);
      if (w > 240) setCanvasW(w);
      setBoxH(h);
    };
    const ro = new ResizeObserver(() => {
      if (el.closest('[data-dragging]')) {
        window.clearTimeout(pause);
        pause = window.setTimeout(apply, 120);
      } else if (!frame) frame = window.requestAnimationFrame(apply);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      window.cancelAnimationFrame(frame);
      window.clearTimeout(pause);
    };
  }, []);

  const canvasH = hosts ? Math.max(200, boxH) : Math.max(320, Math.min(540, Math.round(canvasW * 0.62)));
  const isCzt = result.setup.estimator === 'czt';
  const compareSpec = useMemo(
    () => (windowCompare ? { kind: windowCompare, params: result.setup.windowParams } : null),
    [windowCompare, result.setup.windowParams],
  );

  const specOpts = useMemo(
    () => ({
      yUnit,
      scale,
      words: t,
      xScale,
      themeId: plotTheme,
      showMarkers,
      showIdealFloor,
      showNoiseFloor,
      windowView,
      windowCompare: compareSpec,
      windowed,
      windowAtF0,
    }),
    [yUnit, scale, t, xScale, plotTheme, showMarkers, showIdealFloor, showNoiseFloor, windowView, compareSpec, windowed, windowAtF0],
  );

  // P1b: the spectrum tab draws the worker's reduced series (posted with the result, or asked for after a change of
  // unit, scale, X axis or width; the plot keeps its last picture meanwhile), never the page's own array of every bin.
  const log = xScale === 'log';
  if (columnsRef) columnsRef.current = canvasW;
  const seriesKeyNow = `${yUnit}|${scale}|${log}|${canvasW}`;
  const [fetched, setFetched] = useState<{ r: AnalysisResult; k: string; s: SeriesData } | null>(null);
  const onSpectrum = plotTab === 'spectrum';
  const now = onSpectrum ? seriesNow('main', result, yUnit, scale, log, canvasW) : null;
  const reduced = now ?? (fetched && fetched.r === result && fetched.k === seriesKeyNow ? fetched.s : null);
  // U1c-3a: the overlays wait with the main series (the plot keeps its last picture until all are here).
  const ov = useOverlaySeries(onSpectrum ? overlays : undefined, yUnit, scale, log, canvasW);
  const waiting = onSpectrum && ((!reduced && seriesView(result, log) !== null) || ov.waiting);
  useEffect(() => {
    if (!waiting || reduced) return;
    let live = true;
    void seriesFor('main', result, yUnit, scale, log, canvasW).then((s) => {
      if (live && s) setFetched({ r: result, k: seriesKeyNow, s });
    });
    return () => {
      live = false;
    };
    // seriesKeyNow carries yUnit, scale, log and canvasW.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, result, seriesKeyNow]);

  const lastSpec = useRef<ReturnType<typeof buildPlotSpec> | null>(null);
  const spec = useMemo(
    () =>
      waiting && lastSpec.current && lastSpec.current.kind === 'spectrum'
        ? lastSpec.current
        : buildPlotSpec(result, plotTab, { ...specOpts, compareResults: ov.results, reduced: reduced ? { main: reduced, compare: ov.reduced } : null }),
    [waiting, result, plotTab, specOpts, reduced, ov],
  );
  lastSpec.current = spec;

  const layout = useMemo(() => layoutPlot(spec, canvasW, canvasH), [spec, canvasW, canvasH]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvasW * dpr);
    canvas.height = Math.round(canvasH * dpr);
    canvas.style.width = hosts ? '100%' : `${canvasW}px`;
    canvas.style.height = hosts ? '100%' : `${canvasH}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderPlotToCanvas(ctx, layout, dpr, { hover });
  }, [layout, canvasW, canvasH, hover, hosts]);

  const safeSlug = result.datasetName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'fft';

  const handleExport = async (fmt: 'png' | 'svg' | 'pdf' | 'tikz' | 'mpl') => {
    setExportBusy(fmt);
    try {
      // The figure files keep every bin of the spectrum (made here only when one is saved).
      const spec = buildPlotSpec(result, plotTab, { ...specOpts, compareResults: ov.results });
      const { exportPlotMatplotlibZip, exportPlotPdf, exportPlotPng, exportPlotSvg, exportPlotTikz } = await loadExporters();
      if (fmt === 'png') {
        const blob = await exportPlotPng(spec, 300, false);
        triggerDownload(blob, `${safeSlug}_${plotTab}.png`);
      } else if (fmt === 'svg') {
        const svg = exportPlotSvg(spec, 768, 576, false);
        triggerDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${safeSlug}_${plotTab}.svg`);
      } else if (fmt === 'pdf') {
        const bytes = await exportPlotPdf(spec);
        triggerDownload(new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }), `${safeSlug}_${plotTab}.pdf`);
      } else if (fmt === 'tikz') {
        const tex = exportPlotTikz(spec);
        triggerDownload(new Blob([tex], { type: 'text/x-tex;charset=utf-8' }), `${safeSlug}_${plotTab}.tex`);
      } else {
        const zip = exportPlotMatplotlibZip(spec);
        triggerDownload(new Blob([zip.buffer as ArrayBuffer], { type: 'application/zip' }), `${safeSlug}_${plotTab}_matplotlib.zip`);
      }
    } finally {
      setExportBusy(null);
    }
  };

  const dock = hosts?.dock;
  const onTab = (tab: PlotTabId) => {
    setHover(null);
    onChangePlotTab(tab);
    // U1c-2b: the Window view's figure strip lives in the dock's Window figures tab, so choosing the view opens it there
    // (the dock closes again from its toggle, and stays as the visitor leaves it).
    if (tab === 'window') dock?.show('window');
  };

  return (
    <>
      <section className={`${styles.card} ${hosts ? styles.stageCard : ''}`} aria-label="Plot stage">
        {into(hosts?.toolbar, <PlotToolbar
          plotTab={plotTab}
          onTab={onTab}
          isCzt={isCzt}
          yUnit={yUnit}
          scale={scale}
          xScale={xScale}
          plotTheme={plotTheme}
          showMarkers={showMarkers}
          showIdealFloor={showIdealFloor}
          showNoiseFloor={showNoiseFloor}
          windowView={windowView}
          windowCompare={windowCompare}
          windowed={windowed}
          windowAtF0={windowAtF0}
          onChangeYUnit={onChangeYUnit}
          onChangeScale={onChangeScale}
          onChangeXScale={onChangeXScale}
          onChangePlotTheme={onChangePlotTheme}
          onToggleMarkers={onToggleMarkers}
          onToggleIdealFloor={onToggleIdealFloor}
          onToggleNoiseFloor={onToggleNoiseFloor}
          onWindowView={(v) => {
            setHover(null);
            onChangeWindowView(v);
          }}
          onChangeWindowCompare={onChangeWindowCompare}
          onToggleWindowed={onToggleWindowed}
          onToggleWindowAtF0={onToggleWindowAtF0}
        />)}
        {toolbarEnd}

        <div
          ref={wrapRef}
          className={`${styles.canvasWrap} ${hosts ? styles.canvasFill : ''}`}
          data-testid="fft-plot"
          data-tab={plotTab}
          data-view={plotTab === 'window' ? windowView : ''}
          data-series={spec.series.map((s) => s.id).join(' ')}
          data-markers={spec.markers.length}
          data-xlim={`${spec.xLim[0]},${spec.xLim[1]}`}
          data-title={spec.title}
        >
          <canvas
            ref={canvasRef}
            className={styles.plotCanvas}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const px = e.clientX - rect.left;
              const py = e.clientY - rect.top;
              setHover(snapHoverPoint(layout, px, py));
            }}
            onMouseLeave={() => setHover(null)}
          />
        </div>

        {result.windowView && (dock ? dock.shown && dock.tab === 'window' : plotTab === 'window') &&
          into(dock?.el, <WindowFigures view={result.windowView} references={references} />)}

        <div className={`${styles.plotFooter} ${hosts?.readout && hosts.exports ? styles.footerMoved : ''}`}>
          {into(hosts?.readout, <div className={styles.cursorReadout} data-testid="fft-readout">
            {hover
              ? `x = ${
                  spec.xTickFormatter === 'si-hz'
                    ? formatSi(hover.snappedX, 'Hz', 5)
                    : spec.xTickFormatter === 'si-s'
                      ? formatSi(hover.snappedX, 's', 5)
                      : hover.snappedX.toPrecision(5)
                }   y = ${hover.snappedY.toFixed(3)} ${spec.yUnit ?? ''}`
              : t('fft.plot.hoverEmpty')}
          </div>)}

          {into(hosts?.exports, <ToolbarMenu label={t('fft.toolbar.export')} title={t('fft.toolbar.exportTip')} testId="fft-export-menu" alignEnd closeOnPick>
            {([
              ['png', 'fft.plot.exportPng'],
              ['svg', 'fft.plot.exportSvg'],
              ['pdf', 'fft.plot.exportPdf'],
              ['tikz', 'fft.plot.exportTikz'],
              ['mpl', 'fft.plot.exportMpl'],
            ] as const).map(([fmt, key]) => (
              <button key={fmt} type="button" className={r.menuItem} disabled={exportBusy !== null} data-testid={`fft-export-${fmt}`} onClick={() => handleExport(fmt)}>
                {t(key)}
              </button>
            ))}
          </ToolbarMenu>)}
        </div>
      </section>
    </>
  );
}
