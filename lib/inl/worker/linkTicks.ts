/**
 * K24b (BL293): the stages of an analysed log's linked logs that ask for a fitted clock (`fit` in `ReferenceSpec`,
 * `AuxSpec` and `CodeLogSpec`), as `Tick`s: the fit of lib/inl/linkClock.ts, then the reference and code log applied.
 */
import { applyCodeLog, type CodeLogSpec } from '../codelog';
import { DEFAULT_LEVEL_SETTINGS, type LevelSettings, type LevelsResult } from '../levelTypes';
import { linkClockJob, type LinkClockReport, type LinkKindOf } from '../linkClock';
import { detectSteps } from '../steps';
import { drain } from '../work';
import { applyReference, ReferenceError, type ReferenceReport, type ReferenceSpec } from '../reference';
import { DEFAULT_STEP_SETTINGS, type LogClock, type LogView, type SampleMask, type StepsResult } from '../types';
import { levelTicks, once, stepTicks, ticksOf, type Tick } from './coreTicks';
import type { ProgressUnit, StageName } from './protocol';

export interface AnalysedSide { view: LogView; steps: StepsResult; levels: LevelsResult }

/** Where a fit's wait is counted: the stage it runs in, its count and the part of the stage it takes. */
export interface ClockWait { stage: StageName; log: string; of: number; unit: ProgressUnit; from: number; to: number }

/** The linked log's clock fitted (or the reason there is none), with the typed one as fallback. */
export function clockTicks(side: AnalysedSide, link: LogView, kind: LinkKindOf, typed: LogClock | null, w: ClockWait): Generator<Tick, LinkClockReport, void> {
  return ticksOf(w.stage, w.log, w.of, w.unit, linkClockJob(side, link, kind, typed), w.from, w.to);
}

const NO_LEVELS: LevelsResult = { levels: [], visits: [] } as unknown as LevelsResult;

/** K30 (BL724): a stepped ADC test's code log on the input log's clock. Only the steps both logs show are used: the input's
 *  steps against the changes of code. What the codes say of the input's value is what the test is to find (its offset and
 *  hysteresis would pass for a clock's). The input's steps are found with the default settings. */
export function adcCodeClock(input: LogView, mask: SampleMask, codes: LogView, typed: LogClock | null): LinkClockReport {
  const steps = detectSteps(input, mask);
  return drain(linkClockJob({ view: input, steps, levels: NO_LEVELS }, codes, 'adcCodes', typed));
}

/** `defaults` give a linked log to every log but itself; a log's own link, or null, goes first. */
export function linkFor<T extends { log: string }>(own: T | null | undefined, shared: T | null | undefined, id: string): T | null {
  return own !== undefined ? own : shared && shared.log !== id ? shared : null;
}

/** The log on its reference (throws `ReferenceError`). A fit reads the log's own steps and levels first, with the default
 *  settings: typed ones are for the ratio or difference, not for the volts. */
export function* referenceTicks(id: string, view: LogView, mask: SampleMask, ref: LogView, spec: ReferenceSpec): Generator<Tick, { view: LogView; report: ReferenceReport }, void> {
  let clock: LinkClockReport | null = null;
  if (spec.fit) {
    const steps = yield* stepTicks(view, mask, DEFAULT_STEP_SETTINGS, id);
    const levels = yield* levelTicks(id, steps, DEFAULT_LEVEL_SETTINGS);
    clock = yield* clockTicks({ view, steps, levels }, ref, 'reference', spec.clock, { stage: 'reference', log: id, of: view.n, unit: 'readings', from: 0.9, to: 1 });
  }
  const r = yield* once('reference', id, view.n, 'readings', () => {
    try {
      return applyReference(view, mask, ref, clock ? { ...spec, clock: clock.clock } : spec);
    } catch (e) {
      if (!(e instanceof ReferenceError) || clock?.method !== 'typed') throw e;
      throw new ReferenceError(`${e.message} Its clock could not be fitted, so the typed offset was used.`, e.uncovered, e.firstMs, e.lastMs);
    }
  });
  return clock ? { view: r.view, report: { ...r.report, clock } } : r;
}

/** The levels stage: the levels, then their codes from a linked code log (D6). */
export function* codedLevelTicks(id: string, view: LogView, steps: StepsResult, settings: Partial<LevelSettings>, codes: { spec: CodeLogSpec; view: LogView } | null): Generator<Tick, LevelsResult, void> {
  const found = yield* levelTicks(id, steps, settings);
  if (!codes) return found;
  const { spec } = codes;
  const clock = spec.fit ? yield* clockTicks({ view, steps, levels: found }, codes.view, 'codeLog', spec.clock, { stage: 'levels', log: id, of: steps.visits.length, unit: 'visits', from: 0.9, to: 1 }) : undefined;
  const r = applyCodeLog(steps, found, codes.view, clock ? { ...spec, clock: clock.clock } : spec, (i) => view.tMs[i]);
  return { ...r.levels, codeLog: clock ? { ...r.report, clock } : r.report };
}
