/**
 * N5: the dock's table of the histogram's traces (Measurements tab, Histogram mode): mean, σ (n − 1), min, max and count
 * of each whole trace (of a family of runs: over the shown runs, as the histogram counts, BL769), from the data core's `stats` job (computeStats over the record, the numbers the plot's mean and
 * ±σ markers are drawn at: histMulti.ts `histStats` computes them the same way). Each row shows its job running
 * (JobBusy, O3) in place of its numbers. Loaded with the dock's histogram only (lazy.tsx).
 */
import { formatEng, type FigureConfig } from '../../lib/plotter/types';
import { histBinCount } from '../../lib/plotter/histMulti';
import { pickModeTraces } from '../../lib/plotter/modeTraces';
import { isFamily } from '../../lib/plotter/sweepView';
import type { StatsResult } from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { useI18n } from '../../lib/ui/i18n';
import css from '../../styles/PlotterMulti.module.css';
import JobBusy from './JobBusy';
import { jobSpec, useHostJobsProgress } from './useHostJob';
import type { PlotHostLink } from './usePlotHost';
import '../../lib/ui/i18nRegister/plotterMulti';

export interface HistStatsTableProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  figure: FigureConfig;
}

export default function HistStatsTable({ plotHost, traces, figure }: HistStatsTableProps) {
  const { t } = useI18n();
  const shown = pickModeTraces(traces, figure).filter((tr) => tr.kind === 'analog');
  const specs = shown.map((tr) => jobSpec(plotHost, 'stats', tr, null, isFamily(tr.sweep) ? { params: { sweep: {} } } : {}));
  const jr = useHostJobsProgress<StatsResult>(plotHost, specs);
  if (shown.length === 0) return null;
  return (
    <div className={css.box} data-testid="plotter-hist-stats">
      <div className={css.title}>{t('plotter.multi.statsTitle')}</div>
      <div className={css.scroll}>
        <table className={css.table}>
          <thead>
            <tr>
              <th scope="col">{t('plotter.multi.trace')}</th>
              <th scope="col">{t('plotter.multi.mean')}</th>
              <th scope="col">{t('plotter.multi.std')}</th>
              <th scope="col">{t('plotter.multi.min')}</th>
              <th scope="col">{t('plotter.multi.max')}</th>
              <th scope="col">{t('plotter.multi.count')}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((tr, i) => {
              const s = jr.values[i];
              const unit = tr.config.unit ?? '';
              return (
                <tr
                  key={tr.config.id}
                  data-testid={`plotter-hist-stats-${tr.config.id}`}
                  data-mean={s ? s.mean : ''}
                  data-std={s ? s.std : ''}
                  data-min={s ? s.min : ''}
                  data-max={s ? s.max : ''}
                  data-count={s ? s.count : ''}
                >
                  <th scope="row">
                    <span className={css.swatch} style={{ background: tr.config.color }} aria-hidden="true" />
                    {tr.config.label}
                  </th>
                  {s ? (
                    <>
                      <td>{formatEng(s.mean, unit)}</td>
                      <td>{formatEng(s.std, unit)}</td>
                      <td>{formatEng(s.min, unit)}</td>
                      <td>{formatEng(s.max, unit)}</td>
                      <td>{s.count.toLocaleString()}</td>
                    </>
                  ) : (
                    <td colSpan={5}>
                      {s === undefined ? <JobBusy what={t('plotter.multi.computing', { trace: tr.config.label })} progress={jr.progress[i]} testId={`plotter-hist-stats-busy-${tr.config.id}`} /> : '—'}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className={css.note}>{t('plotter.multi.statsNote', { bins: histBinCount(figure.histogram.bins) })}</p>
    </div>
  );
}
