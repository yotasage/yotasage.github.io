/**
 * N7b: the dock's Measurements tab in Spectrogram mode and with the FFT inset on (mounted by AnalysisPanel.tsx only
 * then; loaded on first use, lazy.tsx): in Spectrogram mode the "Spectrogram" box with its settings (SpecControls.tsx,
 * `plotter-spec-dock-*`; the stage's chip opens it, `data-meas="spectrogram"`), then the harmonic and peak table
 * (HarmonicTable.tsx) of the spectrogram's trace over the view, or of the FFT inset's trace and range.
 */
import type { HistoryLabel } from '../../lib/plotter/history';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { CursorState, FigureConfig } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import css from '../../styles/PlotterSpec.module.css';
import HarmonicTable from './HarmonicTable';
import SpecControls from './SpecControls';
import { harmonicSource } from './useHarmonics';
import type { PlotHostLink } from './usePlotHost';
import '../../lib/ui/i18nRegister/plotterSpec';

export interface SpecDockProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  figure: FigureConfig;
  cursors: CursorState;
  onUpdateFigure: (patch: Partial<FigureConfig>, label?: HistoryLabel) => void;
}

export default function SpecDock({ plotHost, traces, figure, cursors, onUpdateFigure }: SpecDockProps) {
  const { t } = useI18n();
  const spec = figure.mode === 'spectrogram';
  const table = spec || harmonicSource(traces, figure).trace !== null;
  if (!spec && !table) return null;
  return (
    <div className={css.dock} data-testid="plotter-spec-results">
      {spec && (
        <div className={css.box} data-meas="spectrogram" data-testid="plotter-spec-dock">
          <div className={css.title}>{t('plotter.spec.title')}</div>
          <SpecControls plotHost={plotHost} traces={traces} figure={figure} onUpdateFigure={onUpdateFigure} idPrefix="plotter-spec-dock" />
        </div>
      )}
      {table && <HarmonicTable plotHost={plotHost} traces={traces} figure={figure} cursors={cursors} />}
    </div>
  );
}
