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
 */

import { snapFullScale } from '../fullscale';
import type { AdcGain, AdcGainLine, AdcLine } from './types';

/** The gain error of one line against the ideal code width `q` (> 0) of an ADC with `m` codes. */
export function gainLine(line: Pick<AdcLine, 'lsb' | 'lsbU'>, m: number, q: number): AdcGainLine {
  const lsb = Math.abs(line.lsb);
  const gainLsb = ((m - 2) * (lsb - q)) / q;
  const gainU = ((m - 2) * line.lsbU) / q;
  return { lsb, lsbU: line.lsbU, gainLsb, gainU, pctFs: (100 * gainLsb) / m, pctFsU: (100 * gainU) / m };
}

/** Both lines' gain errors, or why there is none (D48). */
export function adcGain(m: number, codeMin: number, stepped: boolean, notFound: readonly number[], terminal: AdcLine, bestFit: AdcLine): AdcGain {
  if (!stepped) return { kind: 'none', why: { key: 'gain-hist', params: {} } };
  const lo = codeMin + 1;
  const hi = codeMin + m - 1;
  if (m < 4 || notFound.includes(lo) || notFound.includes(hi) || !Number.isFinite(terminal.lsb) || terminal.lsb === 0) return { kind: 'none', why: { key: 'gain-ends', params: { lo, hi } } };
  const fullScaleRaw = m * Math.abs(terminal.lsb);
  const snap = snapFullScale(fullScaleRaw);
  if (!snap.snapped) return { kind: 'none', why: { key: 'gain-fs', params: { m, raw: Number(fullScaleRaw.toPrecision(4)) } } };
  const q = snap.value / m;
  return { kind: 'gain', fullScale: snap.value, fullScaleRaw, q, terminal: gainLine(terminal, m, q), bestFit: gainLine(bestFit, m, q) };
}
