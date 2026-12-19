/**
 * K12 (BL276): the result charts' tab and switches (the ±0.5 and ±1 LSB guides, Runs' difference view, Pair's side by
 * side) between ResultCharts, which holds them, and the page, which keeps them in the session file and puts a session's
 * back. ResultCharts publishes each change (`publishCharts`); the page reads them (`useChartsView`) and asks for a
 * session's (`applyCharts`), held until ResultCharts listens when it has not drawn yet.
 */
import { useSyncExternalStore } from 'react';

export interface ChartsView {
  chart: string;
  half: boolean;
  one: boolean;
  diff: boolean;
  side: boolean;
}
export type ChartsAsk = Partial<Record<'chart' | 'half' | 'one' | 'diff' | 'side', unknown>>;

let now: ChartsView | null = null;
const subs = new Set<() => void>();
let apply: ((v: ChartsAsk) => void) | null = null;
let held: ChartsAsk | null = null;

export function publishCharts(v: ChartsView): void {
  if (now && now.chart === v.chart && now.half === v.half && now.one === v.one && now.diff === v.diff && now.side === v.side) return;
  now = v;
  for (const f of subs) f();
}

const sub = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
export const useChartsView = (): ChartsView | null => useSyncExternalStore(sub, () => now, () => null);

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
