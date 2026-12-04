import { useEffect, useMemo, useRef, useState } from 'react';
import { renderPlotCanvas } from '../../lib/plotter/engine';
import {
  PHYSICAL_SIZE_PRESETS,
  PhysicalSizePresetId,
  copyPlotPngToClipboard,
  exportMatplotlibZipBundleAsync,
  exportPlotPdf,
  exportPlotPng,
  exportPlotSvg,
  exportPlotTikz,
  exportTracesDelimited,
  generateMatplotlibCode,
  triggerDownload,
} from '../../lib/plotter/exporters';
import { CursorState, FigureConfig, ResolvedTrace } from '../../lib/plotter/types';
import type { WaveformDataset } from '../../lib/waveforms/types';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';
import { IconCheck, IconCopy, IconDownload, IconX } from './PlotterIcons';

export type ExportFormatId = 'png' | 'svg' | 'pdf' | 'tikz' | 'python' | 'zip' | 'csv' | 'tsv' | 'workspace';

interface ExportModalProps {
  open: boolean;
  traces: ResolvedTrace[];
  figure: FigureConfig;
  cursors: CursorState;
  isSiteDark: boolean;
  /** The datasets and the workspace as `ysplot-v2` text (usePlotterSession.ts). */
  workspace: { datasets: WaveformDataset[]; json: () => string };
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
  onClose: () => void;
}

