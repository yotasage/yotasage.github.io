/**
 * N2b: the run table in the Analysis dock's Measurements tab for the active family of runs: each shown run's
 * parameter values and its measurements (the data worker's `sweepTable` job: `computeWaveformMeasurements` per run,
 * over the whole run), with its busy note, and Copy table as tab-separated text (full precision, units in the header).
 */
import { useState } from 'react';
import type { SweepRow } from '../../lib/plotter/sweep';
import { sweepJobParams } from '../../lib/plotter/sweepView';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { formatEng, type WaveformMeasurements } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import { JobStatus } from './JobBusy';
import { jobSpec, placeJob, useHostJobsProgress } from './useHostJob';
import type { PlotHostLink } from './usePlotHost';

type Col = { key: string; get: (m: WaveformMeasurements) => number | null; unit: (yUnit: string, xUnit: string) => string };

/** The measurement columns: levels in the trace's unit, times in the X unit, frequency in Hz, overshoot in %. */
export const SWEEP_COLUMNS: readonly Col[] = [
  { key: 'low', get: (m) => m.lowLevel, unit: (y) => y },
  { key: 'high', get: (m) => m.highLevel, unit: (y) => y },
  { key: 'amplitude', get: (m) => m.amplitude, unit: (y) => y },
  { key: 'rise', get: (m) => m.riseTime1090, unit: (_, x) => x },
  { key: 'fall', get: (m) => m.fallTime9010, unit: (_, x) => x },
  { key: 'frequency', get: (m) => m.frequency, unit: () => 'Hz' },
  { key: 'overshoot', get: (m) => m.overshootPct, unit: () => '%' },
  { key: 'settling', get: (m) => m.settlingTime, unit: (_, x) => x },
];

const cell = (v: number | null | undefined, unit: string): string => (typeof v === 'number' && Number.isFinite(v) ? (unit === '%' ? `${v.toFixed(2)} %` : formatEng(v, unit)) : '—');

export default function SweepTable({ plotHost, trace, xUnit }: { plotHost: PlotHostLink; trace: PageTrace; xUnit: string }) {
  const { t } = useI18n();
  const tt = t as (key: string, params?: Record<string, string | number>) => string;
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null);
  const sw = trace.sweep!;
  const specs = [jobSpec(plotHost, 'sweepTable', trace, null, { params: sweepJobParams(sw, trace.config.sweepView) })];
  const jr = useHostJobsProgress<SweepRow[]>(plotHost, specs);
  const rows = jr.values[0];
  const yUnit = trace.config.unit;
  const head = [tt('plotter.sweep.run'), ...sw.params, ...SWEEP_COLUMNS.map((c) => tt(`plotter.sweep.col.${c.key}`))];
  const copy = async () => {
    if (!rows) return;
    const units = SWEEP_COLUMNS.map((c) => c.unit(yUnit, xUnit));
    const lines = [[tt('plotter.sweep.run'), ...sw.params, ...SWEEP_COLUMNS.map((c, i) => (units[i] ? `${tt(`plotter.sweep.col.${c.key}`)} [${units[i]}]` : tt(`plotter.sweep.col.${c.key}`)))].join('\t')];
    for (const r of rows) lines.push([r.label, ...sw.params.map((_, i) => String(r.values[i] ?? '')), ...SWEEP_COLUMNS.map((c) => { const v = r.m ? c.get(r.m) : null; return v === null || !Number.isFinite(v) ? '' : String(v); })].join('\t'));
    try {
      await navigator.clipboard.writeText(lines.join('\n') + '\n');
      setCopied('ok');
    } catch {
      setCopied('fail');
    }
  };
  return (
    <div data-testid="plotter-sweep-table" data-rows={rows ? rows.length : ''} aria-busy={jr.states[0] === 'busy'} style={{ marginBottom: '0.75rem' }}>
      <div className={styles.controlRow}>
        <strong>{tt('plotter.sweep.table', { name: trace.config.label })}</strong>
        <button type="button" className={styles.toolBtn} data-testid="plotter-sweep-copy" disabled={!rows} onClick={() => void copy()}>
          {tt('plotter.sweep.copy')}
        </button>
        {copied && <span role="status" data-testid="plotter-sweep-copied">{tt(copied === 'ok' ? 'plotter.sweep.copied' : 'plotter.sweep.copyFailed')}</span>}
      </div>
      <JobStatus job={placeJob(jr, specs, 0)} testId="plotter-sweep-table-busy" />
      {rows && (
        <div style={{ overflowX: 'auto', maxHeight: '16rem', overflowY: 'auto' }}>
          <table className={styles.dataTable} style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
            <thead>
              <tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.run} data-run={r.run}>
                  <th scope="row">{r.label}</th>
                  {sw.params.map((p, i) => <td key={p}>{cell(r.values[i], '')}</td>)}
                  {SWEEP_COLUMNS.map((c) => <td key={c.key} data-col={c.key} data-v={r.m ? String(c.get(r.m)) : ''}>{cell(r.m ? c.get(r.m) : null, c.unit(yUnit, xUnit))}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p style={{ margin: '0.25rem 0 0', opacity: 0.75, fontSize: '0.85em' }}>{tt('plotter.sweep.tableNote')}</p>
    </div>
  );
}
