/**
 * K12 (BL276): the result charts' tab and switches (the ±0.5 and ±1 LSB guides, Runs' difference view, Pair's side by
 * side) between ResultCharts, which holds them, and the page, which keeps them in the session file and puts a session's
 * back. ResultCharts publishes each change (`publishCharts`); the page reads them (`useChartsView`) and asks for a
 * session's (`applyCharts`), held until ResultCharts listens when it has not drawn yet.
 * K26a (BL589): also K9's Runs map on ±0.01 LSB (`map`) and the pair's P and N (`pn`: Bits side by side, K25a's Drift
 * model beside), kept with the others in the session file and, with them, in the settings link (`link`: a link's
 * switches put on without a chart tab; `chartsNow` for the link's writer).
 */
import { useSyncExternalStore } from 'react';

export interface ChartsView {
  chart: string;
  half: boolean;
  one: boolean;
  diff: boolean;
  side: boolean;
  map: boolean;
  pn: boolean;
}
/** The switches kept, in the order the session file and the link write them. */
export const CHART_SWITCHES = ['half', 'one', 'diff', 'side', 'map', 'pn'] as const;
export type ChartsAsk = Partial<Record<'chart' | 'link' | (typeof CHART_SWITCHES)[number], unknown>>;

let now: ChartsView | null = null;
const subs = new Set<() => void>();
let apply: ((v: ChartsAsk) => void) | null = null;
let held: ChartsAsk | null = null;

export function publishCharts(v: ChartsView): void {
  if (now && now.chart === v.chart && CHART_SWITCHES.every((k) => now![k] === v[k])) return;
  now = v;
  for (const f of subs) f();
}

const sub = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
export const useChartsView = (): ChartsView | null => useSyncExternalStore(sub, () => now, () => null);
/** K26a (BL589): the switches on now (for the settings link). */
export const chartsNow = (): ChartsView | null => now;

/** A session's chart tab and switches, put on the charts now or when they listen. */
export function applyCharts(v: ChartsAsk): void {
  if (apply) apply(v);
  else held = v;
}

/** ResultCharts' listener (null when it goes); a held ask is given at once. */
export function onApplyCharts(f: ((v: ChartsAsk) => void) | null): void {
  apply = f;
  if (f && held) {
    f(held);
    held = null;
  }
}
