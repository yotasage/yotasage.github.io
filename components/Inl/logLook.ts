/**
 * A log's name and colour as the visitor set them (renamed in the Logs panel, a colour chosen), else its own name and
 * the palette's colour by its place, and the pair shown. Apart from LogsPanel.tsx (which re-exports them) so modules
 * without React, such as adcView.ts and resultSources.ts, read them without the panel and its styles (H1: the
 * headline's unit tests build the rail's rows from ResultTiles and adcView in Node).
 */
import type { LogInfo, PairAnalysis } from '../../lib/inl/worker/protocol';
import { LOG_COLOURS } from './format';
import { pairKeyOf, type InlEditState, type InlSession } from './useInlSession';

export function logName(edit: InlEditState, log: LogInfo): string {
  return edit.names[log.id] ?? log.name;
}

export function logColour(edit: InlEditState, log: LogInfo, index: number): string {
  const c = edit.colours[log.id];
  return typeof c === 'string' ? c : LOG_COLOURS[(c ?? index) % LOG_COLOURS.length];
}

/** The pair shown (accepted, or the suggestion being tried) with its logs. */
export function shownPair(x: InlSession): { pa: PairAnalysis; p: LogInfo; n: LogInfo } | null {
  if (!x.pairKey || !x.result || !x.logs) return null;
  const pa = x.result.pairs.find((q) => pairKeyOf(q.p, q.n) === x.pairKey);
  const p = x.logs.logs.find((l) => l.id === pa?.p);
  const n = x.logs.logs.find((l) => l.id === pa?.n);
  return pa && p && n && pa.pair.value ? { pa, p, n } : null;
}
