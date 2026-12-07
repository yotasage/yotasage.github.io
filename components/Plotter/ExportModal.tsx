import { useEffect, useMemo, useRef, useState } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { triggerDownload } from '../../lib/plotter/exportBasics';
import type { ExportOpts } from '../../lib/plotter/worker/protocol';
import { type ExportSetup, formatSize, loadSetup, saveSetup, setupLayout } from '../../lib/plotter/exportPresets';
import ExportSetupFields from './ExportSetupFields';
import { copyPngFromCore, exportText, useLatest } from './useHostExport';
import { WaitBusy } from './JobBusy';
import type { PlotHostLink } from './usePlotHost';
import { CursorState, FigureConfig } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';
import { IconCheck, IconCopy, IconDownload, IconX } from './PlotterIcons';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { DatasetShell } from '../../lib/plotter/data/shell';
import { type ParityFormat, featureKey, figureFeatures, parityNotes, reasonKey } from '../../lib/plotter/scene/parity';
import '../../lib/ui/i18nRegister/plotterExport';

/** Characters of a code format the preview shows. */
const PREVIEW_CHARS = 6000;

export type ExportFormatId = 'png' | 'svg' | 'pdf' | 'bundle' | 'tikz' | 'python' | 'zip' | 'csv' | 'tsv' | 'workspace';

/** The preview's longest side in device pixels (a large custom size is previewed at a lower scale). */
const PREVIEW_MAX_SIDE = 2400;

