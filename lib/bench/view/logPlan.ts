// Instrument control, step M2 (D25, D69–D71): what the page needs to offer a log's rate and format, the size an hour
// beside every Start, and "Stop after" / "Stop at". Framework-free (tests in logPlan.test.ts); the parts are in
// components/Bench/LogPlan.tsx and StopAfter.tsx.

import { adcPeriodMs } from '../drivers/hmc8012';
import { DEFAULT_PLAN, estimateBytesPerHour, intervalOk, type LogPlan, MEAN_INTERVALS, type MeanInterval, samePlan, STOP_AHEAD_MAX_MS, tolAbsOk, toleranceOf, tolRelOk } from '../log/plan';

/** A plan as one choice of a list (D70, D71): `every-hmc` (the default), `every-csv`, `mean-<s>` (always plain CSV:
 * the HMC format has one value column). One list, so a mean in the HMC format cannot be chosen at all. BL553:
 * `every-hmc-chg` and `every-csv-chg`, every reading only when it changes; in the one list too, so the choice goes
 * through the levels (tool, model, instrument) as one setting. L1: every plan has a value, also those the list does
 * not offer (step L2 makes the mode its own choice): `interval-<s>-hmc`, `interval-<s>-csv` and `mean-<s>`, each
 * with `-chg` when it writes only changes. */
export type PlanValue = 'every-hmc' | 'every-hmc-chg' | 'every-csv' | 'every-csv-chg' | `mean-${MeanInterval}` | `mean-${MeanInterval}-chg` | `interval-${number}-${'hmc' | 'csv'}` | `interval-${number}-${'hmc' | 'csv'}-chg`;
export const PLAN_VALUES: readonly PlanValue[] = ['every-hmc', 'every-hmc-chg', 'every-csv', 'every-csv-chg', ...MEAN_INTERVALS.map((s) => `mean-${s}` as PlanValue)];

/** BL557: a plan with a change tolerance has `-tol<abs>_<rel %>` after `-chg` (`every-hmc-chg-tol0.001_0.1`;
 * `_`, as a number may hold a `-`: `1e-7`), and a supply's parts where given, `_v<V>` and `_a<A>`
 * (`every-hmc-chg-tol0_0.1_v0.01_a0.005`). */
export type TolValue = `${PlanValue}-tol${number}_${number}` | `${PlanValue}-tol${number}_${number}_${string}`;

export function planValue(p: LogPlan): PlanValue | TolValue {
  const tol = toleranceOf(p);
  const base = basicValue(p);
  if (tol === null) return base;
  return `${base}-tol${tol.abs}_${tol.relPct}${tol.absV !== undefined ? `_v${tol.absV}` : ''}${tol.absA !== undefined ? `_a${tol.absA}` : ''}` as TolValue;
}

function basicValue(p: LogPlan): PlanValue {
  const chg = p.changes === true ? '-chg' : '';
  const f = p.format === 'csv' ? 'csv' : 'hmc';
  if (p.rate.kind === 'every') return `every-${f}${chg}` as PlanValue;
  if (p.rate.kind === 'interval') return `interval-${p.rate.intervalS}-${f}${chg}` as PlanValue;
  return `mean-${p.rate.intervalS}${chg}` as PlanValue;
}

/** The plan of a value; `undefined` for any text `planValue` does not give. */
export function planFromValue(text: string): LogPlan | undefined {
  const t = /^(.*-chg)-tol([^_]+)_([^_]+)(?:_v([^_]+))?(?:_a([^_]+))?$/.exec(text);
  const v = t === null ? text : t[1];
  if (t === null) return basicPlan(v);
  const abs = Number(t[2]);
  const relPct = Number(t[3]);
  const absV = t[4] === undefined ? undefined : Number(t[4]);
  const absA = t[5] === undefined ? undefined : Number(t[5]);
  const p = basicPlan(v);
  if (p === undefined || !tolAbsOk(abs) || !tolRelOk(relPct) || (absV !== undefined && !tolAbsOk(absV)) || (absA !== undefined && !tolAbsOk(absA))) return undefined;
  const tolerance = { abs, relPct, ...(absV !== undefined ? { absV } : {}), ...(absA !== undefined ? { absA } : {}) };
  return toleranceOf({ ...p, tolerance }) !== null ? { ...p, tolerance } : undefined;
}

function basicPlan(v: string): LogPlan | undefined {
  const chg = v.endsWith('-chg');
  const base = chg ? v.slice(0, -4) : v;
  const on = (p: LogPlan): LogPlan => (chg ? { ...p, changes: true } : p);
  if (base === 'every-hmc') return chg ? on({ rate: { kind: 'every' }, format: 'hmc' }) : DEFAULT_PLAN;
  if (base === 'every-csv') return on({ rate: { kind: 'every' }, format: 'csv' });
  const iv = /^interval-(\d+(?:\.5)?)-(hmc|csv)$/.exec(base);
  if (iv !== null) {
    const s = Number(iv[1]);
    return intervalOk(s) ? on({ rate: { kind: 'interval', intervalS: s }, format: iv[2] as 'hmc' | 'csv' }) : undefined;
  }
  const m = /^mean-(\d+)$/.exec(base);
  if (m === null) return undefined;
  const s = Number(m[1]);
  return (MEAN_INTERVALS as readonly number[]).includes(s) ? on({ rate: { kind: 'mean', intervalS: s as MeanInterval }, format: 'csv' }) : undefined;
}

