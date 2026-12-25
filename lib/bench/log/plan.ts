// What a log is asked to do (D21, D22, D25, D69–D71, L1): its mode (every reading, one reading every x s, or the mean
// over an interval with min, max and count), whether it writes a row only when it changes (an option of every mode),
// its format (the instrument's own HMC log shape, or plain CSV) and the size an hour it will take, and when a run may
// be told to stop by itself. Pure: the page shows the size before a start from these, the worker checks what the page
// sends with the same functions.

import { METER_ROW_BYTES, SUPPLY_ROW_BYTES } from './hmcFormat';

/** D70: the intervals a mean may be taken over, in seconds. */
export const MEAN_INTERVALS = [1, 2, 5, 10, 30, 60] as const;
export type MeanInterval = (typeof MEAN_INTERVALS)[number];

/** L1 ("every x s", owner 2026-12-17): the seconds between readings of an interval plan, 0.5 to 3600 in steps of
 * 0.5 s (a supply's driver polls at most twice a second; a whole or half second keeps file names short). */
export const INTERVAL_MIN_S = 0.5;
export const INTERVAL_MAX_S = 3600;
export const intervalOk = (s: unknown): s is number => typeof s === 'number' && s >= INTERVAL_MIN_S && s <= INTERVAL_MAX_S && Number.isInteger(s * 2);

/** D22, D70, L1: which readings become rows. `every`: one row per reading the driver keeps (the default; a meter's
 * every conversion); `interval`: the instrument is asked for one reading every `intervalS` and each is a row (an
 * instantaneous reading, not a mean: far less flows over the link, the point of the mode); `mean`: one row per
 * interval of the PC's clock with the mean, min, max and count of the readings in it, none for an interval without
 * one. */
export type LogRate = { kind: 'every' } | { kind: 'interval'; intervalS: number } | { kind: 'mean'; intervalS: MeanInterval };

/** D21, D71: `hmc` the instrument's own log shape (the default; every reading or an interval: it has one value
 * column, so never a mean); `csv` plain comma-separated with a header line of names and units and local ISO times. */
export type DataFormat = 'hmc' | 'csv';

/** L1: a plan is the mode (`rate`), the option "only when it changes" (`changes`) and the format. Plans stored before
 * L1 (every reading in either format, with or without `changes`, and a mean) are plans of this shape with the same
 * meaning, so settings and the `plans` levels load unchanged. */
export interface LogPlan {
  rate: LogRate;
  format: DataFormat;
  /** BL553, and L1 for every mode: write a row only when it differs from the row before (a meter's text as sent, so
   * its value and its flag; a supply's U1, I1, U2, I2 as sent, an off channel too; a mean's mean, min and max as
   * written), with one at least every `KEEP_ROW_MS` while it stays the same. Absent (older settings and plans) is
   * off. */
  changes?: boolean;
  /** BL557 (owner, 2026-12-17): with `changes`, how far a reading may move from the last row written and still count
   * as the same (`withinTolerance`, numpy's isclose rule). Absent, or both 0 (older settings and plans): the text as
   * sent is compared exactly, as BL553 did. Only with `changes`, and only when any part is above 0 (`planOf`). */
  tolerance?: Tolerance;
}

/** BL557: a change tolerance, `abs` in a meter's reading's own unit (V, A, Ω, °C …: its function's) and `relPct` in
 * percent of the last row's value. A supply compares its voltages with `absV` (V) and its currents with `absA` (A);
 * either absent (plans stored before 2026-12-17's second answer) falls back to `abs`, as it was then (`absFor`). */
export interface Tolerance {
  abs: number;
  relPct: number;
  absV?: number;
  absA?: number;
}

/** BL557: what an absolute tolerance applies to: a meter's reading (`''`), a supply's voltage (`'V'`) or current
 * (`'A'`). */
export type TolQuantity = '' | 'V' | 'A';

