/**
 * N5: the dock's boxes of the eye's lanes after the first (Measurements tab, Eye mode with several traces; the first
 * lane's box is EyeResults.tsx's): per lane its unit interval settings (EyeUiControls.tsx on the lane's own settings,
 * modeTraces.ts `laneFigure`; every change one undo entry, written back into its `eye.lanes` entry) and its own eye
 * numbers from the data core's `eye` job on the lane's trace and settings (height, width, jitter, the mask's result),
 * not asked while the lane's UI is measured (its fold is held, eyeHold.ts). Loaded with the dock's eye only (lazy.tsx).
 */
import type { EyeMaskResult } from '../../lib/plotter/eyePersistence';
import { eyeRunOf, eyeUiNeedsMeasure } from '../../lib/plotter/eyeHold';
import type { HistoryLabel } from '../../lib/plotter/history';
import { laneFigure, pickModeTraces, withLaneEye } from '../../lib/plotter/modeTraces';
import { formatEng, type EyeMetrics, type FigureConfig } from '../../lib/plotter/types';
import { measuredLabel } from '../../lib/plotter/sweepView';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { useI18n } from '../../lib/ui/i18n';
import eyeCss from '../../styles/PlotterEye.module.css';
import css from '../../styles/PlotterMulti.module.css';
import EyeUiControls from './EyeUiControls';
import JobBusy from './JobBusy';
import { jobSpec, useHostJobsProgress } from './useHostJob';
import type { PlotHostLink } from './usePlotHost';
import '../../lib/ui/i18nRegister/plotterEye';
import '../../lib/ui/i18nRegister/plotterMulti';

export interface EyeLanesDockProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  figure: FigureConfig;
  xUnit: string;
  onUpdateFigure: (patch: Partial<FigureConfig>, label?: HistoryLabel) => void;
}

type EyeJob = { metrics: EyeMetrics | null; mask: EyeMaskResult | null };

function LaneBox({ plotHost, traces, figure, xUnit, onUpdateFigure, trace }: EyeLanesDockProps & { trace: PageTrace }) {
  const { t } = useI18n();
  const id = trace.config.id;
  const lf = laneFigure(figure, id);
  const held = trace.kind !== 'analog' || eyeUiNeedsMeasure(lf.eye, id, eyeRunOf(trace));
  const jr = useHostJobsProgress<EyeJob>(plotHost, [held ? null : jobSpec(plotHost, 'eye', trace, null, { params: { eye: lf.eye } })]);
  const res = jr.values[0];
  const m = res?.metrics ?? null;
  const mask = lf.eye.mask?.enabled && res?.mask && res.mask.polygon.length >= 3 ? res.mask : null;
  const yUnit = trace.config.unit ?? '';
  return (
    <div className={eyeCss.uiBox} data-meas={`eyeUi-${id}`} data-testid={`plotter-eye-lane-${id}`}>
      <div className={eyeCss.uiTitle}>
        <span className={css.swatch} style={{ background: trace.config.color }} aria-hidden="true" />
        {t('plotter.multi.laneTitle', { trace: measuredLabel(trace) })}
      </div>
      <EyeUiControls
        plotHost={plotHost}
        traces={traces}
        figure={lf}
        xUnit={xUnit}
        onUpdateFigure={(patch, label) => patch.eye && onUpdateFigure({ eye: withLaneEye(figure.eye, id, patch.eye) }, label)}
        idPrefix={`plotter-eye-lane-${id}`}
      />
      {res === undefined && !held ? (
        <JobBusy what={t('plotter.multi.folding', { trace: trace.config.label })} progress={jr.progress[0]} testId={`plotter-eye-lane-${id}-busy`} />
      ) : m ? (
        <div className={css.metrics} data-testid={`plotter-eye-lane-${id}-metrics`} data-height={m.eyeHeight} data-width={m.eyeWidth} data-mask={mask ? (mask.passed ? 'pass' : 'fail') : ''}>
          <span>
            {t('plotter.multi.eyeHeight')} <b>{formatEng(m.eyeHeight, yUnit)}</b>
          </span>
          <span>
            {t('plotter.multi.eyeWidth')} <b>{formatEng(m.eyeWidth, xUnit)}</b>
          </span>
          <span>
            {t('plotter.multi.jitter')} <b>{formatEng(m.jitterPP, xUnit)}</b>
          </span>
          {mask && <span className={mask.passed ? css.pass : css.fail}>{mask.passed ? t('plotter.multi.maskPass') : t('plotter.multi.maskFail', { n: mask.violationCount })}</span>}
        </div>
      ) : null}
    </div>
  );
}

export default function EyeLanesDock(props: EyeLanesDockProps) {
  const lanes = pickModeTraces(props.traces, props.figure).slice(1);
  if (lanes.length === 0) return null;
  return (
    <>
      {lanes.map((tr) => (
        <LaneBox key={tr.config.id} {...props} trace={tr} />
      ))}
    </>
  );
}
