import { useMemo } from 'react';
import { computeWaveformMeasurements } from '../../lib/plotter/measurements';
import { computeStats } from '../../lib/plotter/stats';
import { SETTLE_MS, useSettled } from './useAnalysisResults';
import { CursorState, FigureConfig, ResolvedTrace, formatEng } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import studio from '../../styles/PlotterStudio.module.css';

interface MultiTraceMatrixProps {
  traces: ResolvedTrace[];
  figure: FigureConfig;
  cursors: CursorState;
  xUnit: string;
}

export default function MultiTraceMatrix({
  traces,
  figure,
  cursors,
  xUnit,
}: MultiTraceMatrixProps) {
  const { t } = useI18n();

  // The window settles 120 ms after a pan or cursor drag stops (F10), so the full-array statistics are not redone
  // per frame; the numbers are those of the window at rest.
  const xMin = useSettled(cursors.enabled ? Math.min(cursors.a, cursors.b) : figure.xLim?.[0], SETTLE_MS);
  const xMax = useSettled(cursors.enabled ? Math.max(cursors.a, cursors.b) : figure.xLim?.[1], SETTLE_MS);
  const rows = useMemo(() => {
    const visible = traces.filter((tr) => tr.config.visible && tr.kind === 'analog' && tr.x.length > 0);
    return visible.map((tr) => ({
      trace: tr,
      stats: computeStats(tr.x, tr.y, xMin, xMax),
      meas: computeWaveformMeasurements(tr.x, tr.y, xMin, xMax),
    }));
  }, [traces, xMin, xMax]);

  if (rows.length === 0) {
    return <div className={studio.inspectorEmpty}>{t('plotter.data.noTraces')}</div>;
  }

  return (
    <div className={studio.matrixWrap} data-testid="plotter-multi-trace-matrix">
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
            const u = trace.config.unit;
            const intUnit = u && xUnit ? `${u}·${xUnit}` : '';
            return (
              <tr key={trace.config.id}>
                <td>
                  <span
                    className={studio.matrixTraceSwatch}
                    style={{ backgroundColor: trace.config.color }}
                  />
                  {trace.config.label}
                </td>
                <td>{stats ? formatEng(stats.min, u) : '—'}</td>
                <td>{stats ? formatEng(stats.max, u) : '—'}</td>
                <td>{stats ? formatEng(stats.peakToPeak, u) : '—'}</td>
                <td>{stats ? formatEng(stats.mean, u) : '—'}</td>
                <td>{stats ? formatEng(stats.rms, u) : '—'}</td>
                <td>{stats ? formatEng(stats.std, u) : '—'}</td>
                <td>{meas?.frequency != null ? formatEng(meas.frequency, 'Hz') : '—'}</td>
                <td>{meas?.dutyCyclePct != null ? `${meas.dutyCyclePct.toFixed(1)}%` : '—'}</td>
                <td>{meas?.riseTime1090 != null ? formatEng(meas.riseTime1090, xUnit) : '—'}</td>
                <td>{meas?.fallTime9010 != null ? formatEng(meas.fallTime9010, xUnit) : '—'}</td>
                <td>{stats ? formatEng(stats.integral, intUnit) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
