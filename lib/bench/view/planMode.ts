// Instrument control, step L2 (the owner's answer of 2026-12-17 to BL549): a log plan as a logging mode with the
// mode's own controls under it, the page's side of `log/plan.ts`. The mode (every reading, one reading every x s, the
// mean over x s), the seconds of the two timed modes, the format where it applies (a mean is plain CSV only) and
// "only when it changes", an option of every mode. Framework-free (tests in planMode.test.ts); the control is
// `PlanControl` in components/Bench/LogPlan.tsx.

import { INTERVAL_MAX_S, INTERVAL_MIN_S, intervalOk, type DataFormat, type LogPlan, MEAN_INTERVALS, type MeanInterval } from '../log/plan';

export type PlanMode = LogPlan['rate']['kind'];
export const PLAN_MODES: readonly PlanMode[] = ['every', 'interval', 'mean'];

/** The seconds a timed mode starts with when the plan before it had none (every reading). */
export const DEFAULT_SECONDS = 10;

export const secondsOf = (p: LogPlan): number | null => (p.rate.kind === 'every' ? null : p.rate.intervalS);

/** The interval of `MEAN_INTERVALS` nearest to `s` (the larger of two as near). */
export function nearestMean(s: number): MeanInterval {
  let best: MeanInterval = MEAN_INTERVALS[0];
  for (const m of MEAN_INTERVALS) if (Math.abs(m - s) <= Math.abs(best - s)) best = m;
  return best;
}

const withChg = (p: LogPlan, next: LogPlan): LogPlan => (p.changes === true ? { ...next, changes: true } : next);

/**
 * The plan in another mode, keeping what still applies: "only when it changes" always, the seconds between the two
 * timed modes (a mean's nearest allowed interval), the format between every reading and an interval. A mean is plain
 * CSV; leaving a mean goes back to the HMC format (the default: the mean's CSV was not a choice).
 */
export function withMode(p: LogPlan, mode: PlanMode): LogPlan {
  if (mode === p.rate.kind) return p;
  const s = secondsOf(p) ?? DEFAULT_SECONDS;
  const format: DataFormat = p.rate.kind === 'mean' ? 'hmc' : p.format;
  if (mode === 'every') return withChg(p, { rate: { kind: 'every' }, format });
  if (mode === 'interval') return withChg(p, { rate: { kind: 'interval', intervalS: intervalOk(s) ? s : DEFAULT_SECONDS }, format });
  return withChg(p, { rate: { kind: 'mean', intervalS: nearestMean(s) }, format: 'csv' });
}

/** The seconds a mode would have if chosen now (the drop-down's items say them). */
export const modeSeconds = (p: LogPlan, mode: PlanMode): number | null => secondsOf(withMode(p, mode));

/** The plan with other seconds; unchanged when the mode has none or the seconds are not allowed for it. */
export function withSeconds(p: LogPlan, s: number): LogPlan {
  if (p.rate.kind === 'interval' && intervalOk(s)) return { ...p, rate: { kind: 'interval', intervalS: s } };
  if (p.rate.kind === 'mean' && (MEAN_INTERVALS as readonly number[]).includes(s)) return { ...p, rate: { kind: 'mean', intervalS: s as MeanInterval } };
  return p;
}

/** The plan in another format; a mean stays plain CSV. */
export const withFormat = (p: LogPlan, format: DataFormat): LogPlan => (p.rate.kind === 'mean' ? p : { ...p, format });

/** The plan with "only when it changes" on or off (off leaves the field out, as plans before BL553 had it). */
export function withChanges(p: LogPlan, on: boolean): LogPlan {
  const { changes: _, ...rest } = p;
  return on ? { ...rest, changes: true } : rest;
}

/** Whether the format is a choice in this mode (a mean is plain CSV only: the HMC format has one value column). */
export const formatChoice = (p: LogPlan): boolean => p.rate.kind !== 'mean';

/** The seconds of an interval as typed ("10", "2.5", "2,5", "10 s"): a number from 0.5 to 3600 in steps of 0.5, or
 * null. */
export function parseSeconds(text: string): number | null {
  const m = /^\s*(\d{1,4}(?:[.,]\d+)?)\s*s?\s*$/i.exec(text);
  if (m === null) return null;
  const s = Number(m[1].replace(',', '.'));
  return intervalOk(s) ? s : null;
}

export const SECONDS_BOUNDS = { min: INTERVAL_MIN_S, max: INTERVAL_MAX_S, step: 0.5 } as const;

/** Seconds in words: "10", "0.5", with the language's decimal sign. */
export const secondsText = (s: number, decimal: string): string => String(s).replace('.', decimal);

type Words = (key: string, vars?: Record<string, string>) => string;

/** The mode in words, with its seconds: "Every reading", "One reading every 10 s", "Mean over 10 s". */
export function modeWord(mode: PlanMode, s: number | null, t: Words): string {
  if (mode === 'every' || s === null) return t('bench.plan.m.every');
  return t(`bench.plan.m.${mode}`, { s: secondsText(s, t('bench.plan.decimal')) });
}

/** A plan in words, as one line (a collapsed choice, the instruments that differ, "applies at the next start"):
 * "One reading every 10 s, HMC format, only when it changes". */
export function planSummary(p: LogPlan, t: Words): string {
  const base = t('bench.plan.sum', { mode: modeWord(p.rate.kind, secondsOf(p), t), format: t(`bench.plan.f.${p.rate.kind === 'mean' ? 'csv' : p.format}`) });
  return p.changes === true ? t('bench.plan.v.chg', { plan: base }) : base;
}
