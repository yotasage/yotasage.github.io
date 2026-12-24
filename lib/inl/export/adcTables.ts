/**
 * L11c: an ADC test's tables as text (step L11b's Codes tab rows moved here from components/Inl/AdcCodes.tsx): one row
 * per code with its samples and the ideal count (histogram tests), the transition level into it with u, the DNL on the
 * end-point line, the INL on the end-point and best-fit lines with the chosen bar (k·u), and its state (missing, not
 * monotonic, not reached). `adcTable` is the header with units and the rows in full precision; `adcCodesText` writes it
 * as CSV or TSV with the other tables' cell rule (tables.ts `cell`, CRLF lines), `adcTsv` as the Codes tab's clipboard
 * text (LF lines), and `adcHistText` the code histogram alone (code, samples, ideal samples, state). Framework-free.
 */
import { idealCounts } from '../chart/adc';
import type { AdcResult } from '../adc/types';
import { checkAdcLimits } from '../adc/limits';
import { anyLimit, type Limits } from '../limits';
import { joined, LIMIT_TEXT, numCell, type Delimiter } from './tables';

export interface AdcRow {
  code: number;
  samples: number;
  ideal: number;
  t: number;
  tU: number;
  dnl: number;
  dnlBar: number;
  inlT: number;
  inlTBar: number;
  inlB: number;
  inlBBar: number;
  /** K23: the level in the input's unit (a histogram whose input is typed) and the hysteresis there (a stepped test
   *  with sweeps both ways), each with its standard uncertainty; NaN without one. */
  v: number;
  vU: number;
  h: number;
  hU: number;
  state: '' | 'missing' | 'nonmono' | 'notFound';
  /** K23: the typed limits at this code ('' when none applies or its values are not known). */
  limit: '' | 'pass' | 'inl' | 'dnl' | 'both';
}

/** The rows of an ADC result, bars `k`·u (k 1.96 for the 95 % interval, 1 for u); the limits checked on `line`, those in volts
 *  against the input's unit (`inputUnit`, K32). */
export function adcRows(r: AdcResult | null, k: number, limits?: Limits, line: 'terminal' | 'best-fit' = 'terminal', inputUnit = 'V'): AdcRow[] {
  if (!r) return [];
  const chk = limits ? checkAdcLimits(r, line === 'best-fit' ? 'bestFit' : 'terminal', limits, inputUnit) : null;
  const verdict = (i: number): AdcRow['limit'] => {
    const a = chk?.inl[i] ?? null;
    const b = chk?.dnl[i] ?? null;
    return a === 'fail' ? (b === 'fail' ? 'both' : 'inl') : b === 'fail' ? 'dnl' : a || b ? 'pass' : '';
  };
  const tr = r.transitions;
  const ideal = r.histogram ? idealCounts(r.histogram, tr.m) : null;
  const miss = new Set(tr.missing);
  const mono = new Set(tr.nonMonotonic ?? []);
  const nf = new Set(tr.notFound);
  const known = r.histogram?.known ?? null;
  const hy = r.stepped?.hysteresis.kind === 'hysteresis' ? r.stepped.hysteresis : null;
  const rows: AdcRow[] = new Array(tr.m);
  for (let i = 0; i < tr.m; i++) {
    const code = tr.codeMin + i;
    rows[i] = {
      code, samples: r.histogram ? r.histogram.counts[i] : NaN, ideal: ideal ? ideal[i] : NaN, t: tr.t[i], tU: tr.tU[i],
      dnl: tr.terminal.dnl[i], dnlBar: tr.terminal.dnlU[i] * k, inlT: tr.terminal.inl[i], inlTBar: tr.terminal.inlU[i] * k, inlB: tr.bestFit.inl[i], inlBBar: tr.bestFit.inlU[i] * k,
      v: known ? known.t[i] : NaN, vU: known ? known.tU[i] : NaN, h: hy ? hy.h[i] : NaN, hU: hy ? hy.hU[i] : NaN,
      state: miss.has(code) ? 'missing' : mono.has(code) ? 'nonmono' : nf.has(code) ? 'notFound' : '', limit: verdict(i),
    };
  }
  return rows;
}

export const STATE_TEXT = { '': '', missing: 'missing', nonmono: 'not monotonic', notFound: 'not reached' } as const;

/** K23: the columns only some tests have: the level in the input's unit (`volts`: that unit) and the hysteresis. */
export interface AdcExtra {
  volts?: string;
  hyst?: boolean;
  /** The limits' verdict (typed limits): what is inside them. */
  limits?: 'value' | 'interval';
}

