/**
 * O2c: the plot in Eye mode (mounted by the stage only then; loaded on first use, lazy.tsx). It sets the eye's unit
 * interval from the trace's measured period when the eye opens or its trace changes and the visitor has not set one
 * (`eyeAutoUi`, lib/plotter/eyeUi.ts), as part of the edit that opened the eye (no undo entry of its own: `amend`);
 * while the period is measured, a busy note at the top of the plot says so ("Measuring the period of C3…", its share
 * done and the time left). Along the bottom of the plot, where the measurement chips are in the time modes: the UI
 * chip (its value and where it came from; a click opens the dock's eye settings) and, when the UI does not match the
 * signal's period, the note with "Use measured period".
 */
import { useEffect } from 'react';
import { eyeAutoUi, eyeWithMeasured } from '../../lib/plotter/eyeUi';
import type { HistoryLabel } from '../../lib/plotter/history';
import { editLabel } from '../../lib/plotter/session';
import { formatEng, type FigureConfig } from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { useI18n } from '../../lib/ui/i18n';
import studio from '../../styles/PlotterStudio.module.css';
import styles from '../../styles/Plotter.module.css';
import css from '../../styles/PlotterEye.module.css';
import JobBusy from './JobBusy';
import type { ChipBox } from './MeasureChips';
import { useEyeUi } from './useEyeUi';
import type { PlotHostLink } from './usePlotHost';
import '../../lib/ui/i18nRegister/plotterEye';

export interface EyeUiStageProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  figure: FigureConfig;
  xUnit: string;
  box: ChipBox | null;
  onAmendFigure: (patch: Partial<FigureConfig>) => void;
  onUpdateFigure: (patch: Partial<FigureConfig>, label?: HistoryLabel) => void;
  /** Opens the dock's Measurements tab at the eye's UI settings (`data-meas="eyeUi"`). */
  onOpen: (meas: string) => void;
}

export default function EyeUiStage({ plotHost, traces, figure, xUnit, box, onAmendFigure, onUpdateFigure, onOpen }: EyeUiStageProps) {
  const { t } = useI18n();
  const { trace, edges, progress, busy, st } = useEyeUi(plotHost, traces, figure);
  const eye = figure.eye;
  const traceId = trace?.config.id ?? null;

  useEffect(() => {
    const next = eyeAutoUi(eye, edges, traceId);
    if (next) onAmendFigure({ eye: next });
  }, [eye, edges, traceId, onAmendFigure]);

  if (!trace) return null;
  const name = trace.config.label;
  const measuring = busy;
  const mismatch = !busy && st.fit !== null && !st.fit.matches;
  const period = st.period !== null ? formatEng(st.period, xUnit) : '—';
  const from = eye.uiFrom === 'visitor' ? t('plotter.eye.fromVisitor') : eye.uiFrom === 'half' ? t('plotter.eye.fromHalf', { trace: name }) : eye.uiFrom === 'period' ? t('plotter.eye.fromPeriod', { trace: name }) : t('plotter.eye.fromNone');
  const half = eye.uiFrom === 'half';
  return (
    <>
      {measuring && (
        <div className={css.stageBusy} data-testid="plotter-eye-stage-busy-wrap">
          <JobBusy what={t('plotter.eye.measuring', { trace: name })} progress={progress} testId="plotter-eye-stage-busy" />
        </div>
      )}
      {box && (
        <div
          className={css.stageChips}
          style={{ left: box.left + 6, top: box.bottom - 6, maxWidth: Math.max(0, box.width - 12) }}
          role="group"
          aria-label={t('plotter.eye.uiTitle')}
          data-testid="plotter-eye-chips"
          data-trace={trace.config.id}
        >
          <button type="button" className={studio.measChip} data-testid="plotter-eye-chip-ui" data-meas="eyeUi" data-from={eye.uiFrom ?? ''} data-ui={eye.uiPeriod} title={`${from}. ${t('plotter.eye.chipTip')}`} onClick={() => onOpen('eyeUi')}>
            <span className={studio.measChipLabel}>{t('plotter.eye.chipUi')}</span>
            <span className={studio.measChipValue}>{formatEng(eye.uiPeriod, xUnit)}</span>
          </button>
          {mismatch && (
            <span className={css.stageWarn} role="note" data-testid="plotter-eye-stage-mismatch">
              <span>{t('plotter.eye.mismatch', { period })}</span>
              <button
                type="button"
                className={styles.toolBtn}
                data-testid="plotter-eye-stage-fix"
                disabled={!st.full}
                onClick={() => {
                  const next = eyeWithMeasured(eye, st, half && st.halfFits, trace.config.id);
                  if (next) onUpdateFigure({ eye: next }, editLabel('plotter.eye.edit.measured'));
                }}
              >
                {t('plotter.eye.useMeasured')}
              </button>
            </span>
          )}
        </div>
      )}
    </>
  );
}
