/**
 * Step K21: the typed settings of an ADC test beyond its mode and input, as the page's edit, the session, the settings
 * link and the kept settings hold them (`AdcEdit.more`): each only when typed, so an entry without any is what it was
 * before and older files read as before. `readAdcMore` checks one from a file or link (the ranges are those of the
 * core's own check, worker/protocol.ts); `tidyAdcMore` drops what is not typed.
 */

import type { ColumnPair } from './columns';
import type { AdcSettings } from './types';

export interface AdcMore extends Partial<Pick<AdcSettings, 'bits' | 'codeMin' | 'groupTol' | 'fullScale' | 'rangeLow'>> {
  /** BL401: the input and code columns of the log's own file. */
  columns?: ColumnPair | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, min = -Infinity, max = Infinity): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const whole = (v: unknown, min: number, max: number): boolean => num(v, min, max) && Number.isInteger(v);
const name = (v: unknown): boolean => typeof v === 'string' && v.length > 0 && v.length <= 1024;

/** Per setting: whether a value is allowed, and the words when it is not. */
const RULES: { [K in keyof Required<AdcMore>]: [(v: unknown) => boolean, string] } = {
  bits: [(v) => whole(v, 2, 24), 'a whole number from 2 to 24'],
  codeMin: [(v) => whole(v, -(2 ** 31), 2 ** 31), 'a whole number'],
  groupTol: [(v) => num(v, 0), 'a number from 0'],
  fullScale: [(v) => num(v, 1e-12, 1e12), 'a number over 0'],
  rangeLow: [(v) => num(v, -1e12, 1e12), 'a number'],
  columns: [(v) => isObj(v) && name(v.input) && name(v.codes), 'the names of two columns (input, codes)'],
};
const KEYS = Object.keys(RULES) as Array<keyof AdcMore>;

/** The typed settings only (null, `auto` and absent ones left out); undefined when none is typed. */
export function tidyAdcMore(m: AdcMore | null | undefined): AdcMore | undefined {
  const out: Record<string, unknown> = {};
  for (const k of KEYS) {
    const v = m?.[k];
    if (v !== undefined && v !== null && v !== 'auto') out[k] = v;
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
