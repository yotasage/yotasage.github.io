/**
 * L8c (F26), E7a: the limit check of the INL & DNL analyser, framework-free (split from noise.ts so the page's first
 * load, which checks the limits on the rail, carries no noise fit). A code passes a typed ± limit (LSB) only when its
 * whole 95 % interval |value| + k·u lies inside it, the INL at the code and the DNL of the step into it each on its own.
 */
import type { LinearityTable } from './linearityTypes';

const finite = Number.isFinite;

export interface Limits {
  /** ± LSB; null: none typed. */
  inl: number | null;
  dnl: number | null;
}

export type LimitState = 'pass' | 'fail' | null;

export interface LimitCheck {
  /** Per level of the table (its order): the INL and the DNL of the step into the code, null where not checked. */
  inl: LimitState[];
  dnl: LimitState[];
  /** Codes failing either limit, and the counts. */
  failCodes: number[];
  inlFails: number;
  dnlFails: number;
  checked: number;
}

const state = (v: number, k: number, u: number, lim: number | null): LimitState => {
  if (lim === null || !finite(v)) return null;
  const bar = finite(k) && finite(u) ? k * u : 0;
  return Math.abs(v) + bar <= lim ? 'pass' : 'fail';
};

/** Each code of `table` against the limits on its chosen line: passes only when |value| + k·u (the 95 % interval) is inside. */
export function checkLimits(table: LinearityTable, limits: Limits): LimitCheck | null {
  const line = table.chosen;
  if (!line || (limits.inl === null && limits.dnl === null)) return null;
  const stepOf = new Map(table.steps.map((q, j) => [q.code, j]));
  const inl: LimitState[] = [];
  const dnl: LimitState[] = [];
  const failCodes: number[] = [];
  let inlFails = 0;
  let dnlFails = 0;
  table.levels.forEach((lv, i) => {
    const a = state(line.inl[i], line.inlK[i], line.inlU[i], limits.inl);
    const j = stepOf.get(lv.code);
    const b = j === undefined ? null : state(line.dnl[j], line.dnlK[j], line.dnlU[j], limits.dnl);
    inl.push(a);
    dnl.push(b);
    if (a === 'fail') inlFails++;
    if (b === 'fail') dnlFails++;
    if (a === 'fail' || b === 'fail') failCodes.push(lv.code);
  });
  return { inl, dnl, failCodes, inlFails, dnlFails, checked: table.levels.length };
}
