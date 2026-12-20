/**
 * L8c (F26), E7a: the limit check of the INL & DNL analyser, framework-free (split from noise.ts so the page's first
 * load, which checks the limits on the rail, carries no noise fit). A code passes a typed ± limit only when its whole
 * 95 % interval |value| + k·u lies inside it, the INL at the code and the DNL of the step into it each on its own.
 * K15 (BL273): a limit may be in % FS or V as well as LSB, per code range or a curve over the codes (`LimitForm`),
 * and the check may take the value alone (`check: 'value'`); without them everything is as before.
 */
import type { LinearityTable } from './linearityTypes';

const finite = Number.isFinite;

/** K15: the unit of a typed limit (absent: LSB). */
export type LimitUnit = 'pctfs' | 'v';

/** K15: one row of a limit's table: codes `from`…`to` (inclusive) at ± `v`; on a curve `from` is the point's code. */
export interface LimitRow {
  from: number;
  to: number;
  v: number;
}

/** K15 (BL273): what a limit is beyond one ± number in LSB. */
export interface LimitForm {
  /** The unit of the one number and of the rows. */
  unit?: LimitUnit;
  /** Per code range (the first row holding a code wins) or, with `curve`, points joined by straight lines. Codes
   *  outside every row take the one number, or are not checked without one. */
  rows?: LimitRow[];
  curve?: boolean;
}

export interface Limits {
  /** ± in the form's unit (LSB without one); null: none typed. */
  inl: number | null;
  dnl: number | null;
  inlForm?: LimitForm;
  dnlForm?: LimitForm;
  /** K15: `value`: a code passes when its value alone is inside (absent: its whole 95 % interval). */
  check?: 'value';
}

export type LimitKind = 'inl' | 'dnl';
export type LimitState = 'pass' | 'fail' | null;

export interface LimitCheck {
  /** Per level of the table (its order): the INL and the DNL of the step into the code, null where not checked. */
  inl: LimitState[];
  dnl: LimitState[];
  /** Codes failing either limit, and the counts. */
  failCodes: number[];
  inlFails: number;
  dnlFails: number;
  checked: number;
}

export const formOf = (l: Limits, k: LimitKind): LimitForm => (k === 'inl' ? l.inlForm : l.dnlForm) ?? {};
const rowsOf = (l: Limits, k: LimitKind): LimitRow[] => formOf(l, k).rows ?? [];
/** Whether the limit of `k` is more than one number (rows per code range or a curve). */
export const limitHasRows = (l: Limits, k: LimitKind): boolean => rowsOf(l, k).length > 0;
/** Whether `k` has a limit at all. */
export const limitSet = (l: Limits, k: LimitKind): boolean => l[k] !== null || limitHasRows(l, k);
/** Whether any limit is typed. */
export const anyLimit = (l: Limits): boolean => limitSet(l, 'inl') || limitSet(l, 'dnl');

/** A limit's number in its unit as LSB of a line whose LSB is `q` volts (|q| taken), full scale `fs` volts. */
export function toLsb(v: number, unit: LimitUnit | undefined, q: number, fs: number): number {
  if (!unit) return v;
  const a = Math.abs(q);
  return unit === 'v' ? v / a : (v * Math.abs(fs)) / (100 * a);
}

/** The limit of `k` at `code` in its own unit (a row's or the one number), or null where none applies. */
export function limitAt(l: Limits, k: LimitKind, code: number): number | null {
  const f = formOf(l, k);
  const rows = f.rows ?? [];
  if (rows.length && f.curve) {
    // The nearest points at or below and at or above the code (rows in any order), straight between them.
    let a: LimitRow | null = null;
    let b: LimitRow | null = null;
    for (const r of rows) {
      if (r.from <= code && (!a || r.from >= a.from)) a = r;
      if (r.from >= code && (!b || r.from < b.from)) b = r;
    }
    if (a && b) return b.from === a.from ? Math.min(a.v, b.v) : a.v + ((b.v - a.v) * (code - a.from)) / (b.from - a.from);
  } else for (const r of rows) if (code >= r.from && code <= r.to) return r.v;
  return l[k];
}

