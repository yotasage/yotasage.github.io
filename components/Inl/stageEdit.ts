/**
 * L7a: the stage settings the visitor changes in the Inspector (steps, levels and codes, the pair's differential,
 * linearity) as part of `InlEditState`, so each change is one undo entry, and how they become `InlSettingsV1`. A field
 * left out is automatic (the stage's own default or its automatic value); the Inspector shows that value and a way back.
 */
import type { IdealDraftMore, IdealTyped } from '../../lib/inl/fullscale';
import type { IdealSpec, PairLinearitySettings } from '../../lib/inl/linearityTypes';
import type { LevelSettings } from '../../lib/inl/levelTypes';
import type { StepSettings } from '../../lib/inl/types';
import type { Limits } from '../../lib/inl/limits';
import type { ValueUnit } from '../../lib/inl/units';
import type { InlSettingsV1 } from '../../lib/inl/worker/protocol';
import { studentT975 } from '../../lib/inl/studentT';

/** The ideal line's typed values (D10); each left out is assumed from the data (L13c, D25), and typing overrides it.
 *  K10: `none` leaves the line out (BL400), `n` holds a pair's N side's own values (BL299; null each where N uses the
 *  shared one; an object of nulls while the fields are shown with nothing typed). */
export interface IdealDraft extends IdealDraftMore {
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
  /** L8c (F26): typed INL and DNL limits (± LSB), checked against each code's 95 % interval; display only. K15
   *  (BL273): in % FS or V, per code range or a curve, the value alone checked (lib/inl/limits.ts). */
  limits: Limits;
  /** K15 (BL264): the unit of the INL and DNL charts and the Codes table (absent: LSB); display only. */
  unit?: 'v' | 'pctfs';
  /** L12b: the joint drift model (lib/inl/drift.ts) as the way runs are combined, and its degrees (null: automatic by
   *  cross-validation). Left out in a state made before L12b. */
  drift?: DriftEdit;
  /** K7p: the Averaging, polynomial, up/down and Noise choices (`ArchEdit`). Left out in a state made before K7p. */
  arch?: ArchEdit;
}

/** K7p: each left out is off (today's view). `allanClip`, `polySelect` and `polyEnds` go to the engine
 *  (`InlSettingsV1.arch`); the others are what the charts show. */
export interface ArchEdit {
  /** BL286: the Allan deviation's 95 % bounds; leaving out the readings beyond the clipping. */
  allanCi?: boolean;
  allanClip?: boolean;
  /** BL287: the weighted polynomial on the INL chart, its order rule and zero ends. */
  wpoly?: boolean;
  polySelect?: 'ftest' | 'aic';
  polyEnds?: boolean;
  /** BL271: Up/down's bars on up − down, and each run keeping its offset between directions. */
  udBars?: boolean;
  keepOffset?: boolean;
  /** BL272: the pair's Noise as its differential and common mode; the batch-means ratio (the 1/f part) per code. */
  pairNoise?: boolean;
  ratio?: boolean;
}

export const ARCH_FLAGS = ['allanCi', 'allanClip', 'wpoly', 'polyEnds', 'udBars', 'keepOffset', 'pairNoise', 'ratio'] as const;

export interface DriftEdit {
  use: boolean;
  offsetDegree: number | null;
  gainDegree: number | null;
  /** K24b (BL292): fit a change of the offset and every bit weight per run with the drift; absent: automatic (K31). */
  runChange?: 'none' | 'bits';
}

export const EMPTY_DRIFT: DriftEdit = { use: false, offsetDegree: null, gainDegree: null };
/** The drift model's edit (none in a state made before L12b). */
export const driftOf = (st: StageEdit): DriftEdit => st.drift ?? EMPTY_DRIFT;

export const NO_LIMITS: Limits = { inl: null, dnl: null };
/** K15: the unit the INL and DNL are shown in (LSB in a state made before K15). */
export const unitOf = (st: StageEdit): ValueUnit => st.unit ?? 'lsb';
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

