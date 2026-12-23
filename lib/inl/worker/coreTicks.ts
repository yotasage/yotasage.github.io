// The stage jobs of the analysis core as `Tick` generators (moved out of core.ts in K4): the steps stage, the pairs
// stage, and the linearity stage of a log and of a pair, which since K4 (BL248) are sliced throughout: linearity, bit
// weights, the drift model and the records they read yield every few milliseconds (lib/inl/work.ts), so a long log's
// linearity no longer runs as one call of seconds. The results are the same to the last bit as the one-call forms.

import { allanOf, allanPlan, allanResult, analyseArchJob, analysePairArchJob, type AllanCurve, type AllanResult, type ArchResult, type ArchSettings } from '../arch';
import { analyseBitWeightsJob, type BitWeightResult, type BitWeightSettings } from '../bitweights';
import { analyseDriftJob, withTimesJob, type DriftResult, type DriftSettings } from '../drift';
import type { LevelSettings, LevelsResult } from '../levelTypes';
import type { LinkClockReport } from '../linkClock';
import { findLevelsJob } from '../levels';
import { analyseLinearityJob, analysePairLinearityJob, includeFn, levelRecordsJob, pairRecordsJob, runMeta } from '../linearity';
import type { LinearityResult, LinearitySettings, PairLinearity, PairLinearitySettings } from '../linearityTypes';
import type { PairProgress, PairResult, PairSettings, PairSide } from '../pairTypes';
import { pairAllanContext, pairAllanOf, pairAllanPlan } from '../pairAllan';
import { pairJob } from '../pairs';
import { auxiliaryFit, type AuxResult, type AuxSpec } from '../reference';
import { stepsJob } from '../steps';
import type { LogView, SampleMask, StepSettings, StepsProgress, StepsResult } from '../types';
import type { Work } from '../work';
import type { ProgressUnit, StageName } from './protocol';

/** A step's report: the stage, its log, its count and the share of this stage's work done. */
export interface Tick {
  stage: StageName;
  log: string | null;
  done: number;
  of: number;
  unit: ProgressUnit;
  /** Share of the current stage's work for this log, 0–1. */
  frac: number;
  /** The next step is one indivisible call: start it in a fresh slice. */
  heavy?: boolean;
}

/** A one-call step as ticks: a fresh slice for it, then its end. */
export function* once<T>(stage: StageName, log: string | null, of: number, unit: ProgressUnit, f: () => T): Generator<Tick, T, void> {
  yield { stage, log, done: 0, of, unit, frac: 0, heavy: true };
  const v = f();
  yield { stage, log, done: of, of, unit, frac: 1 };
  return v;
}

/** A sliced job (work.ts) as ticks, its share mapped onto [from, to] of the stage; the count is that share of `of`. */
export function* ticksOf<T>(stage: StageName, log: string | null, of: number, unit: ProgressUnit, job: Work<T>, from = 0, to = 1): Generator<Tick, T, void> {
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
    const frac = from + (to - from) * (r.value as number);
    yield { stage, log, done: Math.round(frac * of), of, unit, frac };
  }
}

function stepsFrac(p: StepsProgress): number {
  const f = p.total > 0 ? Math.min(1, p.done / p.total) : 0;
  switch (p.stage) {
    case 'noise': return 0.1 * f;
    case 'scan': {
      const k = Math.max(0, p.pass - 1);
      return 0.1 + 0.6 * (1 - 0.5 ** k) + 0.6 * 0.5 ** (k + 1) * f;
    }
    case 'segments': return 0.7 + 0.05 * f;
    case 'settling': return 0.75 + 0.05 * f;
    default: return 0.8 + 0.2 * f;
  }
}

export function* stepTicks(view: LogView, mask: SampleMask, settings: StepSettings, log: string): Generator<Tick, StepsResult, void> {
  const job = stepsJob(view, mask, settings);
  let frac = 0;
  for (;;) {
    const r = job.next();
    if (r.done) return r.value as StepsResult;
    frac = Math.max(frac, stepsFrac(r.value as StepsProgress));
    yield { stage: 'steps', log, done: Math.round(frac * view.n), of: view.n, unit: 'readings', frac };
  }
}

