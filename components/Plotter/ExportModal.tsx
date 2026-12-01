import { useEffect, useMemo, useRef, useState } from 'react';
import { IconCheck, IconCopy, IconDownload, IconX } from './PlotterIcons';
import { useI18n } from '../../lib/ui/i18n';
import { renderPlotCanvas } from '../../lib/plotter/engine';
import {
  PHYSICAL_SIZE_PRESETS,
  PhysicalSizePresetId,
  copyPlotPngToClipboard,
  exportMatplotlibZipBundle,
  exportPlotPdf,
  exportPlotPng,
  exportPlotSvg,
  exportPlotTikz,
  exportTracesDelimited,
  generateMatplotlibCode,
  triggerDownload,
} from '../../lib/plotter/exporters';
import { PlotterWorkspaceState, serializeWorkspace } from '../../lib/plotter/workspace';
import { CursorState, FigureConfig, ResolvedTrace } from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';

export type ExportFormatId = 'png' | 'svg' | 'pdf' | 'tikz' | 'python' | 'zip' | 'csv' | 'tsv' | 'workspace';

interface ExportModalProps {
  open: boolean;
  traces: ResolvedTrace[];
  figure: FigureConfig;
  cursors: CursorState;
  isSiteDark: boolean;
  workspaceState: PlotterWorkspaceState;
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
  onClose: () => void;
}

