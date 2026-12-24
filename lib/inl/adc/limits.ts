/**
 * Step K21 (BL443): the page's typed INL and DNL limits (lib/inl/limits.ts: one ± number, rows per code range or a
 * curve, in LSB, % FS or the input's unit, the whole 95 % interval or the value alone) checked on an ADC's result: the
 * INL of the transition into each code and the DNL of the code itself, on the line asked for.
 * The end codes have no DNL and code 0 no transition into it, so they are never checked for those.
 * Pure and computed on the result as it stands: a new limit needs no new analysis.
 */

import { anyLimit, formOf, limitAt, limitLsbAt, limitSet, type LimitCheck, type LimitKind, type Limits, type LimitState } from '../limits';
import { inUnit } from '../headline/ownUnit';
import type { AdcReason, AdcResult } from './types';

/** The normal 95 % factor: an ADC's uncertainties come from counts, without a t-factor (docs/inl-dnl/ux.md's bars). */
const K95 = 1.96;

/** `inl` and `dnl` are per code index 0 … M − 1 (the code is `codeMin` + index). */
export interface AdcLimitCheck extends LimitCheck {
  /** Values a limit applies to but whose number the data do not give (transitions not found). */
  noValue: { inl: number; dnl: number };
  /** Whether everything a limit applies to was checked and passed; null when nothing could be. */
  pass: boolean | null;
  /** A limit in volts that cannot be checked: `limit-volts` (a histogram whose input is not typed) or `limit-unit` (K32:
   *  the input is in another quantity, so volts say nothing about it). */
  why: AdcReason<'limit-volts' | 'limit-unit'> | null;
}

/** One LSB of the result's line and the full scale, in the input's unit; both in LSB (`volts` false) for a histogram
 *  without a typed input, where % FS still holds (of M code widths) and a limit in volts does not. `qV` is the LSB in
 *  volts, for a limit typed in V: null without a typed input or when the input's `unit` is not volts of some size; the
 *  number as it stands for a column without a unit, whose quantity nobody knows. */
export function limitScale(r: AdcResult, line: 'terminal' | 'bestFit', unit = 'V'): { q: number; fs: number; volts: boolean; qV: number | null } {
  const tr = r.transitions;
  const known = r.histogram?.known ?? null;
  const q = Math.abs((known ?? tr)[line].lsb);
  const volts = tr.unit === 'input' || known !== null;
  const typed = volts ? r.settings.fullScale : null;
  return { q, fs: tr.gain.kind === 'gain' ? tr.gain.fullScale : (typed ?? tr.m * q), volts, qV: volts ? inUnit(q, unit, 'V') : null };
}

/** The verdict per code, or null without a limit; `unit` is the input's. */
export function checkAdcLimits(r: AdcResult, line: 'terminal' | 'bestFit', limits: Limits, unit = 'V'): AdcLimitCheck | null {
  if (!anyLimit(limits)) return null;
  const tr = r.transitions;
  const { m, codeMin } = tr;
  const l = tr[line];
  const { q: lsb, qV, fs, volts } = limitScale(r, line, unit);
  const alone = limits.check === 'value';
  let why: AdcLimitCheck['why'] = null;
  const noValue = { inl: 0, dnl: 0 };
  const one = (kind: LimitKind, v: Float64Array, u: Float64Array, from: number, to: number): LimitState[] => {
    const out = new Array<LimitState>(m).fill(null);
    if (!limitSet(limits, kind)) return out;
    const q = formOf(limits, kind).unit === 'v' ? qV : lsb;
    if (q === null) {
      why = volts ? { key: 'limit-unit', params: { unit } } : { key: 'limit-volts', params: {} };
      return out;
    }
    for (let k = from; k <= to; k++) {
      if (limitAt(limits, kind, codeMin + k) === null) continue;
      const lim = limitLsbAt(limits, kind, codeMin + k, q, fs);
      if (lim === null) continue;
      if (!Number.isFinite(v[k])) {
        noValue[kind]++;
        continue;
      }
      out[k] = Math.abs(v[k]) + (alone || !Number.isFinite(u[k]) ? 0 : K95 * u[k]) <= lim ? 'pass' : 'fail';
    }
    return out;
  };
  const inl = one('inl', l.inl, l.inlU, 1, m - 1);
  const dnl = one('dnl', l.dnl, l.dnlU, 1, m - 2);
  const failCodes: number[] = [];
  let [inlFails, dnlFails, checked] = [0, 0, 0];
  for (let k = 0; k < m; k++) {
    const [a, b] = [inl[k], dnl[k]];
    if (a !== null || b !== null) checked++;
    if (a === 'fail') inlFails++;
    if (b === 'fail') dnlFails++;
    if (a === 'fail' || b === 'fail') failCodes.push(codeMin + k);
  }
  const whole = !why && !noValue.inl && !noValue.dnl;
  return { inl, dnl, failCodes, inlFails, dnlFails, checked, noValue, why, pass: failCodes.length ? false : checked && whole ? true : null };
}
