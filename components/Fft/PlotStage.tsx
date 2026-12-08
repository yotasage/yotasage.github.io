// The plot stage: the plot drawn through the plotter's scene (U2a-3a: lib/fft/plot/scene.ts, loaded with `await import`
// through ./useScene; the site theme or the chosen look, the plotter's ticks), its toolbar part (PlotToolbar, through a
// portal into the shell's toolbar row), the figures' Export menu (U2a-3b: the plotter's exporters over the same figure, lib/fft/plot/figureExport.ts), the hover readout and
// the Window figures in the dock (U1c-2b). U1c-3a (D22): the Compare overlays, the other shown datasets' spectra, over
// the Spectrum view. U2b-1: zoom and pan (./usePlotView, lib/fft/plot/view.ts): the tab's stored view as the axes'
// limits, kept for a new result when it still makes sense (scene.ts `sceneWithView`), the tools and view buttons
// (./PlotViewBar) and gestures that draw outside React.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { useTheme } from '../../lib/ui/theme';
import type { AnalysisResult, PlotTabId, PlotThemeId, ResolvedWindowKind, SpectrumScale, YAxisUnit } from '../../lib/fft/types';
import type { BibEntry } from '../../lib/bibtex';
import type * as FigureExport from '../../lib/fft/plot/figureExport';
import type { FftView, FigureWords } from '../../lib/fft/plot/figureParts';
import type { PlotArea, SceneHover, ViewScene } from '../../lib/fft/plot/scene';
import type { ViewLimits } from '../../lib/fft/state/doc';
import type { FftState } from '../../lib/fft/state/store';
import type { SiteShade } from '../../lib/plotter/types';
import { formatSi } from '../../lib/fft/metrics/analyze';
import { useScene } from './useScene';
import { useFft } from './fftStore';
import PlotViewBar from './PlotViewBar';
import { usePlotView, type ViewPainter } from './usePlotView';
import styles from '../../styles/Fft.module.css';
import r from '../../styles/FftPanels.module.css';
import { WindowFigures } from './lazy';
import { into } from './portal';
import PlotToolbar from './PlotToolbar';
import ToolbarMenu from './ToolbarMenu';
import type { DockHost } from './dock';
import type { CompareOverlays } from './useFftAnalysis';

/** The figure files (the plotter's exporters, pdf-lib and fflate) load at the first save (P2); TS2835 as in ./lazy.tsx. */
// @ts-expect-error TS2835: TypeScript wants an extension Turbopack does not resolve (CLAUDE.md).
const loadFigureExport = () => import('../../lib/fft/plot/figureExport') as Promise<typeof FigureExport>;

/** The readout's X: Hz and s with SI prefixes, else five significant figures. */
const readX = (h: SceneHover) => (h.xUnit === 'Hz' || h.xUnit === 's' ? formatSi(h.x, h.xUnit, 5) : h.x.toPrecision(5));

export type WindowViewId = 'shape' | 'response';

export interface PlotHosts {
  toolbar: HTMLElement | null;
  readout: HTMLElement | null;
  exports: HTMLElement | null;
  /** U1c-2b: the dock, whose Window figures tab shows the window's figure strip. */
  dock?: DockHost;
}

export interface PlotStageProps {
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
  const [hover, setHover] = useState<SceneHover | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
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
  const onSpectrum = plotTab === 'spectrum';
  const compare = onSpectrum && overlays && overlays.results.length > 0 ? overlays.results : undefined;

