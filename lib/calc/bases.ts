// Number bases for the Smart Calculator engine: the `hex`, `bin` and `oct` conversion targets, the check that a value
// can be shown in a base, and its text and KaTeX forms (`0xFF`, `0b1010`, `0o17`, `-0xFF`).
// Literals (`0xFF`, `0b1010`, `0o17`) are read by the tokenizer in `parse.ts`.
// Framework-free; zero external dependencies; no node:* imports.

import { DIM_ZERO, dimIsZero, type UnitSpec } from './units';
import type { CalcValue } from './value';

const baseSpec = (symbol: string, base: 2 | 8 | 16): UnitSpec => ({
  symbol, latex: `\\text{${symbol}}`, dim: DIM_ZERO, scale: 1, base,
});

export const HEX: UnitSpec = baseSpec('hex', 16);
export const BIN: UnitSpec = baseSpec('bin', 2);
export const OCT: UnitSpec = baseSpec('oct', 8);

const BY_NAME: Readonly<Record<string, UnitSpec>> = { hex: HEX, bin: BIN, oct: OCT };

/** The base target named `name` (`hex`, `bin`, `oct`, any case), or null. */
export function lookupBaseTarget(name: string): UnitSpec | null {
  return BY_NAME[name.trim().toLowerCase()] ?? null;
}

/** The chips a dimensionless integer result gets (they are dropped for other values when the chips are filtered). */
export const BASE_CHIPS: readonly UnitSpec[] = [HEX, BIN];

const PREFIX: Readonly<Record<number, string>> = { 16: '0x', 2: '0b', 8: '0o' };

/** `x` rounded when it is an integer up to IEEE-754 noise (3.0000000000000004), else null. */
function asInteger(x: number): number | null {
  if (!Number.isFinite(x)) return null;
  const r = Math.round(x);
  return Math.abs(x - r) <= 4 * Number.EPSILON * Math.max(1, Math.abs(x)) ? r : null;
}

/**
 * Why `val` cannot be shown in `unit`'s base (a sentence for a CalcError), or null when it can: it must be a real,
 * dimensionless integer no larger than 2^53 − 1 in magnitude.
 */
export function baseConversionError(val: CalcValue, unit: UnitSpec): string | null {
  const name = unit.symbol;
  if (!dimIsZero(val.dim) || val.logKind || val.tempKind || val.dataKind || val.angleKind || val.angularFreq) {
    return `Only dimensionless integers can be shown in ${name}; this value has a unit`;
  }
  if (val.im !== 0 && Math.abs(val.im) > 1e-14 * Math.abs(val.re)) return `Only real integers can be shown in ${name}`;
  const n = asInteger(val.re);
  if (n === null) return `Only integers can be shown in ${name} (got ${val.re})`;
  if (Math.abs(n) > Number.MAX_SAFE_INTEGER) return `${name} shows integers up to 2^53 − 1 exactly; this value is larger`;
  return null;
}

/** The value as written in its base (`0xFF`, `-0b101`), or null when it is not a value converted to a base. */
export function formatInBase(val: CalcValue, latex = false): string | null {
  const base = val.unitForced ? val.unitHint?.base : undefined;
  if (!base) return null;
  const n = asInteger(val.re);
  if (n === null || Math.abs(n) > Number.MAX_SAFE_INTEGER) return null;
  const digits = Math.abs(n).toString(base).toUpperCase();
  const text = `${PREFIX[base]}${digits}`;
  if (latex) return `${n < 0 ? '-' : ''}\\texttt{${text}}`;
  return `${n < 0 ? '−' : ''}${text}`;
}
