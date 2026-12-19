// Display units for the Smart Calculator engine: the canonical unit of each dimension with its SI prefix range,
// smart SI prefixing (`chooseSmartUnit`), number formatting, and compatible-unit conversion suggestions.
// Split out of `units.ts` (the unit registry and unit-expression parser), which it builds on.
// Framework-free; zero external dependencies; no node:* imports.

import {
  type AngleKind, type DataKind, type Dim, type LogKind, type TempKind, type UnitSpec,
  DIM_ACCEL, DIM_ACTION, DIM_AMOUNT, DIM_AREA, DIM_CAPACITANCE, DIM_CHARGE, DIM_CONDUCTANCE, DIM_CONDUCTIVITY,
  DIM_CURRENT, DIM_DENSITY, DIM_EFIELD, DIM_ENERGY, DIM_ENTROPY, DIM_FLUX, DIM_FLUX_DENSITY, DIM_FORCE, DIM_FREQ,
  DIM_HFIELD, DIM_INDUCTANCE, DIM_IRRADIANCE, DIM_LENGTH, DIM_LUMINOUS, DIM_MASS, DIM_MOLAR_ENTROPY, DIM_NOISE_I,
  DIM_NOISE_V,
  DIM_PERMEABILITY, DIM_PERMITTIVITY, DIM_POWER, DIM_PRESSURE, DIM_RESISTANCE, DIM_RESISTIVITY, DIM_TEMP,
  DIM_THERMAL_RES, DIM_TIME, DIM_VELOCITY, DIM_VOLTAGE, DIM_VOLUME,
  cleanExp, dimEqual, dimIsZero, dimKey, formatSupText, parseUnitExpr,
} from './units';

// ---------------------------------------------------------------------------
// Smart SI Auto-Prefixing & Compound Formatting
// ---------------------------------------------------------------------------

interface CanonDef { symbol: string; latex: string; fromSi: number; range: readonly [number, number] | null }

const CANON_ROWS: ReadonlyArray<readonly [Dim, string, string, number, readonly [number, number] | null]> = [
  [DIM_TIME, 's', '\\text{s}', 1, [-18, 0]],
  [DIM_FREQ, 'Hz', '\\text{Hz}', 1, [-3, 15]],
  [DIM_RESISTANCE, 'Ω', '\\Omega', 1, [-6, 12]],
  [DIM_CAPACITANCE, 'F', '\\text{F}', 1, [-18, 0]],
  [DIM_INDUCTANCE, 'H', '\\text{H}', 1, [-12, 3]],
  [DIM_VOLTAGE, 'V', '\\text{V}', 1, [-12, 12]],
  [DIM_CURRENT, 'A', '\\text{A}', 1, [-18, 9]],
  [DIM_POWER, 'W', '\\text{W}', 1, [-18, 12]],
  [DIM_ENERGY, 'J', '\\text{J}', 1, [-18, 12]],
  [DIM_CHARGE, 'C', '\\text{C}', 1, [-18, 6]],
  [DIM_CONDUCTANCE, 'S', '\\text{S}', 1, [-12, 6]],
  [DIM_FLUX, 'Wb', '\\text{Wb}', 1, [-12, 3]],
  [DIM_FLUX_DENSITY, 'T', '\\text{T}', 1, [-12, 3]],
  [DIM_FORCE, 'N', '\\text{N}', 1, [-9, 9]],
  [DIM_PRESSURE, 'Pa', '\\text{Pa}', 1, [-3, 9]],
  [DIM_LENGTH, 'm', '\\text{m}', 1, [-18, 6]],
  [DIM_MASS, 'g', '\\text{g}', 1000, [-12, 3]],
  [DIM_TEMP, 'K', '\\text{K}', 1, null],
  [DIM_AMOUNT, 'mol', '\\text{mol}', 1, [-12, 3]],
  [DIM_LUMINOUS, 'cd', '\\text{cd}', 1, null],
  [DIM_VELOCITY, 'm/s', '\\text{m/s}', 1, null],
  [DIM_ACCEL, 'm/s²', '\\text{m/s}^2', 1, null],
  [DIM_EFIELD, 'V/m', '\\text{V/m}', 1, [-6, 9]],
  [DIM_HFIELD, 'A/m', '\\text{A/m}', 1, [-6, 6]],
  [DIM_RESISTIVITY, 'Ω·m', '\\Omega\\cdot\\text{m}', 1, null],
  [DIM_CONDUCTIVITY, 'S/m', '\\text{S/m}', 1, [-6, 9]],
  [DIM_PERMITTIVITY, 'F/m', '\\text{F/m}', 1, [-18, 0]],
  [DIM_PERMEABILITY, 'H/m', '\\text{H/m}', 1, [-12, 0]],
  [DIM_ENTROPY, 'J/K', '\\text{J/K}', 1, null],
  [DIM_MOLAR_ENTROPY, 'J/(mol·K)', '\\text{J/(mol}\\cdot\\text{K)}', 1, null],
  [DIM_ACTION, 'J·s', '\\text{J}\\cdot\\text{s}', 1, null],
  [DIM_DENSITY, 'kg/m³', '\\text{kg/m}^3', 1, null],
  [DIM_IRRADIANCE, 'W/m²', '\\text{W/m}^2', 1, [-6, 6]],
  [DIM_THERMAL_RES, 'K/W', '\\text{K/W}', 1, null],
  // Noise densities, prefixed on the volt or ampere: `10 nV/√Hz`, `2 pA/√Hz`.
  [DIM_NOISE_V, 'V/√Hz', '\\text{V}/\\sqrt{\\text{Hz}}', 1, [-12, 0]],
  [DIM_NOISE_I, 'A/√Hz', '\\text{A}/\\sqrt{\\text{Hz}}', 1, [-18, 0]],
];