  // U2a-3a: what the plot shows, drawn through the plotter's scene (every bin; the plotter's pyramid reduces). U2b-1:
  // without limits; the tab's stored view (the store's `view.limits`, outside undo) is applied by `sceneWithView`.
  const baseView = useMemo<FftView>(
    () => ({
      tab: plotTab,
      yUnit,
      scale,
      xScale,
      xLim: null,
      yLim: null,
      markers: showMarkers,
      idealFloor: showIdealFloor,
      noiseFloor: showNoiseFloor,
      windowView,
      windowCompare: compareSpec,
      windowed,
      windowAtF0,
      compare,
    }),
    [plotTab, yUnit, scale, xScale, showMarkers, showIdealFloor, showNoiseFloor, windowView, compareSpec, windowed, windowAtF0, compare],
  );
  const words = t as unknown as FigureWords;
  const { scene: sceneMod, failed } = useScene();
  const { theme: siteTheme } = useTheme();
  const shade: SiteShade = siteTheme === 'hc' ? 'hc' : siteTheme === 'dark';
  const plotArea = useRef<PlotArea | null>(null);
  const stored = useFft(useCallback((s: FftState): ViewLimits | null => s.view.limits[plotTab] ?? null, [plotTab]));
  const scene = useMemo(
    () => (sceneMod ? sceneMod.sceneWithView(result, baseView, stored, words, canvasW, canvasH, sceneMod.plotStyle(plotTheme), plotArea.current) : null),
    [sceneMod, result, baseView, stored, words, canvasW, canvasH, plotTheme],
  );
  if (scene) plotArea.current = scene.plot;
  // The view as shown (the exports draw it too): the stored limits this result keeps.
  const view = useMemo<FftView>(
    () => (scene?.limits ? { ...baseView, xLim: scene.limits.x, yLim: scene.limits.y } : baseView),
    [baseView, scene?.limits],
  );

  // U2b-1: the gestures draw a scene for their limits outside React (one per animation frame).
  const dpr = typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  const draws = useRef(0);
  const marks = (s: ViewScene) => {
    const w = wrapRef.current;
    if (!w) return;
    w.dataset.drawn = String(++draws.current);
    w.dataset.xlim = s.figure.xLim ? `${s.figure.xLim[0]},${s.figure.xLim[1]}` : '';
    const y = s.figure.yRightLim ?? s.figure.yLeftLim;
    w.dataset.ylim = y ? `${y[0]},${y[1]}` : '';
    w.dataset.zoomed = s.limits ? '1' : '0';
  };
  const painter = useRef<ViewPainter | null>(null);
  painter.current = sceneMod
    ? {
        tab: plotTab,
        scene,
        frame: sceneMod.sceneFrame,
        paint: (limits) => {
          const ctx = canvasRef.current?.getContext('2d');
          if (!ctx) return null;
          const s = sceneMod.sceneWithView(result, baseView, limits, words, canvasW, canvasH, sceneMod.plotStyle(plotTheme), plotArea.current);
          plotArea.current = s.plot;
          sceneMod.drawScene(ctx, s, canvasW, canvasH, dpr, shade);
          marks(s);
          return s;
        },
      }
    : null;
  const pv = usePlotView(painter, wrapRef, canvasRef, boxRef, hintRef, () => setHover(null));

  // The plot's wait (CLAUDE.md "Every wait is shown"): a spectrum is here before the scene; nothing for 150 ms.
  const [busyShown, setBusyShown] = useState(false);
  useEffect(() => {
    if (scene) return;
    const id = window.setTimeout(() => setBusyShown(true), 150);
    return () => {
      window.clearTimeout(id);
      setBusyShown(false);
    };
  }, [scene]);

