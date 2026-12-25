import { useEffect } from 'react';
import { bodeCursorPatch } from '../../lib/plotter/bodeMargins';
import { formatEng, type CursorState, type FigureConfig, type WaveformMeasurements } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import studio from '../../styles/PlotterStudio.module.css';
import { useAnalysisRange, type RangeScope } from './useAnalysisResults';
import { jobSpec, placeJob, useHostJobsProgress, type PlaceJob } from './useHostJob';
import { useWaitClock } from './JobBusy';
import { timeLeftText, waitWhatText } from './waitWords';
import type { PlotHostLink } from './usePlotHost';
import { isFamily, measuredLabel, measuredRun, runName } from '../../lib/plotter/sweepView';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { marginLine } from './BodeMargins';
import { useBodeMargins } from './useBodeMargins';

/** The plot area the chips sit in (CSS px of the canvas viewport). */
export interface ChipBox {
  left: number;
  bottom: number;
  width: number;
}

interface MeasureChipsProps {
  plotHost: PlotHostLink;
  /** Every trace (N6: the Bode margins' gain and phase pair is looked for among them). */
  traces: PageTrace[];
  activeTrace: PageTrace | null;
  figure: FigureConfig;
  cursors: CursorState;
  xUnit: string;
  rangeScope: RangeScope;
  box: ChipBox | null;
  /** Opens the measurement (`amp`, `freq`, `rise`, `fall`, `duty`) in the dock's Measurements tab. */
  onOpen: (meas: string) => void;
  /** N6: keeps the Bode margins' GM and PM cursors at the crossovers. */
  onUpdateCursors: (patch: Partial<CursorState>) => void;
}

const SCOPE_KEY: Record<RangeScope, string> = { full: 'plotter.scope.rangeFull', cursors: 'plotter.scope.rangeCursors', visible: 'plotter.scope.rangeVisible' };

/**
 * The measurement chips along the bottom of the plot (U4b, design.md §7, D18): the active trace's amplitude,
 * frequency, rise and fall time and duty cycle, from the same sliced `measurements` job in the data core as the dock's
 * Measurements tab (same range, same cache entry, so the numbers agree and nothing is computed on the page). The range
 * settles 120 ms after the view or the cursors rest, so the chips change when the view settles, not every frame.
 * Clicking a chip opens that measurement in the dock. Loaded after the first frame (lazy.tsx).
 *
 * N6: with the Bode margins on (dock › Measurements › Margins) the chips are the gain and phase margins of the
 * Bode pair instead (`gm`, `pm`), and this component, always mounted on the plot, keeps the GM and PM cursors at the
 * crossovers of the core's answer (`bodeCursorPatch`, which says when nothing changes).
 */