/** K25b (BL248): the levels stage's ticks, the sliced `findLevelsJob` in unit `visits` (a code log is linkTicks.ts's). */
export function levelTicks(log: string, steps: StepsResult, settings: Partial<LevelSettings>): Generator<Tick, LevelsResult, void> {
  return ticksOf('levels', log, steps.visits.length, 'visits', findLevelsJob(steps, settings));
}

/** The pairs stage's ticks: the clock vote's reference edges (unit `edges`, a wait of its own on the page), then P's visits paired. */
export function* pairTicks(p: PairSide, n: PairSide, settings: Partial<PairSettings>, log: string): Generator<Tick, PairResult, void> {
  const job = pairJob(p, n, settings);
  for (;;) {
    const r = job.next();
    if (r.done) return r.value as PairResult;
    const g = r.value as PairProgress;
    yield { stage: 'pairs', log, done: g.done, of: g.of, unit: g.phase === 'clock' ? 'edges' : 'visits', frac: g.frac };
  }
}

/** K24b (BL297): `lin` marked with its levels' unit (unchanged for volts). */
const inUnit = (lin: LinearityResult, unit: LogView['unit']): LinearityResult => (unit ? { ...lin, unit } : lin);

export interface LogLinearity { linearity: LinearityResult; bitWeights: BitWeightResult; arch: ArchResult; drift: DriftResult | null; aux: AuxResult | null }

/** The linearity stage of a log: linearity, bit weights, the architecture view (L13a) with a tick after every Allan
 *  series (each at most `ALLAN_LIMITS.seriesMax` readings), then the drift model and the auxiliary fit (L12a). */
export function* linearityTicks(
  id: string, view: LogView, mask: SampleMask, steps: StepsResult, levels: LevelsResult, lin: LinearitySettings, bw: BitWeightSettings, drift: DriftSettings, aux: { spec: AuxSpec; view: LogView; unit: string; clock?: LinkClockReport } | null, archSet: ArchSettings = {},
): Generator<Tick, LogLinearity, void> {
  const of = levels.levels.length;
  const linearity = yield* ticksOf('linearity', id, of, 'items', analyseLinearityJob(steps, levels, { ...lin, bitModel: bw }), 0, 0.25);
  const bitWeights = yield* ticksOf('linearity', id, of, 'items', analyseBitWeightsJob(linearity, bw), 0.25, 0.3);
  const plan = allanPlan(view, mask, steps, levels);
  yield { stage: 'linearity', log: id, done: Math.round(0.3 * of), of, unit: 'items', frac: 0.3 };
  const curves: AllanCurve[] = [];
  for (let i = 0; i < plan.specs.length; i++) {
    curves.push(allanOf(view, plan.specs[i], { clip: !!archSet.allanClip }));
    {
      const frac = 0.3 + (0.05 * (i + 1)) / plan.specs.length;
      yield { stage: 'linearity', log: id, done: Math.round(frac * of), of, unit: 'items', frac };
    }
  }
  const arch = yield* ticksOf('linearity', id, of, 'items', analyseArchJob({ table: linearity.table, bitWeights, steps, levels, allan: allanResult(curves, plan), settings: archSet }), 0.35, 0.36);
  const extra = yield* ticksOf('linearity', id, of, 'items', logDrift(steps, levels, lin, linearity, drift, aux), 0.36, 1);
  if (extra.aux && aux?.clock) extra.aux.clock = aux.clock;
  return { linearity: inUnit(linearity, view.unit), bitWeights, arch, ...extra, drift: extra.drift && { ...extra.drift, linearity: inUnit(extra.drift.linearity, view.unit) } };
}