  // Drawn in the commit (layout effect), so the frame after a new result already shows its plot (or, while a gesture
  // runs, the gesture's view for it).
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = Math.round(canvasW * dpr);
    canvas.height = Math.round(canvasH * dpr);
    canvas.style.width = hosts ? '100%' : `${canvasW}px`;
    canvas.style.height = hosts ? '100%' : `${canvasH}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx || !scene || !sceneMod) return;
    const live = pv.liveLimits();
    if (live !== undefined && painter.current) painter.current.paint(live);
    else {
      sceneMod.drawScene(ctx, scene, canvasW, canvasH, dpr, shade);
      marks(scene);
    }
    pv.drawn();
    // `pv` and `marks` read refs; the picture depends on these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, sceneMod, canvasW, canvasH, shade, hosts, dpr]);
  useEffect(() => setHover(null), [scene]);

  const safeSlug = result.datasetName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'fft';

  const handleExport = async (fmt: 'png' | 'svg' | 'pdf' | 'tikz' | 'mpl') => {
    setExportBusy(fmt);
    try {
      // U2a-3b: the figure the page shows, at the export size in the chosen look ('auto' as MPL Grid), every bin
      // reduced by the plotter's exporters; written in slices on the page.
      const { exportFigureFile } = await loadFigureExport();
      const file = await exportFigureFile(result, view, words, plotTheme, fmt, `${safeSlug}_${plotTab}`);
      triggerDownload(file.blob, file.filename);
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
        {into(hosts?.exports, <PlotViewBar
          tool={pv.tool}
          onTool={pv.setTool}
          onFit={pv.fit}
          onBack={pv.back}
          onForward={pv.forward}
          canBack={pv.canBack}
          canForward={pv.canForward}
        />)}
        {toolbarEnd}

        <div
          ref={wrapRef}
          className={`${styles.canvasWrap} ${hosts ? styles.canvasFill : ''}`}
          data-testid="fft-plot"
          data-tab={plotTab}
          data-view={plotTab === 'window' ? windowView : ''}
          data-scene={scene ? 'ready' : failed ? 'failed' : 'loading'}
          data-series={scene ? scene.traces.map((s) => s.config.id).join(' ') : ''}
          data-markers={scene ? (scene.figure.markers?.length ?? 0) : 0}
          data-xlim={scene?.figure.xLim ? `${scene.figure.xLim[0]},${scene.figure.xLim[1]}` : ''}
          data-tool={pv.tool}
          data-title={scene?.figure.title ?? ''}
          data-area={scene ? `${scene.sub.x},${scene.sub.y},${scene.sub.width},${scene.sub.height}` : ''}
          data-xdomain={scene ? `${scene.layout.xDomain.min},${scene.layout.xDomain.max}` : ''}
          data-xlabel={scene ? (scene.sub.xLabel ?? scene.layout.xLabel) : ''}
          data-ylabel={scene?.sub.yLeftLabel ?? ''}
        >
          <canvas
            ref={canvasRef}
            className={styles.plotCanvas}
            {...pv.handlers}
            onMouseMove={(e) => {
              if (!scene || !sceneMod || pv.busy() || e.buttons) return;
              const rect = e.currentTarget.getBoundingClientRect();
              setHover(sceneMod.sceneHover(scene, result, view, words, shade, e.clientX - rect.left, e.clientY - rect.top));
            }}
            onMouseLeave={() => setHover(null)}
          />
          <div ref={boxRef} className={styles.zoomBox} hidden data-testid="fft-zoom-box" />
          <div ref={hintRef} className={styles.wheelHint} hidden role="status" data-testid="fft-wheel-hint">{t('fft.view.wheelHint')}</div>
          {hover && (
            <>
              <span className={styles.hoverV} style={{ left: hover.px, top: hover.area.y, height: hover.area.height, color: hover.ink }} />
              <span className={styles.hoverH} style={{ top: hover.py, left: hover.area.x, width: hover.area.width, color: hover.ink }} />
              <span className={styles.hoverDot} style={{ left: hover.px, top: hover.py, background: hover.dot }} />
            </>
          )}
          {!scene && (failed || busyShown) && (
            <div className={styles.plotBusy} role="status" aria-busy={!failed} data-testid="fft-plot-busy">
              {!failed && <span className={styles.lazySpin} aria-hidden="true" />}
              {t(failed ? 'fft.plot.drawFailed' : 'fft.plot.drawing')}
            </div>
          )}
        </div>

        {result.windowView && (dock ? dock.shown && dock.tab === 'window' : plotTab === 'window') &&
          into(dock?.el, <WindowFigures view={result.windowView} references={references} />)}

        <div className={`${styles.plotFooter} ${hosts?.readout && hosts.exports ? styles.footerMoved : ''}`}>
          {into(hosts?.readout, <div className={styles.cursorReadout} data-testid="fft-readout" data-x={hover ? String(hover.x) : undefined}>
            {hover ? `x = ${readX(hover)}   y = ${hover.y.toFixed(3)} ${hover.yUnit}`.trimEnd() : t('fft.plot.hoverEmpty')}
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
