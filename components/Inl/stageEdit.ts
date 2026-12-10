/**
 * L7a: the stage settings the visitor changes in the Inspector (steps, levels and codes, the pair's differential,
 * linearity) as part of `InlEditState`, so each change is one undo entry, and how they become `InlSettingsV1`. A field
 * left out is automatic (the stage's own default or its automatic value); the Inspector shows that value and a way back.
 */
import type { IdealTyped } from '../../lib/inl/fullscale';
import type { IdealSpec, PairLinearitySettings } from '../../lib/inl/linearityTypes';
import type { LevelSettings } from '../../lib/inl/levelTypes';
import type { StepSettings } from '../../lib/inl/types';
import type { Limits } from '../../lib/inl/limits';
import type { InlSettingsV1 } from '../../lib/inl/worker/protocol';
import { studentT975 } from '../../lib/inl/robust';
import type { InlSession } from './useInlSession';

/** The ideal line's typed values (D10); each left out is assumed from the data (L13c, D25), and typing overrides it. */
export interface IdealDraft {
  bits: number | null;
  fullScaleV: number | null;
  /** Nominal output at code 0; without it the offset error is not shown (the gain error does not need it). */
  zeroV: number | null;
  divisor: IdealSpec['divisor'];
  /** The differential's own full scale and output at code 0 (P − N spans about twice a side). */
  diffFullScaleV: number | null;
  diffZeroV: number | null;
}

export type LinearityEdit = Partial<Pick<PairLinearitySettings, 'combine' | 'weights' | 'runs' | 'line' | 'differential'>>;

export interface StageEdit {
  steps: Partial<StepSettings>;
  levels: Partial<LevelSettings>;
  linearity: LinearityEdit;
  ideal: IdealDraft;
  /** The bars shown: the 95 % interval (default, notes-CPE.md) or the standard uncertainty. */
  interval: '95' | 'u';
  /** L8c (F26): typed INL and DNL limits (± LSB), checked against each code's 95 % interval; display only. */
  limits: Limits;
  /** L12b: the joint drift model (lib/inl/drift.ts) as the way runs are combined, and its degrees (null: automatic by
   *  cross-validation). Left out in a state made before L12b. */
  drift?: DriftEdit;
}

export interface DriftEdit {
  use: boolean;
  offsetDegree: number | null;
  gainDegree: number | null;
}

export const EMPTY_DRIFT: DriftEdit = { use: false, offsetDegree: null, gainDegree: null };
/** The drift model's edit (none in a state made before L12b). */
export const driftOf = (st: StageEdit): DriftEdit => st.drift ?? EMPTY_DRIFT;

export const NO_LIMITS: Limits = { inl: null, dnl: null };
/** The typed limits (none in a state made before L8c). */
export const limitsOf = (st: StageEdit): Limits => st.limits ?? NO_LIMITS;

export const EMPTY_IDEAL: IdealDraft = { bits: null, fullScaleV: null, zeroV: null, divisor: 'codes', diffFullScaleV: null, diffZeroV: null };
export const EMPTY_STAGES: StageEdit = { steps: {}, levels: {}, linearity: {}, ideal: EMPTY_IDEAL, interval: '95', limits: { inl: null, dnl: null } };

/** L13c: the sides' and the differential's typed values (null when none), each used in place of its assumed one. */
export function idealTyped(d: IdealDraft): { sides: IdealTyped | null; diff: Pick<IdealTyped, 'fullScaleV' | 'zeroV'> | null } {
  const sides: IdealTyped = {};
  if (d.bits !== null) sides.bits = d.bits;
  if (d.fullScaleV !== null && d.fullScaleV !== 0) sides.fullScaleV = d.fullScaleV;
  if (d.zeroV !== null) sides.zeroV = d.zeroV;
  if (d.divisor !== 'codes') sides.divisor = d.divisor;
  const diff: Pick<IdealTyped, 'fullScaleV' | 'zeroV'> = {};
  if (d.diffFullScaleV !== null && d.diffFullScaleV !== 0) diff.fullScaleV = d.diffFullScaleV;
  if (d.diffZeroV !== null) diff.zeroV = d.diffZeroV;
  return { sides: Object.keys(sides).length ? sides : null, diff: Object.keys(diff).length ? diff : null };
}

/** The ideal line's LSB (V, positive). */
export const idealLsb = (spec: Pick<IdealSpec, 'bits' | 'fullScaleV' | 'divisor'>): number => Math.abs(spec.fullScaleV) / (spec.divisor === 'codes' ? 2 ** spec.bits : 2 ** spec.bits - 1);

/** Puts the stage settings into `settings` (defaults for every log; linearity for logs and pairs). */
export function applyStages(settings: InlSettingsV1, st: StageEdit): void {
  const defaults = { ...settings.defaults };
  if (Object.keys(st.steps).length) defaults.steps = { ...st.steps };
  if (Object.keys(st.levels).length) defaults.levels = { ...st.levels };
  if (Object.keys(defaults).length) settings.defaults = defaults;
  const lin: Partial<PairLinearitySettings> = { ...st.linearity };
  if (Array.isArray(lin.runs)) lin.runs = [...lin.runs];
  const { sides, diff } = idealTyped(st.ideal);
  if (sides) lin.typed = sides;
  if (diff) lin.diffTyped = diff;
  // L12b: the drift model is computed beside the pooled table and shown in its place; it fits on the pooled records.
  const dr = driftOf(st);
  if (dr.use) delete lin.combine;
  if (Object.keys(lin).length) settings.linearity = lin;
  if (dr.offsetDegree !== null || dr.gainDegree !== null) {
    settings.drift = {};
    if (dr.offsetDegree !== null) settings.drift.offsetDegree = dr.offsetDegree;
    if (dr.gainDegree !== null) settings.drift.gainDegree = dr.gainDegree;
  }
}

/** Degrees of freedom whose 95 % Student t factor is `k` (the inverse of `studentT975`, for the bars' tooltips). */
export function dfOfK(k: number): number {
  if (!(k > 1.96)) return Infinity;
  if (k >= 12.7062) return 1;
  let lo = 1;
  let hi = 1e7;
  for (let i = 0; i < 80; i++) {
    const mid = Math.sqrt(lo * hi);
    if (studentT975(mid) > k) lo = mid;
    else hi = mid;
  }
  return Math.sqrt(lo * hi);
}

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
