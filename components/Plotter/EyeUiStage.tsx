/**
 * O2c: the plot in Eye mode (mounted by the stage only then; loaded on first use, lazy.tsx). It sets the eye's unit
 * interval from the trace's measured period when the eye opens, its trace changes or another run of a family is measured (BL769) and the visitor has not set one
 * (`eyeAutoUi`, lib/plotter/eyeUi.ts), as part of the edit that opened the eye (no undo entry of its own: `amend`);
 * while the UI is measured, a busy note at the top of the plot says so ("Measuring the unit interval of C3…", O2e;
 * its share done and the time left). Along the bottom of the plot, where the measurement chips are in the time modes: the UI
 * chip (its value and where it came from; a click opens the dock's eye settings) and, when the UI does not match the
 * signal's period, the note with "Use measured period". O2d: for data the bit time ("Measured: the bit time of …");
 * while the UI is measured the page holds the eye's fold (eyeHold.ts), and a measurement that finds no UI marks the
 * trace measured, which ends the hold (`eyeAutoUi`); then, until the core's frame with the folded eye is shown (about
 * 1 s on 10 M samples), a note says the trace is being folded ("Folding C3 into the eye…", after 150 ms only). O2e:
 * the core folds in steps (eyeFold.ts, its `eyePrep` job), so the note shows its share done and the time left
 * (`plotHost.eyePrep`, hostEyePrep.ts) and stays until a frame with the whole eye is shown (`eyeShownComplete`).
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { eyeFoldHeld, eyeRunOf } from '../../lib/plotter/eyeHold';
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

/** The folding note waits this long (a quick fold shows nothing; owner, O3: no note for waits under about 150 ms). */
const FOLD_NOTE_AFTER_MS = 150;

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
  const run = eyeRunOf(trace);

  useEffect(() => {
    const next = eyeAutoUi(eye, edges, traceId, run);
    if (next) onAmendFigure({ eye: next });
  }, [eye, edges, traceId, run, onAmendFigure]);

  // O2d: the fold changed (trace, UI, offset, span): note the document revision that carries it (posted in a
  // microtask after the render, so read in one queued after it) and say "Folding…" until a frame of it is shown.
  const held = eyeFoldHeld(figure, traceId, run);
  const foldKey = traceId && !held ? `${traceId}|${run ?? ''}|${eye.uiPeriod}|${eye.triggerOffset}|${eye.uiSpan}|${eye.threshold}` : '';
  const [foldAfter, setFoldAfter] = useState(0);
  useEffect(() => {
    if (!foldKey) return;
    let live = true;
    queueMicrotask(() => {
      if (live) setFoldAfter(plotHost.docRevPosted);
    });
    return () => {
      live = false;
    };
  }, [foldKey, plotHost]);
  const shown = useSyncExternalStore(plotHost.onPresent, () => plotHost.docRevShown, () => 0);
  const complete = useSyncExternalStore(plotHost.onPresent, () => plotHost.eyeShownComplete, () => true);
  const prep = useSyncExternalStore(plotHost.eyePrep.onChange, () => plotHost.eyePrep.progress, () => null);
  const folding = foldKey !== '' && (foldAfter > shown || !complete);
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!folding) return setLate(false);
    const id = setTimeout(() => setLate(true), FOLD_NOTE_AFTER_MS);
    return () => clearTimeout(id);
  }, [folding]);

  if (!trace) return null;
  const name = trace.config.label;
  const measuring = busy;
  const mismatch = !busy && st.fit !== null && !st.fit.matches;
  const data = st.kind === 'data';
  const period = st.measured !== null ? formatEng(st.measured, xUnit) : '—';
  const from =
    eye.uiFrom === 'visitor'
      ? t('plotter.eye.fromVisitor')
      : eye.uiFrom === 'half'
        ? t('plotter.eye.fromHalf', { trace: name })
        : eye.uiFrom === 'bit'
          ? t('plotter.eye.fromBit', { trace: name })
          : eye.uiFrom === 'period'
            ? t('plotter.eye.fromPeriod', { trace: name })
            : t('plotter.eye.fromNone');
  const half = eye.uiFrom === 'half';
  return (
    <>
      {(measuring || (folding && late)) && (
        <div className={css.stageBusy} data-testid="plotter-eye-stage-busy-wrap">
          {measuring ? (
            <JobBusy what={t('plotter.eye.measuring', { trace: name })} progress={progress} testId="plotter-eye-stage-busy" />
          ) : (
            <JobBusy what={t('plotter.eye.folding', { trace: name })} progress={prep} testId="plotter-eye-stage-folding" />
          )}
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
              <span>{t(data ? 'plotter.eye.mismatchBit' : 'plotter.eye.mismatch', { period })}</span>
              <button
                type="button"
                className={styles.toolBtn}
                data-testid="plotter-eye-stage-fix"
                disabled={!st.full}
                onClick={() => {
                  const next = eyeWithMeasured(eye, st, half && st.halfFits, trace.config.id, run);
                  if (next) onUpdateFigure({ eye: next }, editLabel(data ? 'plotter.eye.edit.bit' : 'plotter.eye.edit.measured'));
                }}
              >
                {t(data ? 'plotter.eye.useMeasuredBit' : 'plotter.eye.useMeasured')}
              </button>
            </span>
          )}
        </div>
      )}
    </>
  );
}
