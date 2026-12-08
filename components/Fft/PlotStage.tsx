// Headline KPI strip + interactive Matplotlib-look plot stage + figure export bar.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { AnalysisResult, PlotTabId, PlotThemeId, ResolvedWindowKind, SpectrumScale, YAxisUnit } from '../../lib/fft/types';
import type { BibEntry } from '../../lib/bibtex';
import { WINDOW_CATALOGUE } from '../../lib/dsp/windows';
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
import coh from '../../styles/FftCoherent.module.css';
import win from '../../styles/FftWindow.module.css';
import { WindowFigures } from './lazy';
import { into } from './portal';

/** The figure writers (and fflate) load at the first save (P2); TS2835 as in ./lazy.tsx. */
// @ts-expect-error TS2835: TypeScript wants an extension Turbopack does not resolve (CLAUDE.md).
const loadExporters = () => import('../../lib/fft/plot/exporters') as Promise<typeof Exporters>;

export type WindowViewId = 'shape' | 'response';

export interface PlotHosts {
  toolbar: HTMLElement | null;
  kpi: HTMLElement | null;
  readout: HTMLElement | null;
  exports: HTMLElement | null;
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
  /** Opens the "Coherent setup…" panel from the coherence line under Fundamental f₀ (BL227). */
  onOpenCoherent?: () => void;
  /** U1b: the Undo and Redo buttons at the end of the toolbar (U1c moves them to the studio's toolbar). */
  toolbarEnd?: ReactNode;
  /**
   * U1c-1: the studio shell's places for the parts that are not the plot: the plot tabs and choices go to the toolbar
   * row, the headline tiles to the Results pane, the hover readout to the status line and the figure exports to the
   * toolbar row. Without it (or a place still null) each part stays where it was, around the canvas.
   */
  hosts?: PlotHosts;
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
  onOpenCoherent,
  columnsRef,
  toolbarEnd,
  hosts,
}: PlotStageProps) {
  const { t } = useI18n();
  const coherenceText = result.tone.isCoherent
    ? `${t('fft.kpi.coherent')} · M=${Math.round(result.tone.cycles)}`
    : `${t('fft.kpi.nonCoherent')} · ${result.tone.cycles.toFixed(1)} cyc`;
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
  const waiting = onSpectrum && !reduced && seriesView(result, log) !== null;
  useEffect(() => {
    if (!waiting) return;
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
        : buildPlotSpec(result, plotTab, { ...specOpts, reduced: reduced ? { main: reduced } : null }),
    [waiting, result, plotTab, specOpts, reduced],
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

  const metricById = useMemo(
    () => new Map(result.metrics.map((m) => [m.id, m])),
    [result.metrics],
  );
  const sndr = metricById.get('M-SNDR');
  const enob = metricById.get('M-ENOB');
  const sfdr = metricById.get('M-SFDR');
  const thd = metricById.get('M-THD');
  const snr = metricById.get('M-SNR');

  const safeSlug = result.datasetName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'fft';

  const handleExport = async (fmt: 'png' | 'svg' | 'pdf' | 'tikz' | 'mpl') => {
    setExportBusy(fmt);
    try {
      // The figure files keep every bin of the spectrum (made here only when one is saved).
      const spec = buildPlotSpec(result, plotTab, specOpts);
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

  const tabs: { id: PlotTabId; label: string }[] = [
    { id: 'spectrum', label: t('fft.plot.tabSpectrum') },
    { id: 'time', label: t('fft.plot.tabTime') },
    { id: 'harmonics', label: t('fft.plot.tabHarmonics') },
    { id: 'window', label: t('fft.plot.tabWindow') },
    { id: 'intnoise', label: t('fft.plot.tabIntNoise') },
  ];

  return (
    <>
      {into(hosts?.kpi, <div className={styles.kpiStrip} aria-label="Headline figures of merit">
        <div className={styles.kpiCell}>
          <div className={styles.kpiLabel}>SNDR / SINAD</div>
          <div className={styles.kpiValue}>
            {sndr ? `${sndr.formatted} ${sndr.unit}` : '—'}
          </div>
          <div className={styles.kpiSub}>{result.resolvedWindow}</div>
        </div>
        <div className={styles.kpiCell}>
          <div className={styles.kpiLabel}>ENOB</div>
          <div className={styles.kpiValue}>
            {enob ? `${enob.formatted} ${enob.unit}` : '—'}
          </div>
          <div className={styles.kpiSub}>{enob?.convention ?? ''}</div>
        </div>
        <div className={styles.kpiCell}>
          <div className={styles.kpiLabel}>SFDR</div>
          <div className={styles.kpiValue}>
            {sfdr ? `${sfdr.formatted} ${sfdr.unit}` : '—'}
          </div>
          <div className={styles.kpiSub}>
            {result.worstSpur
              ? `${result.worstSpur.label} @ ${formatSi(result.worstSpur.freqHz, 'Hz', 3)}`
              : (sfdr?.secondary ?? '')}
          </div>
        </div>
        <div className={styles.kpiCell}>
          <div className={styles.kpiLabel}>THD</div>
          <div className={styles.kpiValue}>
            {thd ? `${thd.formatted} ${thd.unit}` : '—'}
          </div>
          <div className={styles.kpiSub}>{thd?.secondary ?? ''}</div>
        </div>
        <div className={styles.kpiCell}>
          <div className={styles.kpiLabel}>SNR</div>
          <div className={styles.kpiValue}>
            {snr ? `${snr.formatted} ${snr.unit}` : '—'}
          </div>
          <div className={styles.kpiSub}>{snr?.convention ?? ''}</div>
        </div>
        <div className={styles.kpiCell}>
          <div className={styles.kpiLabel}>Fundamental f₀</div>
          <div className={styles.kpiValue}>{formatSi(result.tone.refinedFreqHz, 'Hz', 4)}</div>
          {onOpenCoherent ? (
            <button
              type="button"
              className={`${styles.kpiSub} ${styles.kpiSubWrap} ${coh.badgeButton} ${result.tone.isCoherent ? styles.statusGood : styles.statusWarn}`}
              onClick={onOpenCoherent}
              aria-haspopup="dialog"
              aria-label={`${coherenceText}. ${t('fft.kpi.coherentOpen')}`}
              title={`${coherenceText} — ${t('fft.kpi.coherentOpen')}`}
              data-testid="fft-coherence-badge"
            >
              {coherenceText}
            </button>
          ) : (
            <div className={`${styles.kpiSub} ${styles.kpiSubWrap} ${result.tone.isCoherent ? styles.statusGood : styles.statusWarn}`} title={coherenceText}>
              {coherenceText}
            </div>
          )}
        </div>
      </div>)}

      <section className={`${styles.card} ${hosts ? styles.stageCard : ''}`} aria-label="Plot stage">
        {into(hosts?.toolbar, <div className={styles.plotToolbar}>
          <div className={styles.plotTabs} role="tablist">
            {tabs.map((tb) => (
              <button
                key={tb.id}
                type="button"
                role="tab"
                aria-selected={plotTab === tb.id}
                className={`${styles.plotTab} ${plotTab === tb.id ? styles.plotTabActive : ''}`}
                onClick={() => {
                  setHover(null);
                  onChangePlotTab(tb.id);
                }}
              >
                {tb.label}
              </button>
            ))}
          </div>

          <div className={styles.plotControls}>
            {plotTab === 'spectrum' && (
              <>
                <select
                  aria-label={t('fft.plot.yUnit')}
                  className={styles.select}
                  style={{ width: 'auto' }}
                  value={yUnit}
                  onChange={(e) => onChangeYUnit(e.target.value as YAxisUnit)}
                >
                  <option value="dBFS">dBFS</option>
                  <option value="dBV">dBV</option>
                  <option value="dBm">dBm</option>
                  <option value="nsd">NSD (dBFS/Hz)</option>
                  <option value="asd">ASD (dB/√Hz)</option>
                </select>
                {yUnit !== 'asd' && yUnit !== 'nsd' && (
                  <select
                    aria-label={t('fft.plot.scale')}
                    title={t('fft.plot.scaleTitle')}
                    className={styles.select}
                    style={{ width: 'auto' }}
                    value={scale}
                    data-testid="fft-scale"
                    onChange={(e) => onChangeScale(e.target.value === 'noise' ? 'noise' : 'tone')}
                  >
                    <option value="tone">{t('fft.plot.scaleTone')}</option>
                    <option value="noise">{t('fft.plot.scaleNoise')}</option>
                  </select>
                )}
                <select
                  aria-label={t('fft.plot.xScale')}
                  className={styles.select}
                  style={{ width: 'auto' }}
                  value={xScale}
                  onChange={(e) => onChangeXScale(e.target.value as 'linear' | 'log')}
                >
                  <option value="linear">{t('fft.plot.lin')}</option>
                  <option value="log">{t('fft.plot.log')}</option>
                </select>
              </>
            )}

            <select
              aria-label={t('fft.plot.theme')}
              className={styles.select}
              style={{ width: 'auto' }}
              value={plotTheme}
              onChange={(e) => onChangePlotTheme(e.target.value as PlotThemeId)}
            >
              <option value="mpl-default">{t('fft.plot.themeDefault')}</option>
              <option value="mpl-grid">{t('fft.plot.themeGrid')}</option>
              <option value="mpl-dark">{t('fft.plot.themeDark')}</option>
            </select>

            {plotTab === 'spectrum' && (
              <>
                <label className={styles.checkLabel}>
                  <input type="checkbox" checked={showMarkers} onChange={onToggleMarkers} />
                  {t('fft.plot.markers')}
                </label>
                <label className={styles.checkLabel}>
                  <input type="checkbox" checked={showIdealFloor} onChange={onToggleIdealFloor} />
                  {t('fft.plot.idealFloor')}
                </label>
                <label className={styles.checkLabel}>
                  <input type="checkbox" checked={showNoiseFloor} onChange={onToggleNoiseFloor} />
                  {t('fft.plot.noiseFloor')}
                </label>
                {!isCzt && (
                  <label className={styles.checkLabel} title={t('fft.plot.winAtF0Tip')}>
                    <input type="checkbox" checked={windowAtF0} onChange={onToggleWindowAtF0} data-testid="fft-win-at-f0" />
                    {t('fft.plot.winAtF0')}
                  </label>
                )}
              </>
            )}

            {plotTab === 'time' && (
              <label className={styles.checkLabel} title={t('fft.plot.windowedTip')}>
                <input type="checkbox" checked={windowed} onChange={onToggleWindowed} data-testid="fft-windowed" />
                {t('fft.plot.windowed')}
              </label>
            )}

            {plotTab === 'window' && (
              <>
                <div className={styles.plotTabs} role="group" aria-label={t('fft.plot.winViewLabel')}>
                  {(['shape', 'response'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={windowView === v}
                      className={`${styles.plotTab} ${windowView === v ? styles.plotTabActive : ''}`}
                      title={t(v === 'shape' ? 'fft.plot.winShapeTip' : 'fft.plot.winResponseTip')}
                      data-testid={`fft-win-${v}`}
                      onClick={() => {
                        setHover(null);
                        onChangeWindowView(v);
                      }}
                    >
                      {t(v === 'shape' ? 'fft.plot.winShape' : 'fft.plot.winResponse')}
                    </button>
                  ))}
                </div>
                <label className={win.compareSelect}>
                  {t('fft.plot.compareWith')}
                  <select
                    className={styles.select}
                    style={{ width: 'auto' }}
                    value={windowCompare ?? ''}
                    data-testid="fft-win-compare"
                    onChange={(e) => onChangeWindowCompare((e.target.value || null) as ResolvedWindowKind | null)}
                  >
                    <option value="">{t('fft.plot.compareNone')}</option>
                    {WINDOW_CATALOGUE.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.label}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {toolbarEnd}
          </div>
        </div>)}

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

        {plotTab === 'window' && result.windowView && <WindowFigures view={result.windowView} references={references} />}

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

          {into(hosts?.exports, <div className={styles.exportRow}>
            <span className={styles.exportLabel}>{t('fft.plot.exportLabel')}</span>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSmall}`}
              disabled={exportBusy !== null}
              onClick={() => handleExport('png')}
            >
              {t('fft.plot.exportPng')}
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSmall}`}
              disabled={exportBusy !== null}
              onClick={() => handleExport('svg')}
            >
              {t('fft.plot.exportSvg')}
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSmall}`}
              disabled={exportBusy !== null}
              onClick={() => handleExport('pdf')}
            >
              {t('fft.plot.exportPdf')}
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSmall}`}
              disabled={exportBusy !== null}
              onClick={() => handleExport('tikz')}
            >
              {t('fft.plot.exportTikz')}
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSmall}`}
              disabled={exportBusy !== null}
              onClick={() => handleExport('mpl')}
            >
              {t('fft.plot.exportMpl')}
            </button>
          </div>)}
        </div>
      </section>
    </>
  );
}
