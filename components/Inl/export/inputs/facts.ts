/**
 * E2a (D83, for E1's catalogue lib/inl/exportTab/catalog.ts): what each source of the session can give, as
 * `SourceFacts`, with the `SourceRef` a figure keeps (kind, id, name and the log's SHA-256 when it is one file), so
 * `kindsFor(facts)` lists every kind available or disabled with its reason. The DAC sources (the pair's differential
 * first, then each log) follow ResultCharts' rules for the tabs it offers, the ADC logs AdcBox's, the Sweep the lanes a
 * new Sweep figure draws (K25a), and each DAC log with found steps a settling chart; K19c (BL478): the theory's figures
 * last, always. Plain TypeScript, no React.
 */
import { pooledRunsSource } from '../../../../lib/inl/chart/compareData';
import { NO_FACTS, type SourceFacts } from '../../../../lib/inl/exportTab/catalog';
import { PAIR_ID, THEORY_ID, type SourceRef } from '../../../../lib/inl/exportTab/doc';
import type { AdcShown } from '../../adcView';
import { logName } from '../../logLook';
import { laneMetas, sweepLanes } from '../../overviewLanes';
import { PAIR_SOURCE, type ResultSource } from '../../resultSources';
import type { InlSession } from '../../useInlSession';

export interface SourceEntry {
  ref: SourceRef;
  facts: SourceFacts;
}

/** The id and name of the Sweep's and the settling chart's source refs when they are not a log's. */
export const SWEEP_ID = 'sweep';

/** K25a (BL497): the pair's lanes of a new Sweep figure (figureInput.ts `sweepTraces` of its default options). */
const FIGURE_LANES = Object.freeze({ diff: true, p: false, n: false, cm: false });

/** K19c (BL478): the theory's figures, one source always there, last (Add figure ▾ lists its group under every source). */
export const THEORY_ENTRY: SourceEntry = Object.freeze({ ref: Object.freeze({ kind: 'theory', id: THEORY_ID, name: 'Theory', sha256: null }), facts: Object.freeze({ ...NO_FACTS, kind: 'theory' }) }) as SourceEntry;

/** K27c (BL705): the runs with results of their own; a pair pooled separately has each P run less its paired N run, as the page's Runs
 *  and Up/down draw it. */
const runsOf = (s: ResultSource): number => (s.lin ?? (s.pairLin ? pooledRunsSource(s.pairLin) : null))?.runs.length ?? 0;

/** Every source of the session with its facts: the DAC sources in `sources`' order, the ADC logs, the Sweep (when
 *  any log is open) and a settling chart per DAC log with steps. */
export function sourceFacts(x: InlSession, sources: readonly ResultSource[], adc: readonly AdcShown[]): SourceEntry[] {
  const logs = x.logs?.logs ?? [];
  const parts = x.logs?.parts ?? [];
  // The log's SHA-256 when it is one file (a figure of a log of several files is matched by name alone).
  const shaOf = (id: string): string | null => {
    const l = logs.find((q) => q.id === id);
    if (!l || l.parts.length !== 1) return null;
    return parts.find((p) => p.id === l.parts[0])?.sha256 ?? null;
  };
  const out: SourceEntry[] = [];
  const n = sources.length;
  for (const s of sources) {
    const pair = s.id === PAIR_SOURCE;
    out.push({
      ref: { kind: 'dac', id: pair ? PAIR_ID : s.id, name: s.name, sha256: pair ? null : shaOf(s.id) },
      facts: {
        ...NO_FACTS, kind: 'dac', pair: pair && !!s.pairLin, codes: s.table.levels.length, runs: runsOf(s), sources: n,
        driftModel: !!s.drift, auxiliary: !!s.aux?.codes.some((c) => c.points.length), bits: !!s.bw?.combined, allan: !!s.arch?.allan?.codes.length,
      },
    });
  }
  for (const a of adc) {
    const r = a.result;
    out.push({ ref: { kind: 'adc', id: a.id, name: a.name, sha256: shaOf(a.id) }, facts: { ...NO_FACTS, kind: 'adc', codes: r ? r.transitions.m : 0, adcMode: r ? r.mode : null } });
  }
  if (logs.length) {
    // K25a (BL497): the lanes a new Sweep figure draws, from the page's own lane list (overviewLanes.ts `sweepLanes`, as
    // `SweepRequests` asks them): a pair's A − B lane (its default) for P and N, then every other log with readings.
    const lanes = sweepLanes(x, laneMetas(x), FIGURE_LANES, (p, q) => `${p} ${q}`).filter((m) => m.n > 0).length;
    out.push({ ref: { kind: 'sweep', id: SWEEP_ID, name: 'Sweep', sha256: null }, facts: { ...NO_FACTS, kind: 'sweep', lanes } });
  }
  for (const la of x.result?.logs ?? []) {
    const steps = la.steps.value?.edges.length ?? 0;
    if (!steps) continue;
    const l = logs.find((q) => q.id === la.log);
    out.push({ ref: { kind: 'settling', id: la.log, name: l ? logName(x.edit, l) : la.name, sha256: shaOf(la.log) }, facts: { ...NO_FACTS, kind: 'settling', steps } });
  }
  out.push(THEORY_ENTRY);
  return out;
}
