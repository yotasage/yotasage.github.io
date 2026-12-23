/**
 * The session file's and the settings link's readers (K24c, out of session.ts): each checks a value's type and range and
 * throws `Bad` with the path of the first wrong field; `partial` keeps the fields of a stage's settings the core knows.
 */

import { checkSettings } from '../worker/protocol';

/** Entries of a record by log id. */
export const MAX_LOGS = 64;
const NAME = 256;

export class Bad extends Error {}
export const bad = (why: string): never => {
  throw new Bad(why);
};
export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const obj = (v: unknown, p: string): Record<string, unknown> => (isObj(v) ? v : bad(`${p}: an object expected`));
export const str = (v: unknown, p: string, max = NAME): string => (typeof v === 'string' && v.length <= max ? v : bad(`${p}: a text of at most ${max} characters expected`));
export const bool = (v: unknown, p: string): boolean => (typeof v === 'boolean' ? v : bad(`${p}: true or false expected`));
export const fin = (v: unknown, p: string, min = -1e15, max = 1e15): number => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : bad(`${p}: a number in [${min}, ${max}] expected`));
export const int = (v: unknown, p: string, min: number, max: number): number => (Number.isInteger(v) ? fin(v, p, min, max) : bad(`${p}: an integer in [${min}, ${max}] expected`));
export const nul = <T>(v: unknown, f: (v: unknown) => T): T | null => (v === null || v === undefined ? null : f(v));
export const list = <T>(v: unknown, p: string, max: number, f: (v: unknown, p: string) => T): T[] => {
  if (!Array.isArray(v) || v.length > max) bad(`${p}: a list of at most ${max} items expected`);
  return (v as unknown[]).map((e, i) => f(e, `${p}[${i}]`));
};
export const rec = <T>(v: unknown, p: string, f: (v: unknown, p: string) => T): Record<string, T> => {
  const o = obj(v, p);
  const keys = Object.keys(o);
  if (keys.length > MAX_LOGS) bad(`${p}: at most ${MAX_LOGS} entries expected`);
  const out: Record<string, T> = {};
  for (const k of keys) out[str(k, `${p} key`)] = f(o[k], `${p}[${JSON.stringify(k.slice(0, 40))}]`);
  return out;
};
/** The core's settings check on a fragment (`wrap` puts the value where the settings hold it). */
export const core = (wrap: Record<string, unknown>, p: string): void => {
  const e = checkSettings({ v: 1, ...wrap });
  if (e) bad(`${p}: ${e.replace(/^settings(\.[^:]*)?: /, '')}`);
};
/** A partial settings object: each key the core does not know dropped, each it knows checked by the core. */
export function partial(v: unknown, p: string, wrap: (o: Record<string, unknown>) => Record<string, unknown>): Record<string, unknown> {
  const o = obj(v, p);
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(o)) {
    if (val === undefined) continue;
    const e = checkSettings({ v: 1, ...wrap({ [k]: val }) });
    if (e && /not a field of this message/.test(e)) continue;
    if (e) bad(`${p}.${k}: ${e.replace(/^[^:]*: /, '')}`);
    out[k] = val;
  }
  return out;
}
