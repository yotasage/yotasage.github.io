/**
 * O2c: the eye's block at the top of the dock's Measurements tab in Eye mode, so the unit interval is found where the
 * eye's numbers are: the UI settings (EyeUiControls.tsx, `plotter-eye-dock-*`; the stage's UI chip opens it,
 * `data-meas="eyeUi"`) and, with the mask on and no opening to put it in, why there is no mask (one note per reason
 * code of eyeOpening.ts; no mask is drawn and no PASS/FAIL badge shown then).
 */
import type { EyeMaskResult } from '../../lib/plotter/eyePersistence';
import type { HistoryLabel } from '../../lib/plotter/history';
import type { FigureConfig } from '../../lib/plotter/types';
import { measuredLabel } from '../../lib/plotter/sweepView';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { useI18n } from '../../lib/ui/i18n';
import css from '../../styles/PlotterEye.module.css';
import { pickModeTraces } from '../../lib/plotter/modeTraces';
import EyeUiControls from './EyeUiControls';
import { EyeLanesDock } from './lazy';
import type { PlotHostLink } from './usePlotHost';
import '../../lib/ui/i18nRegister/plotterEye';
import '../../lib/ui/i18nRegister/plotterMulti';

interface EyeResultsProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  figure: FigureConfig;
  xUnit: string;
  mask: EyeMaskResult | null;
  onUpdateFigure: (patch: Partial<FigureConfig>, label?: HistoryLabel) => void;
}

const REASON_KEY = {
  noData: 'plotter.eye.noMask.noData',
  oneLevel: 'plotter.eye.noMask.oneLevel',
  closed: 'plotter.eye.noMask.closed',
  atEdge: 'plotter.eye.noMask.atEdge',
} as const;

export default function EyeResults({ plotHost, traces, figure, xUnit, mask, onUpdateFigure }: EyeResultsProps) {
  const { t } = useI18n();
  const reason = figure.eye.mask?.enabled && mask && mask.polygon.length < 3 ? mask.reason ?? null : null;
  // N5: with several traces each lane has its box; the first's names its trace.
  const shown = pickModeTraces(traces, figure);
  return (
    <div className={css.results} data-testid="plotter-eye-results">
      <div className={css.uiBox} data-meas="eyeUi" data-testid="plotter-eye-dock">
        <div className={css.uiTitle}>{shown.length > 1 ? t('plotter.multi.laneTitle', { trace: measuredLabel(shown[0]) }) : t('plotter.eye.uiTitle')}</div>
        <EyeUiControls plotHost={plotHost} traces={traces} figure={figure} xUnit={xUnit} onUpdateFigure={onUpdateFigure} idPrefix="plotter-eye-dock" />
      </div>
      {reason && (
        <p className={css.warn} role="note" data-testid="plotter-eye-mask-note" data-reason={reason}>
          {t(REASON_KEY[reason])}
        </p>
      )}
      {shown.length > 1 && <EyeLanesDock plotHost={plotHost} traces={traces} figure={figure} xUnit={xUnit} onUpdateFigure={onUpdateFigure} />}
    </div>
  );
}
