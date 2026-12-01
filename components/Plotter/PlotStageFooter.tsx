import type React from 'react';
import {
  IconActivity as Activity,
  IconTrash as Trash2,
} from './PlotterIcons';
import ColorSwatchPicker from './ColorSwatchPicker';
import SiNumberInput from './SiNumberInput';
import { useI18n } from '../../lib/ui/i18n';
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
  const sampleA = resolveCursorSample(cursors.a, cursors.aTraceId, snapMode, activeTrace, traces);
  const sampleB = resolveCursorSample(cursors.b, cursors.bTraceId, snapMode, activeTrace, traces);
  const yA = sampleA.y;
  const yB = sampleB.y;
  const dy = yB - yA;
  const slope = Math.abs(dx) > 1e-18 && Number.isFinite(dy) ? dy / dx : Number.NaN;
  const unitA = sampleA.trace?.config.unit ?? activeTrace?.config.unit ?? '';
  const unitB = sampleB.trace?.config.unit ?? activeTrace?.config.unit ?? '';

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
          <div style={{ width: '112px' }}>
            <ColorSwatchPicker
              ariaLabel="Annotation color"
              value={selectedMarker ? selectedMarker.color : selectedAnnotation?.color ?? '#dc2626'}
              onChange={(hex) => {
                if (selectedMarker) {
                  onUpdateFigure({
                    markers: figure.markers.map((m) =>
                      m.id === selectedMarker.id ? { ...m, color: hex } : m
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
              {activeTrace
                ? `${activeTrace.config.label} · ${activeTrace.x.length.toLocaleString()} pts`
                : '—'}
            </span>
          )}
        </div>
        <div className={styles.readoutHint}>
          {hoveredTraceLabel
            ? `${hoveredTraceLabel} — click to select or drag to subplot`
            : hoverReadout
              ? `x = ${formatEng(hoverReadout.hx, xUnit)} · y = ${formatEng(hoverReadout.hy, activeTrace?.config.unit ?? '')}`
              : t('plotter.hint.mouse')}
        </div>
      </div>

      {/* Streamlined Bounds + One-Click Workflow Actions + FFT Hand-Off */}
      <div className={styles.limitsBar} data-testid="plotter-limits-bar">
        <div className={styles.toolbarGroup}>
          <span className={styles.fieldLabel}>{t('plotter.style.xMin')}</span>
          <SiNumberInput
            value={figure.homeXLim?.[0] ?? null}
            unit={xUnit}
            ariaLabel={t('plotter.style.xMin')}
            testId="quick-xmin"
            className={styles.limitInput}
            allowEmpty
            onCommit={(val) => applyHomeLim('x', 0, val)}
          />
          <span className={styles.fieldLabel}>{t('plotter.style.xMax')}</span>
          <SiNumberInput
            value={figure.homeXLim?.[1] ?? null}
            unit={xUnit}
            ariaLabel={t('plotter.style.xMax')}
            testId="quick-xmax"
            className={styles.limitInput}
            allowEmpty
            onCommit={(val) => applyHomeLim('x', 1, val)}
          />
          <span className={styles.fieldLabel} style={{ marginLeft: '0.15rem' }}>
            {t('plotter.style.yMin')}
          </span>
          <SiNumberInput
            value={figure.homeYLeftLim?.[0] ?? null}
            unit={activeTrace?.config.unit ?? ''}
            ariaLabel={t('plotter.style.yMin')}
            testId="quick-ymin"
            className={styles.limitInput}
            allowEmpty
            onCommit={(val) => applyHomeLim('y', 0, val)}
          />
          <span className={styles.fieldLabel}>{t('plotter.style.yMax')}</span>
          <SiNumberInput
            value={figure.homeYLeftLim?.[1] ?? null}
            unit={activeTrace?.config.unit ?? ''}
            ariaLabel={t('plotter.style.yMax')}
            testId="quick-ymax"
            className={styles.limitInput}
            allowEmpty
            onCommit={(val) => applyHomeLim('y', 1, val)}
          />
          {(figure.homeXLim || figure.homeYLeftLim || figure.xLim || figure.yLeftLim) && (
            <button
              type="button"
              data-testid="quick-clear-limits"
              className={styles.toolBtn}
              onClick={onClearHomeLimits}
            >
              {t('plotter.action.clearLimits')}
            </button>
          )}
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