/** K10 (BL299): N's own typed values (null when none is typed). */
export function nTypedOf(d: IdealDraft): IdealTyped | null {
  const n = d.n;
  if (!n) return null;
  const out: IdealTyped = {};
  if (n.bits !== null) out.bits = n.bits;
  if (n.fullScaleV !== null && n.fullScaleV !== 0) out.fullScaleV = n.fullScaleV;
  if (n.zeroV !== null) out.zeroV = n.zeroV;
  if (n.divisor !== null) out.divisor = n.divisor;
  return Object.keys(out).length ? out : null;
}

/** Puts the stage settings into `settings` (defaults for every log; linearity for logs and pairs). */
export function applyStages(settings: InlSettingsV1, st: StageEdit): void {
  const defaults = { ...settings.defaults };
  if (Object.keys(st.steps).length) defaults.steps = { ...st.steps };
  if (Object.keys(st.levels).length) defaults.levels = { ...st.levels };
  if (Object.keys(defaults).length) settings.defaults = defaults;
  const lin: Partial<PairLinearitySettings> = { ...st.linearity };
  if (Array.isArray(lin.runs)) lin.runs = [...lin.runs];
  const { sides, diff } = idealTyped(st.ideal);
  if (st.ideal.none) lin.assume = false;
  else {
    if (sides) lin.typed = sides;
    if (diff) lin.diffTyped = diff;
    // K10 (BL299): N's own values, over the shared ones, as the N log's own `typed` (the core's `nTyped` comes from it).
    const own = nTypedOf(st.ideal);
    if (own) for (const { n } of settings.pairs ?? []) ((settings.logs ??= {})[n] ??= {}).typed = { ...sides, ...own };
  }
  // L12b: the drift model is computed beside the pooled table and shown in its place; it fits on the pooled records.
  const dr = driftOf(st);
  if (dr.use) delete lin.combine;
  if (Object.keys(lin).length) settings.linearity = lin;
  // K7p: the engine's arch settings, only those set.
  const ar = st.arch;
  if (ar && (ar.allanClip || ar.polySelect === 'aic' || ar.polyEnds)) {
    settings.arch = {};
    if (ar.allanClip) settings.arch.allanClip = true;
    if (ar.polySelect === 'aic') settings.arch.polySelect = 'aic';
    if (ar.polyEnds) settings.arch.polyEnds = true;
  }
  if (dr.offsetDegree !== null || dr.gainDegree !== null || dr.runChange) {
    settings.drift = {};
    if (dr.offsetDegree !== null) settings.drift.offsetDegree = dr.offsetDegree;
    if (dr.gainDegree !== null) settings.drift.gainDegree = dr.gainDegree;
    if (dr.runChange) settings.drift.runChange = dr.runChange;
  }
}

/** K24c (BL256): the Steps and Levels settings a log has of its own, each whole in place of the shared ones (a field left
 *  out is automatic); a stage left out follows the shared settings. By log id in `InlEditState.own`. */
export interface OwnStages {
  steps?: Partial<StepSettings>;
  levels?: Partial<LevelSettings>;
}

/** Puts the logs' own Steps and Levels settings into `settings` (after `applyStages`). Where one log has its own, the
 *  shared ones go to each other log by name, not to `defaults`: the core lays a log's settings over the defaults, and an
 *  automatic field of the log's own must not take the shared value. */
export function applyOwn(settings: InlSettingsV1, own: Readonly<Record<string, OwnStages>> | undefined, ids: Iterable<string>): void {
  const list = [...ids];
  for (const k of ['steps', 'levels'] as const) {
    if (!own || !list.some((id) => own[id]?.[k])) continue;
    const { [k]: shared, ...rest } = settings.defaults ?? {};
    if (Object.keys(rest).length) settings.defaults = rest;
    else delete settings.defaults;
    for (const id of list) {
      const v = own[id]?.[k] ?? shared;
      if (v && Object.keys(v).length) ((settings.logs ??= {})[id] ??= {})[k] = { ...v };
    }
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
