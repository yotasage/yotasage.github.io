/**
 * L8a: what the results show, per source: the accepted pair's differential first (design.md: for a pair the
 * differential, then P and N), then each log, with its name, colour, linearity table, runs used, readings used and the
 * spread of each code's level over the runs. The tiles, the charts and the Codes tab all take these.
 */
import { OKABE_ITO } from '../../lib/inl/chart/theme';
import type { ArchResult } from '../../lib/inl/arch';
import type { BitWeightResult } from '../../lib/inl/bitweights';
import type { CodeSpread, LinearityResult, LinearityTable, PairLinearity } from '../../lib/inl/linearityTypes';
import type { DriftResult } from '../../lib/inl/drift';
import type { AuxResult } from '../../lib/inl/reference';
import type { Run } from '../../lib/inl/levelTypes';
import type { PairResult } from '../../lib/inl/pairTypes';
import type { LevelUnit } from '../../lib/inl/unitWords';
import { linksOf, refChip } from './links';
import { driftOf } from './stageEdit';
import { acceptedPairs, logColour, logName, shownPair } from './logLook';
import type { InlSession } from './useInlSession';

export const PAIR_SOURCE = 'pair';

/** The differentials' colours: the first pair's, then the further ones'. */
export const PAIR_COLOURS = [OKABE_ITO[2], '#9c36b5', '#c2410c', '#5c7c0f', '#0c8599', '#e64980', '#364fc7', '#846358'] as const;

export interface ResultSource {
  /** The pair's id (`pair`, or K24c, BL251: a further pair's own: `isPairId`) or the log's id. */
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
  /** Pair only (K27d, BL804): the logs did not meet in time (`pairUnmet`), so its figures may set different codes together. */
  unmet?: boolean;
  cm?: number;
  pn?: [string, string];
  /** Pair only (K24c): P's and N's log ids. */
  pnLogs?: [string, string];
  /** Pair only (L8b): P, N, N on P's codes, the differential and the common mode, and P's and N's colours. */
  pairLin?: PairLinearity;
  pnColours?: [string, string];
  /** L13b: the bit weights and the architecture view (the pair's of its differential; null when not computed). */
  bw: BitWeightResult | null;
  /** Pair only (K9, BL290): P's and N's own bit weights, for the Bits chart's P and N side by side (set by MoreChart.tsx,
   *  off the first load). */
  pnBw?: [BitWeightResult | null, BitWeightResult | null];
  arch: ArchResult | null;
  /** L12b: the joint drift model (null when not computed), whether its table is the one shown (`table`, `lin`), the
   *  table it replaced or that replaces it as the faint comparison, the runs on the log's clock (P's for the pair), the
   *  auxiliary fit and the reference's chip ("A ÷ R"). */
  drift: DriftResult | null;
  driftShown: boolean;
  other: LinearityTable | null;
  runList: Run[];
  aux: AuxResult | null;
  chip: string | null;
  /** K24b (BL297): `V/V` when its levels are a ratio to a reference (absent: volts). */
  unit?: LevelUnit;
}

/**
 * K27d (BL804): whether a pair's figures rest on visits that do not belong together: the edges did not match and no clock
 * is typed (matched in time), or fewer than 90 % of the visits paired in time follow one relation of the levels. Pooled
 * separately with nothing overlapping in time needs neither.
 */
export const pairUnmet = (pr: PairResult, matched: boolean): boolean =>
  (matched && pr.fit.method === 'header' && !pr.fit.known && !pr.settings.useClock) || (pr.relation.share < 0.9 && (matched || pr.relation.pairs > 0));