/** The limit of `k` at `code` in LSB of the line (|LSB| `q` V, full scale `fs` V), or null. */
export function limitLsbAt(l: Limits, k: LimitKind, code: number, q: number, fs: number): number | null {
  const v = limitAt(l, k, code);
  if (v === null) return null;
  const x = toLsb(v, formOf(l, k).unit, q, fs);
  return finite(x) && x > 0 ? x : null;
}

const state = (v: number, k: number, u: number, lim: number | null, alone: boolean): LimitState => {
  if (lim === null || !finite(v)) return null;
  const bar = !alone && finite(k) && finite(u) ? k * u : 0;
  return Math.abs(v) + bar <= lim ? 'pass' : 'fail';
};

/** Each code of `table` against the limits on its chosen line: passes only when |value| + k·u (the 95 % interval;
 *  the value alone with `check: 'value'`) is inside the limit at that code. */
export function checkLimits(table: LinearityTable, limits: Limits): LimitCheck | null {
  const line = table.chosen;
  if (!line || !anyLimit(limits)) return null;
  const alone = limits.check === 'value';
  const q = line.lsb;
  const fs = table.fullScaleV;
  const stepOf = new Map(table.steps.map((s, j) => [s.code, j]));
  const inl: LimitState[] = [];
  const dnl: LimitState[] = [];
  const failCodes: number[] = [];
  let inlFails = 0;
  let dnlFails = 0;
  table.levels.forEach((lv, i) => {
    const a = state(line.inl[i], line.inlK[i], line.inlU[i], limitLsbAt(limits, 'inl', lv.code, q, fs), alone);
    const j = stepOf.get(lv.code);
    const b = j === undefined ? null : state(line.dnl[j], line.dnlK[j], line.dnlU[j], limitLsbAt(limits, 'dnl', lv.code, q, fs), alone);
    inl.push(a);
    dnl.push(b);
    if (a === 'fail') inlFails++;
    if (b === 'fail') dnlFails++;
    if (a === 'fail' || b === 'fail') failCodes.push(lv.code);
  });
  // K15: the codes a limit applies to (with rows, those they cover; a DNL limit alone leaves out the first code).
  let checked = 0;
  inl.forEach((a, i) => (checked += a !== null || dnl[i] !== null ? 1 : 0));
  return { inl, dnl, failCodes, inlFails, dnlFails, checked };
}

/** K15: a limit drawn as a ± path in LSB: points (x, y ≥ 0) with `breaks` (indices starting a new piece). */
export interface LimitPath {
  x: number[];
  y: number[];
  breaks: number[];
  /** The legend's name of the path (the page's words). */
  name?: string;
  /** The largest limit (for the chart's range) and the path drawn ± about zero in a unit `k` times LSB (a display
   *  list item; limitPath.ts, so the drawing stays out of the first load). */
  max?: number;
  draw?(X: (v: number) => number, Y: (v: number) => number, k: number, color: string): unknown;
}

/** K15: what a chart draws of the typed limits, in LSB of `table`'s chosen line (results.ts `Guides`). */
export interface LimitGuides {
  inlLimit: number | null;
  dnlLimit: number | null;
  inlPath?: LimitPath | null;
  dnlPath?: LimitPath | null;
}

/** The one numbers of the limits as a chart draws them, in LSB of `table`'s chosen line (null with rows: their path is
 *  limitPath.ts' `limitGuides`, loaded only when rows are typed). */
export function limitNumbers(l: Limits, table: LinearityTable | null | undefined): LimitGuides {
  const one = (k: LimitKind) => (limitHasRows(l, k) ? null : limitLsbAt(l, k, 0, table?.chosen?.lsb ?? NaN, table?.fullScaleV ?? NaN));
  return { inlLimit: one('inl'), dnlLimit: one('dnl') };
}
