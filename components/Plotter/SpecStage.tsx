/**
 * N7b: what the plot shows of Spectrogram mode and of the harmonic table (mounted by the stage in Spectrogram mode or
 * while the FFT inset is drawn; loaded on first use, lazy.tsx).
 * - Spectrogram mode: while the data core makes the view's spectrogram in steps (`specPrep`, hostEyePrep.ts; the frame
 *   shows the last one stretched meanwhile) a busy note at the top of the plot from 150 ms on ("Computing the
 *   spectrogram of C3…", its share and the time left) until a frame with the view's own spectrogram is shown; along
 *   the bottom of the plot (where the measurement chips are in the time modes) the "Spectrogram" chip, which opens the
 *   dock's settings, and "Back to the time plot" (Line mode, one undo entry). A hidden element carries the lane's box
 *   and axes for the harness (`plotter-spec-stage`).
 * - The FFT inset: the fundamental and each harmonic of the table (useHarmonics.ts, the same job as the dock's) marked
 *   at its frequency (`F`, `H2`…), from the inset's box and frequency axis (`inset`, PlotCanvasStage.tsx).
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AxisDomain } from '../../lib/plotter/layout';
import type { HistoryLabel } from '../../lib/plotter/history';
import { pickModeTrace } from '../../lib/plotter/layoutMap';
import { editLabel } from '../../lib/plotter/session';
import { measuredLabel } from '../../lib/plotter/sweepView';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { CursorState, FigureConfig } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import studio from '../../styles/PlotterStudio.module.css';
import styles from '../../styles/Plotter.module.css';
import css from '../../styles/PlotterSpec.module.css';
import JobBusy from './JobBusy';
import type { ChipBox } from './MeasureChips';
import { useHarmonics } from './useHarmonics';
import type { PlotHostLink } from './usePlotHost';
import '../../lib/ui/i18nRegister/plotterSpec';

/** The note waits this long (a quick spectrogram shows nothing; O3: no note for waits under about 150 ms). */
const NOTE_AFTER_MS = 150;

/** The FFT inset's plot box (CSS px of the stage) and frequency axis. */
export interface InsetBox {
  x: number;
  y: number;
  width: number;
  height: number;
  f: AxisDomain;
}

export interface SpecStageProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  figure: FigureConfig;
  cursors: CursorState;
  box: ChipBox | null;
  inset: InsetBox | null;
  onUpdateFigure: (patch: Partial<FigureConfig>, label?: HistoryLabel) => void;
  /** Opens the dock's Measurements tab at `meas` (`data-meas`). */
  onOpen: (meas: string) => void;
}

function SpecMode({ plotHost, traces, figure, box, onUpdateFigure, onOpen }: SpecStageProps) {
  const { t } = useI18n();
  const layout = useSyncExternalStore(plotHost.onPresent, () => plotHost.shownLayout, () => null);
  const prep = useSyncExternalStore(plotHost.eyePrep.onChange, () => plotHost.eyePrep.specProgress, () => null);
  const pending = !!layout?.specPending || prep !== null;
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!pending) return setLate(false);
    const id = setTimeout(() => setLate(true), NOTE_AFTER_MS);
    return () => clearTimeout(id);
  }, [pending]);
  const trace = pickModeTrace(traces, figure);
  const name = trace ? measuredLabel(trace) : '';
  const lane = layout?.isSpectrogram ? layout.subplots.find((s) => s.kind === 'analog') : undefined;
  const sum = layout?.spectrogram ?? null;
  return (
    <>
      <span
        hidden
        data-testid="plotter-spec-stage"
        data-pending={pending ? 'true' : 'false'}
        data-trace={trace?.config.id ?? ''}
        {...(lane ? { 'data-lane': `${lane.x},${lane.y},${lane.width},${lane.height}`, 'data-fmin': lane.yLeft.min, 'data-fmax': lane.yLeft.max, 'data-ylog': lane.yLeft.log ? 'true' : 'false', 'data-tmin': layout?.xDomain.min, 'data-tmax': layout?.xDomain.max } : {})}
        {...(sum ? { 'data-df': sum.df, 'data-lo': sum.lo, 'data-hi': sum.hi } : {})}
      />
      {pending && late && (
        <div className={css.stageBusy}>
          <JobBusy what={t('plotter.spec.making', { trace: name })} progress={prep} testId="plotter-spec-stage-busy" />
        </div>
      )}
      {box && (
        <div className={css.stageChips} style={{ left: box.left + 6, top: box.bottom - 6, maxWidth: Math.max(0, box.width - 12) }} role="group" aria-label={t('plotter.spec.title')} data-testid="plotter-spec-chips">
          <button type="button" className={studio.measChip} data-testid="plotter-spec-chip" data-meas="spectrogram" onClick={() => onOpen('spectrogram')}>
            <span className={studio.measChipLabel}>{t('plotter.spec.chip')}</span>
            <span className={studio.measChipValue}>{name}</span>
          </button>
          <button type="button" className={styles.toolBtn} data-testid="plotter-spec-back" title={t('plotter.spec.backTip')} onClick={() => onUpdateFigure({ mode: 'line' }, editLabel('plotter.spec.back'))}>
            {t('plotter.spec.back')}
          </button>
        </div>
      )}
    </>
  );
}

function InsetMarks({ plotHost, traces, figure, cursors, inset }: SpecStageProps & { inset: InsetBox }) {
  const { value } = useHarmonics(plotHost, traces, figure, cursors);
  const tb = value && !('reason' in value) ? value : null;
  if (!tb) return null;
  const { f } = inset;
  const span = f.max - f.min;
  const at = (hz: number) => (span > 0 && hz >= f.min && hz <= f.max ? inset.x + ((hz - f.min) / span) * inset.width : null);
  const marks: Array<{ id: string; x: number }> = [];
  const f0 = at(tb.fundamental.freq);
  if (f0 !== null) marks.push({ id: 'F', x: f0 });
  for (const h of tb.harmonics) {
    const x = Number.isFinite(h.dbc) ? at(h.folded) : null;
    if (x !== null) marks.push({ id: `H${h.order}`, x });
  }
  return (
    <div className={css.insetMarks} style={{ left: 0, top: inset.y, height: inset.height }} aria-hidden="true" data-testid="plotter-inset-harm" data-count={marks.length} data-fmax={f.max} data-marks={marks.map((m) => `${m.id}@${Math.round(m.x)}`).join(' ')}>
      {marks.map((m) => (
        <span key={m.id} className={m.id === 'F' ? css.markF : css.mark} style={{ left: m.x }}>
          <span className={css.markLabel}>{m.id}</span>
        </span>
      ))}
    </div>
  );
}

export default function SpecStage(p: SpecStageProps) {
  return (
    <>
      {p.figure.mode === 'spectrogram' && <SpecMode {...p} />}
      {p.inset && p.figure.miniFft?.enabled && <InsetMarks {...p} inset={p.inset} />}
    </>
  );
}
