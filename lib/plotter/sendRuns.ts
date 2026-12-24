/**
 * BL758: Send to FFT and families of runs. The X of a family goes back at every run start, so the record sent whole was
 * one signal with a jump back in time per run, at as many times the real rate as it has runs. A send takes **one run**:
 * the one chosen in the Advanced dialog (kept for the file while the page is open), else the first run shown. Its name
 * stands in the menu item, the tooltip, the dialog, the toast and the FFT tool's own note ("V(out) (r=1k)").
 */
import type { SweepInfo } from '../waveforms/spiceSweep';
import { runsMatch } from './alignRuns';
import { isFamily, runName, type SweepView } from './sweepView';

/** The run a send takes: `pick` when it is shown, else the first shown one (the first of all when every run is hidden). */
export function sendRunOf(sw: SweepInfo, view: SweepView | undefined, pick?: number | null): number {
  const hidden = new Set(view?.hidden ?? []);
  if (typeof pick === 'number' && sw.runs[pick] && !hidden.has(pick)) return pick;
  const first = sw.runs.findIndex((_, k) => !hidden.has(k));
  return first < 0 ? 0 : first;
}

/** What a trace is called in a send: a family's with the run. */
export const sendName = (label: string, sw: SweepInfo | undefined, run: number): string => (isFamily(sw) ? `${label} (${runName(sw, run)})` : label);

/** True when the families among the traces have the same runs, so one run of each goes together. */
export function sendRunsAgree(sweeps: readonly (SweepInfo | undefined)[]): boolean {
  const fams = sweeps.filter(isFamily);
  return fams.every((f) => runsMatch(fams[0], f));
}