const CANONICAL_SI = new Map<string, CanonDef>(
  CANON_ROWS.map(([d, symbol, latex, fromSi, range]) => [dimKey(d), { symbol, latex, fromSi, range }]),
);

/** Torque is shown in newton metres, prefixed on the newton (`mN·m`, `kN·m`). */
const TORQUE_CANON: CanonDef = { symbol: 'N·m', latex: '\\text{N}\\cdot\\text{m}', fromSi: 1, range: [-6, 6] };
/** Angular frequency is shown in rad/s with SI prefixes on rad (`krad/s`, `Mrad/s`). */
const ANGULAR_FREQ_CANON: CanonDef = { symbol: 'rad/s', latex: '\\text{rad/s}', fromSi: 1, range: [-3, 15] };
/** Data rate is shown in bit/s with SI prefixes (`bit/s`, `kbit/s`, `Mbit/s`, `Gbit/s`, `Tbit/s`). */
const DATA_RATE_CANON: CanonDef = { symbol: 'bit/s', latex: '\\text{bit/s}', fromSi: 1, range: [0, 12] };

const SI_STEPS = ([
  [15, 'P'], [12, 'T'], [9, 'G'], [6, 'M'], [3, 'k'], [0, ''],
  [-3, 'm'], [-6, 'µ'], [-9, 'n'], [-12, 'p'], [-15, 'f'], [-18, 'a'],
] as const).map(([pow, sym]) => ({
  pow, scale: 10 ** pow, sym, latex: sym === 'µ' ? '\\mu ' : sym ? `\\text{${sym}}` : '',
}));

type StepList = ReadonlyArray<readonly [number, string, string]>;
const AREA_STEPS: StepList = [
  [1e6, 'km²', '\\text{km}^2'], [1, 'm²', '\\text{m}^2'], [1e-4, 'cm²', '\\text{cm}^2'],
  [1e-6, 'mm²', '\\text{mm}^2'], [1e-12, 'µm²', '\\mu\\text{m}^2'], [1e-18, 'nm²', '\\text{nm}^2'],
];
const VOLUME_STEPS: StepList = [
  [1e9, 'km³', '\\text{km}^3'], [1, 'm³', '\\text{m}^3'], [1e-3, 'L', '\\text{L}'],
  [1e-6, 'cm³', '\\text{cm}^3'], [1e-9, 'mm³', '\\text{mm}^3'], [1e-18, 'µm³', '\\mu\\text{m}^3'],
];
const DATA_STEPS: StepList = [
  [8e12, 'TB', '\\text{TB}'], [8e9, 'GB', '\\text{GB}'], [8e6, 'MB', '\\text{MB}'],
  [8e3, 'kB', '\\text{kB}'], [8, 'B', '\\text{B}'], [1, 'bit', '\\text{bit}'],
];