export default function MeasureChips({ plotHost, traces, activeTrace, figure, cursors, xUnit, rangeScope, box, onOpen, onUpdateCursors }: MeasureChipsProps) {
  const { t } = useI18n();
  const bode = useBodeMargins(plotHost, traces, activeTrace?.config.id ?? null, figure, cursors);
  const bodeOn = cursors.bodeMargins === true && bode.pair !== null;
  const gmLabel = t('plotter.bode.gmShort');
  const pmLabel = t('plotter.bode.pmShort');
  useEffect(() => {
    if (bode.result === undefined) return;
    const patch = bodeCursorPatch(cursors.extraCursors, bode.result, { gm: gmLabel, pm: pmLabel });
    if (patch) onUpdateCursors(patch);
  }, [bode.result, cursors.extraCursors, gmLabel, pmLabel, onUpdateCursors]);
  const timeMode = figure.mode !== 'histogram' && figure.mode !== 'xy' && figure.mode !== 'eye' && figure.mode !== 'spectrogram';
  const analog = timeMode && activeTrace && activeTrace.kind === 'analog' && activeTrace.config.visible ? activeTrace : null;
  const range = useAnalysisRange(figure, cursors, rangeScope);
  const specs = [jobSpec(plotHost, 'measurements', bodeOn ? null : analog, range)];
  const jr = useHostJobsProgress<WaveformMeasurements>(plotHost, specs);
  const [m] = jr.values;
  const job = placeJob(jr, specs, 0);
  if (bodeOn && bode.pair && box) {
    const r = bode.result;
    const names = { gain: bode.pair.gain.config.label, phase: bode.pair.phase.config.label };
    const tip = t('plotter.bode.chipTip', names);
    return (
      <div
        className={studio.measChips}
        style={{ left: box.left + 6, top: box.bottom - 6, maxWidth: Math.max(0, box.width - 12) }}
        role="group"
        aria-label={`${t('plotter.chips.label')} · ${t('plotter.bode.title')}`}
        data-testid="plotter-meas-chips"
        data-trace={bode.pair.gain.config.id}
        data-bode="true"
      >
        {(['gm', 'pm'] as const).map((k) => (
          <button key={k} type="button" className={studio.measChip} data-testid={`plotter-chip-${k}`} data-meas={k} title={tip} onClick={() => onOpen(k)}>
            <span className={studio.measChipDot} style={{ background: k === 'gm' ? bode.pair?.phase.config.color : bode.pair?.gain.config.color }} aria-hidden="true" />
            <span className={studio.measChipLabel}>{t(k === 'gm' ? 'plotter.bode.gm' : 'plotter.bode.pm')}</span>
            <span className={studio.measChipValue}>{r === undefined ? '…' : r && r[k] ? marginLine(t, r[k], k, xUnit, bode.runOf(r[k])) : r?.why ? '–' : t('plotter.bode.noneShort')}</span>
          </button>
        ))}
      </div>
    );
  }
  // O3: while the measurements run (or after a cancel), one chip says so in their place.
  if (analog && box && (job.state === 'busy' || job.state === 'cancelled')) {
    return (
      <div className={studio.measChips} style={{ left: box.left + 6, top: box.bottom - 6, maxWidth: Math.max(0, box.width - 12) }} role="group" aria-label={`${t('plotter.chips.label')} · ${analog.config.label}`} aria-busy={job.state === 'busy'} data-testid="plotter-meas-chips" data-trace={analog.config.id}>
        <span className={studio.measChipDot} style={{ background: analog.config.color }} aria-hidden="true" />
        <BusyChip job={job} />
      </div>
    );
  }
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
  const name = measuredLabel(analog);
  const tip = t('plotter.chips.tip', { trace: name, range: t(SCOPE_KEY[rangeScope]) });
  return (
    <div
      className={studio.measChips}
      style={{ left: box.left + 6, top: box.bottom - 6, maxWidth: Math.max(0, box.width - 12) }}
      role="group"
      aria-label={`${t('plotter.chips.label')} · ${name}`}
      data-testid="plotter-meas-chips"
      data-trace={analog.config.id}
    >
      <span className={studio.measChipDot} style={{ background: analog.config.color }} aria-hidden="true" />
      {isFamily(analog.sweep) && <span className={studio.measChipLabel} data-testid="plotter-chip-run">{runName(analog.sweep, measuredRun(analog.sweep, analog.config.sweepView))}</span>}
      {chips.map((c) => (
        <button key={c.id} type="button" className={studio.measChip} data-testid={`plotter-chip-${c.id}`} data-meas={c.id} title={tip} onClick={() => onOpen(c.id)}>
          <span className={studio.measChipLabel}>{c.label}</span>
          <span className={studio.measChipValue}>{c.value}</span>
        </button>
      ))}
    </div>
  );
}

/** O3: the chips' busy chip (after 150 ms: what runs, its share and time left as the tooltip) or Run again after a cancel. */
function BusyChip({ job }: { job: PlaceJob }) {
  const { t } = useI18n();
  const { shown, now } = useWaitClock(job.state === 'busy' ? (job.progress?.startedAt ?? null) : null);
  const what = waitWhatText(t, job.what);
  if (job.state === 'cancelled') {
    return (
      <button type="button" className={studio.measChip} data-testid="plotter-chip-again" title={t('plotter.wait.cancelled', { what })} onClick={job.retry}>
        <span className={studio.measChipLabel}>{t('plotter.wait.runAgain')}</span>
      </button>
    );
  }
  const done = job.progress?.done ?? null;
  const pct = done === null ? null : Math.floor(done * 100);
  const left = job.progress ? timeLeftText(t, job.progress, now) : null;
  return (
    <span className={studio.measChip} role="status" data-testid="plotter-chip-busy" data-shown={shown ? 'true' : 'false'} data-progress={pct ?? ''} title={left ?? what} style={shown ? undefined : { visibility: 'hidden' }}>
      <span className={studio.measChipLabel}>{what}…</span>
      {pct !== null && <span className={studio.measChipValue}>{t('plotter.job.percent', { pct })}</span>}
    </span>
  );
}
