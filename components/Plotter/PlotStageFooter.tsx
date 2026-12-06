import type React from 'react';
import {
  IconActivity as Activity,
  IconTrash as Trash2,
} from './PlotterIcons';
import ColorSwatchPicker from './ColorSwatchPicker';
import SiNumberInput from './SiNumberInput';
import { useI18n } from '../../lib/ui/i18n';
import { hasSubplotYLimits } from '../../lib/plotter/history';
import {
  CursorSnapMode,
  CursorState,
  FigureConfig,
  PlotAnnotation,
  PlotMarker,
  ShadedSpanItem,
  formatEng,
} from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';
import { useEffect, useState } from 'react';
import type { PlotHostLink } from './usePlotHost';
import { traceCount, useHostMetas } from './useHostMetas';
import type { PageTrace } from '../../lib/plotter/traceResolve';

interface PlotStageFooterProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  activeTrace: PageTrace | null;
  figure: FigureConfig;
  cursors: CursorState;
  snapMode: CursorSnapMode;
  xUnit: string;
  selectedMarker: PlotMarker | null;
  selectedAnnotation: PlotAnnotation | null;
  selectedSpan: ShadedSpanItem | null;
  itemTextInputRef: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  hoveredTraceLabel: string | null;
  hoverReadout: { hx: number; hy: number } | null;
  fftStatus: string | null;
  onSelectTrace: (id: string) => void;
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
  onResetZoom: () => void;
  onClearHomeLimits: () => void;
  onClearSelection: () => void;
  onSendToFft: () => void;
}