const BASE_SI_SYMS = ['kg', 'm', 's', 'A', 'K', 'mol', 'cd'] as const;

/** Render any dimension vector directly in unprefixed SI base units (e.g. `kg·m²/s³`). */
export function formatDimBaseSI(dim: Dim): { symbol: string; latex: string } {
  if (dimIsZero(dim)) return { symbol: '', latex: '' };
  const numS: string[] = [], denS: string[] = [], numL: string[] = [], denL: string[] = [];
  for (let i = 0; i < 7; i++) {
    const e = cleanExp(dim[i]);
    if (e === 0) continue;
    const b = BASE_SI_SYMS[i];
    if (e > 0) {
      numS.push(e === 1 ? b : `${b}${formatSupText(e)}`);
      numL.push(e === 1 ? `\\text{${b}}` : `\\text{${b}}^{${e}}`);
    } else {
      const ae = -e;
      denS.push(ae === 1 ? b : `${b}${formatSupText(ae)}`);
      denL.push(ae === 1 ? `\\text{${b}}` : `\\text{${b}}^{${ae}}`);
    }
  }
  const nS = numS.length ? numS.join('·') : '1';
  const nL = numL.length ? numL.join('\\cdot ') : '1';
  if (!denS.length) return { symbol: nS, latex: nL };
  const dS = denS.length > 1 ? `(${denS.join('·')})` : denS[0];
  const dL = denL.length > 1 ? `(${denL.join('\\cdot ')})` : denL[0];
  return { symbol: `${nS}/${dS}`, latex: `${nL}/${dL}` };
}

export interface SmartUnitChoice {
  scale: number;
  symbol: string;
  latex: string;
  tempKind?: TempKind;
}

export interface SmartFormatOptions {
  unitHint?: UnitSpec;
  unitForced?: boolean;
  angleKind?: AngleKind;
  logKind?: LogKind;
  tempKind?: TempKind;
  dataKind?: DataKind;
  torque?: boolean;
  angularFreq?: boolean;
  /** Significant digits in Auto notation (the engine's own fixed-precision texts); see `format`. */
  digits?: number;
  /** The number format; by default `digits`, or else the display setting. */
  format?: NumberFormat;
  /** The unprefixed unit (`Ω`, `Hz`, `kg`, `m²`) rather than an SI prefix: Scientific notation shows the power of ten. */
  unprefixed?: boolean;
}

function pickStep(absSi: number, steps: StepList, zeroDefault: readonly [number, string, string]): SmartUnitChoice {
  if (absSi === 0) return { scale: zeroDefault[0], symbol: zeroDefault[1], latex: zeroDefault[2] };
  for (const [scale, symbol, latex] of steps) {
    if (absSi >= scale) return { scale, symbol, latex };
  }
  const [scale, symbol, latex] = steps[steps.length - 1];
  return { scale, symbol, latex };
}