/** BL557: the absolute tolerance for one quantity (a supply's `absV`/`absA`, else `abs`). */
export const absFor = (t: Tolerance, q: TolQuantity): number => (q === 'V' ? t.absV ?? t.abs : q === 'A' ? t.absA ?? t.abs : t.abs);

/** BL557: the tolerance one quantity compares with (`{ abs, relPct }`), or null for the exact compare when both its
 * parts are 0 (a meter's with only a supply's parts set, say). */
export function tolFor(t: Tolerance | null, q: TolQuantity): Tolerance | null {
  if (t === null) return null;
  const abs = absFor(t, q);
  return abs > 0 || t.relPct > 0 ? { abs, relPct: t.relPct } : null;
}

const anyTol = (t: Tolerance): boolean => t.abs > 0 || t.relPct > 0 || (t.absV ?? 0) > 0 || (t.absA ?? 0) > 0;

/** BL557: the largest tolerance accepted, absolute (in the reading's unit) and relative (%). */
export const TOL_ABS_MAX = 1e9;
export const TOL_REL_MAX = 100;
export const tolAbsOk = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= TOL_ABS_MAX;
export const tolRelOk = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= TOL_REL_MAX;

/** BL557: the tolerance a plan has, or null for the exact compare of the text as sent (no "only when it changes",
 * no tolerance, or every part 0). Each quantity's part: `tolFor`. */
export const toleranceOf = (p: LogPlan): Tolerance | null =>
  p.changes === true && p.tolerance !== undefined && anyTol(p.tolerance) ? p.tolerance : null;

/** BL557: a clean copy of a tolerance (`absV`/`absA` only where given). */
export const tolCopy = (t: Tolerance): Tolerance => ({ abs: t.abs, relPct: t.relPct, ...(t.absV !== undefined ? { absV: t.absV } : {}), ...(t.absA !== undefined ? { absA: t.absA } : {}) });

/** BL557: whether reading `next` is still the same as `last` (the last row written) within `tol`, by numpy's isclose
 * rule: |next − last| <= abs + relPct / 100 × |last|. With both given the allowances add, so the larger one always
 * holds at least; exactly at the tolerance is still the same ("changed" means beyond it). */
export const withinTolerance = (next: number, last: number, tol: Tolerance): boolean =>
  Math.abs(next - last) <= tol.abs + (tol.relPct / 100) * Math.abs(last);

const NUMBER_TEXT = /^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?\s*$/;

/** BL557: whether a value as sent or written (`next`) is the same as the last row's (`last`): the same text, or,
 * with a tolerance, two numbers within it. Anything that is no number (a blank, an over range, an off channel) is
 * compared as text, so a flag or an output state that changes always counts as a change. */
export function sameValue(next: string | null, last: string | null, tol: Tolerance | null): boolean {
  if (next === last) return true;
  if (tol === null || next === null || last === null || !NUMBER_TEXT.test(next) || !NUMBER_TEXT.test(last)) return false;
  const a = Number(next);
  const b = Number(last);
  return Math.abs(b) < 9.9e37 && Math.abs(a) < 9.9e37 && withinTolerance(a, b, tol);
}

/** BL557: a tolerance in a file's header and the events file, for a meter `tolerance 0.001 in the reading's unit +
 * 0.1 % of the last row`, for a supply `tolerance 0.01 V and 0.005 A + 0.1 % of the last row`; '' when the
 * instrument's own parts are all 0 (it compares exactly). combine.ts reads both back with `TOLERANCE_RE` (groups 1–2
 * a meter's, 3–5 a supply's). */
