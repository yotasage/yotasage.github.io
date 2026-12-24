import { useMemo } from 'react';
import type { computeWaveformMeasurements } from '../../lib/plotter/measurements';
import type { computeStats } from '../../lib/plotter/stats';
import { SETTLE_MS, useSettled } from './useAnalysisResults';
import { CursorState, FigureConfig, formatEng } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import studio from '../../styles/PlotterStudio.module.css';
import type { PlotHostLink } from './usePlotHost';
import { jobSpec, keyRange, placeJob, useHostJobsProgress } from './useHostJob';
import { JobStatus } from './JobBusy';
import { measuredLabel } from '../../lib/plotter/sweepView';
import type { PageTrace } from '../../lib/plotter/traceResolve';

interface MultiTraceMatrixProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  figure: FigureConfig;
  cursors: CursorState;
  xUnit: string;
}

interface MatrixRow {
  stats: ReturnType<typeof computeStats>;
  meas: ReturnType<typeof computeWaveformMeasurements>;
}

export default function MultiTraceMatrix({
  plotHost,
  traces,
  figure,
  cursors,
  xUnit,
}: MultiTraceMatrixProps) {
  const { t } = useI18n();

  // The window settles 120 ms after a pan or cursor drag stops (F10), so the full-array statistics are not asked
  // for per frame; the numbers are those of the window at rest.
  const xMin = useSettled(cursors.enabled ? Math.min(cursors.a, cursors.b) : figure.xLim?.[0], SETTLE_MS);
  const xMax = useSettled(cursors.enabled ? Math.max(cursors.a, cursors.b) : figure.xLim?.[1], SETTLE_MS);
  const visible = useMemo(() => traces.filter((tr) => tr.config.visible && tr.kind === 'analog' && tr.length > 0), [traces]);

  // Each row (statistics and measurements of one trace) is a `matrixRow` job that the core runs in slices (P3c2);
  // its cells show "…" until it is done.
  const range = keyRange(xMin, xMax);
  const specs = visible.map((tr) => jobSpec(plotHost, 'matrixRow', tr, range));
  const jr = useHostJobsProgress<MatrixRow>(plotHost, specs);
  const results = jr.values;
  // O3: one note above the table for the rows still measured (the first running, or one cancelled with Run again).
  const busyAt = jr.states.findIndex((s) => s === 'busy');
  const noteAt = busyAt >= 0 ? busyAt : jr.states.findIndex((s) => s === 'cancelled');
  const rows = visible.map((tr, i) => {
    const r = results[i];
    return { trace: tr, stats: r === undefined ? undefined : (r?.stats ?? null), meas: r === undefined ? undefined : (r?.meas ?? null) };
  });

  if (rows.length === 0) {
    return <div className={studio.inspectorEmpty}>{t('plotter.data.noTraces')}</div>;
  }

  return (
    <div className={studio.matrixWrap} data-testid="plotter-multi-trace-matrix" aria-busy={busyAt >= 0}>
      {noteAt >= 0 && <JobStatus job={placeJob(jr, specs, noteAt)} testId="plotter-matrix-busy" />}
      <table className={studio.matrixTable}>
        <thead>
          <tr>
            <th>Trace</th>
            <th>Min</th>
            <th>Max</th>
            <th>P-P</th>
            <th>Mean</th>
            <th>RMS</th>
            <th>Std</th>
            <th>Freq</th>
            <th>Duty</th>
            <th>Rise</th>
            <th>Fall</th>
            <th>Integral</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ trace, stats, meas }) => {
            const sDash = stats === undefined ? '…' : '—';
            const mDash = meas === undefined ? '…' : '—';
            const u = trace.config.unit;
            const intUnit = u && xUnit ? `${u}·${xUnit}` : '';
            return (
              <tr key={trace.config.id} aria-busy={stats === undefined} data-row-busy={stats === undefined ? 'true' : undefined}>
                <td>
                  <span
                    className={studio.matrixTraceSwatch}
                    style={{ backgroundColor: trace.config.color }}
                  />
                  {measuredLabel(trace)}
                </td>
                <td>{stats ? formatEng(stats.min, u) : sDash}</td>
                <td>{stats ? formatEng(stats.max, u) : sDash}</td>
                <td>{stats ? formatEng(stats.peakToPeak, u) : sDash}</td>
                <td>{stats ? formatEng(stats.mean, u) : sDash}</td>
                <td>{stats ? formatEng(stats.rms, u) : sDash}</td>
                <td>{stats ? formatEng(stats.std, u) : sDash}</td>
                <td>{meas?.frequency != null ? formatEng(meas.frequency, 'Hz') : mDash}</td>
                <td>{meas?.dutyCyclePct != null ? `${meas.dutyCyclePct.toFixed(1)}%` : mDash}</td>
                <td>{meas?.riseTime1090 != null ? formatEng(meas.riseTime1090, xUnit) : mDash}</td>
                <td>{meas?.fallTime9010 != null ? formatEng(meas.fallTime9010, xUnit) : mDash}</td>
                <td>{stats ? formatEng(stats.integral, intUnit) : sDash}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
