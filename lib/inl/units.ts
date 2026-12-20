/**
 * K15 (BL264): the unit the INL and DNL are shown in: LSB of their line (the default), volts, or % of full scale. A
 * pure scale, never a sign: V = value · |LSB|, % FS = 100 · value · |LSB| / FS (IEEE 1241 eq. 39, the core's
 * `inlPctFs`). Framework-free; the page's first load carries it (keep it small).
 */

export type ValueUnit = 'lsb' | 'v' | 'pctfs';
export const VALUE_UNITS: readonly ValueUnit[] = ['lsb', 'v', 'pctfs'];

/** The unit as written after a number or in an axis word ("LSB", "V", "% FS"). */
export const unitText = (u: ValueUnit): string => (u === 'v' ? 'V' : u === 'pctfs' ? '% FS' : 'LSB');

/** The factor taking a value in LSB of a line whose LSB is `lsbV` volts to `unit` (full scale `fullScaleV` volts);
 *  NaN when the unit needs a number that is not there. */
export function unitFactor(unit: ValueUnit, lsbV: number, fullScaleV: number): number {
  if (unit === 'lsb') return 1;
  const q = Math.abs(lsbV);
  if (!Number.isFinite(q) || q === 0) return NaN;
  if (unit === 'v') return q;
  return Number.isFinite(fullScaleV) && fullScaleV !== 0 ? (100 * q) / Math.abs(fullScaleV) : NaN;
}

/** Decimals showing 0.0001 LSB (the LSB tables' resolution) in a unit `k` times larger, 0 to 10. */
export function unitDecimals(k: number): number {
  if (!Number.isFinite(k) || k <= 0) return 4;
  return Math.max(0, Math.min(10, Math.ceil(-Math.log10(1e-4 * k) - 1e-9)));
}

/** The SI prefix a table column of volts uses, chosen so one LSB reads between 1 and 1000: [factor, prefix]. */
export function voltPrefix(lsbV: number): [number, string] {
  const q = Math.abs(lsbV);
  if (!Number.isFinite(q) || q === 0 || q >= 1) return [1, ''];
  if (q >= 1e-3) return [1e3, 'm'];
  if (q >= 1e-6) return [1e6, 'µ'];
  return [1e9, 'n'];
}
