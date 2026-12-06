import { formatEng, type CursorState, type FigureConfig, type WaveformMeasurements } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import studio from '../../styles/PlotterStudio.module.css';
import { useAnalysisRange, type RangeScope } from './useAnalysisResults';
import { jobSpec, useHostJobs } from './useHostJob';
import type { PlotHostLink } from './usePlotHost';
import type { PageTrace } from '../../lib/plotter/traceResolve';

/** The plot area the chips sit in (CSS px of the canvas viewport). */
export interface ChipBox {
  left: number;
  bottom: number;
  width: number;
}

interface MeasureChipsProps {
  plotHost: PlotHostLink;
  activeTrace: PageTrace | null;
  figure: FigureConfig;
  cursors: CursorState;
  xUnit: string;
  rangeScope: RangeScope;
  box: ChipBox | null;
  /** Opens the measurement (`amp`, `freq`, `rise`, `fall`, `duty`) in the dock's Measurements tab. */
  onOpen: (meas: string) => void;
}

const SCOPE_KEY: Record<RangeScope, string> = { full: 'plotter.scope.rangeFull', cursors: 'plotter.scope.rangeCursors', visible: 'plotter.scope.rangeVisible' };

/**
 * The measurement chips along the bottom of the plot (U4b, design.md §7, D18): the active trace's amplitude,
 * frequency, rise and fall time and duty cycle, from the same sliced `measurements` job in the data core as the dock's
 * Measurements tab (same range, same cache entry, so the numbers agree and nothing is computed on the page). The range
 * settles 120 ms after the view or the cursors rest, so the chips change when the view settles, not every frame.
 * Clicking a chip opens that measurement in the dock. Loaded after the first frame (lazy.tsx).
 */
export default function MeasureChips({ plotHost, activeTrace, figure, cursors, xUnit, rangeScope, box, onOpen }: MeasureChipsProps) {
  const { t } = useI18n();
  const timeMode = figure.mode !== 'histogram' && figure.mode !== 'xy' && figure.mode !== 'eye';
  const analog = timeMode && activeTrace && activeTrace.kind === 'analog' && activeTrace.config.visible ? activeTrace : null;
  const range = useAnalysisRange(figure, cursors, rangeScope);
  const [m] = useHostJobs<WaveformMeasurements>(plotHost, [jobSpec(plotHost, 'measurements', analog, range)]);
  if (!analog || !m || !box) return null;
  const unit = analog.config.unit ?? '';
  const freqUnit = xUnit === 's' ? 'Hz' : xUnit ? `1/${xUnit}` : '';
  const fin = (v: number | null): v is number => v !== null && Number.isFinite(v);
  const chips: Array<{ id: string; label: string; value: string }> = [];
  if (fin(m.amplitude)) chips.push({ id: 'amp', label: t('plotter.scope.amplitude'), value: formatEng(m.amplitude, unit) });
  if (fin(m.frequency)) chips.push({ id: 'freq', label: t('plotter.scope.freq'), value: formatEng(m.frequency, freqUnit) });
  if (fin(m.riseTime1090)) chips.push({ id: 'rise', label: t('plotter.scope.rise1090'), value: formatEng(m.riseTime1090, xUnit) });
  if (fin(m.fallTime9010)) chips.push({ id: 'fall', label: t('plotter.scope.fall9010'), value: formatEng(m.fallTime9010, xUnit) });
  if (fin(m.dutyCyclePct)) chips.push({ id: 'duty', label: t('plotter.scope.duty'), value: `${m.dutyCyclePct.toFixed(1)}%` });
  if (chips.length === 0) return null;
  const tip = t('plotter.chips.tip', { trace: analog.config.label, range: t(SCOPE_KEY[rangeScope]) });
  return (
    <div
      className={studio.measChips}
      style={{ left: box.left + 6, top: box.bottom - 6, maxWidth: Math.max(0, box.width - 12) }}
      role="group"
      aria-label={`${t('plotter.chips.label')} · ${analog.config.label}`}
      data-testid="plotter-meas-chips"
      data-trace={analog.config.id}
    >
      <span className={studio.measChipDot} style={{ background: analog.config.color }} aria-hidden="true" />
      {chips.map((c) => (
        <button key={c.id} type="button" className={studio.measChip} data-testid={`plotter-chip-${c.id}`} data-meas={c.id} title={tip} onClick={() => onOpen(c.id)}>
          <span className={studio.measChipLabel}>{c.label}</span>
          <span className={studio.measChipValue}>{c.value}</span>
        </button>
      ))}
    </div>
  );
}
