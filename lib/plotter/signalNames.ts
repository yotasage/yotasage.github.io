/**
 * The formula catalog's channel names (`c1`, `c2`, … order), from metadata only. Apart from worker/studioJobs.ts
 * (which re-exports it) so the page can name the chips without loading the array work (P5).
 */

import type { PlotDataset } from './data/dataset';

/** The names of the catalog's channels in `c1`, `c2`, … order (FormulaChips); metadata only. */
export function signalNames(datasets: ReadonlyArray<{ runLabel: string; channels: ReadonlyArray<Omit<PlotDataset['channels'][number], 'values'>> }>): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  let colIdx = 1;
  for (const ds of datasets) {
    for (const ch of ds.channels) {
      seen.add(`c${colIdx++}`);
      const uniqueKey = datasets.length > 1 ? `${ch.name}_${ds.runLabel.replace(/[^a-zA-Z0-9]/g, '')}` : ch.name;
      const key = seen.has(ch.name) ? uniqueKey : ch.name;
      seen.add(key);
      seen.add(key.toLowerCase());
      names.push(key);
    }
  }
  return names;
}
