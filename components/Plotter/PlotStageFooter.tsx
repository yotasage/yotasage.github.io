import React, { useState } from 'react';
import {
  IconActivity as Activity,
  IconDownload as Download,
  IconTrash as Trash2,
} from './PlotterIcons';
import { useI18n } from '../../lib/ui/i18n';
import {
  exportMatplotlibZipBundle,
  exportPlotPdf,
  exportPlotPng,
  exportPlotSvg,
  exportPlotTikz,
  exportTracesDelimited,
  triggerDownload,
} from '../../lib/plotter/exporters';
import { resolveCursorSample } from '../../lib/plotter/interaction';
import {
  CursorSnapMode,
  CursorState,
  FigureConfig,
  PlotAnnotation,
  PlotMarker,
  ResolvedTrace,
  formatEng,
} from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';

interface PlotStageFooterProps {
  traces: ResolvedTrace[];
  activeTrace: ResolvedTrace | null;
  figure: FigureConfig;
  cursors: CursorState;
  snapMode: CursorSnapMode;
  xUnit: string;
  selectedMarker: PlotMarker | null;
  selectedAnnotation: PlotAnnotation | null;
  itemTextInputRef: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  hoveredTraceLabel: string | null;
  hoverReadout: { hx: number; hy: number } | null;
  fftStatus: string | null;
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
  onResetZoom: () => void;
  onClearHomeLimits: () => void;
  onClearSelection: () => void;
  onSendToFft: () => void;
}

