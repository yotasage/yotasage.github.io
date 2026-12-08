/**
 * L13b: a hint's link to the chart it rests on (lib/inl/hintWords.ts `HintTarget`): the Notes tab asks, ResultCharts
 * listens and shows the tab (with the Bits change view or the polynomial overlay when the hint is about them); the code
 * is picked through the page's own pick.
 */
import type { HintTarget } from '../../lib/inl/hintWords';

const listeners = new Set<(g: HintTarget) => void>();

export function requestChart(g: HintTarget): void {
  for (const l of listeners) l(g);
}

export function onChartRequest(l: (g: HintTarget) => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
