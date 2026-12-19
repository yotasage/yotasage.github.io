// Framework-free display splitting and Excel-ready TSV formatting for Smart Calculator.
// Builds Value and Unit cells directly from CalcValue display parts rather than re-parsing text,
// ensuring ASCII minus (`-`), plain `e` scientific notation, and accurate reciprocal/complex splits.
// Zero external dependencies; no node:* imports.

import { chooseSmartUnit, type FormatSpec, formatDimBaseSI, formatRealNumber, resolveFormat, snapTempDisplay } from './display';
import { dimIsZero } from './units';
import type { CalcValue } from './value';

const ZERO_EPS = 1e-14;

export interface ValueDisplayParts {
  numericPart: string;
  unitPart: string;
}

export interface VariableTsvRow {
  name: string;
  expr: string;
  value?: CalcValue;
  displayText?: string;
  baseSI?: string;
  error?: string;
}

export interface VariableTsvHeaders {
  name: string;
  expr: string;
  value: string;
  unit: string;
  baseSI: string;
}

/**
 * Significant digits of the page's TSV copies (Variables and Notebook tables): all a double holds cleanly and all Excel
 * keeps. TSV is always in Auto notation with the auto-chosen unit, whatever the display setting.
 */
export const TSV_DIGITS = 15;

/** Format a finite real number with ASCII `-` and plain `e` notation so Excel parses it as a number. */
export function formatAsciiNumber(n: number, digits = 6): string {
  if (Number.isNaN(n)) return 'NaN';
  if (!Number.isFinite(n)) return n < 0 ? '-Infinity' : 'Infinity';
  if (n === 0) return '0';
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1e-4 && abs < 1e9) return `${sign}${Number(abs.toPrecision(digits))}`;
  const [mant, exp] = abs.toExponential(Math.max(0, digits - 1)).split('e');
  return `${sign}${mant.replace(/\.?0+$/, '')}e${exp.replace(/^\+/, '')}`;
}

/** Replace tabs/newlines so a cell never breaks TSV columns, and optionally normalize Unicode minus. */
export function sanitizeTsvCell(raw: string, asciiMinus = false): string {
  const flat = raw.replace(/[\t\r\n]+/g, ' ').trim();
  return asciiMinus ? flat.replace(/−/g, '-') : flat;
}

function getScaledDisplay(val: CalcValue, unprefixed = false): { re: number; im: number; symbol: string } {
  const c = chooseSmartUnit(Math.max(Math.abs(val.re), Math.abs(val.im)), val.dim, {
    unitHint: val.unitHint,
    unitForced: val.unitForced,
    angleKind: val.angleKind,
    logKind: val.logKind,
    tempKind: val.tempKind,
    dataKind: val.dataKind,
    torque: val.torque,
    angularFreq: val.angularFreq,
    unprefixed,
  });
  if (c.tempKind === 'C') {
    return { re: snapTempDisplay(val.re - 273.15, val.re), im: 0, symbol: c.symbol };
  }
  if (c.tempKind === 'F') {
    return { re: snapTempDisplay((val.re - 273.15) * (9 / 5) + 32, val.re), im: 0, symbol: c.symbol };
  }
  return { re: val.re / c.scale, im: val.im / c.scale, symbol: c.symbol };
}

function formatComplexPart(
  re: number,
  im: number,
  hasUnit: boolean,
  fmt: (n: number) => string,
  minus: string,
): string {
  const hasIm = im !== 0 && Math.abs(im) > ZERO_EPS * Math.abs(re);
  const hasRe = re !== 0 && Math.abs(re) > ZERO_EPS * Math.abs(im);
  if (!hasIm) return fmt(re);
  if (!hasRe) {
    const sign = im < 0 ? minus : '';
    const absIm = Math.abs(im);
    return absIm === 1 && !hasUnit ? `${sign}j` : `${sign}j ${fmt(absIm)}`;
  }
  const sep = im < 0 ? ` ${minus} j ` : ' + j ';
  return `${fmt(re)}${sep}${fmt(Math.abs(im))}`;
}