/** K7p (BL285): the pair's Averaging reads its differential's Allan curves (`diffAllan`, P − N of the paired readings). */
const diffArch = (a: ArchResult | null): ArchResult | null => (a && !a.allan && a.diffAllan ? { ...a, allan: a.diffAllan } : a);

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
  const colourOf = (log: (typeof logs)[number]) => logColour(x.edit, log, logs.indexOf(log));
  const useDrift = driftOf(x.edit.stages).use;
  // L12b: with the drift model chosen, its corrected table is the one shown and the pooled one the comparison.
  const swap = (lin: LinearityResult | null, drift: DriftResult | null) => {
    const shown = useDrift && !!drift && !!lin;
    return { lin: shown ? drift!.linearity : lin, other: drift && lin ? (shown ? lin.table : drift.linearity.table) : null, driftShown: shown };
  };
  const chipOf = (id: string): string | null => {
    const r = linksOf(x.edit.links, id).reference;
    const a = logs.find((l) => l.id === id);
    const b = r ? logs.find((l) => l.id === r.log) : undefined;
    return r && a && b ? refChip(logName(x.edit, a), logName(x.edit, b), r.mode) : null;
  };
  // K24c (BL251): every accepted pair's differential, before the logs.
  acceptedPairs(x).forEach(({ id }, k) => {
    const sp = shownPair(x, id);
    const pl = sp?.pa.linearity.value?.linearity ?? null;
    if (!sp || !pl?.differential) return;
    const drift = sp.pa.linearity.value?.drift ?? null;
    const sw = swap(pl.settings.differential === 'matched' ? pl.matched : null, drift);
    const lin = sw.lin;
    const pLevels = x.result?.logs.find((a) => a.log === sp.p.id)?.levels.value;
    out.push({
      id, pnLogs: [sp.p.id, sp.n.id], log: sp.p.id, name: `${logName(x.edit, sp.p)} − ${logName(x.edit, sp.n)}`, colour: PAIR_COLOURS[k % PAIR_COLOURS.length], table: sw.driftShown ? lin!.table : pl.differential, lin,
      drift, driftShown: sw.driftShown, other: sw.other, runList: pLevels?.runs ?? [], aux: null, chip: null, unit: pl.n.unit ? pl.p.unit : undefined,
      runsUsed: lin ? lin.runs.filter((r) => r.included).length : null, runsAll: lin ? lin.runs.length : null, readings: readingsOf(pl.differential),
      spread: spreadOf(lin), matched: pl.settings.differential === 'matched', unmet: !!sp.pa.pair.value && pairUnmet(sp.pa.pair.value, pl.settings.differential === 'matched'), cm: pl.commonMode?.median, pn: [logName(x.edit, sp.p), logName(x.edit, sp.n)],
      pairLin: pl, pnColours: [colourOf(sp.p), colourOf(sp.n)], bw: sp.pa.linearity.value?.bitWeights ?? null, arch: diffArch(sp.pa.linearity.value?.arch ?? null),
    });
  });
  for (const la of x.result?.logs ?? []) {
    const base = la.linearity.value?.linearity ?? null;
    if (!base) continue;
    const drift = la.linearity.value?.drift ?? null;
    const sw = swap(base, drift);
    const lin = sw.lin!;
    const log = logs.find((l) => l.id === la.log);
    out.push({
      drift, driftShown: sw.driftShown, other: sw.other, runList: la.levels.value?.runs ?? [], aux: la.linearity.value?.aux ?? null, chip: chipOf(la.log), unit: base.unit,
      id: la.log, log: la.log, name: log ? logName(x.edit, log) : la.name, colour: log ? logColour(x.edit, log, logs.indexOf(log)) : OKABE_ITO[0], table: lin.table, lin,
      runsUsed: lin.runs.filter((r) => r.included).length, runsAll: lin.runs.length, readings: readingsOf(lin.table), spread: spreadOf(lin),
      bw: la.linearity.value?.bitWeights ?? null, arch: la.linearity.value?.arch ?? null,
    });
  }
  return out;
}

/** K24c (BL251): the pair a chart of a pair's own is about: the source itself, else the pair its log is in, else the first. */
export const pairSource = (sources: readonly ResultSource[], source: ResultSource | null): ResultSource | undefined => {
  const pairs = sources.filter((q) => q.pnLogs);
  return pairs.find((q) => q.id === source?.id) ?? pairs.find((q) => !!source && q.pnLogs!.includes(source.id)) ?? pairs[0];
};

/** The source shown: the chosen one while it exists, else the pair's differential, else the first log. */
export function shownSource(sources: readonly ResultSource[], chosen: string | null): ResultSource | null {
  // L12b: by default the first with at least two codes (a temperature or code log opened beside has one level or none).
  return sources.find((q) => q.id === chosen) ?? sources.find((q) => q.table.levels.length >= 2) ?? sources[0] ?? null;
}

/** K24b (BL297): the unit of an analysed log's levels (`V/V` as a ratio to its reference; undefined: volts). */
export const logUnit = (x: InlSession, log: string): LevelUnit | undefined => x.result?.logs.find((a) => a.log === log)?.linearity.value?.linearity.unit;
