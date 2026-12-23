/**
 * K22 (BL442): a headline limit in the input's own unit. An ADC log's LSB is in its input column's unit (mV, A, or none
 * at all), so a limit on it keeps that unit's text (`HeadLimit.own`; absent: V, as every limit before) and is compared
 * after its SI prefix is taken into account. Two different units (A against V) cannot be compared; a column without a
 * unit is compared number against number.
 */
const PREFIX: Record<string, number> = { p: -12, n: -9, u: -6, µ: -6, μ: -6, m: -3, '': 0, k: 3, M: 6, G: 9 };
const RE = /^([pnuµμmkMG]?)(V\/V|V|A|W|Hz|Ω|[oO]hm|Pa|F|H|N|s|T|C)$/;

/** A unit's base and power of ten ("mV": V, −3); a unit not known here is its own base. */
function split(unit: string): { base: string; p: number } {
  const m = RE.exec(unit.trim());
  return m ? { base: /^ohm$/i.test(m[2]) ? 'Ω' : m[2], p: PREFIX[m[1]] } : { base: unit.trim(), p: 0 };
}

/** The power of ten from one unit to another (mV to V: −3), or null when they cannot be compared. */
export function unitPower(from: string, to: string): number | null {
  if (!from.trim() || !to.trim()) return 0;
  const a = split(from);
  const b = split(to);
  return a.base === b.base ? a.p - b.p : null;
}

/** `x` of one unit in another, or null; exact for a power of ten as far as 15 digits go. */
export function inUnit(x: number, from: string, to: string): number | null {
  const p = unitPower(from, to);
  return p === null ? null : p === 0 ? x : Number((p < 0 ? x / 10 ** -p : x * 10 ** p).toPrecision(15));
}
