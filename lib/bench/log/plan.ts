// What a log is asked to do (D21, D22, D25, D69–D71): its rate (every reading, or the mean over an interval with min,
// max and count), its format (the instrument's own HMC log shape, or plain CSV) and the size an hour it will take,
// and when a run may be told to stop by itself. Pure: the page shows the size before a start from these, the worker
// checks what the page sends with the same functions.

import { METER_ROW_BYTES, SUPPLY_ROW_BYTES } from './hmcFormat';

/** D70: the intervals a mean may be taken over, in seconds. */
export const MEAN_INTERVALS = [1, 2, 5, 10, 30, 60] as const;
export type MeanInterval = (typeof MEAN_INTERVALS)[number];

/** D22, D70: which readings become rows. `every`: one row per reading (the default); `mean`: one row per interval
 * of the PC's clock with the mean, min, max and count of the readings in it, none for an interval without one. */
export type LogRate = { kind: 'every' } | { kind: 'mean'; intervalS: MeanInterval };

/** D21, D71: `hmc` the instrument's own log shape (the default; every reading only, it has one value column);
 * `csv` plain comma-separated with a header line of names and units and local ISO times. */
export type DataFormat = 'hmc' | 'csv';

export interface LogPlan {
  rate: LogRate;
  format: DataFormat;
  /** BL553: with every reading, write a row only when the reading differs from the row before (a meter's text as
   * sent, so its value and its flag; a supply's U1, I1, U2, I2 as sent, an off channel too), with one at least every
   * `KEEP_ROW_MS` while it stays the same. Absent (older settings and plans) is off. Not with a mean. */
  changes?: boolean;
}

/** BL553: while the reading stays the same, an on-change log still writes a row at least this often, so a gap of
 * rows (a lost link) can be told from a steady value. Written in the file's header, which the combined file reads. */
export const KEEP_ROW_MS = 60_000;

/** The default: every reading, in the HMC format (no forced mode: the visitor can always come back to it). */
export const DEFAULT_PLAN: LogPlan = { rate: { kind: 'every' }, format: 'hmc' };

export const samePlan = (a: LogPlan, b: LogPlan): boolean =>
  a.format === b.format && a.rate.kind === b.rate.kind && (a.rate.kind === 'every' || a.rate.intervalS === (b.rate as { intervalS: number }).intervalS) &&
  (a.changes === true) === (b.changes === true);

/** Why a plan cannot be used ('' when it can): an interval not in the list, an unknown format, or a mean in the
 * HMC format (it has one value column, so a mean is plain CSV only). */
export function planRefusal(p: unknown): string {
  if (p === null || typeof p !== 'object') return 'A log plan needs a rate and a format.';
  const { rate, format, changes } = p as { rate?: { kind?: unknown; intervalS?: unknown }; format?: unknown; changes?: unknown };
  if (format !== 'hmc' && format !== 'csv') return `Unknown log format "${String(format)}": "hmc" or "csv".`;
  if (rate === null || typeof rate !== 'object') return 'A log plan needs a rate.';
  if (changes !== undefined && typeof changes !== 'boolean') return '"Only when it changes" is true or false.';
  if (rate.kind === 'every') return '';
  if (changes === true && rate.kind === 'mean') return 'A mean has a row every interval: "only when it changes" is for every reading.';
  if (rate.kind !== 'mean') return `Unknown log rate "${String(rate.kind)}": "every" or "mean".`;
  if (!(MEAN_INTERVALS as readonly unknown[]).includes(rate.intervalS)) return `A mean is taken over ${MEAN_INTERVALS.join(', ')} s, not ${String(rate.intervalS)}.`;
  if (format === 'hmc') return 'A mean is written as plain CSV: the HMC format has one value column.';
  return '';
}

/** A clean copy of a plan that passed `planRefusal`. */
export const planOf = (p: LogPlan): LogPlan =>
  p.rate.kind === 'every'
    ? (p.changes === true ? { rate: { kind: 'every' }, format: p.format, changes: true } : { rate: { kind: 'every' }, format: p.format })
    : { rate: { kind: 'mean', intervalS: p.rate.intervalS }, format: p.format };

/** How a plan is written in the events file: `rate=every; format=hmc`, `rate=mean 10 s; format=csv`; BL553
 * `rate=every on change (a row at least every 60 s); format=hmc`. */
export const planText = (p: LogPlan): string =>
  `rate=${p.rate.kind === 'every' ? (p.changes === true ? `every on change (a row at least every ${KEEP_ROW_MS / 1000} s)` : 'every') : `mean ${p.rate.intervalS} s`}; format=${p.format}`;

/** The end of a data file's name after `<stem>_<n>` (D50, D71): `.CSV` for the HMC format, `.csv` for every reading
 * as plain CSV, `_avg10s.csv` for a mean over 10 s. The same `<n>` counter for all, so they never clash. */
export const dataTail = (p: LogPlan): string => (p.format === 'hmc' ? '.CSV' : p.rate.kind === 'every' ? '.csv' : `_avg${p.rate.intervalS}s.csv`);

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
 * plan that writes only changes is at most this (every reading changes), which the page says. The HMC
 * format without a sample keeps the figures B1a showed (METER_ROW_BYTES, SUPPLY_ROW_BYTES).
 */
export function estimateBytesPerHour(model: string, rate: LogRate, format: DataFormat, rowsPerSecond: number, sample?: string | readonly (string | null)[] | null): number {
  if (!(rowsPerSecond > 0)) return 0;
  const meter = /^HMC8012$/i.test(model);
  if (!meter && !/^HMC8042$/i.test(model)) return 0;
  const texts: readonly (string | null)[] = meter
    ? [typeof sample === 'string' && sample !== '' ? sample : METER_SAMPLE]
    : Array.isArray(sample) && sample.length === 4 ? sample : SUPPLY_SAMPLE;
  if (rate.kind === 'every') {
    if (format === 'hmc') {
      if (sample === undefined || sample === null || (meter && typeof sample !== 'string')) return (meter ? METER_ROW_BYTES : SUPPLY_ROW_BYTES) * rowsPerSecond * 3600;
      // `<value>;<flag>;hh:mm:ss:mmm` CR LF, or `U1;I1;U2;I2;hh:mm:ss:mmm` CR LF
      let n = meter ? 1 : 3;
      for (const t of texts) n += t === null ? 0 : t.length;
      return (n + 15) * rowsPerSecond * 3600;
    }
    let n = CSV_TIME_CHARS + 2;
    for (const t of texts) n += 1 + (t === null ? 0 : t.length);
    return n * rowsPerSecond * 3600;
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
