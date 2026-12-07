import { jobSpec, placeJob, useHostJobsProgress, type PlaceJob } from './useHostJob';
import { rateTiles, type AxisTiming } from '../../lib/plotter/rate';
import { formatEng } from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { TFunc } from '../../lib/ui/i18n';
import type { PlotHostLink } from './usePlotHost';
import '../../lib/ui/i18nRegister/plotterFit';

/**
 * A trace's sampling rate (O1a item 2) on the Stats tab, as the first tiles of its grid (owner, 2026-12-07: the line
 * it was before was barely noticeable): "Sample rate" 1.25 GS/s and "Sample step" 800 ps for a uniform time axis,
 * else "Average rate" and "Step" (min – max) with the note "The samples are not evenly spaced." under the grid. The
 * spacing is the data core's `timing` analysis (a sliced scan kept per time array; a uniform axis at once), through
 * the page's job cache with its busy state (O3: `job` for `JobStatus`).
 */
export function useTraceRate(plotHost: PlotHostLink, trace: PageTrace | null, on: boolean): { job: PlaceJob; timing: AxisTiming | null | undefined } {
  const analog = on && trace?.kind === 'analog' ? trace : null;
  const specs = [jobSpec(plotHost, 'timing', analog, null)];
  const jr = useHostJobsProgress<AxisTiming>(plotHost, specs);
  return { job: placeJob(jr, specs, 0), timing: analog ? jr.values[0] : null };
}

/** The rate tiles (id, label, value) of a finished `timing` job; one "—" rate tile with too few samples. */
export function rateTileList(t: TFunc, tm: AxisTiming | null, xUnit: string): { uniform: boolean; tiles: Array<{ id: 'rate' | 'step'; label: string; value: string }> } {
  const r = rateTiles(tm, xUnit, formatEng);
  if (!r) return { uniform: true, tiles: [{ id: 'rate', label: t('plotter.fitY.tileRate'), value: '—' }] };
  return {
    uniform: r.uniform,
    tiles: [
      { id: 'rate', label: t(r.uniform ? 'plotter.fitY.tileRate' : 'plotter.fitY.tileAvgRate'), value: r.rate },
      { id: 'step', label: t(r.uniform ? 'plotter.fitY.tileStep' : 'plotter.fitY.tileStepRange'), value: r.step },
    ],
  };
}
