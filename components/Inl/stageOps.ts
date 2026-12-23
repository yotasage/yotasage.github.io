/**
 * K13a: what the Inspector, the dock and the headline's editor use to change the stage settings (stageEdit.ts), out
 * of stageEdit.ts so the page's first load does not carry them: those parts load on first use.
 */
import type { IdealSpec } from '../../lib/inl/linearityTypes';
import type { InlSession } from './useInlSession';
import type { StageEdit } from './stageEdit';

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

/** K22: `parseNumber` of a text that may end in the field's own unit ("640 mV" in mV: 640; "12 mA" in A: 0.012). */
export function parseIn(text: string, unit: string): number | null {
  const s = text.trim();
  return parseNumber(unit && unit !== 'V' && s.endsWith(unit) ? s.slice(0, -unit.length) : s);
}

/** One undo entry for a change of the stage settings. */
export function commitStages(x: InlSession, label: string, next: Partial<StageEdit>): void {
  x.commit(label, { ...x.edit, stages: { ...x.edit.stages, ...next } });
}

/** `o` with `k` set to `v`, or left out (automatic) when `v` is undefined. */
export function withKey<T extends object, K extends keyof T>(o: T, k: K, v: T[K] | undefined): T {
  const out = { ...o };
  if (v === undefined) delete out[k];
  else out[k] = v;
  return out;
}
