import { useEffect, useState } from 'react';
import { rateLine, type AxisTiming } from '../../lib/plotter/rate';
import { formatEng } from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/PlotterStudio.module.css';
import type { PlotHostLink } from './usePlotHost';
import '../../lib/ui/i18nRegister/plotterFit';

type Key = Parameters<ReturnType<typeof useI18n>['t']>[0];

/**
 * A trace's sampling rate (O1a item 2), on the Stats tab: "Sample rate 1.25 GS/s (step 800 ps)" for a uniform time
 * axis, else the average rate with the smallest and largest step and a note that the samples are not evenly spaced.
 * The spacing is the data core's `timing` analysis (a sliced scan kept per time array; a uniform axis at once).
 */
export default function TraceRate({ plotHost, trace, xUnit }: { plotHost: PlotHostLink; trace: PageTrace | null; xUnit: string }) {
  const { t } = useI18n();
  const [tm, setTm] = useState<{ id: string; v: AxisTiming | null } | null>(null);
  const id = trace?.kind === 'analog' ? trace.config.id : null;
  const ds = trace?.config.datasetId ?? '';
  useEffect(() => {
    if (!id) return;
    const job = plotHost.analyse({ kind: 'timing', traceId: id, range: null }, ds);
    let live = true;
    job.result.then((v) => live && setTm({ id, v: v as AxisTiming | null }), () => live && setTm({ id, v: null }));
    return () => {
      live = false;
      job.cancel();
    };
  }, [plotHost, id, ds, trace?.length]);
  if (!id || tm?.id !== id) return null;
  const line = rateLine(tm.v, xUnit, formatEng);
  return (
    <div className={styles.rateLine} data-testid="plotter-stats-rate" data-uniform={tm.v?.uniform ? '1' : '0'}>
      {line ? t(line.key as Key, line.params) : t('plotter.fitY.rateNone')}
      {line && !tm.v?.uniform && <span className={styles.rateNote}> {t('plotter.fitY.uneven')}</span>}
    </div>
  );
}