export default function ExportModal({
  open,
  traces,
  figure,
  cursors,
  isSiteDark,
  workspaceState,
  onUpdateFigure,
  onClose,
}: ExportModalProps) {
  const { t } = useI18n();
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [format, setFormat] = useState<ExportFormatId>('png');
  const [dpi, setDpi] = useState<150 | 300 | 600>(300);
  const [sizePresetId, setSizePresetId] = useState<PhysicalSizePresetId>('auto');
  const [transparentBg, setTransparentBg] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copiedPng, setCopiedPng] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const sizePreset = useMemo(
    () => PHYSICAL_SIZE_PRESETS.find((p) => p.id === sizePresetId) ?? PHYSICAL_SIZE_PRESETS[0],
    [sizePresetId]
  );

  const effectiveAspect = sizePreset.aspectRatio > 0 ? sizePreset.aspectRatio : figure.aspectRatio;
  const exportFigure = useMemo<FigureConfig>(
    () => ({ ...figure, aspectRatio: effectiveAspect }),
    [figure, effectiveAspect]
  );

  const widthIn = sizePreset.widthIn;
  const heightIn = widthIn / Math.max(0.5, effectiveAspect);
  const scale = dpi / 150;
  const pxW = Math.round(sizePreset.svgWidthPx * scale);
  const pxH = Math.round((sizePreset.svgWidthPx / Math.max(0.5, effectiveAspect)) * scale);

  // Render crisp live preview thumbnail inside modal
  useEffect(() => {
    if (!open) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const prevW = 540;
    const prevH = Math.max(200, Math.min(360, Math.round(prevW / Math.max(0.7, effectiveAspect))));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(prevW * dpr);
    canvas.height = Math.round(prevH * dpr);
    canvas.style.width = '100%';
    canvas.style.height = 'auto';
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderPlotCanvas(ctx, traces, exportFigure, cursors, prevW, prevH, {
      showCursors: exportFigure.exportShowCursors && cursors.enabled,
      transparentBg,
      isSiteDark,
      xUnit: workspaceState.datasets[0]?.xUnit ?? '',
    });
  }, [open, traces, exportFigure, cursors, effectiveAspect, transparentBg, isSiteDark, workspaceState.datasets]);

  if (!open) return null;

  const handleDownload = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      if (format === 'png') {
        const blob = await exportPlotPng(traces, exportFigure, cursors, dpi, transparentBg, {
          baseWidth: sizePreset.svgWidthPx,
          isSiteDark,
        });
        triggerDownload(blob, `figure_${dpi}dpi.png`, 'image/png');
      } else if (format === 'svg') {
        const svg = exportPlotSvg(traces, exportFigure, cursors, sizePreset.svgWidthPx, transparentBg, isSiteDark);
        triggerDownload(svg, 'figure.svg', 'image/svg+xml;charset=utf-8');
      } else if (format === 'pdf') {
        const bytes = await exportPlotPdf(traces, exportFigure, cursors, {
          widthPt: sizePreset.pdfWidthPt,
          isSiteDark,
        });
        triggerDownload(bytes, 'figure.pdf', 'application/pdf');
      } else if (format === 'tikz') {
        const tex = exportPlotTikz(traces, exportFigure, cursors);
        triggerDownload(tex, 'figure.tex', 'text/plain;charset=utf-8');
      } else if (format === 'python') {
        const py = generateMatplotlibCode(traces, exportFigure, cursors);
        triggerDownload(py, 'plot_figure.py', 'text/x-python;charset=utf-8');
      } else if (format === 'zip') {
        const bytes = exportMatplotlibZipBundle(traces, exportFigure, cursors);
        triggerDownload(bytes, 'matplotlib_bundle.zip', 'application/zip');
      } else if (format === 'csv') {
        const txt = exportTracesDelimited(traces, ',', false);
        triggerDownload(txt, 'waveforms.csv', 'text/csv;charset=utf-8');
      } else if (format === 'tsv') {
        const txt = exportTracesDelimited(traces, '\t', false);
        triggerDownload(txt, 'waveforms.tsv', 'text/tab-separated-values;charset=utf-8');
      } else if (format === 'workspace') {
        const json = serializeWorkspace(workspaceState);
        triggerDownload(json, 'session.ysplot.json', 'application/json;charset=utf-8');
      }
      setStatusMsg(t('plotter.export.downloaded'));
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyImage = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const ok = await copyPlotPngToClipboard(traces, exportFigure, cursors, dpi, transparentBg, isSiteDark);
      if (ok) {
        setCopiedPng(true);
        setTimeout(() => setCopiedPng(false), 1800);
      } else {
        setStatusMsg(t('plotter.export.clipboardUnavailable'));
      }
    } catch {
      setStatusMsg(t('plotter.export.clipboardUnavailable'));
    } finally {
      setBusy(false);
    }
  };

  const formats: { id: ExportFormatId; label: string; group: string }[] = [
    { id: 'png', label: 'PNG Image', group: 'Raster' },
    { id: 'svg', label: 'Vector SVG', group: 'Vector' },
    { id: 'pdf', label: 'Vector PDF', group: 'Vector' },
    { id: 'tikz', label: 'LaTeX TikZ (.tex)', group: 'Code' },
    { id: 'python', label: 'Matplotlib (.py)', group: 'Code' },
    { id: 'zip', label: 'Reproducible ZIP', group: 'Bundle' },
    { id: 'csv', label: 'Aligned CSV', group: 'Data' },
    { id: 'tsv', label: 'Aligned TSV', group: 'Data' },
    { id: 'workspace', label: 'Session (.ysplot.json)', group: 'Session' },
  ];

  const isVisualFormat = format === 'png' || format === 'svg' || format === 'pdf';

  return (
    <div
      className={styles.modalBackdrop}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('plotter.export.modalTitle')}
        data-testid="plotter-export-modal"
        className={`${styles.modalDialog} ${styles.modalDialogWide}`}
      >
        <div className={styles.modalHeader}>
          <div>
            <h2 className={styles.modalTitle}>{t('plotter.export.modalTitle')}</h2>
            <p className={styles.modalSubtitle}>{t('plotter.export.modalDesc')}</p>
          </div>
          <button type="button" className={styles.iconBtn} aria-label="Close export dialog" onClick={onClose}>
            <IconX size={16} />
          </button>
        </div>

        <div className={styles.exportModalGrid}>
          {/* Left: Format & Parameters */}
          <div className={styles.exportControls}>
            <div className={styles.field}>
              <span className={styles.fieldLabel}>{t('plotter.export.format')}</span>
              <div className={styles.formatGrid}>
                {formats.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    data-testid={`export-fmt-${f.id}`}
                    className={`${styles.formatBtn} ${format === f.id ? styles.formatBtnActive : ''} ${
                      f.id === 'workspace' ? styles.formatBtnFull : ''
                    }`}
                    onClick={() => setFormat(f.id)}
                  >
                    <span className={styles.formatBtnLabel}>{f.label}</span>
                    <span className={styles.formatBtnMeta}>{f.group}</span>
                  </button>
                ))}
              </div>
            </div>

            {isVisualFormat && (
              <>
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor="export-size-preset">
                    {t('plotter.export.physicalSize')}
                  </label>
                  <select
                    id="export-size-preset"
                    className={styles.select}
                    value={sizePresetId}
                    onChange={(e) => setSizePresetId(e.target.value as PhysicalSizePresetId)}
                  >
                    {PHYSICAL_SIZE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                {format === 'png' && (
                  <div className={styles.field}>
                    <span className={styles.fieldLabel}>{t('plotter.export.resolution')}</span>
                    <div className={styles.segmented}>
                      {([150, 300, 600] as const).map((d) => (
                        <button
                          key={d}
                          type="button"
                          className={`${styles.segBtn} ${dpi === d ? styles.segBtnActive : ''}`}
                          onClick={() => setDpi(d)}
                        >
                          {d} DPI
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className={styles.checkColumn}>
                  {(format === 'png' || format === 'svg') && (
                    <label className={styles.checkLabel}>
                      <input
                        type="checkbox"
                        checked={transparentBg}
                        onChange={(e) => setTransparentBg(e.target.checked)}
                      />
                      {t('plotter.export.transparent')}
                    </label>
                  )}
                  <label className={styles.checkLabel}>
                    <input
                      type="checkbox"
                      checked={figure.exportShowCursors}
                      onChange={(e) => onUpdateFigure({ exportShowCursors: e.target.checked })}
                    />
                    {t('plotter.export.includeCursors')}
                  </label>
                </div>
              </>
            )}

            {statusMsg && <div className={styles.runMeta}>{statusMsg}</div>}
          </div>

          {/* Right: Live Preview + Dimensions */}
          <div className={styles.exportPreviewCol}>
            <div
              className={`${styles.exportPreviewFrame} ${transparentBg ? styles.checkerBg : ''}`}
            >
              <canvas ref={previewCanvasRef} className={styles.exportPreviewCanvas} />
            </div>
            <div className={styles.exportDimRow}>
              <span>
                {widthIn.toFixed(2)} &times; {heightIn.toFixed(2)} in
              </span>
              {format === 'png' ? (
                <span>
                  {pxW} &times; {pxH} px @ {dpi} DPI
                </span>
              ) : format === 'pdf' ? (
                <span>
                  {Math.round(sizePreset.pdfWidthPt)} &times;{' '}
                  {Math.round(sizePreset.pdfWidthPt / Math.max(0.5, effectiveAspect))} pt (vector)
                </span>
              ) : (
                <span>{traces.filter((tr) => tr.config.visible).length} visible traces</span>
              )}
            </div>
          </div>
        </div>

        <div className={styles.modalFooter}>
          <button
            type="button"
            className={styles.toolBtn}
            onClick={handleCopyImage}
            disabled={busy}
          >
            {copiedPng ? <IconCheck size={13} /> : <IconCopy size={13} />}
            {copiedPng ? t('plotter.style.copied') : t('plotter.export.copyPng')}
          </button>
          <div className={styles.toolbarGroup}>
            <button type="button" className={styles.toolBtn} onClick={onClose}>
              {t('plotter.data.pasteCancel')}
            </button>
            <button
              type="button"
              data-testid="export-download-btn"
              className={`${styles.toolBtn} ${styles.toolBtnPrimary}`}
              onClick={handleDownload}
              disabled={busy}
            >
              <IconDownload size={13} />
              {busy ? t('plotter.export.working') : t('plotter.export.download')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