/** Choose the cleanest display unit and scale factor for a given magnitude and dimension. */
export function chooseSmartUnit(absSi: number, dim: Dim, opts: SmartFormatOptions = {}): SmartUnitChoice {
  if (opts.logKind) {
    const sym = opts.logKind === 'dBuV' ? 'dBµV' : opts.logKind;
    const latex = opts.logKind === 'dBuV' ? '\\text{dB}\\mu\\text{V}' : `\\text{${opts.logKind}}`;
    return { scale: 1, symbol: sym, latex };
  }
  if (opts.tempKind === 'C') return { scale: 1, symbol: '°C', latex: '^\\circ\\text{C}', tempKind: 'C' };
  if (opts.tempKind === 'F') return { scale: 5 / 9, symbol: '°F', latex: '^\\circ\\text{F}', tempKind: 'F' };
  if (opts.unitForced && opts.unitHint && !opts.unitHint.base) {
    return { scale: opts.unitHint.scale, symbol: opts.unitHint.symbol, latex: opts.unitHint.latex };
  }
  if (opts.angleKind === 'deg') return { scale: Math.PI / 180, symbol: '°', latex: '^\\circ' };
  if (opts.angleKind === 'rad') return { scale: 1, symbol: 'rad', latex: '\\text{rad}' };

  if (opts.dataKind === 'data' && dimIsZero(dim)) {
    if (opts.unitHint) {
      const v = absSi / opts.unitHint.scale;
      if (absSi === 0 || (v >= 0.5 && v < 1e4)) {
        return { scale: opts.unitHint.scale, symbol: opts.unitHint.symbol, latex: opts.unitHint.latex };
      }
    }
    return pickStep(absSi, DATA_STEPS, [8, 'B', '\\text{B}']);
  }

  if (dimEqual(dim, DIM_AREA)) {
    if (opts.unprefixed) return { scale: 1, symbol: 'm²', latex: '\\text{m}^2' };
    if (opts.unitHint && dimEqual(opts.unitHint.dim, DIM_AREA)) {
      const v = absSi / opts.unitHint.scale;
      if (absSi === 0 || (v >= 1e-3 && v < 1e6)) {
        return { scale: opts.unitHint.scale, symbol: opts.unitHint.symbol, latex: opts.unitHint.latex };
      }
    }
    return pickStep(absSi, AREA_STEPS, [1, 'm²', '\\text{m}^2']);
  }

  if (dimEqual(dim, DIM_VOLUME)) {
    if (opts.unprefixed) return { scale: 1, symbol: 'm³', latex: '\\text{m}^3' };
    if (opts.unitHint && dimEqual(opts.unitHint.dim, DIM_VOLUME)) {
      const v = absSi / opts.unitHint.scale;
      if (absSi === 0 || (v >= 1e-3 && v < 1e6)) {
        return { scale: opts.unitHint.scale, symbol: opts.unitHint.symbol, latex: opts.unitHint.latex };
      }
    }
    return pickStep(absSi, VOLUME_STEPS, [1, 'm³', '\\text{m}^3']);
  }

  if (dimIsZero(dim)) return { scale: 1, symbol: '', latex: '' };

  const canon = opts.dataKind === 'data' && dimEqual(dim, DIM_FREQ)
    ? DATA_RATE_CANON
    : opts.angularFreq && dimEqual(dim, DIM_FREQ)
      ? ANGULAR_FREQ_CANON
      : opts.torque && dimEqual(dim, DIM_ENERGY)
        ? TORQUE_CANON
        : CANONICAL_SI.get(dimKey(dim));
  if (canon) {
    const val = absSi * canon.fromSi;
    const isMass = dimEqual(dim, DIM_MASS);
    if (!canon.range || val === 0 || !Number.isFinite(val)) {
      if (isMass) return { scale: 1, symbol: 'kg', latex: '\\text{kg}' };
      return { scale: 1 / canon.fromSi, symbol: canon.symbol, latex: canon.latex };
    }
    const [minPow, maxPow] = canon.range;
    const allowed = SI_STEPS.filter((s) => s.pow >= minPow && s.pow <= maxPow);
    let chosen = allowed[allowed.length - 1];
    for (const s of allowed) {
      if (val >= s.scale * 0.9999999) { chosen = s; break; }
    }
    // Below the smallest prefix a few decimals of it are still read (0.5 pV), but a fraction of an atto unit reads
    // worse than scientific notation in the base unit (q = 1.60218e−19 C, kT = 4.14195e−21 J, not 0.16 aC).
    const smallest = allowed[allowed.length - 1];
    const floor = smallest.scale * (smallest.pow <= -18 ? 1 : 1e-3);
    if (opts.unprefixed || val < floor * 0.9999999 || val >= allowed[0].scale * 1e6) {
      const fallbackPow = isMass ? 3 : 0;
      chosen = allowed.find((s) => s.pow === fallbackPow) ?? chosen;
    }
    return {
      scale: chosen.scale / canon.fromSi,
      symbol: `${chosen.sym}${canon.symbol}`,
      latex: `${chosen.latex}${canon.latex}`,
    };
  }

  const raw = formatDimBaseSI(dim);
  return { scale: 1, symbol: raw.symbol, latex: raw.latex };
}

/** Snap affine temperature conversion noise (around ~273 K) to 0 without hiding real values like 0.001 °C. */
export function snapTempDisplay(disp: number, kelvin: number): number {
  const scale = Math.max(Math.abs(kelvin), 273.15);
  return Math.abs(disp) <= 1e-12 * scale ? 0 : disp;
}

