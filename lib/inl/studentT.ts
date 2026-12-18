/**
 * The 95 % Student t factor for the INL & DNL analyser (BL513), out of robust.ts (K13a) so the page's first load (the
 * tiles' tooltips, components/Inl/stageEdit.ts dfOfK) carries it without the engine's robust statistics; robust.ts
 * re-exports it for the engine.
 */
import { t975Table } from './t975';

// D23: 95 % coverage factors with few degrees of freedom.
const T975_NORMAL = 1.959963984540054;
const T975_DF1 = 12.706204736174705;

/** The 97.5 % point of Student's t (the 95 % two-sided coverage factor) for df ≥ 1 (non-integer allowed; below 1 as 1);
 *  the normal value from 1e9 degrees of freedom on and for NaN. Piecewise polynomials in 1/df (lib/inl/t975.ts, BL513):
 *  within 5e-16 relative (3 ulp) of a 50-digit reference, decreasing in df, about 11 ns a call. */
export function studentT975(df: number): number {
  if (!(df < 1e9)) return T975_NORMAL;
  if (df <= 1) return T975_DF1;
  return t975Table(df);
}
