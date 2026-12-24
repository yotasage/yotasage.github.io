/**
 * O2c: where the eye's unit interval is set, in the Inspector's Figure › Mode (`plotter-eye-*`) and in the dock's eye
 * results (`plotter-eye-dock-*`), so it is found from either: the UI field with where its value came from (measured
 * from the trace's period, half of it, or set by the visitor), the trigger offset and span, "Use measured period"
 * and "Align to an edge" (one undo entry each), Whole / Half period for clock-like signals (offered when the
 * half-period fold fits: duty near 50 %), the note when the UI does not match the signal's period with its fix, and
 * the busy note while the period is measured. Typing a UI marks it the visitor's (never replaced by a measured one).
 * O2d: for data the measured UI is the bit time ("Use measured bit time", "Measured: the bit time of …"), and a
 * signal whose edges fit neither a clock nor one bit time says so (its UI is the period).
 */
import { eyeRunOf } from '../../lib/plotter/eyeHold';
import { eyeAlignOffset, eyeWithMeasured } from '../../lib/plotter/eyeUi';
import type { HistoryLabel } from '../../lib/plotter/history';
import { editLabel } from '../../lib/plotter/session';
import { formatEng, type FigureConfig } from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import css from '../../styles/PlotterEye.module.css';
import { Field } from './inspector/Field';
import JobBusy from './JobBusy';
import PlSelect from './PlSelect';
import SiNumberInput from './SiNumberInput';
import { useEyeUi } from './useEyeUi';
import type { PlotHostLink } from './usePlotHost';
import '../../lib/ui/i18nRegister/plotterEye';

export interface EyeUiControlsProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  figure: FigureConfig;
  xUnit: string;
  onUpdateFigure: (patch: Partial<FigureConfig>, label?: HistoryLabel) => void;
  /** `plotter-eye` (Inspector) or `plotter-eye-dock` (the dock's eye results). */
  idPrefix: string;
}