/** What a size estimate needs of an instrument's view (protocol.ts `InstrumentView`). */
export interface SizeSource {
  model: string;
  plan: LogPlan;
  estimateBytesPerHour: number;
  meter: { rate: string } | null;
  supply: { anyLive: boolean } | null;
}

/**
 * Bytes an hour a log of the instrument would take with `plan` (D22, D70), shown beside Start before starting; 0
 * when it is not known (nothing read yet: the tool shows only what it knows, D61). The worker's figure is for the
 * plan it holds, from the instrument's last reading; for another plan the page scales it by the ratio of the two
 * plans' sizes at the same rate of readings (a meter's ADC rate, a supply's one poll a second; L1: an interval plan
 * one reading an interval), so the reading's own length still counts. A supply with every output off writes no rows (no file starts until one is on): 0. BL553: a
 * plan that writes only changes gets the size of every reading, an upper bound (`upperBound`).
 */
export function sizeOf(inst: SizeSource, plan: LogPlan): number {
  const worker = inst.estimateBytesPerHour;
  if (!(worker > 0) || (inst.supply !== null && !inst.supply.anyLive)) return 0;
  if (samePlan(plan, inst.plan)) return worker;
  const perS = /^HMC8012$/i.test(inst.model) ? (inst.meter !== null ? 1000 / adcPeriodMs(inst.meter.rate) : 0) : 1;
  if (!(perS > 0)) return 0;
  const there = estimateBytesPerHour(inst.model, inst.plan.rate, inst.plan.format, perS);
  const here = estimateBytesPerHour(inst.model, plan.rate, plan.format, perS);
  return there > 0 ? (worker * here) / there : here;
}

/** BL553: whether a plan's size an hour is only an upper bound (rows only when they change; L1: in every mode). */
export const upperBound = (plan: LogPlan): boolean => plan.changes === true;

// --- Stop after / Stop at (D69) ------------------------------------------------------------------------------------

/** "Stop after h:mm": the time in ms, or null when the text is not `h:mm` (h 0–168, mm 00–59) or is 0:00. */
export function parseAfter(text: string): number | null {
  const m = /^\s*(\d{1,3}):([0-5]\d)\s*$/.exec(text);
  if (m === null) return null;
  const ms = (Number(m[1]) * 60 + Number(m[2])) * 60_000;
  return ms > 0 && ms <= STOP_AHEAD_MAX_MS ? ms : null;
}

/** "Stop at hh:mm" as an `<input type="time">` gives it (`14:05`, `14:05:30`): hours and minutes, or null. */
export function parseClock(text: string): { h: number; m: number } | null {
  const m = /^\s*([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?\s*$/.exec(text);
  return m === null ? null : { h: Number(m[1]), m: Number(m[2]) };
}

/** A stop chosen before its log starts (held by the page; set on the worker right after Start): a span from the
 * start, or a time of the clock. */
export type PendingStop = { kind: 'after'; ms: number } | { kind: 'at'; at: number };

/** The Unix ms a pending stop stands for when its log starts at `now`. */
export const pendingAt = (p: PendingStop, now: number): number => (p.kind === 'after' ? now + p.ms : p.at);

/** The stop times the page set, as kept in `sessionStorage` (the worker forgets them with the page): the run's and
 * each instrument's, Unix ms. */
export interface KeptStops {
  run: number | null;
  each: Record<string, number>;
}

export const NO_STOPS: KeptStops = { run: null, each: {} };

export function readKept(text: string | null): KeptStops {
  if (text === null || text === '') return NO_STOPS;
  try {
    const o = JSON.parse(text) as { run?: unknown; each?: unknown };
    const run = typeof o.run === 'number' && Number.isFinite(o.run) ? o.run : null;
    const each: Record<string, number> = {};
    if (o.each !== null && typeof o.each === 'object' && !Array.isArray(o.each)) {
      for (const [k, v] of Object.entries(o.each as Record<string, unknown>)) if (typeof v === 'number' && Number.isFinite(v) && k.length < 120) each[k] = v;
    }
    return { run, each };
  } catch {
    return NO_STOPS;
  }
}

/** The kept times a new page's worker no longer has: those still ahead of `now` (a time already past was reached,
 * or would have been, before the reload). Sorted, earliest first. */
export function droppedStops(kept: KeptStops, now: number): number[] {
  const out: number[] = [];
  if (kept.run !== null && kept.run > now) out.push(kept.run);
  for (const at of Object.values(kept.each)) if (at > now) out.push(at);
  return out.sort((a, b) => a - b);
}

/** The kept times after a state of the worker: a time is kept while the worker has it, and forgotten once the
 * worker no longer does (it fired, was cancelled or ended with its log). `run` the run's, `each` each
 * instrument's, as the snapshot says. */
export function syncKept(run: number | null, each: Iterable<readonly [string, number | null]>): KeptStops {
  const out: Record<string, number> = {};
  for (const [k, at] of each) if (at !== null) out[k] = at;
  return { run, each: out };
}