export function toleranceWords(t: Tolerance, supply = false): string {
  if (!supply) return tolFor(t, '') === null ? '' : `tolerance ${t.abs} in the reading's unit + ${t.relPct} % of the last row`;
  const v = absFor(t, 'V');
  const a = absFor(t, 'A');
  return v > 0 || a > 0 || t.relPct > 0 ? `tolerance ${v} V and ${a} A + ${t.relPct} % of the last row` : '';
}
export const TOLERANCE_RE = /\(tolerance (?:(\S+) in the reading's unit|(\S+) V and (\S+) A) \+ (\S+) % of the last row\)/;

/** BL553: while the reading stays the same, an on-change log still writes a row at least this often, so a gap of
 * rows (a lost link) can be told from a steady value. Written in the file's header, which the combined file reads.
 * L1: an interval plan of this or more writes every reading. */
export const KEEP_ROW_MS = 60_000;

/** The default: every reading, in the HMC format (no forced mode: the visitor can always come back to it). */
export const DEFAULT_PLAN: LogPlan = { rate: { kind: 'every' }, format: 'hmc' };

/** The seconds of an interval or a mean (0: every reading). */
export const rateSeconds = (r: LogRate): number => (r.kind === 'every' ? 0 : r.intervalS);

const sameTol = (a: Tolerance | null, b: Tolerance | null): boolean =>
  a === null ? b === null : b !== null && a.abs === b.abs && a.relPct === b.relPct && a.absV === b.absV && a.absA === b.absA;

export const samePlan = (a: LogPlan, b: LogPlan): boolean =>
  a.format === b.format && a.rate.kind === b.rate.kind && rateSeconds(a.rate) === rateSeconds(b.rate) && (a.changes === true) === (b.changes === true) && sameTol(toleranceOf(a), toleranceOf(b));

/** Why a plan cannot be used ('' when it can): an unknown mode, seconds out of bounds, an unknown format, or a mean in
 * the HMC format (it has one value column, so a mean is plain CSV only). */
export function planRefusal(p: unknown): string {
  if (p === null || typeof p !== 'object') return 'A log plan needs a rate and a format.';
  const { rate, format, changes, tolerance } = p as { rate?: { kind?: unknown; intervalS?: unknown }; format?: unknown; changes?: unknown; tolerance?: unknown };
  if (format !== 'hmc' && format !== 'csv') return `Unknown log format "${String(format)}": "hmc" or "csv".`;
  if (rate === null || typeof rate !== 'object') return 'A log plan needs a rate.';
  if (changes !== undefined && typeof changes !== 'boolean') return '"Only when it changes" is true or false.';
  if (tolerance !== undefined) {
    const t = tolerance as { abs?: unknown; relPct?: unknown; absV?: unknown; absA?: unknown } | null;
    if (t === null || typeof t !== 'object') return 'A change tolerance has an absolute and a relative part.';
    if (!tolAbsOk(t.abs)) return `An absolute tolerance is 0 to ${TOL_ABS_MAX} in the reading's unit, not ${String(t.abs)}.`;
    if (t.absV !== undefined && !tolAbsOk(t.absV)) return `A supply's voltage tolerance is 0 to ${TOL_ABS_MAX} V, not ${String(t.absV)}.`;
    if (t.absA !== undefined && !tolAbsOk(t.absA)) return `A supply's current tolerance is 0 to ${TOL_ABS_MAX} A, not ${String(t.absA)}.`;
    if (!tolRelOk(t.relPct)) return `A relative tolerance is 0 to ${TOL_REL_MAX} %, not ${String(t.relPct)}.`;
  }
  if (rate.kind === 'every') return '';
  if (rate.kind === 'interval') {
    return intervalOk(rate.intervalS) ? '' : `A reading is asked for every ${INTERVAL_MIN_S} to ${INTERVAL_MAX_S} s in steps of ${INTERVAL_MIN_S} s, not ${String(rate.intervalS)}.`;
  }
  if (rate.kind !== 'mean') return `Unknown log rate "${String(rate.kind)}": "every", "interval" or "mean".`;
  if (!(MEAN_INTERVALS as readonly unknown[]).includes(rate.intervalS)) return `A mean is taken over ${MEAN_INTERVALS.join(', ')} s, not ${String(rate.intervalS)}.`;
  if (format === 'hmc') return 'A mean is written as plain CSV: the HMC format has one value column.';
  return '';
}

/** A clean copy of a plan that passed `planRefusal`. */
export function planOf(p: LogPlan): LogPlan {
  const r = p.rate;
  const rate: LogRate = r.kind === 'every' ? { kind: 'every' } : r.kind === 'interval' ? { kind: 'interval', intervalS: r.intervalS } : { kind: 'mean', intervalS: r.intervalS };
  if (p.changes !== true) return { rate, format: p.format };
  const tol = toleranceOf(p);
  return tol === null ? { rate, format: p.format, changes: true } : { rate, format: p.format, changes: true, tolerance: tolCopy(tol) };
}

/** How a plan is written in the events file: `rate=every; format=hmc`, `rate=mean 10 s; format=csv`, L1
 * `rate=every 10 s; format=hmc`; BL553 `rate=every on change (a row at least every 60 s); format=hmc`, and the same
 * words after any mode; BL557 `rate=every on change (tolerance 0.001 in the reading's unit + 0.1 % of the last row)
 * (a row at least every 60 s); format=hmc`, a supply's (`supply`) `(tolerance 0.01 V and 0.005 A + 0.1 % of the last
 * row)`. */
export function planText(p: LogPlan, supply = false): string {
  const tol = toleranceOf(p);
  const words = tol === null ? '' : toleranceWords(tol, supply);
  const chg = p.changes === true ? ` on change${words === '' ? '' : ` (${words})`} (a row at least every ${KEEP_ROW_MS / 1000} s)` : '';
  return `rate=${p.rate.kind === 'every' ? 'every' : `${p.rate.kind === 'mean' ? 'mean' : 'every'} ${p.rate.intervalS} s`}${chg}; format=${p.format}`;
}

/** The end of a data file's name after `<stem>_<n>` (D50, D71): `.CSV` for the HMC format, `.csv` for every reading
 * as plain CSV, `_avg10s.csv` for a mean over 10 s, L1 `_every10s.csv` for a reading every 10 s as plain CSV (an HMC
 * file says its interval in its header and keeps `.CSV`). The same `<n>` counter for all, so they never clash. */
export const dataTail = (p: LogPlan): string =>
  p.format === 'hmc' ? '.CSV' : p.rate.kind === 'every' ? '.csv' : `_${p.rate.kind === 'mean' ? 'avg' : 'every'}${p.rate.intervalS}s.csv`;

// --- size an hour (D22, D70) ---------------------------------------------------------------------------------------

/** Characters of a plain CSV row's time, `2026-12-15T09:30:00.000+01:00`. */
export const CSV_TIME_CHARS = 29;
/** Typical replies when none was read yet: a meter's `FETC?` (9 digits) and a supply's U and I (`MEAS`). */
export const METER_SAMPLE = '-5.77011919E+00';
export const SUPPLY_SAMPLE: readonly (string | null)[] = ['5.000E+00', '1.0000E-01', '1.2000E+01', '5.0000E-02'];

/** Characters of the mean of readings like `text` (meanText in average.ts: two more digits). */
export function meanChars(text: string): number {
  const m = /^[+-]?\d*\.?(\d*)(?:[Ee][+-]?\d+)?$/.exec(text);
  if (m === null || text === '') return text.length + 2;
  // An integer gets a point and two decimals; otherwise two more decimals. A minus sign may come and go: counted as
  // in the sample.
  return text.length + (m[1].length === 0 && text.indexOf('.') < 0 ? 3 : 2);
}

const digits = (n: number): number => (n < 10 ? 1 : n < 100 ? 2 : n < 1000 ? 3 : n < 10_000 ? 4 : n < 100_000 ? 5 : String(Math.round(n)).length);

/**
 * Bytes an hour of rows a log would write (D22): the size shown beside Start before a start. `model` `HMC8012` or
 * `HMC8042` (0 for any other); `rowsPerSecond` the readings a second (a meter's ADC rate, a supply's polls);
 * `sample` the last reply as sent (meter) or U1, I1, U2, I2 as sent with null for an off channel (supply), or nothing
 * for typical values. Headers are left out (a few hundred bytes once a file): this is how fast a file grows. BL553: a
 * plan that writes only changes is at most this (every reading changes), which the page says. L1: an interval plan
 * writes one row every `intervalS` (`rowsPerSecond` only says that a rate is known); a mean on change is at most the
 * mean's size, as is every reading on change. The HMC
 * format without a sample keeps the figures B1a showed (METER_ROW_BYTES, SUPPLY_ROW_BYTES).
 */
export function estimateBytesPerHour(model: string, rate: LogRate, format: DataFormat, rowsPerSecond: number, sample?: string | readonly (string | null)[] | null): number {
  if (!(rowsPerSecond > 0)) return 0;
  const meter = /^HMC8012$/i.test(model);
  if (!meter && !/^HMC8042$/i.test(model)) return 0;
  const texts: readonly (string | null)[] = meter
    ? [typeof sample === 'string' && sample !== '' ? sample : METER_SAMPLE]
    : Array.isArray(sample) && sample.length === 4 ? sample : SUPPLY_SAMPLE;
  if (rate.kind !== 'mean') {
    // L1: an interval plan asks for one reading every `intervalS` (the driver is paced to it), whatever the rate.
    const perS = rate.kind === 'interval' ? 1 / rate.intervalS : rowsPerSecond;
    if (format === 'hmc') {
      if (sample === undefined || sample === null || (meter && typeof sample !== 'string')) return (meter ? METER_ROW_BYTES : SUPPLY_ROW_BYTES) * perS * 3600;
      // `<value>;<flag>;hh:mm:ss:mmm` CR LF, or `U1;I1;U2;I2;hh:mm:ss:mmm` CR LF
      let n = meter ? 1 : 3;
      for (const t of texts) n += t === null ? 0 : t.length;
      return (n + 15) * perS * 3600;
    }
    let n = CSV_TIME_CHARS + 2;
    for (const t of texts) n += 1 + (t === null ? 0 : t.length);
    return n * perS * 3600;
  }
  // A mean: one row an interval that has a reading; `,mean,min,max` per value and `,count`.
  const perRow = rowsPerSecond * rate.intervalS;
  const rows = perRow >= 1 ? 3600 / rate.intervalS : rowsPerSecond * 3600;
  let n = CSV_TIME_CHARS + 2 + 1 + digits(Math.round(perRow < 1 ? 1 : perRow));
  for (const t of texts) n += t === null ? 3 : 3 + meanChars(t) + 2 * t.length;
  return n * rows;
}

// --- stop after (D25, D69) -----------------------------------------------------------------------------------------

/** A run may be told to stop at most this far ahead. */
export const STOP_AHEAD_MAX_MS = 7 * 86_400_000;

/** Why a stop time cannot be set ('' when it can): `at` and `now` in Unix ms. */
export function stopAtRefusal(at: unknown, now: number): string {
  if (typeof at !== 'number' || !Number.isFinite(at)) return 'A stop time is a time of the clock (Unix ms).';
  if (at <= now) return 'That time has passed: pick a later one.';
  if (at - now > STOP_AHEAD_MAX_MS) return 'That is more than 7 days ahead: pick an earlier time.';
  return '';
}

/** "Stop at hh:mm": the next time the computer's clock shows `h:m` after `now` (Unix ms), today or tomorrow, in the
 * local time of this machine (the page's). A time the clock skips at a change of daylight saving comes an hour
 * later, as `Date` makes it. */
export function nextClockTime(h: number, m: number, now: number): number {
  const d = new Date(now);
  const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m, 0, 0).getTime();
  return at > now ? at : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, h, m, 0, 0).getTime();
}
