/**
 * Step K21 (BL402, BL445): a code density test whose input is known. A histogram gives its levels on the code scale only
 * (T[1] = 0.5, T[M − 1] = M − 1.5, IEEE 1241 6.3 and 6.4: errors in the amplitude and centre move the line alone), so
 * the DNL and INL need nothing more; the gain and offset do. With the sine's amplitude A typed the levels are
 * T[k] = C + A·τ[k], τ[k] = −cos(π·Hc[k − 1]/S), and with the ramp's ends typed T[k] = from + (to − from)·Hc[k − 1]/S, in
 * the input's unit. The lines' slopes are then the mean code width in that unit, and gain.ts gives the errors against
 * the full scale (typed or assumed) and the range's low end. The DNL and INL are not computed again: they are the same.
 *
 * Uncertainty: the counts' multinomial covariance as in transitions.ts, and the typed amplitude's (or span's) own
 * standard uncertainty when given, which scales every level about the centre (or the ramp's start) together.
 * It needs both end codes filled: an input that does not reach past T[1] and T[M − 1] leaves them unknown.
 */

import { adcGain, adcOffset } from './gain';
import { rampLevels, sineLevels } from './density';
import { transitionsResult, type LevelCov } from './transitions';
import type { AdcGain, AdcInput, AdcKnownInput, AdcLine, AdcOffset, AdcSettings } from './types';

export interface KnownResult {
  known: AdcKnownInput | null;
  gain: AdcGain;
  offset: AdcOffset;
}

/** The levels, gain and offset of a histogram whose input is typed (`settings.sine` for a sine, `settings.ramp` for a
 *  ramp); null when nothing is typed for this input. */
export function knownInput(counts: Float64Array, input: AdcInput, settings: AdcSettings, bits: number, codeMin: number): KnownResult | null {
  const typed = input === 'sine' ? settings.sine : settings.ramp;
  if (!typed) return null;
  const m = counts.length;
  const low = counts[0] > 0;
  const high = counts[m - 1] > 0;
  if (!low || !high) {
    const why = { key: 'gain-clip' as const, params: { low: low ? 0 : 1, high: high ? 0 : 1 } };
    return { known: null, gain: { kind: 'none', why }, offset: { kind: 'none', why } };
  }
  const t = new Float64Array(m).fill(NaN);
  let cov: LevelCov;
  /** The value every level moves about when the amplitude (or span) is off, and its relative standard uncertainty. */
  let about: number;
  let rel: number;
  if (input === 'sine') {
    const { amplitude, centre, u } = settings.sine!;
    const s = sineLevels(counts);
    if (s.cov.kind !== 'cumulative') return null;
    const k1 = amplitude / s.sine.amplitudeLsb;
    about = centre ?? 0;
    rel = (u ?? 0) / amplitude;
    for (let k = 1; k < m; k++) t[k] = about + (s.t[k] - s.sine.centreLsb) * k1;
    cov = { ...s.cov, g: s.cov.g.map((g) => g * k1) };
  } else {
    const { from, to, u } = settings.ramp!;
    let total = 0;
    for (const c of counts) total += c;
    about = from;
    rel = (u ?? 0) / (to - from);
    const F = new Float64Array(m);
    let cum = 0;
    for (let k = 1; k < m; k++) {
      cum += counts[k - 1];
      F[k] = cum / total;
      t[k] = from + (to - from) * F[k];
    }
    rampLevels(counts); // the same refusal as the test itself when no inner code has samples
    cov = { kind: 'cumulative', F, g: new Float64Array(m).fill((to - from) / total), c: total };
  }
  const tr = transitionsResult(t, cov, bits, codeMin, 'input', false);
  const scaled = (l: AdcLine): AdcLine => ({
    ...l, lsbU: Math.hypot(l.lsbU, l.lsb * rel), firstU: Math.hypot(l.firstU, (l.first - about) * rel), firstLsbCov: l.firstLsbCov + (l.first - about) * l.lsb * rel * rel,
  });
  const terminal = scaled(tr.terminal);
  const bestFit = scaled(tr.bestFit);
  const gain = adcGain(m, codeMin, true, [], terminal, bestFit, settings);
  const positioned = input === 'ramp' || settings.sine!.centre !== null;
  const line = (l: AdcLine) => ({ lsb: l.lsb, lsbU: l.lsbU, offset: l.offset });
  return {
    known: { positioned, t, tU: tr.tU.map((u, k) => Math.hypot(u, (t[k] - about) * rel)), terminal: line(terminal), bestFit: line(bestFit) },
    gain,
    offset: positioned ? adcOffset(m, gain, terminal, bestFit, settings) : { kind: 'none', why: { key: 'offset-centre', params: {} } },
  };
}
