// V1a (D529, D532): modifiers from outside (a session, a link, the builder) rebuilt from known parts only, or null.
// Small on purpose: loggerCheck.ts, on the page's first load, takes only this; steps.ts's checkMods says why a list
// was refused, with the same rules.

import type { ValueMod } from './capture';

export const MAX_MODS = 8;
export const MAX_WORDS = 16;
export const MAX_PLACES = 12;
export const MAX_MOD_TEXT = 64;

type Obj = Record<string, unknown>;
const num = (v: unknown, nonzero?: boolean): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e300 && !(nonzero && v === 0);
const txt = (v: unknown, empty?: boolean): v is string => typeof v === 'string' && v.length <= MAX_MOD_TEXT && (empty || v !== '');

/** One modifier rebuilt, or null when it is not one. */
export function cleanMod(x: unknown): ValueMod | null {
  if (!x || typeof x !== 'object') return null;
  const m = x as Obj;
  const k = m.kind;
  if (k === 'lower' || k === 'upper' || k === 'trim') return { kind: k };
  if (k === 'replace' && txt(m.find) && txt(m.with, true)) return { kind: k, find: m.find, with: m.with };
  if (k === 'scale' && num(m.factor) && (m.div === undefined || num(m.div, true)) && (m.offset === undefined || num(m.offset))) {
    const s: { kind: 'scale'; factor: number; div?: number; offset?: number } = { kind: k, factor: m.factor };
    if (m.div !== undefined) s.div = m.div as number;
    if (m.offset !== undefined) s.offset = m.offset as number;
    return s;
  }
  if (k === 'words' && Array.isArray(m.words) && m.words.length > 0 && m.words.length <= MAX_WORDS && m.words.every((w) => !!w && txt((w as Obj).text) && num((w as Obj).value))) {
    return { kind: k, words: (m.words as Obj[]).map((w) => ({ text: w.text as string, value: w.value as number })) };
  }
  if (k === 'decimals' && Number.isInteger(m.places) && (m.places as number) >= 0 && (m.places as number) <= MAX_PLACES) return { kind: k, places: m.places as number };
  return null;
}

/** Modifiers rebuilt from known parts only (unknown fields dropped), or null when any is not one. */
export function cleanMods(x: unknown): ValueMod[] | null {
  if (!Array.isArray(x) || x.length > MAX_MODS) return null;
  const out: ValueMod[] = [];
  for (const m of x) {
    const c = cleanMod(m);
    if (c === null) return null;
    out.push(c);
  }
  return out;
}