/**
 * Split a `CalcValue` into human-readable display `numericPart` and `unitPart`
 * directly from its chosen smart unit (no string re-parsing), in the display format (or `spec`).
 * Complex values keep their rectangular text in `numericPart` and their shared unit in `unitPart`.
 */
export function splitCalcValueParts(val: CalcValue, spec?: FormatSpec): ValueDisplayParts {
  const format = resolveFormat(spec);
  const { re, im, symbol } = getScaledDisplay(val, format.notation === 'sci');
  return {
    numericPart: formatComplexPart(re, im, Boolean(symbol), (n) => formatRealNumber(n, format), '−'),
    unitPart: symbol,
  };
}

/**
 * Split a `CalcValue` into Excel/TSV-friendly `numericPart` (ASCII `-`, plain `e` notation)
 * and `unitPart` (e.g. `1/mol`, `kΩ`, `°C`, `°`, `%`, or `''` for dimensionless).
 * Complex values stay in the Value cell as ASCII text (`50 - j 30`) with their shared unit in Unit.
 */
export function splitCalcValueTsvParts(val: CalcValue, digits = 6): ValueDisplayParts {
  const { re, im, symbol } = getScaledDisplay(val);
  return {
    numericPart: formatComplexPart(re, im, Boolean(symbol), (n) => formatAsciiNumber(n, digits), '-'),
    unitPart: symbol,
  };
}

/** A value as one TSV cell (`159.154943091895 kHz`, `50 - j 30 Ω`), ASCII `-` and plain `e` notation. */
export function formatValueTsvText(val: CalcValue, digits = 6): string {
  const { numericPart, unitPart } = splitCalcValueTsvParts(val, digits);
  if (!unitPart) return numericPart;
  return unitPart === '°' || unitPart === '%' ? `${numericPart}${unitPart}` : `${numericPart} ${unitPart}`;
}

/** Format a `CalcValue` in unprefixed base SI using ASCII `-` and plain `e` notation for TSV export. */
export function formatBaseSIAscii(val: CalcValue, digits = 6): string {
  if (val.logKind) {
    const parts = splitCalcValueTsvParts(val, digits);
    return parts.unitPart ? `${parts.numericPart} ${parts.unitPart}` : parts.numericPart;
  }
  const baseSym = formatDimBaseSI(val.dim).symbol;
  const sym = val.dataKind
    ? dimIsZero(val.dim)
      ? 'bit'
      : baseSym.startsWith('1/')
        ? `bit/${baseSym.slice(2)}`
        : `bit·${baseSym}`
    : baseSym;
  const num = formatComplexPart(val.re, val.im, Boolean(sym), (n) => formatAsciiNumber(n, digits), '-');
  return sym ? `${num} ${sym}` : num;
}

/** Build an Excel/Sheets-ready TSV string for the Variables table. */
export function formatVariablesTsv(
  rows: readonly VariableTsvRow[],
  headers: VariableTsvHeaders,
  digits = 6,
): string {
  const headerLine = [
    sanitizeTsvCell(headers.name),
    sanitizeTsvCell(headers.expr),
    sanitizeTsvCell(headers.value),
    sanitizeTsvCell(headers.unit),
    sanitizeTsvCell(headers.baseSI),
  ].join('\t');

  const body = rows.map((row) => {
    const name = sanitizeTsvCell(row.name);
    const expr = sanitizeTsvCell(row.expr);
    if (row.error) {
      return [name, expr, sanitizeTsvCell(row.error, true), '', ''].join('\t');
    }
    if (row.value) {
      const { numericPart, unitPart } = splitCalcValueTsvParts(row.value, digits);
      const baseSI = formatBaseSIAscii(row.value, digits);
      return [name, expr, numericPart, unitPart, baseSI].join('\t');
    }
    return [
      name,
      expr,
      sanitizeTsvCell(row.displayText ?? '', true),
      '',
      sanitizeTsvCell(row.baseSI ?? '', true),
    ].join('\t');
  });

  return [headerLine, ...body].join('\n');
}
