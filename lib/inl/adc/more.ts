/**
 * Step K21: the typed settings of an ADC test beyond its mode and input, as the page's edit, the session, the settings
 * link and the kept settings hold them (`AdcEdit.more`): each only when typed, so an entry without any is what it was
 * before and older files read as before. `readAdcMore` checks one from a file or link (the ranges are those of the
 * core's own check, worker/protocol.ts); `tidyAdcMore` drops what is not typed.
 */

import type { ColumnPair } from './columns';
import type { AdcSettings } from './types';

export interface AdcMore extends Partial<Pick<AdcSettings, 'bits' | 'codeMin' | 'groupTol' | 'fullScale' | 'rangeLow' | 'sine' | 'ramp' | 'sineFit' | 'level' | 'correlated'>> {
  /** BL401: the input and code columns of the log's own file. */
  columns?: ColumnPair | null;
  /** K32: the unit a histogram's input is typed in (absent: V). A label only: the core computes in the numbers as typed
   *  and never sees it (adcRuns.ts' `adcRequestOf`). */
  unit?: string | null;
}

/** K32: the longest unit that can be typed. */
export const UNIT_MAX = 16;
/** K32: whether a text can be a unit: 1–16 characters, no spaces at its ends, no control characters. */
export const goodUnit = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= UNIT_MAX && v === v.trim() && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(v);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, min = -Infinity, max = Infinity): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const orNull = (v: unknown, min: number): boolean => v === null || num(v, min, 1e12);
const whole = (v: unknown, min: number, max: number): boolean => num(v, min, max) && Number.isInteger(v);
const name = (v: unknown): boolean => typeof v === 'string' && v.length > 0 && v.length <= 1024;

/** Per setting: whether a value is allowed, and the words when it is not. */
const RULES: { [K in keyof Required<AdcMore>]: [(v: unknown) => boolean, string] } = {
  bits: [(v) => whole(v, 2, 24), 'a whole number from 2 to 24'],
  codeMin: [(v) => whole(v, -(2 ** 31), 2 ** 31), 'a whole number'],
  groupTol: [(v) => num(v, 0), 'a number from 0'],
  fullScale: [(v) => num(v, 1e-12, 1e12), 'a number over 0'],
  rangeLow: [(v) => num(v, -1e12, 1e12), 'a number'],
  sine: [(v) => isObj(v) && num(v.amplitude, 1e-12, 1e12) && orNull(v.centre, -1e12) && orNull(v.u, 0), 'an amplitude over 0, a centre and an uncertainty (numbers or null)'],
  ramp: [(v) => isObj(v) && num(v.from, -1e12, 1e12) && num(v.to, -1e12, 1e12) && v.to > v.from && orNull(v.u, 0), 'a range that goes up and an uncertainty (a number or null)'],
  sineFit: [(v) => typeof v === 'boolean', 'true or false'],
  level: [(v) => v === 'half', 'mean or half'],
  correlated: [(v) => typeof v === 'boolean', 'true or false'],
  columns: [(v) => isObj(v) && name(v.input) && name(v.codes), 'the names of two columns (input, codes)'],
  unit: [goodUnit, 'a unit of 1 to 16 characters'],
};
const KEYS = Object.keys(RULES) as Array<keyof AdcMore>;

/** The typed settings only (null, false, for `correlated` true, `auto`, `mean`, the unit V and absent ones left out); undefined when none is typed. */
export function tidyAdcMore(m: AdcMore | null | undefined): AdcMore | undefined {
  const out: Record<string, unknown> = {};
  for (const k of KEYS) {
    const v = m?.[k];
    if (v !== undefined && v !== null && v !== 'auto' && v !== (k === 'correlated') && v !== 'mean' && !(k === 'unit' && v === 'V')) out[k] = v;
  }
  return Object.keys(out).length ? (out as AdcMore) : undefined;
}

/** The settings of a file or link, checked (`bad` throws with the path); undefined when none is typed. */
export function readAdcMore(v: unknown, p: string, bad: (why: string) => never): AdcMore | undefined {
  if (v === undefined || v === null) return undefined;
  if (!isObj(v)) return bad(`${p}: an object expected`);
  const typed = tidyAdcMore(v as AdcMore);
  for (const k of KEYS) if (typed?.[k] !== undefined && !RULES[k][0](typed[k])) bad(`${p}.${k}: ${RULES[k][1]} expected`);
  return typed;
}