export default function PlotStageFooter({
  traces,
  activeTrace,
  figure,
  cursors,
  snapMode,
  xUnit,
  selectedMarker,
  selectedAnnotation,
  itemTextInputRef,
  hoveredTraceLabel,
  hoverReadout,
  fftStatus,
  onUpdateFigure,
  onResetZoom,
  onClearHomeLimits,
  onClearSelection,
  onSendToFft,
}: PlotStageFooterProps) {
  const { t } = useI18n();
  const [transparentExport, setTransparentExport] = useState(false);
  const [limDraft, setLimDraft] = useState<{
    x0?: string;
    x1?: string;
    y0?: string;
    y1?: string;
  }>({});

  const parseOpt = (raw: string): number | null => {
    const s = raw.trim();
    if (!s) return null;
    const n = Number(s);
    if (Number.isFinite(n)) return n;
    const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*([fpnuµmkKMGT])$/.exec(s);
    if (!m) return null;
    const mults: Record<string, number> = {
      f: 1e-15,
      p: 1e-12,
      n: 1e-9,
      u: 1e-6,
      µ: 1e-6,
      m: 1e-3,
      k: 1e3,
      K: 1e3,
      M: 1e6,
      G: 1e9,
      T: 1e12,
    };
    const base = Number(m[1]);
    return Number.isFinite(base) && mults[m[2]] ? base * mults[m[2]] : null;
  };

  const applyHomeLim = (axis: 'x' | 'y', idx: 0 | 1, raw: string) => {
    const key = `${axis}${idx}` as 'x0' | 'x1' | 'y0' | 'y1';
    setLimDraft((prev) => ({ ...prev, [key]: raw }));
    const val = parseOpt(raw);
    const cur: [number | null, number | null] =
      axis === 'x'
        ? [figure.homeXLim?.[0] ?? null, figure.homeXLim?.[1] ?? null]
        : [figure.homeYLeftLim?.[0] ?? null, figure.homeYLeftLim?.[1] ?? null];
    cur[idx] = val;
    const empty = cur[0] == null && cur[1] == null;
    if (axis === 'x') {
      onUpdateFigure({ homeXLim: empty ? null : cur, xLim: null });
    } else {
      onUpdateFigure({ homeYLeftLim: empty ? null : cur, yLeftLim: null });
    }
  };

  const clearDraftKey = (key: 'x0' | 'x1' | 'y0' | 'y1') => {
    setLimDraft((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const dx = cursors.b - cursors.a;
  const invDx = Math.abs(dx) > 1e-18 ? Math.abs(1 / dx) : Number.NaN;
  const sampleA = resolveCursorSample(cursors.a, cursors.aTraceId, snapMode, activeTrace, traces);
  const sampleB = resolveCursorSample(cursors.b, cursors.bTraceId, snapMode, activeTrace, traces);
  const yA = sampleA.y;
  const yB = sampleB.y;
  const dy = yB - yA;
  const unitA = sampleA.trace?.config.unit ?? activeTrace?.config.unit ?? '';
  const unitB = sampleB.trace?.config.unit ?? activeTrace?.config.unit ?? '';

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
    triggerDownload(
      txt,
      sep === '\t' ? 'waveforms.tsv' : 'waveforms.csv',
      'text/plain;charset=utf-8'
    );
  };

  return (
    <>
      {/* Inline Editor Bar for Selected Marker / Textbox / Arrow */}
      {(selectedMarker || selectedAnnotation) && (
        <div className={styles.annotBar}>
          <span className={styles.cardTitle}>
            {selectedMarker
              ? `Marker ${selectedMarker.label || ''}`
              : selectedAnnotation?.kind === 'arrow'
                ? 'Arrow'
                : 'Textbox'}
          </span>
          {selectedAnnotation?.kind === 'textbox' ? (
            <textarea
              ref={itemTextInputRef as React.RefObject<HTMLTextAreaElement | null>}
              rows={2}
              aria-label="Annotation text"
              className={styles.textarea}
              style={{ width: '240px', minHeight: '32px' }}
              placeholder={t('plotter.annot.textPlaceholder')}
              value={selectedAnnotation.text}
              onChange={(e) =>
                onUpdateFigure({
                  annotations: figure.annotations.map((a) =>
                    a.id === selectedAnnotation.id ? { ...a, text: e.target.value } : a
                  ),
                })
              }
            />
          ) : (
            <input
              ref={itemTextInputRef as React.RefObject<HTMLInputElement | null>}
              type="text"
              aria-label="Annotation text"
              className={styles.input}
              style={{ width: '220px' }}
              placeholder={t('plotter.annot.textPlaceholder')}
              value={selectedMarker ? selectedMarker.label : selectedAnnotation?.text ?? ''}
              onChange={(e) => {
                if (selectedMarker) {
                  onUpdateFigure({
                    markers: figure.markers.map((m) =>
                      m.id === selectedMarker.id ? { ...m, label: e.target.value } : m
                    ),
                  });
                } else if (selectedAnnotation) {
                  onUpdateFigure({
                    annotations: figure.annotations.map((a) =>
                      a.id === selectedAnnotation.id ? { ...a, text: e.target.value } : a
                    ),
                  });
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
            />
          )}
          <input
            type="color"
            aria-label="Annotation color"
            className={styles.input}
            style={{ width: '38px', padding: '0.1rem' }}
            value={selectedMarker ? selectedMarker.color : selectedAnnotation?.color ?? '#dc2626'}
            onChange={(e) => {
              if (selectedMarker) {
                onUpdateFigure({
                  markers: figure.markers.map((m) =>
                    m.id === selectedMarker.id ? { ...m, color: e.target.value } : m
                  ),
                });
              } else if (selectedAnnotation) {
                onUpdateFigure({
                  annotations: figure.annotations.map((a) =>
                    a.id === selectedAnnotation.id ? { ...a, color: e.target.value } : a
                  ),
                });
              }
            }}
          />
          {selectedMarker && (
            <span className={styles.runMeta}>
              ({formatEng(selectedMarker.x, xUnit)},{' '}
              {formatEng(selectedMarker.y, activeTrace?.config.unit ?? '')})
            </span>
          )}
          <button
            type="button"
            className={`${styles.toolBtn} ${styles.toolBtnDanger}`}
            onClick={() => {
              if (selectedMarker) {
                onUpdateFigure({
                  markers: figure.markers.filter((m) => m.id !== selectedMarker.id),
                });
              } else if (selectedAnnotation) {
                onUpdateFigure({
                  annotations: figure.annotations.filter((a) => a.id !== selectedAnnotation.id),
                });
              }
              onClearSelection();
            }}
          >
            <Trash2 size={13} />
            {t('plotter.annot.delete')}
          </button>
        </div>
      )}

      {/* Live Cursor & Crosshair Readout Bar */}
      <div className={styles.readoutBar}>
        <div className={styles.readoutItems}>
          {cursors.enabled ? (
            <>
              <span>
                <span className={styles.cursorTagA}>A:</span> {formatEng(cursors.a, xUnit)}
                {Number.isFinite(yA) ? ` (${formatEng(yA, unitA)})` : ''}
                {snapMode === 'closest' && sampleA.trace ? ` [${sampleA.trace.config.label}]` : ''}
              </span>
              <span>
                <span className={styles.cursorTagB}>B:</span> {formatEng(cursors.b, xUnit)}
                {Number.isFinite(yB) ? ` (${formatEng(yB, unitB)})` : ''}
                {snapMode === 'closest' && sampleB.trace ? ` [${sampleB.trace.config.label}]` : ''}
              </span>
              <span>
                <strong>ΔX:</strong> {formatEng(dx, xUnit)}
                {xUnit === 's' && Number.isFinite(invDx) ? ` (${formatEng(invDx, 'Hz')})` : ''}
              </span>
              {Number.isFinite(dy) && (
                <span>
                  <strong>ΔY:</strong> {formatEng(dy, unitA)}
                </span>
              )}
            </>
          ) : (
            <span>
              {activeTrace
                ? `${activeTrace.config.label} · ${activeTrace.x.length.toLocaleString()} pts`
                : '—'}
            </span>
          )}
        </div>
        <div>
          {hoveredTraceLabel
            ? `${hoveredTraceLabel} — click to select or drag to subplot`
            : hoverReadout
              ? `x = ${formatEng(hoverReadout.hx, xUnit)} · y = ${formatEng(hoverReadout.hy, activeTrace?.config.unit ?? '')}`
              : t('plotter.hint.mouse')}
        </div>
      </div>

      {/* Quick Home Axis Bounds (xmin / xmax / ymin / ymax) + Reset */}
      <div className={styles.limitsBar} data-testid="plotter-limits-bar">
        <div className={styles.toolbarGroup}>
          <span className={styles.fieldLabel}>{t('plotter.style.xMin')}</span>
          <input
            type="text"
            inputMode="decimal"
            aria-label={t('plotter.style.xMin')}
            data-testid="quick-xmin"
            className={`${styles.input} ${styles.inputMono} ${styles.limitInput}`}
            placeholder="auto"
            value={limDraft.x0 ?? (figure.homeXLim?.[0] != null ? String(figure.homeXLim[0]) : '')}
            onChange={(e) => applyHomeLim('x', 0, e.target.value)}
            onBlur={() => clearDraftKey('x0')}
          />
          <span className={styles.fieldLabel}>{t('plotter.style.xMax')}</span>
          <input
            type="text"
            inputMode="decimal"
            aria-label={t('plotter.style.xMax')}
            data-testid="quick-xmax"
            className={`${styles.input} ${styles.inputMono} ${styles.limitInput}`}
            placeholder="auto"
            value={limDraft.x1 ?? (figure.homeXLim?.[1] != null ? String(figure.homeXLim[1]) : '')}
            onChange={(e) => applyHomeLim('x', 1, e.target.value)}
            onBlur={() => clearDraftKey('x1')}
          />
          <span className={styles.fieldLabel} style={{ marginLeft: '0.25rem' }}>
            {t('plotter.style.yMin')}
          </span>
          <input
            type="text"
            inputMode="decimal"
            aria-label={t('plotter.style.yMin')}
            data-testid="quick-ymin"
            className={`${styles.input} ${styles.inputMono} ${styles.limitInput}`}
            placeholder="auto"
            value={
              limDraft.y0 ?? (figure.homeYLeftLim?.[0] != null ? String(figure.homeYLeftLim[0]) : '')
            }
            onChange={(e) => applyHomeLim('y', 0, e.target.value)}
            onBlur={() => clearDraftKey('y0')}
          />
          <span className={styles.fieldLabel}>{t('plotter.style.yMax')}</span>
          <input
            type="text"
            inputMode="decimal"
            aria-label={t('plotter.style.yMax')}
            data-testid="quick-ymax"
            className={`${styles.input} ${styles.inputMono} ${styles.limitInput}`}
            placeholder="auto"
            value={
              limDraft.y1 ?? (figure.homeYLeftLim?.[1] != null ? String(figure.homeYLeftLim[1]) : '')
            }
            onChange={(e) => applyHomeLim('y', 1, e.target.value)}
            onBlur={() => clearDraftKey('y1')}
          />
        </div>
        <div className={styles.toolbarGroup}>
          <button
            type="button"
            data-testid="quick-reset-limits"
            className={styles.toolBtn}
            onClick={onResetZoom}
          >
            {t('plotter.action.resetZoom')}
          </button>
          {(figure.homeXLim || figure.homeYLeftLim || figure.xLim || figure.yLeftLim) && (
            <button
              type="button"
              data-testid="quick-clear-limits"
              className={styles.toolBtn}
              onClick={() => {
                setLimDraft({});
                onClearHomeLimits();
              }}
            >
              {t('plotter.action.clearLimits')}
            </button>
          )}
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
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              fontSize: '0.73rem',
              color: 'var(--ds-ink-2)',
            }}
          >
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
    </>
  );
}
