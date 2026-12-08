/**
 * L8a: what the results show, per source: the accepted pair's differential first (design.md: for a pair the
 * differential, then P and N), then each log, with its name, colour, linearity table, runs used, readings used and the
 * spread of each code's level over the runs. The tiles, the charts and the Codes tab all take these.
 */
import { OKABE_ITO } from '../../lib/inl/chart/theme';
import type { ArchResult } from '../../lib/inl/arch';
import type { BitWeightResult } from '../../lib/inl/bitweights';
import type { CodeSpread, LinearityResult, LinearityTable, PairLinearity } from '../../lib/inl/linearityTypes';
import { logColour, logName, shownPair } from './LogsPanel';
import type { InlSession } from './useInlSession';

export const PAIR_SOURCE = 'pair';

export interface ResultSource {
  /** `pair` or the log's id. */
  id: string;
  /** The log a pick from this source belongs to (P's for the pair). */
  log: string;
  name: string;
  colour: string;
  table: LinearityTable;
  lin: LinearityResult | null;
  runsUsed: number | null;
  runsAll: number | null;
  readings: number;
  spread: Map<number, CodeSpread>;
  /** Pair only: matched in time or pooled separately, and the common mode's median. */
  matched?: boolean;
  cm?: number;
  pn?: [string, string];
  /** Pair only (L8b): P, N, N on P's codes, the differential and the common mode, and P's and N's colours. */
  pairLin?: PairLinearity;
  pnColours?: [string, string];
  /** L13b: the bit weights and the architecture view (the pair's of its differential; null when not computed). */
  bw: BitWeightResult | null;
  arch: ArchResult | null;
}

function readingsOf(table: LinearityTable): number {
  let n = 0;
  for (const lv of table.levels) n += lv.readings;
  return n;
}

function spreadOf(lin: LinearityResult | null): Map<number, CodeSpread> {
  return new Map((lin?.spread ?? []).map((q) => [q.code, q]));
}

export function resultSources(x: InlSession): ResultSource[] {
  const out: ResultSource[] = [];
  const logs = x.logs?.logs ?? [];
  const sp = x.candidate ? null : shownPair(x);
  const pl = sp?.pa.linearity.value?.linearity ?? null;
  const colourOf = (log: (typeof logs)[number]) => logColour(x.edit, log, logs.indexOf(log));
  if (sp && pl?.differential) {
    const lin = pl.settings.differential === 'matched' ? pl.matched : null;
    out.push({
      id: PAIR_SOURCE, log: sp.p.id, name: `${logName(x.edit, sp.p)} − ${logName(x.edit, sp.n)}`, colour: OKABE_ITO[2], table: pl.differential, lin,
      runsUsed: lin ? lin.runs.filter((r) => r.included).length : null, runsAll: lin ? lin.runs.length : null, readings: readingsOf(pl.differential),
      spread: spreadOf(lin), matched: pl.settings.differential === 'matched', cm: pl.commonMode?.median, pn: [logName(x.edit, sp.p), logName(x.edit, sp.n)],
      pairLin: pl, pnColours: [colourOf(sp.p), colourOf(sp.n)], bw: sp.pa.linearity.value?.bitWeights ?? null, arch: sp.pa.linearity.value?.arch ?? null,
    });
  }
  for (const la of x.result?.logs ?? []) {
    const lin = la.linearity.value?.linearity ?? null;
    if (!lin) continue;
    const log = logs.find((l) => l.id === la.log);
    out.push({
      id: la.log, log: la.log, name: log ? logName(x.edit, log) : la.name, colour: log ? logColour(x.edit, log, logs.indexOf(log)) : OKABE_ITO[0], table: lin.table, lin,
      runsUsed: lin.runs.filter((r) => r.included).length, runsAll: lin.runs.length, readings: readingsOf(lin.table), spread: spreadOf(lin),
      bw: la.linearity.value?.bitWeights ?? null, arch: la.linearity.value?.arch ?? null,
    });
  }
  return out;
}

/** The source shown: the chosen one while it exists, else the pair's differential, else the first log. */
export function shownSource(sources: readonly ResultSource[], chosen: string | null): ResultSource | null {
  return sources.find((q) => q.id === chosen) ?? sources[0] ?? null;
}