export default function EyeUiControls({ plotHost, traces, figure, xUnit, onUpdateFigure: up, idPrefix: id }: EyeUiControlsProps) {
  const { t } = useI18n();
  const { trace, edges, progress, busy, st } = useEyeUi(plotHost, traces, figure);
  const eye = figure.eye;
  const name = trace?.config.label ?? '';
  const period = st.period;
  const data = st.kind === 'data';
  const periodText = st.measured !== null ? formatEng(st.measured, xUnit) : '—';
  const half = eye.uiFrom === 'half' || (eye.uiFrom !== 'period' && st.halfLike);
  const fromKey = eye.uiFrom === 'half' ? 'plotter.eye.fromHalf' : eye.uiFrom === 'bit' ? 'plotter.eye.fromBit' : 'plotter.eye.fromPeriod';
  const from =
    eye.uiFrom === 'visitor'
      ? t('plotter.eye.fromVisitor')
      : eye.uiFrom === 'period' || eye.uiFrom === 'half' || eye.uiFrom === 'bit'
        ? t(fromKey, { trace: traces.find((tr) => tr.config.id === eye.uiTraceId)?.config.label ?? name })
        : t('plotter.eye.fromNone');
  const useMeasured = (h: boolean) => {
    if (!trace) return;
    const next = eyeWithMeasured(eye, st, h, trace.config.id, eyeRunOf(trace));
    if (next) up({ eye: next }, editLabel(data ? 'plotter.eye.edit.bit' : h ? 'plotter.eye.edit.half' : h === half ? 'plotter.eye.edit.measured' : 'plotter.eye.edit.period'));
  };
  const align = () => {
    if (!edges) return;
    const off = eyeAlignOffset(edges, eye.uiPeriod, eye.uiSpan, half ? 0 : st.alignPhase);
    if (off !== null) up({ eye: { ...eye, triggerOffset: off } }, editLabel('plotter.eye.edit.align'));
  };
  const mismatch = st.fit !== null && !st.fit.matches;
  const canMeasure = !!trace && st.full !== null;
  const offerHalf = st.halfFits || eye.uiFrom === 'half';
  return (
    <div className={css.controls} data-testid={`${id}-controls`} data-from={eye.uiFrom ?? ''} data-fit={st.fit ? (st.fit.matches ? 'match' : 'mismatch') : ''} data-period={period ?? ''} data-kind={st.kind ?? ''} data-measured={st.measured ?? ''} data-spread={st.fit && st.fitUi ? st.fit.spreadRms / st.fitUi : ''} data-half-fits={st.halfFits ? 'true' : 'false'}>
      <Field label={t('plotter.style.eyeUi')}>
        <SiNumberInput
          value={eye.uiPeriod}
          unit={xUnit}
          testId={`${id}-ui`}
          onCommit={(v) => {
            if (v !== null && v > 0 && v !== eye.uiPeriod) up({ eye: { ...eye, uiPeriod: v, uiFrom: 'visitor' } }, editLabel('plotter.eye.edit.ui'));
          }}
        />
      </Field>
      <div className={css.from} data-testid={`${id}-ui-from`}>{from}</div>
      <Field label={t('plotter.style.eyeOffset')}>
        <SiNumberInput value={eye.triggerOffset} unit={xUnit} testId={`${id}-offset`} onCommit={(v) => { if (v !== null) up({ eye: { ...eye, triggerOffset: v } }); }} />
      </Field>
      <Field label={t('plotter.style.eyeSpan')}>
        <PlSelect testId={`${id}-span`} ariaLabel={t('plotter.style.eyeSpan')} value={eye.uiSpan} onChange={(v) => up({ eye: { ...eye, uiSpan: v } })} options={[[1, '1 UI'], [2, '2 UI']] as const} />
      </Field>
      {offerHalf && (
        <Field label={t('plotter.eye.fold')} group>
          <span className={styles.toolbarGroup}>
            {([false, true] as const).map((h) => (
              <button
                key={String(h)}
                type="button"
                data-testid={`${id}-fold-${h ? 'half' : 'period'}`}
                aria-pressed={half === h}
                title={h ? t('plotter.eye.foldHalfTip') : undefined}
                disabled={!canMeasure}
                className={`${styles.toolBtn} ${half === h ? styles.toolBtnActive : ''}`}
                onClick={() => useMeasured(h)}
              >
                {t(h ? 'plotter.eye.foldHalf' : 'plotter.eye.foldPeriod')}
              </button>
            ))}
          </span>
        </Field>
      )}
      <div className={css.actions}>
        <button type="button" className={styles.toolBtn} data-testid={`${id}-use-measured`} disabled={!canMeasure} title={t(data ? 'plotter.eye.useMeasuredBitTip' : 'plotter.eye.useMeasuredTip', { trace: name, period: periodText })} onClick={() => useMeasured(false)}>
          {t(data ? 'plotter.eye.useMeasuredBit' : 'plotter.eye.useMeasured')}
        </button>
        <button type="button" className={styles.toolBtn} data-testid={`${id}-align`} disabled={!edges || edges.risingTimes.length === 0} title={t('plotter.eye.alignTip')} onClick={align}>
          {t('plotter.eye.align')}
        </button>
      </div>
      {busy && <JobBusy what={t('plotter.eye.measuring', { trace: name })} progress={progress} testId={`${id}-busy`} />}
      {!busy && trace && edges && period === null && <p className={css.note} data-testid={`${id}-no-period`}>{t('plotter.eye.noPeriod', { trace: name })}</p>}
      {!busy && trace && st.kind === 'irregular' && <p className={css.note} data-testid={`${id}-irregular`} data-reason={st.timing?.reason ?? ''}>{t('plotter.eye.irregular', { trace: name })}</p>}
      {!busy && mismatch && (
        <div className={css.warn} role="note" data-testid={`${id}-mismatch`}>
          <span>{t(data ? 'plotter.eye.mismatchBit' : 'plotter.eye.mismatch', { period: periodText })}</span>
          <button type="button" className={styles.toolBtn} data-testid={`${id}-mismatch-fix`} disabled={!canMeasure} onClick={() => useMeasured(eye.uiFrom === 'half' && st.halfFits)}>
            {t(data ? 'plotter.eye.useMeasuredBit' : 'plotter.eye.useMeasured')}
          </button>
        </div>
      )}
    </div>
  );
}