interface ExportModalProps {
  open: boolean;
  traces: PageTrace[];
  figure: FigureConfig;
  cursors: CursorState;
  isSiteDark: boolean;
  /** The datasets and the workspace as `ysplot-v2` text (usePlotterSession.ts). */
  workspace: { datasets: DatasetShell[]; json: () => Promise<string> };
  plotHost: PlotHostLink;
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
  plotHost,
  onUpdateFigure,
  onClose,
}: ExportModalProps) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus(open, dialogRef);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [format, setFormat] = useState<ExportFormatId>('png');
  // E3b: the publication setup (preset, size, text, lines, font, DPI), remembered in localStorage (exportPresets.ts).
  const [setup, setSetup] = useState<ExportSetup>(loadSetup);
  useEffect(() => saveSetup(setup), [setup]);
  const [transparentBg, setTransparentBg] = useState(false);
  const [baseFilename, setBaseFilename] = useState('waveform_figure');
  const [busy, setBusy] = useState(false);
  const runningRef = useRef(false);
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

  const layout = useMemo(() => setupLayout(setup, figure.aspectRatio), [setup, figure.aspectRatio]);
  const exportFigure = useMemo<FigureConfig>(
    () => ({ ...figure, aspectRatio: layout.widthU / layout.heightU }),
    [figure, layout.widthU, layout.heightU]
  );
  const pubFont = setup.pubFont;
  const dpi = layout.dpi;
  const xUnit = workspace.datasets[0]?.xUnit ?? '';
  const safeName = baseFilename.trim().replace(/[^a-zA-Z0-9_-]+/g, '_') || 'waveform_figure';

  const isCodeFormat =
    format === 'python' || format === 'tikz' || format === 'csv' || format === 'tsv' || format === 'workspace';

  // Everything below is made by the data core over its own traces (P3c3b): the page holds no samples.
  // E3b: PNG, SVG, PDF, the bundle and the preview are drawn with the same layout (exportPresets.ts `setupLayout`).
  const opts = (extra: Partial<ExportOpts> = {}): ExportOpts => ({
    isSiteDark,
    transparentBg,
    ...(pubFont ? { pubFont } : {}),
    widthPx: layout.widthU,
    heightPx: layout.heightU,
    ptPerUnit: layout.ptPerUnit,
    ...(layout.textSize !== undefined ? { textSize: layout.textSize } : {}),
    ...(layout.lineWidth !== undefined ? { lineWidth: layout.lineWidth } : {}),
    xUnit,
    ...extra,
  });
  const textOf = async (fmt: 'tikz' | 'python' | 'csv' | 'tsv' | 'svg', limit?: number) => exportText(plotHost, fmt, exportFigure, cursors, opts({ limit }));

  const codePreview = useLatest<string>(
    open && isCodeFormat
      ? async () => {
          const r = format === 'workspace' ? await workspace.json().then((text) => ({ text, length: text.length })) : await textOf(format as 'tikz', PREVIEW_CHARS);
          return r.length > PREVIEW_CHARS ? `${r.text.slice(0, PREVIEW_CHARS)}\n… (${r.length.toLocaleString()} chars total)` : r.text;
        }
      : null,
    // O3b: the workspace's writer only for its own preview (the page hands a new `workspace` object on each render).
    [open, isCodeFormat, format, traces, exportFigure, cursors, format === 'workspace' ? workspace.json : null, plotHost]
  );

  // E3b: the live preview is the PNG's own drawing (exporters.ts `plotCanvasSteps`) at 96 DPI per device pixel ratio:
  // shown at its printed size (96 CSS px per inch, narrower where the dialog is), and at a ratio of 1 its pixels are
  // the PNG's at 96 DPI.
  const previewCssW = (layout.widthPt * 96) / 72;
  const preview = useLatest(
    open
      ? async () => {
          const dpr = Math.min(window.devicePixelRatio || 1, 3);
          const scale = Math.min((96 * dpr * layout.ptPerUnit) / 72, PREVIEW_MAX_SIDE / Math.max(layout.widthU, layout.heightU));
          const r = await plotHost.exportRun('preview', exportFigure, cursors, opts({ dpr: scale }));
          return r.image ? { image: r.image as CanvasImageSource & { width: number; height: number } } : null;
        }
      : null,
    [open, traces, exportFigure, cursors, transparentBg, isSiteDark, xUnit, plotHost, pubFont, layout]
  );
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!open || !canvas || !preview) return;
    canvas.width = preview.image.width;
    canvas.height = preview.image.height;
    canvas.style.width = `${previewCssW}px`;
    canvas.style.height = 'auto';
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(preview.image, 0, 0);
  }, [open, preview, previewCssW]);

  // E2d: what the chosen format draws approximately or leaves out, for the features this figure uses (parity.ts).
  // Before the early return below, so the hooks are the same with the dialog closed (P5c: closing it threw React #300).
  const parityFormat: ParityFormat | null = format === 'zip' ? 'python' : format === 'bundle' ? 'pdf' : format === 'png' || format === 'svg' || format === 'pdf' || format === 'tikz' || format === 'python' ? format : null;
  const parity = useMemo(() => {
    if (!open || !parityFormat) return [];
    const features = figureFeatures(exportFigure, traces, cursors, transparentBg);
    // E3b: a publication font is embedded in SVG and PDF and sets their text by its own widths: not approximate.
    if (pubFont && (parityFormat === 'svg' || parityFormat === 'pdf')) features.delete('fonts');
    return parityNotes(parityFormat, features);
  }, [open, parityFormat, exportFigure, traces, cursors, transparentBg, pubFont]);

  if (!open) return null;

  const flashCopied = (kind: 'png' | 'svg' | 'code') => {
    setCopiedAction(kind);
    setTimeout(() => setCopiedAction(null), 1800);
  };

  const handleDownload = async () => {
    // O3b: one export at a time (a second click before the button is disabled does nothing).
    if (runningRef.current) return;
    runningRef.current = true;
    setBusy(true);
    setStatusMsg(null);
    try {
      if (format === 'png') {
        const r = await plotHost.exportRun('png', exportFigure, cursors, opts({ dpi }));
        if (!r.blob) throw new Error('Failed to encode PNG image.');
        triggerDownload(r.blob, `${safeName}_${dpi}dpi.png`, 'image/png');
      } else if (format === 'svg') {
        triggerDownload((await textOf('svg')).text, `${safeName}.svg`, 'image/svg+xml;charset=utf-8');
      } else if (format === 'pdf') {
        const r = await plotHost.exportRun('pdf', exportFigure, cursors, opts());
        triggerDownload(r.bytes ?? new Uint8Array(0), `${safeName}.pdf`, 'application/pdf');
      } else if (format === 'bundle') {
        const r = await plotHost.exportRun('bundle', exportFigure, cursors, opts({ dpi, name: safeName }));
        triggerDownload(r.bytes ?? new Uint8Array(0), `${safeName}_publication.zip`, 'application/zip');
      } else if (format === 'tikz') {
        triggerDownload((await textOf('tikz')).text, `${safeName}.tex`, 'text/plain;charset=utf-8');
      } else if (format === 'python') {
        triggerDownload((await textOf('python')).text, `${safeName}.py`, 'text/x-python;charset=utf-8');
      } else if (format === 'zip') {
        const r = await plotHost.exportRun('zip', exportFigure, cursors, opts({ name: safeName }));
        triggerDownload(r.bytes ?? new Uint8Array(0), `${safeName}_bundle.zip`, 'application/zip');
      } else if (format === 'csv') {
        triggerDownload((await textOf('csv')).text, `${safeName}.csv`, 'text/csv;charset=utf-8');
      } else if (format === 'tsv') {
        triggerDownload((await textOf('tsv')).text, `${safeName}.tsv`, 'text/tab-separated-values;charset=utf-8');
      } else if (format === 'workspace') {
        const json = await workspace.json();
        triggerDownload(json, `${safeName}.ysplot.json`, 'application/json;charset=utf-8');
      }
      setStatusMsg(t('plotter.export.downloaded'));
    } catch (err) {
      setStatusMsg((err as { code?: string }).code === 'cancelled' ? t('plotter.wait.exportCancelled') : err instanceof Error ? err.message : 'Export failed.');
    } finally {
      runningRef.current = false;
      setBusy(false);
    }
  };

  const handleCopyImage = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const ok = await copyPngFromCore(plotHost, exportFigure, cursors, opts({ dpi }));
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
        // The text is asked for inside the ClipboardItem-free path: writeText after the await, as before.
        await navigator.clipboard.writeText((await textOf('svg')).text);
        flashCopied('svg');
      } else if (isCodeFormat) {
        const full = format === 'workspace' ? await workspace.json() : (await textOf(format as 'tikz')).text;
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
    { id: 'bundle', label: t('plotter.export.fmtBundle'), group: t('plotter.export.fmtBundleMeta') },
    { id: 'tikz', label: 'LaTeX TikZ (.tex)', group: 'Code' },
    { id: 'python', label: 'Matplotlib (.py)', group: 'Code' },
    { id: 'zip', label: 'Reproducible ZIP', group: 'Bundle' },
    { id: 'csv', label: 'Aligned CSV', group: 'Data' },
    { id: 'tsv', label: 'Aligned TSV', group: 'Data' },
    { id: 'workspace', label: 'Session (.ysplot.json)', group: 'Session' },
  ];

  const isVisualFormat = format === 'png' || format === 'svg' || format === 'pdf' || format === 'bundle';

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
        ref={dialogRef}
        tabIndex={-1}
        className={`${styles.modalDialog} ${styles.modalDialogWide}`}
      >
        <div className={styles.modalHeader}>
          <div>
            <h2 className={styles.modalTitle}>{t('plotter.export.modalTitle')}</h2>
            <p className={styles.modalSubtitle}>{t('plotter.export.modalDesc')}</p>
          </div>
          <button type="button" className={styles.iconBtn} aria-label={t('plotter.sheet.close')} onClick={onClose}>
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
                <ExportSetupFields setup={setup} layout={layout} showDpi={format === 'png' || format === 'bundle'} onChange={setSetup} />

                <div className={styles.checkColumn}>
                  {(format === 'png' || format === 'svg' || format === 'bundle') && (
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
            {parity.length > 0 && (
              <div className={styles.infoNote} data-testid="export-parity-note">
                {t('plotter.export.parity', { format: formats.find((f) => f.id === format)?.label ?? format })}
                <ul className={styles.parityList}>
                  {parity.map((n) => (
                    <li key={n.feature} data-parity={`${n.feature}:${n.level}`}>
                      {t(featureKey(n.feature))} ({t(n.level === 'none' ? 'plotter.export.parityNone' : 'plotter.export.parityApprox')}): {t(reasonKey(parityFormat as ParityFormat, n.feature))}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {/* O3b: the running export with its share, time left and Cancel; the preview's drawing over the preview. */}
            <WaitBusy kind="export workspaceSave" testId="plotter-export-busy" cancel />
            {statusMsg && <div className={styles.runMeta} data-testid="plotter-export-status">{statusMsg}</div>}
          </div>

          <div className={styles.exportPreviewCol}>
            <div className={`${styles.exportPreviewFrame} ${transparentBg ? styles.checkerBg : ''}`}>
              <canvas ref={previewCanvasRef} className={styles.exportPreviewCanvas} />
            </div>
            <WaitBusy kind="preview" testId="plotter-export-preview-busy" />
            <div className={styles.exportDimRow} data-testid="export-dims">
              <span>
                {formatSize(layout.widthPt, setup.unit)} &times; {formatSize(layout.heightPt, setup.unit)} {setup.unit}
                {setup.unit !== 'pt' && ` (${formatSize(layout.widthPt, 'pt')} \u00d7 ${formatSize(layout.heightPt, 'pt')} pt)`}
              </span>
              {setup.textPt !== null && <span>{t('plotter.export.textAt', { pt: setup.textPt })}</span>}
              {(format === 'png' || format === 'bundle') && (
                <span>
                  {layout.pngW} &times; {layout.pngH} px @ {dpi} DPI
                </span>
              )}
              {!isVisualFormat && <span>{traces.filter((tr) => tr.config.visible).length} visible traces</span>}
            </div>
            {layout.dpi < setup.dpi && (format === 'png' || format === 'bundle') && (
              <p className={styles.infoNote} data-testid="export-dpi-capped">
                {t('plotter.export.dpiCapped', { dpi: layout.dpi })}
              </p>
            )}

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
