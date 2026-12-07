/**
 * O2b: edge estimates without settings (milestones-2.md O2 item 2): the data core's `edges` job with automatic levels
 * (the 5 %/95 % levels, their midpoint, 10 % hysteresis; edges.ts) on the active trace, asked only while shown.
 * - `stats`: the Statistics tab, over the tab's range: rising and falling edges, frequency from the median period,
 *   duty cycle.
 * - `ab`: the Measurements tab under the cursor readout, over A–B (settled as the dock's range): edges, median period
 *   and frequency from it.
 * The estimates ask without edge times (`cap: 0`, O2e): they show none, and up to 100 000 times of each direction
 * kept in the core's and the page's job caches were about 1 MB on each side for gen-10M-4ch's A–B (B-MEM over its
 * budget). The counter (EdgeCounter.tsx), whose "Copy edge times" needs them, asks with the default cap. While the
 * job runs the numbers are gone and the busy note says what runs and how far it is.
 */
import type { EdgeResult, EdgeThreshold } from '../../lib/plotter/edges';
import { formatEng, type CursorState, type FigureConfig } from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import css from '../../styles/PlotterEdges.module.css';
import JobBusy, { JobCancelled } from './JobBusy';
import { useAnalysisRange } from './useAnalysisResults';
import { jobSpec, useHostJobsProgress, type JobSpec } from './useHostJob';
import type { PlotHostLink } from './usePlotHost';
import '../../lib/ui/i18nRegister/plotterEdges';

/** The job spec of the edge counter on `tr` over `range` (shared by the counter, the estimates and the eye's UI);
 * `cap` the most edge times of each direction returned (absent: `EDGE_TIMES_CAP`; 0: none). */
export function edgesSpec(link: PlotHostLink, tr: PageTrace | null, range: [number | null, number | null] | null, threshold: EdgeThreshold, cap?: number): JobSpec | null {
  return tr && tr.kind === 'analog' ? jobSpec(link, 'edges', tr, range, { params: { edges: cap === undefined ? { threshold } : { threshold, cap } } }) : null;
}

/** The frequency unit of an X unit (Hz for seconds). */
export function freqUnitOf(xUnit: string): string {
  return xUnit === 's' ? 'Hz' : xUnit ? `1/${xUnit}` : '';
}

const AUTO: EdgeThreshold = { kind: 'auto' };

interface EdgeEstimatesProps {
  plotHost: PlotHostLink;
  trace: PageTrace | null;
  variant: 'stats' | 'ab';
  /** The Statistics tab's range (variant `stats`). */
  range?: [number | null, number | null] | null;
  figure: FigureConfig;
  cursors: CursorState;
  xUnit: string;
}

export default function EdgeEstimates({ plotHost, trace, variant, range = null, figure, cursors, xUnit }: EdgeEstimatesProps) {
  const { t } = useI18n();
  const abRange = useAnalysisRange(figure, cursors, 'cursors');
  const analog = trace && trace.kind === 'analog' ? trace : null;
  const on = !!analog && (variant === 'stats' || cursors.enabled);
  const specs = [on ? edgesSpec(plotHost, analog, variant === 'ab' ? abRange : range, AUTO, 0) : null];
  const { values, progress, states, retry } = useHostJobsProgress<EdgeResult>(plotHost, specs);
  if (!on || !analog) return null;
  const r = values[0];
  const busy = r === undefined;
  const freqUnit = freqUnitOf(xUnit);
  const median = r?.period?.median ?? null;
  const freq = median !== null && median > 0 ? 1 / median : null;
  const fmt = (v: number | null, u: string) => (v === null || !Number.isFinite(v) ? '—' : formatEng(v, u));
  const tile = (key: string, label: string, val: string) => (
    <div className={`${styles.metricTile} ${val === '—' ? styles.metricTileDim : ''}`} key={key} data-edge={key}>
      <div className={styles.metricLabel}>{label}</div>
      <div className={styles.metricValue}>{val}</div>
    </div>
  );
  return (
    <div
      className={css.estimates}
      data-testid={`plotter-edges-est-${variant}`}
      aria-busy={busy}
      data-state={busy ? 'busy' : r ? 'done' : states[0] === 'cancelled' ? 'cancelled' : 'failed'}
      data-rising={r?.rising ?? ''}
      data-falling={r?.falling ?? ''}
      data-periods={r?.periods ?? ''}
      data-median={median ?? ''}
      data-freq={freq ?? ''}
    >
      <div className={css.estTitle}>{t(variant === 'ab' ? 'plotter.edges.estAB' : 'plotter.edges.estStats')}</div>
      {busy ? (
        <JobBusy what={t('plotter.edges.busy', { trace: analog.config.label })} progress={progress[0]} testId={`plotter-edges-est-${variant}-busy`} />
      ) : !r && states[0] === 'cancelled' ? (
        <JobCancelled what={t('plotter.edges.busy', { trace: analog.config.label })} onRetry={() => retry(specs[0])} testId={`plotter-edges-est-${variant}-busy-cancelled`} />
      ) : !r ? (
        <div className={css.note}>{t('plotter.edges.failed')}</div>
      ) : !r.levels ? (
        <div className={css.note}>{t('plotter.edges.noSamples')}</div>
      ) : (
        <div className={styles.metricsGrid}>
          {tile('edges', t('plotter.edges.estEdges'), `${r.rising} / ${r.falling}`)}
          {variant === 'ab' && tile('period', t('plotter.edges.estPeriod'), fmt(median, xUnit))}
          {tile('freq', t('plotter.edges.estFreq'), fmt(freq, freqUnit))}
          {variant === 'stats' && tile('duty', t('plotter.edges.duty'), r.dutyCyclePct === null ? '—' : `${r.dutyCyclePct.toFixed(2)} %`)}
        </div>
      )}
    </div>
  );
}
