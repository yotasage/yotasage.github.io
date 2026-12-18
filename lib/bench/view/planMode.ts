// Instrument control, step L2 (the owner's answer of 2026-12-17 to BL549): a log plan as a logging mode with the
// mode's own controls under it, the page's side of `log/plan.ts`. The mode (every reading, one reading every x s, the
// mean over x s), the seconds of the two timed modes, the format where it applies (a mean is plain CSV only) and
// "only when it changes", an option of every mode. Framework-free (tests in planMode.test.ts); the control is
// `PlanControl` in components/Bench/LogPlan.tsx. BL557: the change tolerance of "only when it changes" (absolute and
// relative), typed in fields under the box: a meter's absolute in its reading's unit, a supply's voltage (V) and
// current (A) apart, and at the tool's level all three (`TolKind`).

import { absFor, INTERVAL_MAX_S, INTERVAL_MIN_S, intervalOk, type DataFormat, type LogPlan, MEAN_INTERVALS, type MeanInterval, TOL_ABS_MAX, TOL_REL_MAX, type Tolerance, tolCopy, toleranceOf } from '../log/plan';

/** BL557: whose tolerance a level shows: a meter's (one absolute), a supply's (voltage and current) or, at the tool's
 * level, which reaches every model, any (all three). */
export type TolKind = 'meter' | 'supply' | 'any';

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

/** `next` with the "only when it changes" of `p`, its tolerance too (BL557). */
function withChg(p: LogPlan, next: LogPlan): LogPlan {
  if (p.changes !== true) return next;
  const tol = toleranceOf(p);
  return tol === null ? { ...next, changes: true } : { ...next, changes: true, tolerance: tolCopy(tol) };
}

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

/** The plan with "only when it changes" on or off (off leaves the field out, as plans before BL553 had it, and the
 * tolerance with it, BL557). */
export function withChanges(p: LogPlan, on: boolean): LogPlan {
  const { changes: _, tolerance, ...rest } = p;
  if (!on) return rest;
  return tolerance !== undefined && p.changes === true ? { ...rest, changes: true, tolerance } : { ...rest, changes: true };
}

/** BL557: the tolerance of a plan, 0 and 0 when it has none. */
export const tolOf = (p: LogPlan): Tolerance => toleranceOf(p) ?? { abs: 0, relPct: 0 };

/** BL557: the plan with another absolute or relative tolerance (only with "only when it changes"; every part 0
 * leaves the field out: the exact compare, as before). */
export function withTolerance(p: LogPlan, part: Partial<Tolerance>): LogPlan {
  if (p.changes !== true) return p;
  const tol = { ...tolOf(p), ...part };
  const { tolerance: _, ...rest } = p;
  return toleranceOf({ ...rest, tolerance: tol }) !== null ? { ...rest, tolerance: tol } : rest;
}

/** BL557: the plan with a supply's voltage (`'V'`) or current (`'A'`) tolerance; the other is written too, as it
 * stands (from `abs` in a plan without it), so it no longer follows a meter's absolute. */
export function withSupplyTolerance(p: LogPlan, q: 'V' | 'A', n: number): LogPlan {
  const t = tolOf(p);
  return withTolerance(p, q === 'V' ? { absV: n, absA: absFor(t, 'A') } : { absV: absFor(t, 'V'), absA: n });
}

/** BL557: a tolerance as typed ("0.001", "0,001", "1e-3", "0.1 %"; empty is 0): a number from 0 to `max`, or null. */
function parseTol(text: string, max: number, pct: boolean): number | null {
  const m = (pct ? /^\s*(\d*(?:[.,]\d*)?(?:[Ee][+-]?\d+)?)\s*%?\s*$/ : /^\s*(\d*(?:[.,]\d*)?(?:[Ee][+-]?\d+)?)\s*$/).exec(text);
  if (m === null) return null;
  if (m[1] === '') return 0;
  if (!/\d/.test(m[1].replace(/[Ee].*$/, ''))) return null;
  const n = Number(m[1].replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
}

export const parseTolAbs = (text: string): number | null => parseTol(text, TOL_ABS_MAX, false);
export const parseTolRel = (text: string): number | null => parseTol(text, TOL_REL_MAX, true);

/** BL557: a tolerance number in words, with the language's decimal sign. */
export const tolNumber = (n: number, decimal: string): string => String(n).replace('.', decimal);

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

/** BL557: a tolerance in words: "0.001 V + 0.1 %", "0.001 V", "0.1 %" (`unit` '' where it is not known); a supply's
 * "0.01 V / 0.005 A + 0.1 %"; at the tool's level (`any`) with a supply's parts "0.5 for a meter, 0.01 V / 0.005 A
 * for a supply + 0.1 %" (without them, as a meter's). */
export function tolWords(tol: Tolerance, unit: string, t: Words, kind: TolKind = 'meter'): string {
  const d = t('bench.plan.decimal');
  const n = (x: number, u: string): string => `${tolNumber(x, d)}${u ? `\u00a0${u}` : ''}`;
  const v = absFor(tol, 'V');
  const a = absFor(tol, 'A');
  const supply = v > 0 || a > 0 ? `${n(v, 'V')} / ${n(a, 'A')}` : '';
  let abs: string;
  if (kind === 'supply') abs = supply;
  else if (kind === 'meter' || (tol.absV === undefined && tol.absA === undefined)) abs = tol.abs > 0 ? n(tol.abs, unit) : '';
  else abs = [tol.abs > 0 ? t('bench.plan.tol.forMeter', { v: n(tol.abs, unit) }) : '', supply ? t('bench.plan.tol.forSupply', { v: supply }) : ''].filter((x) => x !== '').join(', ');
  const rel = tol.relPct > 0 ? `${tolNumber(tol.relPct, d)}\u00a0%` : '';
  return abs && rel ? `${abs} + ${rel}` : abs || rel;
}

/** A plan in words, as one line (a collapsed choice, the instruments that differ, "applies at the next start"):
 * "One reading every 10 s, HMC format, only when it changes"; BL557 "…, only when it changes by more than 0.001 V +
 * 0.1 %" (`unit` the absolute tolerance's, where known; `kind` whose: a meter's where a unit is given, else any, see
 * `tolWords`). A level whose own parts are all 0 (a meter with only a supply's) says no tolerance. */
export function planSummary(p: LogPlan, t: Words, unit = '', kind: TolKind = unit ? 'meter' : 'any'): string {
  const base = t('bench.plan.sum', { mode: modeWord(p.rate.kind, secondsOf(p), t), format: t(`bench.plan.f.${p.rate.kind === 'mean' ? 'csv' : p.format}`) });
  if (p.changes !== true) return base;
  const tol = toleranceOf(p);
  const words = tol === null ? '' : tolWords(tol, unit, t, kind);
  return words === '' ? t('bench.plan.v.chg', { plan: base }) : t('bench.plan.v.tol', { plan: base, tol: words });
}