export default function ExportModal({
  open,
  traces,
  figure,
  cursors,
  isSiteDark,
  workspace,
  onUpdateFigure,
  onClose,
}: ExportModalProps) {
  const { t } = useI18n();
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [format, setFormat] = useState<ExportFormatId>('png');
  const [dpi, setDpi] = useState<150 | 300 | 600>(300);
  const [sizePresetId, setSizePresetId] = useState<PhysicalSizePresetId>('auto');
  const [transparentBg, setTransparentBg] = useState(false);
  const [baseFilename, setBaseFilename] = useState('waveform_figure');
  const [busy, setBusy] = useState(false);
  const [copiedAction, setCopiedAction] = useState<'png' | 'svg' | 'code' | null>(null);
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
  const safeName = baseFilename.trim().replace(/[^a-zA-Z0-9_-]+/g, '_') || 'waveform_figure';

  const isCodeFormat =
    format === 'python' || format === 'tikz' || format === 'csv' || format === 'tsv' || format === 'workspace';

  const codePreview = useMemo(() => {
    if (!open || !isCodeFormat) return '';
    try {
      let full = '';
      if (format === 'python') full = generateMatplotlibCode(traces, exportFigure, cursors);
      else if (format === 'tikz') full = exportPlotTikz(traces, exportFigure, cursors);
      else if (format === 'csv') full = exportTracesDelimited(traces, ',', false);
      else if (format === 'tsv') full = exportTracesDelimited(traces, '\t', false);
      else if (format === 'workspace') full = workspace.json();
      return full.length > 6000 ? `${full.slice(0, 6000)}\n… (${full.length.toLocaleString()} chars total)` : full;
    } catch {
      return '';
    }
  }, [open, isCodeFormat, format, traces, exportFigure, cursors, workspace]);

  // Render crisp live preview thumbnail inside modal
  useEffect(() => {
    if (!open) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const prevW = 540;
    const prevH = Math.max(190, Math.min(340, Math.round(prevW / Math.max(0.7, effectiveAspect))));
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
      xUnit: workspace.datasets[0]?.xUnit ?? '',
    });
  }, [open, traces, exportFigure, cursors, effectiveAspect, transparentBg, isSiteDark, workspace.datasets]);

  if (!open) return null;

  const flashCopied = (kind: 'png' | 'svg' | 'code') => {
    setCopiedAction(kind);
    setTimeout(() => setCopiedAction(null), 1800);
  };

  const handleDownload = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      if (format === 'png') {
        const blob = await exportPlotPng(traces, exportFigure, cursors, dpi, transparentBg, {
          baseWidth: sizePreset.svgWidthPx,
          isSiteDark,
        });
        triggerDownload(blob, `${safeName}_${dpi}dpi.png`, 'image/png');
      } else if (format === 'svg') {
        const svg = exportPlotSvg(traces, exportFigure, cursors, sizePreset.svgWidthPx, transparentBg, isSiteDark);
        triggerDownload(svg, `${safeName}.svg`, 'image/svg+xml;charset=utf-8');
      } else if (format === 'pdf') {
        const bytes = await exportPlotPdf(traces, exportFigure, cursors, {
          widthPt: sizePreset.pdfWidthPt,
          isSiteDark,
        });
        triggerDownload(bytes, `${safeName}.pdf`, 'application/pdf');
      } else if (format === 'tikz') {
        const tex = exportPlotTikz(traces, exportFigure, cursors);
        triggerDownload(tex, `${safeName}.tex`, 'text/plain;charset=utf-8');
      } else if (format === 'python') {
        const py = generateMatplotlibCode(traces, exportFigure, cursors);
        triggerDownload(py, `${safeName}.py`, 'text/x-python;charset=utf-8');
      } else if (format === 'zip') {
        const bytes = await exportMatplotlibZipBundleAsync(traces, exportFigure, cursors, safeName);
        triggerDownload(bytes, `${safeName}_bundle.zip`, 'application/zip');
      } else if (format === 'csv') {
        const txt = exportTracesDelimited(traces, ',', false);
        triggerDownload(txt, `${safeName}.csv`, 'text/csv;charset=utf-8');
      } else if (format === 'tsv') {
        const txt = exportTracesDelimited(traces, '\t', false);
        triggerDownload(txt, `${safeName}.tsv`, 'text/tab-separated-values;charset=utf-8');
      } else if (format === 'workspace') {
        const json = workspace.json();
        triggerDownload(json, `${safeName}.ysplot.json`, 'application/json;charset=utf-8');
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
      if (ok) flashCopied('png');
      else setStatusMsg(t('plotter.export.clipboardUnavailable'));
    } catch {
      setStatusMsg(t('plotter.export.clipboardUnavailable'));
    } finally {
      setBusy(false);
    }
  };

  const handleCopySvgOrCode = async () => {
    try {
      if (format === 'svg') {
        const svg = exportPlotSvg(traces, exportFigure, cursors, sizePreset.svgWidthPx, transparentBg, isSiteDark);
        await navigator.clipboard.writeText(svg);
        flashCopied('svg');
      } else if (isCodeFormat) {
        let full = '';
        if (format === 'python') full = generateMatplotlibCode(traces, exportFigure, cursors);
        else if (format === 'tikz') full = exportPlotTikz(traces, exportFigure, cursors);
        else if (format === 'csv') full = exportTracesDelimited(traces, ',', false);
        else if (format === 'tsv') full = exportTracesDelimited(traces, '\t', false);
        else full = workspace.json();
        await navigator.clipboard.writeText(full);
        flashCopied('code');
      }
    } catch {
      setStatusMsg(t('plotter.export.clipboardUnavailable'));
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
          <div className={styles.exportControls}>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="export-base-filename">
                {t('plotter.studio.exportFilename')}
              </label>
              <input
                id="export-base-filename"
                type="text"
                className={styles.input}
                value={baseFilename}
                onChange={(e) => setBaseFilename(e.target.value)}
              />
            </div>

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

            {(format === 'csv' || format === 'tsv') && (
              <p className={styles.infoNote} data-testid="export-csv-note">
                {t('plotter.export.csvFormulaNote')}
              </p>
            )}
            {statusMsg && <div className={styles.runMeta}>{statusMsg}</div>}
          </div>

          <div className={styles.exportPreviewCol}>
            <div className={`${styles.exportPreviewFrame} ${transparentBg ? styles.checkerBg : ''}`}>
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

            {isCodeFormat && codePreview && (
              <pre className={studio.codePreviewBox} data-testid="export-code-preview">
                {codePreview}
              </pre>
            )}
          </div>
        </div>

        <div className={styles.modalFooter}>
          <div className={styles.toolbarGroup}>
            <button type="button" className={styles.toolBtn} onClick={handleCopyImage} disabled={busy}>
              {copiedAction === 'png' ? <IconCheck size={13} /> : <IconCopy size={13} />}
              {copiedAction === 'png' ? t('plotter.style.copied') : t('plotter.export.copyPng')}
            </button>
            {(format === 'svg' || isCodeFormat) && (
              <button type="button" className={styles.toolBtn} onClick={handleCopySvgOrCode} disabled={busy}>
                {copiedAction === 'svg' || copiedAction === 'code' ? <IconCheck size={13} /> : <IconCopy size={13} />}
                {format === 'svg' ? t('plotter.studio.copySvg') : t('plotter.studio.copyCode')}
              </button>
            )}
          </div>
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
