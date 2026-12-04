import { useEffect, useMemo, useRef, useState } from 'react';
import { computeWaveformMeasurements } from '../../lib/plotter/measurements';
import { computeStats } from '../../lib/plotter/stats';
import { SETTLE_MS, useSettled } from './useAnalysisResults';
import { CursorState, FigureConfig, ResolvedTrace, formatEng } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import studio from '../../styles/PlotterStudio.module.css';
import { traceLength } from '../../lib/plotter/traceData';

interface MultiTraceMatrixProps {
  traces: ResolvedTrace[];
  figure: FigureConfig;
  cursors: CursorState;
  xUnit: string;
}

/** Samples computed while rendering before the rest moves to later tasks. */
const SYNC_SAMPLES = 1_000_000;

interface MatrixEntry {
  x: Float64Array;
  y: Float64Array;
  lo: number | undefined;
  hi: number | undefined;
  stats?: ReturnType<typeof computeStats>;
  meas?: ReturnType<typeof computeWaveformMeasurements>;
}

/** The cached entry of a trace for these arrays and this window (a fresh one when any of them changed). */
function entryFor(cache: Map<string, MatrixEntry>, tr: ResolvedTrace, lo: number | undefined, hi: number | undefined): MatrixEntry {
  const id = tr.config.id;
  const e = cache.get(id);
  if (e && e.x === tr.x && e.y === tr.y && Object.is(e.lo, lo) && Object.is(e.hi, hi)) return e;
  const next: MatrixEntry = { x: tr.x, y: tr.y, lo, hi };
  cache.set(id, next);
  return next;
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
  const visible = useMemo(() => traces.filter((tr) => tr.config.visible && tr.kind === 'analog' && traceLength(tr) > 0), [traces]);

  // Results per trace, kept while its arrays and the window are the same. Short traces are computed while rendering;
  // long ones one part (statistics or measurements of one trace) per task, so opening the tab on 10M-sample traces is
  // several tasks of a few hundred ms instead of one of seconds (P1b, B-LONG); their cells show "…" until done.
  const cache = useRef(new Map<string, MatrixEntry>());
  const [tick, setTick] = useState(0);
  const rows = useMemo(() => {
    void tick;
    let budget = SYNC_SAMPLES;
    const ids = new Set(visible.map((tr) => tr.config.id));
    for (const id of [...cache.current.keys()]) if (!ids.has(id)) cache.current.delete(id);
    return visible.map((tr) => {
      const e = entryFor(cache.current, tr, xMin, xMax);
      if (tr.x.length <= budget) {
        budget -= tr.x.length;
        if (e.stats === undefined) e.stats = computeStats(tr.x, tr.y, xMin, xMax);
        if (e.meas === undefined) e.meas = computeWaveformMeasurements(tr.x, tr.y, xMin, xMax);
      }
      return { trace: tr, stats: e.stats, meas: e.meas };
    });
  }, [visible, xMin, xMax, tick]);
  const pending = rows.some((r) => r.stats === undefined || r.meas === undefined);
  useEffect(() => {
    if (!pending) return undefined;
    const id = window.setTimeout(() => {
      for (const tr of visible) {
        const e = entryFor(cache.current, tr, xMin, xMax);
        if (e.stats === undefined) e.stats = computeStats(tr.x, tr.y, xMin, xMax);
        else if (e.meas === undefined) e.meas = computeWaveformMeasurements(tr.x, tr.y, xMin, xMax);
        else continue;
        break;
      }
      setTick((n) => n + 1);
    }, 0);
    return () => window.clearTimeout(id);
  }, [pending, visible, xMin, xMax, tick]);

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
            const sDash = stats === undefined ? '…' : '—';
            const mDash = meas === undefined ? '…' : '—';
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
