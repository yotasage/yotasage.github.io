/**
 * K13a: what the Inspector, the dock and the headline's editor use to change the stage settings (stageEdit.ts), out
 * of stageEdit.ts so the page's first load does not carry them: those parts load on first use.
 */
import { inUnit } from '../../lib/inl/headline/ownUnit';
import type { IdealSpec } from '../../lib/inl/linearityTypes';
import type { TFunc } from '../../lib/ui/i18n';
import type { InlEditState, InlSession } from './useInlSession';
import type { OwnStages, StageEdit } from './stageEdit';

/** The ideal line's LSB (V, positive). */
export const idealLsb = (spec: Pick<IdealSpec, 'bits' | 'fullScaleV' | 'divisor'>): number => Math.abs(spec.fullScaleV) / (spec.divisor === 'codes' ? 2 ** spec.bits : 2 ** spec.bits - 1);

/** Integer codes typed with commas, spaces or semicolons; null when one is not an integer. */
export function parseCodes(text: string): number[] | null {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  if (!parts.length) return null;
  const out = parts.map(Number);
  return out.every((v) => Number.isInteger(v) && Math.abs(v) < 2 ** 31) ? out : null;
}

/** A number typed with a decimal point or comma and an optional SI prefix (m, µ/u, k); null when it is not one. */
export function parseNumber(text: string): number | null {
  const m = /^\s*([+−-]?\d*(?:[.,]\d*)?(?:e[+−-]?\d+)?)\s*([munµk]?)\s*[vV]?\s*$/i.exec(text);
  if (!m || !/\d/.test(m[1])) return null;
  const v = Number(m[1].replace(',', '.').replace(/−/g, '-'));
  const scale: Record<string, number> = { m: 1e-3, u: 1e-6, µ: 1e-6, n: 1e-9, k: 1e3, '': 1 };
  const s = scale[m[2]] ?? scale[m[2].toLowerCase()];
  return Number.isFinite(v) && s !== undefined ? v * s : null;
}

/** K22: `parseNumber` of a text that may end in the field's own unit ("640 mV" in mV: 640; "12 mA" in A: 0.012). K32: or
 *  in another unit of the same quantity ("0.64 V" in mV: 640); one of another quantity ("3 V" in A) is not read. */
export function parseIn(text: string, unit: string): number | null {
  const s = text.trim();
  if (!unit || unit === 'V') return parseNumber(s);
  if (s.endsWith(unit)) return parseNumber(s.slice(0, -unit.length));
  const plain = /v$/i.test(s) ? null : parseNumber(s);
  if (plain !== null) return plain;
  const m = /^([+−-]?[\d.,]+(?:e[+−-]?\d+)?)\s*(\D.*)$/i.exec(s);
  const v = m && parseNumber(m[1]);
  return m && v !== null ? inUnit(v, m[2], unit) : null;
}

/** One undo entry for a change of the stage settings. */
export function commitStages(x: InlSession, label: string, next: Partial<StageEdit>): void {
  x.commit(label, { ...x.edit, stages: { ...x.edit.stages, ...next } });
}

/** K24c (BL256): the stages a log can have settings of its own for. */
export type OwnKey = keyof OwnStages;

/** The Steps or Levels settings a log is analysed with: its own, else the shared ones. */
export const stageOf = <K extends OwnKey>(edit: InlEditState, log: string, k: K): StageEdit[K] => (edit.own?.[log]?.[k] as StageEdit[K] | undefined) ?? edit.stages[k];

/** The edit with a log's own settings of a stage put in place (null: the shared ones again). */
export function withOwn(edit: InlEditState, log: string, k: OwnKey, v: OwnStages[OwnKey] | null): InlEditState {
  const { [k]: _was, ...rest } = edit.own?.[log] ?? {};
  const mine = (v ? { ...rest, [k]: v } : rest) as OwnStages;
  const { [log]: _log, ...others } = edit.own ?? {};
  const own = Object.keys(mine).length ? { ...others, [log]: mine } : others;
  const { own: _own, ...e } = edit;
  return Object.keys(own).length ? { ...e, own } : e;
}

/** One undo entry for a change of a log's Steps or Levels settings: its own when it has any (named in the label), else
 *  the shared ones. */
export function commitStage<K extends OwnKey>(x: InlSession, t: TFunc, log: string, name: string, k: K, label: string, next: StageEdit[K]): void {
  if (x.edit.own?.[log]?.[k]) x.commit(t('inl.own.undo', { log: name, what: label }), withOwn(x.edit, log, k, next));
  else commitStages(x, label, { [k]: next } as Partial<StageEdit>);
}

/** `o` with `k` set to `v`, or left out (automatic) when `v` is undefined. */
export function withKey<T extends object, K extends keyof T>(o: T, k: K, v: T[K] | undefined): T {
  const out = { ...o };
  if (v === undefined) delete out[k];
  else out[k] = v;
  return out;
}