/** L12a: the drift model and the auxiliary fit of a log, on the pooled path's records with their visits' times. */
function* logDrift(steps: StepsResult, levels: LevelsResult, lin: LinearitySettings, pooled: LinearityResult, drift: DriftSettings, aux: { spec: AuxSpec; view: LogView; unit: string } | null): Work<{ drift: DriftResult | null; aux: AuxResult | null }> {
  const raw = yield* levelRecordsJob(steps, levels);
  yield 0.03;
  const records = yield* withTimesJob(raw, (v) => (steps.visits[v].startMs + steps.visits[v].endMs) / 2);
  yield 0.05;
  const runs = runMeta(levels);
  let d: DriftResult | null = null;
  if (records.length) {
    const job = analyseDriftJob(records, runs, lin, pooled, drift, levels.settings.codeStep);
    for (;;) {
      const r = job.next();
      if (r.done) {
        d = r.value;
        break;
      }
      yield 0.05 + 0.95 * (r.value as number);
    }
  }
  let a: AuxResult | null = null;
  if (aux) {
    const include = includeFn(runs, lin.runs);
    const seen = new Set<string>();
    const visits: Array<{ code: number; fromMs: number; toMs: number; mean: number }> = [];
    for (const r of records) {
      const k = `${r.visit} ${r.code}`;
      if (!include(r.run) || seen.has(k)) continue;
      seen.add(k);
      const v = steps.visits[r.visit];
      visits.push({ code: r.code, fromMs: v.startMs, toMs: v.endMs, mean: r.mean });
    }
    a = auxiliaryFit(visits, aux.view, aux.spec, aux.unit);
  }
  return { drift: d, aux: a };
}

export interface PairLinearityValue { linearity: PairLinearity; bitWeights: BitWeightResult | null; arch: ArchResult | null; drift: DriftResult | null }

/** The linearity stage of a pair: the pair's linearity, the matched differential's bit weights, drift model and
 *  architecture view, sliced like a log's; K7 (BL285): the differential's Allan curves, a tick after each series. */
export function* pairLinearityTicks(
  slot: string, p: PairSide, n: PairSide, pair: PairResult, lin: PairLinearitySettings, bw: BitWeightSettings, driftSet: DriftSettings, archSet: ArchSettings = {},
): Generator<Tick, PairLinearityValue, void> {
  const of = pair.codes.length;
  const res = yield* ticksOf('linearity', slot, of, 'items', analysePairLinearityJob(p, n, pair, { ...lin, bitModel: bw }), 0, 0.6);
  const bitWeights = res.matched ? yield* ticksOf('linearity', slot, of, 'items', analyseBitWeightsJob(res.matched, bw), 0.6, 0.62) : null;
  let drift: DriftResult | null = null;
  if (res.matched) {
    const raw = yield* ticksOf('linearity', slot, of, 'items', pairRecordsJob(pair, p.levels, 'diff'), 0.62, 0.63);
    const recs = yield* ticksOf('linearity', slot, of, 'items', withTimesJob(raw, (i) => (pair.pairs[i].startMs + pair.pairs[i].endMs) / 2), 0.63, 0.64);
    if (recs.length) drift = yield* ticksOf('linearity', slot, of, 'items', analyseDriftJob(recs, runMeta(p.levels), lin, res.matched, driftSet, p.levels.settings.codeStep), 0.64, 0.97);
  }
  let diffAllan: AllanResult | null = null;
  if (res.matched) {
    const plan = pairAllanPlan(pair);
    const ctx = pairAllanContext(p, n, pair);
    yield { stage: 'linearity', log: slot, done: Math.round(0.97 * of), of, unit: 'items', frac: 0.97 };
    const curves: AllanCurve[] = [];
    for (let i = 0; i < plan.specs.length; i++) {
      const c = pairAllanOf(ctx, plan.specs[i], { clip: !!archSet.allanClip });
      if (c) curves.push(c);
      const frac = 0.97 + (0.02 * (i + 1)) / plan.specs.length;
      yield { stage: 'linearity', log: slot, done: Math.round(frac * of), of, unit: 'items', frac };
    }
    diffAllan = allanResult(curves, plan);
  }
  const arch = res.matched ? yield* ticksOf('linearity', slot, of, 'items', analysePairArchJob(res.matched.table, bitWeights, pair, diffAllan, archSet), 0.99, 1) : null;
  // K24b (BL297): P − N is a ratio when both sides are; one ratio and one voltage have no difference worth a unit.
  const unit = n.view.unit ? p.view.unit : undefined;
  const both: PairLinearity = !p.view.unit && !n.view.unit ? res : {
    ...res, p: inUnit(res.p, p.view.unit), n: inUnit(res.n, n.view.unit), matched: res.matched && inUnit(res.matched, unit),
    ...(unit ? {} : { notes: [...res.notes, 'One log of the pair is a ratio to its reference and the other is in volts, so their difference means nothing: give both a reference, or neither.'] }),
  };
  return { linearity: both, bitWeights, arch, drift: drift && { ...drift, linearity: inUnit(drift.linearity, unit) } };
}
