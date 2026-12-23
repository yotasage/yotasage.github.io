/**
 * Step H1b (D47, D48): an ADC's gain error from its transition levels, for the terminal and the best-fit line as the
 * DAC side defines it (linearity.ts `idealErrors`: the measured span against the ideal span, in LSB and % FS).
 *
 * The ideal code width Q needs the ADC's full scale in the levels' unit. A stepped test's levels are in the input's
 * unit, so Q = FS/M with FS assumed from the data as D25 assumes a DAC's: M × the terminal line's LSB snapped to a
 * common full scale within 0.5 % (fullscale.ts `snapFullScale`). A histogram's levels are scaled by its own end
 * transitions (T[1] = 0.5, T[M − 1] = M − 1.5 for an input of unknown amplitude, IEEE 1241 eq. 20 and 27), so its
 * terminal line is ideal by construction and no gain error can be seen without the input's amplitude in volts.
 *
 * Gain error of a line with slope b: (M − 2)(|b| − Q)/Q LSB over the M − 2 code widths between T[1] and T[M − 1],
 * 100 × that / M % FS (FS = M·Q, IEEE 1241). Its standard uncertainty is (M − 2)·u(b)/Q, u(b) the slope's from the
 * levels' covariance (transitions.ts); Q is the nominal value and exact.
 *
 * Step K21 (BL402, BL444): a typed full scale takes the place of the assumed one, so any gain error gets a number; with
 * the input at the low end of the range typed too there is an offset error (`adcOffset`), the DAC side's form (actual
 * less nominal) at the first transition, and IEEE 1241's static gain and offset (eq. 37, 38; see research-methods.md §2).
 */

import { snapFullScale } from '../fullscale';
import type { AdcGain, AdcGainLine, AdcLine, AdcOffset, AdcOffsetLine } from './types';

/** The typed range: full scale and the input at its low end (null: not typed). */
export interface AdcIdeal {
  fullScale: number | null;
  rangeLow: number | null;
}
export const NO_IDEAL: AdcIdeal = { fullScale: null, rangeLow: null };

/** The gain error of one line against the ideal code width `q` (> 0) of an ADC with `m` codes. */
export function gainLine(line: Pick<AdcLine, 'lsb' | 'lsbU'>, m: number, q: number): AdcGainLine {
  const lsb = Math.abs(line.lsb);
  const gainLsb = ((m - 2) * (lsb - q)) / q;
  const gainU = ((m - 2) * line.lsbU) / q;
  return { lsb, lsbU: line.lsbU, gainLsb, gainU, pctFs: (100 * gainLsb) / m, pctFsU: (100 * gainU) / m };
}

/** Both lines' gain errors, or why there is none (D48). */
export function adcGain(m: number, codeMin: number, inUnit: boolean, notFound: readonly number[], terminal: AdcLine, bestFit: AdcLine, ideal: AdcIdeal = NO_IDEAL): AdcGain {
  if (!inUnit) return { kind: 'none', why: { key: 'gain-hist', params: {} } };
  const lo = codeMin + 1;
  const hi = codeMin + m - 1;
  if (m < 4 || notFound.includes(lo) || notFound.includes(hi) || !Number.isFinite(terminal.lsb) || terminal.lsb === 0) return { kind: 'none', why: { key: 'gain-ends', params: { lo, hi } } };
  const fullScaleRaw = m * Math.abs(terminal.lsb);
  if (ideal.fullScale !== null) {
    const q = ideal.fullScale / m;
    return { kind: 'gain', from: 'typed', fullScale: ideal.fullScale, fullScaleRaw, q, terminal: gainLine(terminal, m, q), bestFit: gainLine(bestFit, m, q) };
  }
  const snap = snapFullScale(fullScaleRaw);
  if (!snap.snapped) return { kind: 'none', why: { key: 'gain-fs', params: { m, raw: Number(fullScaleRaw.toPrecision(4)) } } };
  const q = snap.value / m;
  return { kind: 'gain', from: 'assumed', fullScale: snap.value, fullScaleRaw, q, terminal: gainLine(terminal, m, q), bestFit: gainLine(bestFit, m, q) };
}

/** K21: one line's offset error against the ideal first transition `t1Ideal`, of an ADC with `m` ideal widths `q`. */
export function offsetLine(line: Pick<AdcLine, 'lsb' | 'lsbU' | 'first' | 'firstU' | 'firstLsbCov'>, m: number, q: number, t1Ideal: number): AdcOffsetLine {
  const offset = line.first - t1Ideal;
  // The input falls with the code on an inverting ADC: Q takes the line's sign, so G stays positive.
  const g = (Math.sign(line.lsb) * q) / line.lsb;
  const r = line.first / line.lsb;
  return {
    offset, offsetU: line.firstU, offsetLsb: offset / q, offsetLsbU: line.firstU / q, pctFs: (100 * offset) / (m * q), pctFsU: (100 * line.firstU) / (m * q),
    g, gU: (g * line.lsbU) / Math.abs(line.lsb), vos: t1Ideal - g * line.first,
    vosU: g * Math.sqrt(Math.max(0, line.firstU ** 2 - 2 * r * line.firstLsbCov + (r * line.lsbU) ** 2)),
  };
}

/** K21 (BL402, BL444): both lines' offset errors, or why there is none; `gain` gives the ideal code width. */
export function adcOffset(m: number, gain: AdcGain, terminal: AdcLine, bestFit: AdcLine, ideal: AdcIdeal): AdcOffset {
  if (gain.kind === 'none' && gain.why.key === 'gain-hist') return { kind: 'none', why: { key: 'offset-hist', params: {} } };
  if (ideal.rangeLow === null) return { kind: 'none', why: { key: 'offset-range', params: {} } };
  if (gain.kind === 'none') return { kind: 'none', why: gain.why as { key: 'gain-ends' | 'gain-fs' | 'gain-clip'; params: Record<string, number | string> } };
  const { q } = gain;
  const t1Ideal = ideal.rangeLow + (Math.sign(terminal.lsb) * q) / 2;
  return { kind: 'offset', rangeLow: ideal.rangeLow, t1Ideal, q, terminal: offsetLine(terminal, m, q, t1Ideal), bestFit: offsetLine(bestFit, m, q, t1Ideal) };
}
