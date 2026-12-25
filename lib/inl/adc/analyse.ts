/**
 * Step L11a: an ADC test of one log, as the core runs it for the `adc` request. The log's own column is the codes
 * (histogram) or the input (stepped, with a linked code log paired reading by reading: by index when either log has no
 * clock times and both hold as many readings, else the nearest code reading within one reading interval on the
 * reference clock, D19). `mode: 'auto'` takes `detect.ts`'s guess; a DAC staircase gives no ADC result.
 */

import { alignedTimes } from '../logs';
import type { LinkClockReport } from '../linkClock';
import type { ColumnPair } from './columns';
import type { LogClock, LogView, SampleMask, Selection } from '../types';
import { detectMode, type Detected } from './detect';
import { analyseHistogram } from './histogram';
import { analyseStepped } from './stepped';
import { AdcError } from './transitions';
import { DEFAULT_ADC_SETTINGS, type AdcResult, type AdcSettings } from './types';

/** The `adc` request's settings: the test's own, the log's selection and the code log for a stepped test. */
export interface AdcRequestSettings extends Partial<AdcSettings> {
  selection?: Partial<Selection>;
  codes?: { log: string; clock: LogClock | null; /** K30 (BL824): its clock fitted (linkClock.ts), `clock` the fallback. */ fit?: boolean } | null;
  /** K21 (BL401): the stepped test's input and code columns in the log's own file(s), by name; they go before `codes`.
   *  Absent or null with neither `codes`: the pair columns.ts finds, when `mode` is `stepped`. */
  columns?: ColumnPair | null;
}

export interface AdcPayload {
  log: string;
  /** The request's cache key (`adc.` + 28 hex digits). */
  key: string;
  detected: Detected;
  /** K21 (BL401): the columns of the log's own file(s) a stepped test took, with the input's unit; else absent. */
  columns?: ColumnPair & { inputUnit: string; typed: boolean };
  /** K30 (BL824): the code log's clock when a fit was asked for: how it was found, or why the typed one was used. */
  codeClock?: LinkClockReport;
  /** Null when the mode is a DAC staircase (detected, or nothing to test). */
  result: AdcResult | null;
}

export interface AdcColumn {
  view: LogView;
  clock: LogClock;
  name: string;
  unit: string;
}

/** Reading i of `input` → the code paired with it (NaN when none). */
export function pairCodes(input: AdcColumn, codes: AdcColumn): Float64Array {
  const n = input.view.n;
  const out = new Float64Array(n).fill(NaN);
  const cv = codes.view;
  if ((!input.view.timed || !cv.timed) && cv.n === n) {
    out.set(cv.values.subarray(0, n));
    return out;
  }
  const ti = alignedTimes(input.view, input.clock);
  const tc = alignedTimes(cv, codes.clock);
  const order = Int32Array.from({ length: cv.n }, (_, j) => j);
  let sorted = true;
  for (let j = 1; j < cv.n; j++) if (tc[j] < tc[j - 1]) sorted = false;
  if (!sorted) order.sort((a, b) => tc[a] - tc[b]);
  const maxGap = Math.max(input.view.intervalMs, cv.intervalMs, 1e-9);
  for (let i = 0; i < n; i++) {
    const t = ti[i];
    let lo = 0;
    let hi = cv.n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tc[order[mid]] < t) lo = mid + 1;
      else hi = mid;
    }
    let best = -1;
    let gap = Infinity;
    for (const j of [lo - 1, lo]) if (j >= 0 && j < cv.n && Math.abs(tc[order[j]] - t) < gap) {
      gap = Math.abs(tc[order[j]] - t);
      best = order[j];
    }
    if (best >= 0 && gap <= maxGap) out[i] = cv.values[best];
  }
  return out;
}

/** K21 (BL401): the stepped test of two columns of one log, reading by reading. */
export function analyseAdcColumns(input: { name: string; unit: string; values: Float64Array }, codes: { name: string; unit: string; values: Float64Array }, mask: SampleMask, typed: Partial<AdcSettings>): { detected: Detected; result: AdcResult } {
  const detected = detectMode([input, codes]);
  return { detected, result: analyseStepped(input.values, (i) => codes.values[i], mask, { ...DEFAULT_ADC_SETTINGS, ...typed }) };
}

/** Detects the mode and runs the test it names (or the typed one). */
export function analyseAdcLog(input: AdcColumn, mask: SampleMask, codes: AdcColumn | null, typed: Partial<AdcSettings>): { detected: Detected; result: AdcResult | null } {
  const settings: AdcSettings = { ...DEFAULT_ADC_SETTINGS, ...typed };
  const columns = [{ name: input.name, unit: input.unit, values: input.view.values }];
  if (codes) columns.push({ name: codes.name, unit: codes.unit, values: codes.view.values });
  const detected = detectMode(columns);
  const mode = settings.mode !== 'auto' ? settings.mode : detected.mode === 'adc-histogram' ? 'histogram' : detected.mode === 'adc-stepped' ? 'stepped' : null;
  if (!mode) return { detected, result: null };
  if (mode === 'histogram') return { detected, result: analyseHistogram(input.view.values, mask, settings) };
  if (!codes) throw new AdcError('A stepped test needs a code log linked to the input log.');
  const paired = pairCodes(input, codes);
  return { detected, result: analyseStepped(input.view.values, (i) => paired[i], mask, settings) };
}