/** Format a real SI value with smart auto-prefixing or area/volume/log/temp formatting. */
export function formatWithSmartUnit(siValue: number, dim: Dim, opts: SmartFormatOptions = {}): string {
  const format = opts.format ?? resolveFormat(opts.digits);
  const choice = chooseSmartUnit(Math.abs(siValue), dim, { ...opts, unprefixed: opts.unprefixed ?? format.notation === 'sci' });
  const val = choice.tempKind === 'C'
    ? snapTempDisplay(siValue - 273.15, siValue)
    : choice.tempKind === 'F'
      ? snapTempDisplay((siValue - 273.15) * (9 / 5) + 32, siValue)
      : siValue / choice.scale;
  const num = formatRealNumber(val, format);
  if (!choice.symbol) return num;
  return choice.symbol === '°' || choice.symbol === '%' ? `${num}${choice.symbol}` : `${num} ${choice.symbol}`;
}

// ---------------------------------------------------------------------------
// Number Format (display precision setting, R6)
// ---------------------------------------------------------------------------

/**
 * How numbers are shown. `auto`: up to `digits` significant digits, plain between 1e-4 and 1e9, otherwise scientific
 * (values with a unit get an SI prefix first). `eng`: exponents a multiple of 3, none for numbers in [1, 1000).
 * `sci`: mantissa and exponent always, in the unprefixed unit. `fixed`: `decimals` decimals in the auto-chosen unit.
 */
export type Notation = 'auto' | 'eng' | 'sci' | 'fixed';

export interface NumberFormat {
  readonly notation: Notation;
  /** Significant digits (auto, eng, sci). */
  readonly digits: number;
  /** Decimals after the point (fixed). */
  readonly decimals: number;
}

export const DIGITS_MIN = 3;
export const DIGITS_MAX = 15;
export const DECIMALS_MIN = 0;
export const DECIMALS_MAX = 12;
export const NOTATIONS: readonly Notation[] = ['auto', 'eng', 'sci', 'fixed'];

export const DEFAULT_NUMBER_FORMAT: NumberFormat = Object.freeze({ notation: 'auto', digits: 6, decimals: 2 });
/** What copies and stored values use whatever the display setting: 15 significant digits (all a double holds cleanly). */
export const FULL_PRECISION_FORMAT: NumberFormat = Object.freeze({ notation: 'auto', digits: 15, decimals: 2 });

const clampInt = (x: unknown, lo: number, hi: number, fallback: number): number =>
  typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : fallback;

/** A valid `NumberFormat` from anything (stored JSON, a form): unknown notations become `auto`, counts are clamped. */
export function normalizeNumberFormat(raw: unknown): NumberFormat {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const notation = NOTATIONS.includes(o.notation as Notation) ? o.notation as Notation : DEFAULT_NUMBER_FORMAT.notation;
  return {
    notation,
    digits: clampInt(o.digits, DIGITS_MIN, DIGITS_MAX, DEFAULT_NUMBER_FORMAT.digits),
    decimals: clampInt(o.decimals, DECIMALS_MIN, DECIMALS_MAX, DEFAULT_NUMBER_FORMAT.decimals),
  };
}

let currentFormat: NumberFormat = DEFAULT_NUMBER_FORMAT;

/**
 * Set the display format every formatter uses when it is not given one. The page sets it at the top of its render from
 * its state (so every view below renders with it) and lists the format among the dependencies of every memoised result.
 */
export function setDisplayFormat(format: NumberFormat): void {
  currentFormat = format;
}

export function getDisplayFormat(): NumberFormat {
  return currentFormat;
}

/** A number of significant digits means Auto with that many (the engine's own fixed-precision texts); none, the setting. */
export type FormatSpec = number | NumberFormat | undefined;

export function resolveFormat(spec?: FormatSpec): NumberFormat {
  if (spec === undefined) return currentFormat;
  if (typeof spec === 'number') return spec === 6 ? DEFAULT_NUMBER_FORMAT : { notation: 'auto', digits: spec, decimals: 2 };
  return spec;
}

/** Mantissa and power of ten of a positive finite number; `exp` null means the mantissa is the whole number. */
interface NumParts { mant: string; exp: number | null }

const trimFraction = (m: string): string => (m.includes('.') ? m.replace(/\.?0+$/, '') : m);