export const adcExtraOf = (r: AdcResult | null, inputUnit: string, limits?: Limits): AdcExtra => ({ ...(limits && anyLimit(limits) ? { limits: limits.check === 'value' ? 'value' : 'interval' } : {}), ...(r?.histogram?.known ? { volts: inputUnit } : {}), ...(r?.stepped?.hysteresis.kind === 'hysteresis' ? { hyst: true } : {}) });

/** The Codes table: a header row with units, then one row per code (empty cells where a value is not known). */
export function adcTable(rows: readonly AdcRow[], unit: string, hist: boolean, k: number, x: AdcExtra = {}): string[][] {
  const bar = k === 1 ? 'u' : 'U95';
  const head = ['Code', ...(hist ? ['Samples', 'Ideal samples'] : []), `Transition (${unit})`, `Transition u (${unit})`, ...(x.volts ? [`Transition (${x.volts})`, `Transition u (${x.volts})`] : []), 'DNL end-point (LSB)', `DNL ${bar} (LSB)`, 'INL end-point (LSB)', `INL end-point ${bar} (LSB)`, 'INL best fit (LSB)', `INL best fit ${bar} (LSB)`, ...(x.hyst ? [`Hysteresis (${unit})`, `Hysteresis u (${unit})`] : []), 'State', ...(x.limits ? [x.limits === 'value' ? 'Limits (value inside)' : 'Limits (95 % interval inside)'] : [])];
  const out = [head];
  for (const r of rows) out.push([String(r.code), ...(hist ? [numCell(r.samples), numCell(r.ideal)] : []), numCell(r.t), numCell(r.tU), ...(x.volts ? [numCell(r.v), numCell(r.vU)] : []), numCell(r.dnl), numCell(r.dnlBar), numCell(r.inlT), numCell(r.inlTBar), numCell(r.inlB), numCell(r.inlBBar), ...(x.hyst ? [numCell(r.h), numCell(r.hU)] : []), STATE_TEXT[r.state], ...(x.limits ? [LIMIT_TEXT[r.limit]] : [])]);
  return out;
}

/** The Codes table as the Codes tab's clipboard text (tabs, LF lines, no cell quoting: no cell holds a tab). */
export const adcTsv = (rows: readonly AdcRow[], unit: string, hist: boolean, k: number, x?: AdcExtra): string => adcTable(rows, unit, hist, k, x).map((r) => r.join('\t')).join('\n');

/** The Codes table as a CSV or TSV file (the other tables' cell rule, CRLF lines). */
export const adcCodesText = (rows: readonly AdcRow[], unit: string, hist: boolean, k: number, d: Delimiter, x?: AdcExtra): string => joined(adcTable(rows, unit, hist, k, x), d);

/** K23: a row of the results' table: the value in full with its standard uncertainty and unit, the text the page shows
 *  and what it says below it (where, or why there is no value). The words are the page's (components/Inl/adcSetWords.ts). */
export interface AdcResultRow {
  item: string;
  value: number;
  u: number;
  unit: string;
  shown: string;
  more: string;
}

export const adcResultsText = (rows: readonly AdcResultRow[], d: Delimiter): string =>
  joined([['Item', 'Value', 'u', 'Unit', 'As shown', 'Remark'], ...rows.map((r) => [r.item, numCell(r.value), numCell(r.u), r.unit, r.shown, r.more])], d);

/** K23 (BL407): a stepped test's readings: a row per input step and code read there, the steps in time order. */
export function adcStepsText(r: AdcResult, unit: string, d: Delimiter): string {
  const q = r.stepped?.readings;
  const out = [['Step', `Input${unit ? ` (${unit})` : ''}`, 'Code', 'Readings']];
  if (q) for (let j = 0; j < q.x.length; j++) for (let i = q.start[j]; i < q.start[j + 1]; i++) out.push([String(j + 1), numCell(q.x[j]), String(q.code[i]), String(q.n[i])]);
  return joined(out, d);
}

/** The code histogram alone (histogram tests): code, samples, the ideal count and the state. */
export function adcHistText(rows: readonly AdcRow[], d: Delimiter): string {
  const out = [['Code', 'Samples', 'Ideal samples', 'State']];
  for (const r of rows) out.push([String(r.code), numCell(r.samples), numCell(r.ideal), STATE_TEXT[r.state]]);
  return joined(out, d);
}