export default function PlotStageFooter({
  plotHost,
  traces,
  activeTrace,
  figure,
  cursors,
  snapMode,
  xUnit,
  selectedMarker,
  selectedAnnotation,
  selectedSpan,
  itemTextInputRef,
  hoveredTraceLabel,
  hoverReadout,
  fftStatus,
  onSelectTrace,
  onUpdateFigure,
  onResetZoom,
  onClearHomeLimits,
  onClearSelection,
  onSendToFft,
}: PlotStageFooterProps) {
  const { t } = useI18n();

  const applyHomeLim = (axis: 'x' | 'y', idx: 0 | 1, val: number | null) => {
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

  const dx = cursors.b - cursors.a;
  const invDx = Math.abs(dx) > 1e-18 ? Math.abs(1 / dx) : Number.NaN;
  // The cursors' samples from the core's `cursors` query (P3c3a), asked when the cursors or the traces change.
  const metas = useHostMetas(plotHost);
  const [cursorAns, setCursorAns] = useState<{ a: { traceId: string | null; y: number }; b: { traceId: string | null; y: number } } | null>(null);
  const activeId = activeTrace?.config.id ?? null;
  useEffect(() => {
    if (!cursors.enabled) return;
    let live = true;
    const msg = { a: cursors.a, b: cursors.b, aTraceId: cursors.aTraceId ?? null, bTraceId: cursors.bTraceId ?? null, snapMode, activeTraceId: activeId, rows: false };
    void plotHost.cursorQuery.ask('footer', msg).then((r) => {
      if (live && r) setCursorAns({ a: r.a, b: r.b });
    });
    return () => {
      live = false;
    };
  }, [plotHost, cursors.enabled, cursors.a, cursors.b, cursors.aTraceId, cursors.bTraceId, snapMode, activeId, traces, metas]);
  const traceOf = (id: string | null | undefined) => (id ? (traces.find((tr) => tr.config.id === id) ?? null) : null);
  const sampleA = { trace: traceOf(cursorAns?.a.traceId), y: cursorAns?.a.y ?? Number.NaN };
  const sampleB = { trace: traceOf(cursorAns?.b.traceId), y: cursorAns?.b.y ?? Number.NaN };
  const yA = sampleA.y;
  const yB = sampleB.y;
  const dy = yB - yA;
  const slope = Math.abs(dx) > 1e-18 && Number.isFinite(dy) ? dy / dx : Number.NaN;
  const unitA = sampleA.trace?.config.unit ?? activeTrace?.config.unit ?? '';
  const unitB = sampleB.trace?.config.unit ?? activeTrace?.config.unit ?? '';

  return (
    <>
      {/* Inline Editor Bar for Selected Marker / Textbox / Arrow / Shaded Span */}
      {(selectedMarker || selectedAnnotation || selectedSpan) && (
        <div className={styles.annotBar} data-testid="plotter-inline-annot-bar">
          <span className={styles.cardTitle}>
            {selectedMarker
              ? `Marker ${selectedMarker.label || ''}`
              : selectedSpan
                ? t('plotter.props.spanShort')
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
              style={{ width: '200px' }}
              placeholder={
                selectedSpan?.followCursors
                  ? t('plotter.props.spanAutoLabel')
                  : t('plotter.annot.textPlaceholder')
              }
              value={
                selectedMarker
                  ? selectedMarker.label
                  : selectedSpan
                    ? selectedSpan.label
                    : selectedAnnotation?.text ?? ''
              }
              onChange={(e) => {
                if (selectedMarker) {
                  onUpdateFigure({
                    markers: figure.markers.map((m) =>
                      m.id === selectedMarker.id ? { ...m, label: e.target.value } : m
                    ),
                  });
                } else if (selectedSpan) {
                  onUpdateFigure({
                    spans: figure.spans.map((s) =>
                      s.id === selectedSpan.id ? { ...s, label: e.target.value } : s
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
          <div style={{ width: '112px' }}>
            <ColorSwatchPicker
              ariaLabel="Annotation color"
              value={
                selectedMarker
                  ? selectedMarker.color
                  : selectedSpan
                    ? selectedSpan.color.startsWith('#')
                      ? selectedSpan.color
                      : '#10b981'
                    : selectedAnnotation?.color ?? '#dc2626'
              }
              onChange={(hex) => {
                if (selectedMarker) {
                  onUpdateFigure({
                    markers: figure.markers.map((m) =>
                      m.id === selectedMarker.id ? { ...m, color: hex } : m
                    ),
                  });
                } else if (selectedSpan) {
                  onUpdateFigure({
                    spans: figure.spans.map((s) =>
                      s.id === selectedSpan.id ? { ...s, color: hex } : s
                    ),
                  });
                } else if (selectedAnnotation) {
                  onUpdateFigure({
                    annotations: figure.annotations.map((a) =>
                      a.id === selectedAnnotation.id ? { ...a, color: hex } : a
                    ),
                  });
                }
              }}
            />
          </div>
          {selectedMarker && (
            <>
              <label className={styles.checkLabel}>
                <input
                  type="checkbox"
                  data-testid="inline-marker-show-label"
                  checked={selectedMarker.showLabel !== false}
                  onChange={(e) =>
                    onUpdateFigure({
                      markers: figure.markers.map((m) =>
                        m.id === selectedMarker.id ? { ...m, showLabel: e.target.checked } : m
                      ),
                    })
                  }
                />
                {t('plotter.props.showTextbox')}
              </label>
              <span className={styles.runMeta}>
                ({formatEng(selectedMarker.x, xUnit)},{' '}
                {formatEng(selectedMarker.y, activeTrace?.config.unit ?? '')})
              </span>
            </>
          )}
          {selectedSpan && (
            <>
              {selectedSpan.orientation === 'v' && (
                <label className={styles.checkLabel}>
                  <input
                    type="checkbox"
                    data-testid="inline-span-follow-ab"
                    checked={Boolean(selectedSpan.followCursors)}
                    onChange={(e) => {
                      const lo = Math.min(cursors.a, cursors.b);
                      const hi = Math.max(cursors.a, cursors.b);
                      onUpdateFigure({
                        spans: figure.spans.map((s) =>
                          s.id === selectedSpan.id
                            ? e.target.checked
                              ? { ...s, followCursors: true }
                              : { ...s, followCursors: false, min: lo, max: hi }
                            : s
                        ),
                      });
                    }}
                  />
                  {t('plotter.props.followABShort')}
                </label>
              )}
              <span className={styles.runMeta}>
                {selectedSpan.followCursors
                  ? `A–B: ${formatEng(Math.min(cursors.a, cursors.b), xUnit)} → ${formatEng(Math.max(cursors.a, cursors.b), xUnit)}`
                  : `[${formatEng(selectedSpan.min, selectedSpan.orientation === 'v' ? xUnit : activeTrace?.config.unit ?? '')}, ${formatEng(selectedSpan.max, selectedSpan.orientation === 'v' ? xUnit : activeTrace?.config.unit ?? '')}]`}
              </span>
            </>
          )}
          <button
            type="button"
            data-testid="inline-annot-delete"
            className={`${styles.toolBtn} ${styles.toolBtnDanger}`}
            onClick={() => {
              if (selectedMarker) {
                onUpdateFigure({
                  markers: figure.markers.filter((m) => m.id !== selectedMarker.id),
                });
              } else if (selectedSpan) {
                onUpdateFigure({
                  spans: figure.spans.filter((s) => s.id !== selectedSpan.id),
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

      {/* Live Active-Trace & Cursor Readout Bar */}
      <div className={styles.readoutBar} data-testid="plotter-readout-bar">
        <div className={styles.readoutItems}>
          {traces.length > 0 && activeTrace && (
            <label className={styles.activeTraceBadge} title={t('plotter.readout.activeTraceTip')}>
              <span
                className={styles.traceSwatch}
                style={{ background: activeTrace.config.color }}
              />
              <span className={styles.activeTraceLabel}>{t('plotter.readout.activeTrace')}:</span>
              <select
                aria-label={t('plotter.scope.targetTrace')}
                data-testid="readout-active-trace"
                className={styles.activeTraceSelect}
                value={activeTrace.config.id}
                onChange={(e) => onSelectTrace(e.target.value)}
              >
                {traces.map((tr) => (
                  <option key={tr.config.id} value={tr.config.id}>
                    {tr.config.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {cursors.enabled ? (
            <>
              <span data-testid="readout-cursor-a">
                <span className={styles.cursorTagA}>A:</span> {formatEng(cursors.a, xUnit)}
                {Number.isFinite(yA) ? ` (${formatEng(yA, unitA)})` : ''}
                {snapMode === 'closest' && sampleA.trace ? ` [${sampleA.trace.config.label}]` : ''}
              </span>
              <span data-testid="readout-cursor-b">
                <span className={styles.cursorTagB}>B:</span> {formatEng(cursors.b, xUnit)}
                {Number.isFinite(yB) ? ` (${formatEng(yB, unitB)})` : ''}
                {snapMode === 'closest' && sampleB.trace ? ` [${sampleB.trace.config.label}]` : ''}
              </span>
              <span>
                <strong>&Delta;X:</strong> {formatEng(dx, xUnit)}
                {xUnit === 's' && Number.isFinite(invDx) ? ` (${formatEng(invDx, 'Hz')})` : ''}
              </span>
              {Number.isFinite(dy) && (
                <span>
                  <strong>&Delta;Y:</strong> {formatEng(dy, unitA)}
                </span>
              )}
              {Number.isFinite(slope) && (
                <span className={styles.readoutSlope}>
                  <strong>&Delta;Y/&Delta;X:</strong>{' '}
                  {formatEng(slope, unitA && xUnit ? `${unitA}/${xUnit}` : '')}
                </span>
              )}
            </>
          ) : (
            <span>
              {activeTrace ? `${(traceCount(metas, activeTrace) ?? 0).toLocaleString()} pts` : '—'}
            </span>
          )}
        </div>
        {/* The mouse hint itself is on the shell's status line (U1b); this line shows only a hover description. */}
        {(hoveredTraceLabel || hoverReadout) && (
          <div className={styles.readoutHint}>
            {hoveredTraceLabel
              ? `${hoveredTraceLabel} — click to select or drag to subplot`
              : `x = ${formatEng(hoverReadout!.hx, xUnit)} · y = ${formatEng(hoverReadout!.hy, activeTrace?.config.unit ?? '')}`}
          </div>
        )}
      </div>

      {/* Compact Single-Row Bounds Bar (2×2 max on narrow viewports) + Reset & FFT Actions */}
      <div className={studio.compactLimitsBar} data-testid="plotter-limits-bar">
        <div className={studio.compactBoundsGrid}>
          <label className={studio.compactBoundItem}>
            <span className={styles.fieldLabel}>{t('plotter.style.xMin')}</span>
            <SiNumberInput
              value={figure.homeXLim?.[0] ?? null}
              unit={xUnit}
              ariaLabel={t('plotter.style.xMin')}
              testId="quick-xmin"
              wrapClassName={studio.compactBoundWrap}
              className={styles.limitInput}
              allowEmpty
              onCommit={(val) => applyHomeLim('x', 0, val)}
            />
          </label>
          <label className={studio.compactBoundItem}>
            <span className={styles.fieldLabel}>{t('plotter.style.xMax')}</span>
            <SiNumberInput
              value={figure.homeXLim?.[1] ?? null}
              unit={xUnit}
              ariaLabel={t('plotter.style.xMax')}
              testId="quick-xmax"
              wrapClassName={studio.compactBoundWrap}
              className={styles.limitInput}
              allowEmpty
              onCommit={(val) => applyHomeLim('x', 1, val)}
            />
          </label>
          <label className={studio.compactBoundItem}>
            <span className={styles.fieldLabel}>{t('plotter.style.yMin')}</span>
            <SiNumberInput
              value={figure.homeYLeftLim?.[0] ?? null}
              unit={activeTrace?.config.unit ?? ''}
              ariaLabel={t('plotter.style.yMin')}
              testId="quick-ymin"
              wrapClassName={studio.compactBoundWrap}
              className={styles.limitInput}
              allowEmpty
              onCommit={(val) => applyHomeLim('y', 0, val)}
            />
          </label>
          <label className={studio.compactBoundItem}>
            <span className={styles.fieldLabel}>{t('plotter.style.yMax')}</span>
            <SiNumberInput
              value={figure.homeYLeftLim?.[1] ?? null}
              unit={activeTrace?.config.unit ?? ''}
              ariaLabel={t('plotter.style.yMax')}
              testId="quick-ymax"
              wrapClassName={studio.compactBoundWrap}
              className={styles.limitInput}
              allowEmpty
              onCommit={(val) => applyHomeLim('y', 1, val)}
            />
          </label>
        </div>

        <div className={studio.compactLimitActions}>
          {(figure.homeXLim ||
            figure.homeYLeftLim ||
            figure.xLim ||
            figure.yLeftLim ||
            figure.yRightLim ||
            hasSubplotYLimits(figure.subplotConfigs)) && (
            <button
              type="button"
              data-testid="quick-clear-limits"
              className={styles.toolBtn}
              onClick={onClearHomeLimits}
            >
              {t('plotter.action.clearLimits')}
            </button>
          )}
          <button
            type="button"
            data-testid="quick-reset-limits"
            className={styles.toolBtn}
            onClick={onResetZoom}
          >
            {t('plotter.action.resetZoom')}
          </button>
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
    </>
  );
}
