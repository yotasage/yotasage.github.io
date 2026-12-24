/**
 * K23: the typed INL and DNL limits as an ADC chart draws them (adc.ts): ± lines in LSB of the line shown, one number or
 * a path per code range or curve (limitPath.ts, as a DAC's charts have them). The INL's stands at the transitions
 * (code − ½), over the codes that have one, the DNL's at the codes between the end codes. A limit in volts on a histogram
 * whose input is not typed, or on an input in another quantity than volts (K32: `inputUnit`), cannot be drawn (null), as
 * it cannot be checked (lib/inl/adc/limits.ts).
 */
import { limitScale } from '../adc/limits';
import type { AdcResult } from '../adc/types';
import { limitPath } from '../limitPath';
import { formOf, limitHasRows, limitLsbAt, limitSet, type LimitKind, type Limits } from '../limits';

export interface AdcLimitLine {
  /** One number for every code, or the path (`x` in codes, at the transitions for the INL; ± `y`). */
  value: number | null;
  path: { x: number[]; y: number[]; breaks: number[] } | null;
  max: number;
}

export interface AdcLimitLines {
  dnl: AdcLimitLine | null;
  inl: AdcLimitLine | null;
}

export function adcLimitLines(r: AdcResult, line: 'terminal' | 'best-fit', limits: Limits | undefined, inputUnit = 'V'): AdcLimitLines | null {
  if (!limits) return null;
  const { q: lsb, qV, fs } = limitScale(r, line === 'best-fit' ? 'bestFit' : 'terminal', inputUnit);
  const { m, codeMin } = r.transitions;
  const one = (k: LimitKind): AdcLimitLine | null => {
    const q = formOf(limits, k).unit === 'v' ? qV : lsb;
    if (!limitSet(limits, k) || q === null) return null;
    if (!limitHasRows(limits, k)) {
      const v = limitLsbAt(limits, k, codeMin, q, fs);
      return v === null ? null : { value: v, path: null, max: v };
    }
    const n = k === 'inl' ? m - 1 : m - 2;
    const p = n > 0 ? limitPath(limits, k, Float64Array.from({ length: n }, (_, i) => codeMin + 1 + i), q, fs) : null;
    return p && { value: null, path: { x: k === 'inl' ? p.x.map((x) => x - 0.5) : p.x, y: p.y, breaks: p.breaks }, max: p.max ?? 0 };
  };
  const out = { dnl: one('dnl'), inl: one('inl') };
  return out.dnl || out.inl ? out : null;
}