function numberParts(abs: number, f: NumberFormat): NumParts {
  switch (f.notation) {
    case 'sci': {
      const [m, e] = abs.toExponential(f.digits - 1).split('e');
      return { mant: trimFraction(m), exp: Number(e) };
    }
    case 'eng': {
      // Round first (999.9996 at 6 digits is 1.00000e3), then move the point so the exponent is a multiple of 3.
      const [m, e] = abs.toExponential(f.digits - 1).split('e');
      const exp = Number(e);
      const e3 = Math.floor(exp / 3) * 3;
      const ds = m.replace('.', '');
      const head = ds.slice(0, exp - e3 + 1).padEnd(exp - e3 + 1, '0');
      const tail = ds.slice(exp - e3 + 1);
      return { mant: trimFraction(tail ? `${head}.${tail}` : head), exp: e3 === 0 ? null : e3 };
    }
    case 'fixed': {
      // A non-zero value never shows as 0.00 and a huge one never as a long run of digits: both get a mantissa
      // with the same number of decimals and an exponent.
      const s = abs < 1e15 ? abs.toFixed(f.decimals) : '';
      if (s && Number(s) !== 0) return { mant: s, exp: null };
      const [m, e] = abs.toExponential(f.decimals).split('e');
      return { mant: m, exp: Number(e) };
    }
    default: {
      if (abs >= 1e-4 && abs < 1e9) return { mant: String(Number(abs.toPrecision(f.digits))), exp: null };
      const [m, e] = abs.toExponential(Math.max(0, f.digits - 1)).split('e');
      return { mant: m.replace(/\.?0+$/, ''), exp: Number(e) };
    }
  }
}

/** Format a finite number with the display format (or `digits` significant digits in Auto) and a real minus sign. */
export function formatRealNumber(n: number, spec?: FormatSpec): string {
  if (Number.isNaN(n)) return 'NaN';
  if (!Number.isFinite(n)) return n < 0 ? '−∞' : '∞';
  if (n === 0) return resolveFormat(spec).notation === 'fixed' ? (0).toFixed(resolveFormat(spec).decimals) : '0';
  const { mant, exp } = numberParts(Math.abs(n), resolveFormat(spec));
  const sign = n < 0 ? '−' : '';
  return exp === null ? `${sign}${mant}` : `${sign}${mant}e${exp < 0 ? `−${-exp}` : exp}`;
}

/** Format a finite number as KaTeX, as `formatRealNumber` does, with the exponent as `× 10^{n}`. */
export function formatRealLatex(n: number, spec?: FormatSpec): string {
  if (Number.isNaN(n)) return '\\text{NaN}';
  if (!Number.isFinite(n)) return n < 0 ? '-\\infty' : '\\infty';
  if (n === 0) return resolveFormat(spec).notation === 'fixed' ? (0).toFixed(resolveFormat(spec).decimals) : '0';
  const { mant, exp } = numberParts(Math.abs(n), resolveFormat(spec));
  const sign = n < 0 ? '-' : '';
  return exp === null ? `${sign}${mant}` : `${sign}${mant}\\times 10^{${exp}}`;
}

// ---------------------------------------------------------------------------
// Compatible Unit Suggestions
// ---------------------------------------------------------------------------

