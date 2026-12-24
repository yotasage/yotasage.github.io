/**
 * A log's name and colour as the visitor set them (renamed in the Logs panel, a colour chosen), else its own name and
 * the palette's colour by its place, and the pair shown. Apart from LogsPanel.tsx (which re-exports them) so modules
 * without React, such as adcView.ts and resultSources.ts, read them without the panel and its styles (H1: the
 * headline's unit tests build the rail's rows from ResultTiles and adcView in Node).
 */
import type { LogInfo, PairAnalysis } from '../../lib/inl/worker/protocol';
import { LOG_COLOURS, THIRD_LOG } from './format';
import { linkedLogs } from './links';
import { FIRST_PAIR } from '../../lib/inl/pairLane';
import { pairKeyOf, SUGGESTED, type InlEditState, type InlSession, type PairRef } from './useInlSession';

export function logName(edit: InlEditState, log: LogInfo): string {
  return edit.names[log.id] ?? log.name;
}

export function logColour(edit: InlEditState, log: LogInfo, index: number): string {
  const c = edit.colours[log.id];
  if (typeof c === 'string') return c;
  const k = (c ?? index) % LOG_COLOURS.length;
  return c === undefined && k === 2 ? THIRD_LOG : LOG_COLOURS[k];
}

/** K24c (BL251): the logs in no accepted pair that could be in one (not another's reference, code or auxiliary log, nor an ADC's). */
export function freeLogs(x: InlSession): LogInfo[] {
  const logs = x.logs?.logs ?? [];
  const used = new Set<string>([...linkedLogs(x.edit.links, new Set(logs.map((l) => l.id))).keys(), ...(x.adc?.ids ?? []), ...acceptedPairs(x).flatMap((q) => q.key.split('|'))]);
  return logs.filter((l) => !used.has(l.id));
}

/** K24c (BL251): the pairs analysed, the accepted ones first (a state made with one pair only has just that). */
export const pairsOf = (x: InlSession): readonly PairRef[] => x.pairs ?? (x.pairKey ? [{ id: x.candidate ? SUGGESTED : FIRST_PAIR, key: x.pairKey, candidate: x.candidate }] : []);
/** The accepted ones. */
export const acceptedPairs = (x: InlSession): readonly PairRef[] => pairsOf(x).filter((q) => !q.candidate);

/** The pair shown (accepted, or the suggestion being tried) with its logs: the first, or (BL251) the one with this source id. */
export function shownPair(x: InlSession, id?: string): { pa: PairAnalysis; p: LogInfo; n: LogInfo } | null {
  const key = id === undefined ? x.pairKey : pairsOf(x).find((q) => q.id === id)?.key;
  if (!key || !x.result || !x.logs) return null;
  const pa = x.result.pairs.find((q) => pairKeyOf(q.p, q.n) === key);
  const p = x.logs.logs.find((l) => l.id === pa?.p);
  const n = x.logs.logs.find((l) => l.id === pa?.n);
  return pa && p && n && pa.pair.value ? { pa, p, n } : null;
}