const SUGGESTIONS_BY_DIM: ReadonlyMap<string, readonly string[]> = new Map([
  [dimKey(DIM_TIME), ['ps', 'ns', 'µs', 'ms', 's', 'min']],
  [dimKey(DIM_FREQ), ['Hz', 'kHz', 'MHz', 'GHz', 'THz', 'rpm']],
  [dimKey(DIM_RESISTANCE), ['mΩ', 'Ω', 'kΩ', 'MΩ']],
  [dimKey(DIM_CAPACITANCE), ['pF', 'nF', 'µF', 'mF', 'F']],
  [dimKey(DIM_INDUCTANCE), ['nH', 'µH', 'mH', 'H']],
  [dimKey(DIM_VOLTAGE), ['µV', 'mV', 'V', 'kV', 'dBV', 'dBµV']],
  [dimKey(DIM_CURRENT), ['µA', 'mA', 'A', 'kA']],
  [dimKey(DIM_POWER), ['dBm', 'dBW', 'µW', 'mW', 'W', 'kW']],
  [dimKey(DIM_ENERGY), ['eV', 'mJ', 'J', 'kJ', 'Wh', 'kWh']],
  [dimKey(DIM_CHARGE), ['nC', 'µC', 'mC', 'C', 'mAh']],
  [dimKey(DIM_CONDUCTANCE), ['µS', 'mS', 'S']],
  [dimKey(DIM_LENGTH), ['µm', 'mm', 'cm', 'm', 'mil', 'in']],
  [dimKey(DIM_AREA), ['µm²', 'mm²', 'cm²', 'm²', 'mil²', 'in²']],
  [dimKey(DIM_VOLUME), ['mm³', 'cm³', 'mL', 'L', 'm³']],
  [dimKey(DIM_MASS), ['mg', 'g', 'kg', 'oz', 'lb']],
  [dimKey(DIM_FORCE), ['mN', 'N', 'kN', 'kgf', 'lbf']],
  [dimKey(DIM_PRESSURE), ['Pa', 'kPa', 'bar', 'atm', 'psi']],
  [dimKey(DIM_TEMP), ['K', '°C', '°F']],
  [dimKey(DIM_VELOCITY), ['mm/s', 'm/s', 'km/h', 'mph']],
  [dimKey(DIM_THERMAL_RES), ['K/W', '°C/W']],
  [dimKey(DIM_NOISE_V), ['pV/√Hz', 'nV/√Hz', 'µV/√Hz']],
  [dimKey(DIM_NOISE_I), ['fA/√Hz', 'pA/√Hz', 'nA/√Hz']],
]);

export interface SuggestionInput {
  dim: Dim;
  angleKind?: AngleKind;
  logKind?: LogKind;
  tempKind?: TempKind;
  dataKind?: DataKind;
  torque?: boolean;
  angularFreq?: boolean;
}

/** Torque in SI and in the units of tools and datasheets: inch- and foot-pounds, ounce-inches, kilogram-force centimetres. */
const TORQUE_SUGGESTIONS: readonly string[] = ['mN·m', 'N·m', 'kgf·cm', 'ozf·in', 'in·lbf', 'ft·lbf'];
const ANGULAR_FREQ_SUGGESTIONS: readonly string[] = ['rad/s', 'krad/s', 'Mrad/s', 'Hz', 'kHz', 'MHz', 'rpm'];
const DATA_RATE_SUGGESTIONS: readonly string[] = ['bit/s', 'kbit/s', 'Mbit/s', 'Gbit/s', 'B/s', 'kB/s', 'MB/s', 'GB/s'];

const parseList = (list: readonly string[]): UnitSpec[] =>
  list.map(parseUnitExpr).filter((x): x is UnitSpec => x !== null);

/** Suggest 3–6 useful compatible conversion target units for a quantity. */
export function suggestConversions(input: SuggestionInput): UnitSpec[] {
  if (input.logKind === 'dBm' || input.logKind === 'dBW') return parseList(['dBm', 'dBW', 'µW', 'mW', 'W']);
  if (input.logKind === 'dBV' || input.logKind === 'dBuV') return parseList(['dBV', 'dBµV', 'µV', 'mV', 'V']);
  if (input.logKind === 'dB') return parseList(['dB', 'Np']);
  if (input.logKind) return [];
  if (input.angleKind) return parseList(['rad', 'deg']);
  if (input.dataKind === 'data') {
    if (dimIsZero(input.dim)) return parseList(['bit', 'B', 'kB', 'KiB', 'MB', 'MiB']);
    if (dimEqual(input.dim, DIM_FREQ)) return parseList(DATA_RATE_SUGGESTIONS);
    return [];
  }
  if (input.tempKind || dimEqual(input.dim, DIM_TEMP)) return parseList(['K', '°C', '°F']);
  if (input.angularFreq && dimEqual(input.dim, DIM_FREQ)) return parseList(ANGULAR_FREQ_SUGGESTIONS);
  if (input.torque && dimEqual(input.dim, DIM_ENERGY)) return parseList(TORQUE_SUGGESTIONS);
  const list = SUGGESTIONS_BY_DIM.get(dimKey(input.dim));
  if (list) return parseList(list);
  return dimIsZero(input.dim) ? parseList(['%', 'ppm', 'ppb']) : [];
}
