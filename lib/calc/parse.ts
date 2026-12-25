// Tokenizer and recursive-descent parser for the Smart Calculator engine.
// Supports units, SI/SPICE prefixes, resistor code (`4k7`, `4R7`), `0x`/`0b`/`0o` literals, implicit multiplication,
// `in`/`to`/`as`/`->` conversions (also inside brackets and function arguments), phasor `∠`/`angle`, parallel `||`,
// assignments, and `d/dx(...)`.
// Framework-free; zero external dependencies; no node:* imports.

import {
  assignNode,
  attachNode,
  binaryNode,
  callNode,
  convertNode,
  type Expr,
  identNode,
  numNode,
  unaryNode,
} from './ast';
import { lookupBaseTarget } from './bases';
import { lookupConstant } from './constants';
import { dimScale, lookupBarePrefix, parseUnitExpr, parseUnitToken, torqueProduct, type UnitSpec } from './units';
import { CalcError } from './value';

type TokKind = 'num' | 'id' | 'op' | '(' | ')' | ',' | 'arrow' | 'angle' | 'par' | 'eof';

interface Token {
  kind: TokKind;
  text: string;
  pos: number;
  end: number;
  /** True when immediately preceded by whitespace. */
  spaced: boolean;
}

const SUP_MAP: Readonly<Record<string, string>> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-',
};

function expandSuperscripts(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length;) {
    if (SUP_MAP[raw[i]] !== undefined) {
      out += '^';
      let exp = '';
      while (i < raw.length && SUP_MAP[raw[i]] !== undefined) exp += SUP_MAP[raw[i++]];
      out += exp.startsWith('-') ? `(${exp})` : exp;
    } else {
      out += raw[i++];
    }
  }
  return out;
}

function isIdStart(ch: string): boolean {
  return /[A-Za-z_°ΩΩµμπτλθφωΔεηħ%]/.test(ch);
}

function isIdContinue(ch: string): boolean {
  return /[A-Za-z0-9_°ΩΩµμπτλθφωΔεηħ%]/.test(ch);
}

function tokenize(source: string): Token[] {
  const s = expandSuperscripts(source)
    .replace(/[×·⋅]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—‐‑]/g, '-')
    .replace(/∥/g, '||')
    // `√` is sqrt: `√(2)`, and `√2`, `√x`, `√Hz` take the number or name right after it (`10 nV/√Hz`).
    .replace(/√\s*([0-9]*\.?[0-9]+(?:[eE][+-]?[0-9]+)?|[A-Za-z_ΩΩµμπτλθφωΔεηħ][A-Za-z0-9_ΩΩµμπτλθφωΔεηħ]*)/g, 'sqrt($1)')
    .replace(/√/g, 'sqrt');

  const out: Token[] = [];
  let i = 0;
  const n = s.length;

  while (i < n) {
    let spaced = false;
    while (i < n && /\s/.test(s[i])) {
      spaced = true;
      i++;
    }
    if (i >= n) break;

    const start = i;
    const ch = s[i];

    // Arrows: -> or →
    if ((ch === '-' && s[i + 1] === '>') || ch === '→') {
      i += ch === '→' ? 1 : 2;
      out.push({ kind: 'arrow', text: s.slice(start, i), pos: start, end: i, spaced });
      continue;
    }

    // Parallel: ||
    if (ch === '|' && s[i + 1] === '|') {
      i += 2;
      out.push({ kind: 'par', text: '||', pos: start, end: i, spaced });
      continue;
    }

    // Phasor angle symbol: ∠
    if (ch === '∠') {
      i++;
      out.push({ kind: 'angle', text: '∠', pos: start, end: i, spaced });
      continue;
    }

    // Power **
    if (ch === '*' && s[i + 1] === '*') {
      i += 2;
      out.push({ kind: 'op', text: '^', pos: start, end: i, spaced });
      continue;
    }

    if (ch === '(' || ch === ')') {
      i++;
      out.push({ kind: ch, text: ch, pos: start, end: i, spaced });
      continue;
    }
    if (ch === ',') {
      i++;
      out.push({ kind: ',', text: ',', pos: start, end: i, spaced });
      continue;
    }
    if ('+-*/^='.includes(ch)) {
      i++;
      out.push({ kind: 'op', text: ch, pos: start, end: i, spaced });
      continue;
    }

    // Number base literal: `0xFF`, `0b1010`, `0o17` (prefix in any case, `_` separators). A letter or digit straight
    // after the digits that the base does not have is an error (`0b102`, `0xFG`), not a unit or a multiplier.
    if (ch === '0' && /[xXbBoO]/.test(s[i + 1] ?? '')) {
      const p = s[i + 1].toLowerCase();
      const digit = p === 'x' ? /[0-9A-Fa-f_]/ : p === 'b' ? /[01_]/ : /[0-7_]/;
      if (digit.test(s[i + 2] ?? '') && s[i + 2] !== '_') {
        i += 2;
        while (i < n && digit.test(s[i])) i++;
        if (i < n && isIdContinue(s[i])) {
          const kind = p === 'x' ? 'hexadecimal' : p === 'b' ? 'binary' : 'octal';
          throw new CalcError(`Invalid ${kind} literal "${s.slice(start, i + 1)}"`);
        }
        out.push({ kind: 'num', text: s.slice(start, i).replace(/_/g, ''), pos: start, end: i, spaced });
        continue;
      }
    }

    // Number literal (integer, decimal, or scientific notation e.g. 1.5e-6)
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < n && /[0-9]/.test(s[i + 1]))) {
      while (i < n && /[0-9_]/.test(s[i])) i++;
      if (i < n && s[i] === '.' && (i + 1 >= n || s[i + 1] !== '.')) {
        i++;
        while (i < n && /[0-9_]/.test(s[i])) i++;
      }
      // Scientific exponent only when followed by digits or +/- digits
      if (i < n && (s[i] === 'e' || s[i] === 'E')) {
        const expStart = i;
        let j = i + 1;
        if (j < n && (s[j] === '+' || s[j] === '-')) j++;
        if (j < n && /[0-9]/.test(s[j])) {
          while (j < n && /[0-9]/.test(s[j])) j++;
          i = j;
        } else {
          i = expStart;
        }
      }
      out.push({ kind: 'num', text: s.slice(start, i).replace(/_/g, ''), pos: start, end: i, spaced });
      continue;
    }

    // Degree-temperature units `°C`, `°F`, `°c`, `°f` or standalone `°` / `%`
    if (ch === '°') {
      const nextCh = s[i + 1];
      if ((nextCh === 'C' || nextCh === 'F' || nextCh === 'c' || nextCh === 'f') && !/[A-Za-z0-9_]/.test(s[i + 2] ?? '')) {
        i += 2;
      } else {
        i++;
      }
      out.push({ kind: 'id', text: s.slice(start, i), pos: start, end: i, spaced });
      continue;
    }
    if (ch === '%') {
      i++;
      out.push({ kind: 'id', text: '%', pos: start, end: i, spaced });
      continue;
    }

    // Identifiers & unit names
    if (isIdStart(ch)) {
      i++;
      while (i < n && isIdContinue(s[i]) && s[i] !== '%' && s[i] !== '°') i++;
      out.push({ kind: 'id', text: s.slice(start, i), pos: start, end: i, spaced });
      continue;
    }

    throw new CalcError(`Unexpected character "${ch}" at position ${start + 1}`);
  }

  out.push({ kind: 'eof', text: '', pos: n, end: n, spaced: true });
  return out;
}

export const KNOWN_FUNCTIONS: ReadonlySet<string> = new Set([
  'sin', 'cos', 'tan', 'sec', 'csc', 'cot',
  'asin', 'acos', 'atan', 'atan2',
  'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
  'sqrt', 'cbrt', 'abs', 'arg', 'angle', 're', 'im', 'conj', 'polar',
  'exp', 'ln', 'log', 'log10', 'log2',
  'floor', 'ceil', 'round', 'min', 'max',
  'db', 'db10', 'db20', 'dbm', 'fromdbm', 'fromdb', 'fromdb10', 'fromdb20', 'parallel',
  'diff', 'int', 'integrate',
  'gamma', 'vswr', 'vswr2gamma', 'rl', 'ml',
]);

/**
 * Functions whose names stay free as variable names: a name followed by `(` is always the call, so `RL = 50 Ohm`
 * (a load resistance), `gamma = 0.3` and `ml` (millilitres after a number) keep working beside `rl(0.2)`, `gamma(Z)`,
 * `ml(0.2)`. The older functions stay reserved as before.
 */
export const UNRESERVED_FUNCTIONS: ReadonlySet<string> = new Set(['gamma', 'vswr', 'vswr2gamma', 'rl', 'ml']);

export const RESERVED_KEYWORDS: ReadonlySet<string> = new Set([
  'to', 'as', 'in', 'angle', 'ans', 'prev',
]);

const RESERVED_INDEXED_RE = /^(?:ans|line)\d+$/;

/**
 * Resistor code (BS 1852 / IEC 60062 RKM) after an integer, written without a space: the multiplier letter stands for
 * the decimal point (`4k7` = 4.7k, `2u2`, `4M7`, `1n5`, `3p3`, `1G2`, `6f8`; `K` as well as `k`), and `R` marks
 * ohms (`4R7`, `0R1`, `10R`). `m` is left out: after a number it is metres here.
 */
const RKM_RE = /^([kKMGTPunpfµμR])(\d*)$/;
const RKM_EXP: Readonly<Record<string, number>> = {
  k: 3, K: 3, M: 6, G: 9, T: 12, P: 15, u: -6, 'µ': -6, 'μ': -6, n: -9, p: -12, f: -15, R: 0,
};

/** Valid variable identifier characters (aligned with the parser, excluding unit-only `°` and `%`). */
export const VARIABLE_NAME_RE = /^[A-Za-z_ΩΩµμπτλθφωΔεηħ][A-Za-z0-9_ΩΩµμπτλθφωΔεηħ]*$/;

function isConversionKeyword(tok: Token): boolean {
  if (tok.kind === 'arrow') return true;
  if (tok.kind !== 'id') return false;
  const low = tok.text.toLowerCase();
  return low === 'to' || low === 'as' || low === 'in';
}

/**
 * True when `name` is reserved and cannot be used as a variable name:
 * keywords (`to`, `as`, `in`, `angle`, `ans`, `prev`), indexed history/line refs (`ansN`, `lineN`),
 * imaginary units (`j`, `i` — uppercase `I` remains free for electric current), and known function names other than
 * `UNRESERVED_FUNCTIONS`.
 * Built-in physical constants (`c`, `h`, `q`, `pi`, `e`, ...) remain overridable by design.
 */
export function isReservedName(name: string): boolean {
  if (name === 'j' || name === 'i') return true;
  const low = name.toLowerCase();
  return RESERVED_KEYWORDS.has(low) || (KNOWN_FUNCTIONS.has(low) && !UNRESERVED_FUNCTIONS.has(low)) ||
    RESERVED_INDEXED_RE.test(low);
}

export type VariableNameError = 'invalid' | 'reserved';

/** Validate a user-entered variable name against the parser's identifier and reserved-name rules. */
export function validateVariableName(name: string): VariableNameError | null {
  if (!VARIABLE_NAME_RE.test(name)) return 'invalid';
  if (isReservedName(name)) return 'reserved';
  return null;
}

/**
 * Parse a Smart Calculator expression string into an AST.
 * Handles assignments (`R = 10 kOhm`), unit conversions (`100 mW in dBm`),
 * phasor notation (`10 ∠ 45 deg`), parallel (`10k || 10k`), and `d/dx(expr)`.
 */
export function parseExpression(input: string): Expr {
  const trimmed = input.trim();
  if (!trimmed) throw new CalcError('Empty expression');

  const toks = tokenize(trimmed);
  let pos = 0;

  const peek = (offset = 0): Token => toks[Math.min(pos + offset, toks.length - 1)];
  const next = (): Token => toks[pos++];

  /**
   * Where a conversion target that starts at `idx` ends: at the `)` or `,` that closes the bracket or function
   * argument it is in, or at the end of the input.
   */
  const targetEnd = (idx: number): number => {
    let depth = 0;
    for (let j = idx; j < toks.length - 1; j++) {
      const k = toks[j].kind;
      if (k === '(') depth++;
      else if (k === ')' && depth-- === 0) return j;
      else if (k === ',' && depth === 0) return j;
    }
    return toks.length - 1;
  };

  /** The conversion target (a unit expression or `hex`/`bin`/`oct`) made by the tokens from `idx` to `targetEnd`. */
  const tryParseTrailingUnit = (startIdx: number): UnitSpec | null => {
    const end = targetEnd(startIdx);
    if (startIdx >= end) return null;
    const slice = toks.slice(startIdx, end);
    if (slice.length === 1 && slice[0].kind === 'id') {
      const base = lookupBaseTarget(slice[0].text);
      if (base) return base;
    }
    // Keep the spacing as written, so `in-lb` stays one torque unit while `in - lb` does not.
    const raw = slice.map((t, i) => (i > 0 && t.spaced ? ` ${t.text}` : t.text)).join('');
    return parseUnitExpr(raw);
  };

  /** Check whether `in` at `idx` is a conversion keyword (a target follows it) rather than the unit inch. */
  const isTopLevelInConversion = (idx: number): boolean => {
    const t = toks[idx];
    if (!t || t.kind !== 'id' || t.text.toLowerCase() !== 'in') return false;
    if (isTopLevelInConversion(idx + 1) || isAsConversion(idx + 1)) return false;
    return tryParseTrailingUnit(idx + 1) !== null;
  };

  /**
   * Check whether `as` at `idx` is the conversion keyword rather than the unit attosecond. Only a lower-case `as` can
   * be attoseconds, and it is when nothing that could be a conversion target follows it: the end, an operator, `)`,
   * `,`, `->`, or a conversion keyword that converts (`10 as`, `10 as + 5 fs`, `10 as in fs`, `10 as as fs`). An
   * identifier after it makes it the keyword (`100 mW as dBm`, `1 fs as as`).
   */
  const isAsConversion = (idx: number): boolean => {
    const t = toks[idx];
    if (!t || t.kind !== 'id' || t.text.toLowerCase() !== 'as') return false;
    if (t.text !== 'as') return true;
    const nx = toks[idx + 1];
    if (!nx) return false;
    if (nx.kind === 'id') {
      const low = nx.text.toLowerCase();
      if (low === 'to') return false;
      if (low === 'as') return !isAsConversion(idx + 1);
      if (low === 'in') return !isTopLevelInConversion(idx + 1);
      return true;
    }
    return nx.kind === 'num' || nx.kind === '(';
  };

  /** `as` at `idx` written as the unit attosecond (see `isAsConversion`). */
  const isAttosecond = (idx: number): boolean => {
    const t = toks[idx];
    return Boolean(t) && t.kind === 'id' && t.text === 'as' && !isAsConversion(idx);
  };

  /** Parse an optional unit exponent (`^2`, `^-1`, `^(2)`), scaling the UnitSpec. */
  const maybeScaleUnitPow = (spec: UnitSpec): UnitSpec => {
    if (peek().kind !== 'op' || peek().text !== '^') return spec;
    const saved = pos;
    pos++; // consume '^'
    let grouped = false;
    if (peek().kind === '(') {
      grouped = true;
      pos++;
    }
    let sign = 1;
    if (peek().kind === 'op' && (peek().text === '-' || peek().text === '+')) {
      sign = peek().text === '-' ? -1 : 1;
      pos++;
    }
    if (peek().kind !== 'num') {
      pos = saved;
      return spec;
    }
    const exp = sign * Number(next().text);
    if (grouped) {
      if (peek().kind !== ')') {
        pos = saved;
        return spec;
      }
      pos++;
    }
    if (!Number.isFinite(exp)) {
      pos = saved;
      return spec;
    }
    if (exp === 1) return spec;
    if (spec.dataKind) {
      pos = saved;
      return spec;
    }
    const rebuilt = parseUnitExpr(`${spec.symbol}^${exp}`);
    if (rebuilt) return rebuilt;
    return {
      symbol: `${spec.symbol}^${exp}`,
      latex: `${spec.latex}^{${exp}}`,
      dim: dimScale(spec.dim, exp),
      scale: Math.pow(spec.scale, exp),
    };
  };

  /**
   * Read the rest of a compound unit written without spaces after the unit word just read (`firstText`):
   * `km/h`, `N*m`, `N·m`, `m/s^2`, `J/(mol*K)`, `in-lb`, `um^2`. It is read as units, so units win over variables
   * and constants of the same names (`100 km/h` is per hour even with a variable `h`). The longest run of tokens
   * that is a valid unit expression is taken; an operator with spaces around it (`5 kg * m`) ends the unit.
   */
  const readUnitChain = (first: UnitSpec, firstText: string): UnitSpec => {
    const start = pos;
    const isExponentNum = (idx: number): boolean => {
      let k = idx - 1;
      if (k >= start && toks[k].kind === 'op' && (toks[k].text === '-' || toks[k].text === '+')) k--;
      if (k >= start && toks[k].kind === '(') k--;
      return k >= start && toks[k].kind === 'op' && toks[k].text === '^';
    };
    let text = firstText;
    let best = first;
    for (let j = start; j < toks.length - 1; j++) {
      const t = toks[j];
      if (t.spaced) break;
      const part = (t.kind === 'op' && '*/^-+'.includes(t.text)) || t.kind === '(' || t.kind === ')' ||
        t.kind === 'id' || (t.kind === 'num' && isExponentNum(j));
      // A function call ends the unit, except the square root of a unit (`10 nV/sqrt(Hz)`, `10 nV/√Hz`).
      if (!part || (t.kind === 'id' && toks[j + 1].kind === '(' && t.text !== 'sqrt')) break;
      text += t.text;
      if (t.kind === 'id' || t.kind === 'num' || t.kind === ')') {
        const spec = parseUnitExpr(text);
        if (spec) {
          best = spec;
          pos = j + 1;
        }
      }
    }
    return best;
  };

  /** A unit after a number: the compound unit written without spaces, else the unit with a spaced power (`m ^2`). */
  const readUnit = (unit: UnitSpec, text: string): UnitSpec => {
    const chained = readUnitChain(unit, text);
    return chained === unit ? maybeScaleUnitPow(unit) : chained;
  };

  /**
   * Join a unit with a second unit word written with a space and no operator into one torque unit when the two are a
   * force and a length: `in lb`, `lbf in`, `N m`. `lb in kg` stays a conversion, and a second unit raised to a power
   * (`N m^2`) or starting an unspaced compound (`in lb/ft`) is left to multiplication. Returns `expr` with the torque
   * attached, or null.
   */
  const attachTorque = (expr: Expr, first: UnitSpec): Expr | null => {
    const t = peek();
    const after = peek(1);
    if (
      t.kind !== 'id' ||
      after.kind === '(' ||
      (after.kind === 'op' && (after.text === '^' || (!after.spaced && (after.text === '/' || after.text === '*'))))
    ) {
      return null;
    }
    const low = t.text.toLowerCase();
    if (low === 'to' || low === 'as' || (low === 'in' && isTopLevelInConversion(pos))) return null;
    const second = parseUnitToken(t.text);
    const torque = second ? torqueProduct(first, second) : null;
    if (!torque) return null;
    pos++;
    return attachNode(expr, torque);
  };

  const parseStatement = (): Expr => {
    // Assignment: `ident = expr`
    if (peek(0).kind === 'id' && peek(1).kind === 'op' && peek(1).text === '=') {
      const name = peek(0).text;
      if (!VARIABLE_NAME_RE.test(name)) {
        throw new CalcError(`Invalid variable name "${name}"`);
      }
      if (isReservedName(name)) {
        throw new CalcError(`Cannot assign to reserved name "${name}"`);
      }
      next();
      next(); // consume '='
      const rhs = parseConvert();
      return assignNode(name, rhs);
    }
    return parseConvert();
  };

  const parseConvert = (): Expr => {
    const lhs = parseAdd();
    const t = peek();
    if (
      t.kind === 'arrow' ||
      (t.kind === 'id' && t.text.toLowerCase() === 'to') ||
      isAsConversion(pos) ||
      isTopLevelInConversion(pos)
    ) {
      const kw = next().text;
      const target = tryParseTrailingUnit(pos);
      if (!target) {
        const rest = toks.slice(pos, toks.length - 1).map((x) => x.text).join(' ');
        throw new CalcError(`Unknown target unit after "${kw}": "${rest || '(empty)'}"`);
      }
      pos = targetEnd(pos);
      return convertNode(lhs, target);
    }
    return lhs;
  };

  const parseAdd = (): Expr => {
    let left = parseParallel();
    while (peek().kind === 'op' && (peek().text === '+' || peek().text === '-')) {
      const op = next().text as '+' | '-';
      const right = parseParallel();
      left = binaryNode(op, left, right);
    }
    return left;
  };

  const parseParallel = (): Expr => {
    let left = parseMul();
    while (peek().kind === 'par') {
      next();
      const right = parseMul();
      left = binaryNode('||', left, right);
    }
    return left;
  };

  const canStartImplicitFactor = (tok: Token): boolean => {
    if (tok.kind === '(') return true;
    if (tok.kind !== 'id') return false;
    const low = tok.text.toLowerCase();
    if (low === 'to' || low === 'angle') return false;
    if (low === 'as') return isAttosecond(pos);
    if (low === 'in' && isTopLevelInConversion(pos)) return false;
    return true;
  };

  const parseMul = (): Expr => {
    let left = parsePhasor();
    while (true) {
      const t = peek();
      if (t.kind === 'op' && (t.text === '*' || t.text === '/')) {
        const op = next().text as '*' | '/';
        const right = parsePhasor();
        left = binaryNode(op, left, right);
      } else if (canStartImplicitFactor(t)) {
        // Attach a trailing unit directly to a parenthesized or complex expression e.g. `(50 + j*30) Ohm`; as after a
        // number, a unit name written without an operator is the unit even when a variable or constant has its name
        // (`x L`, `(2 + 3) h`, `(0 + 1) kB`).
        if (t.kind === 'id' && peek(1).kind !== '(') {
          const unit = parseUnitToken(t.text);
          if (unit && t.text !== 'j' && t.text !== 'i') {
            next();
            const scaled = readUnit(unit, t.text);
            left = attachTorque(left, scaled) ?? attachNode(left, scaled);
            continue;
          }
        }
        const right = parsePhasor();
        left = binaryNode('*', left, right, true);
      } else {
        break;
      }
    }
    return left;
  };

  const parsePhasor = (): Expr => {
    let left = parseUnary();
    while (
      peek().kind === 'angle' ||
      (peek().kind === 'id' && peek().text.toLowerCase() === 'angle' && peek(1).kind !== '(')
    ) {
      next();
      const right = parseUnary();
      left = binaryNode('∠', left, right);
    }
    return left;
  };

  const parseUnary = (): Expr => {
    if (peek().kind === 'op' && (peek().text === '+' || peek().text === '-')) {
      const op = next().text as '+' | '-';
      return unaryNode(op, parseUnary());
    }
    return parsePow();
  };

  const parsePow = (): Expr => {
    const base = parsePostfix();
    if (peek().kind === 'op' && peek().text === '^') {
      next();
      const exp = parseUnary(); // right-associative, allows x^-2
      return binaryNode('^', base, exp);
    }
    return base;
  };

  const parsePostfix = (): Expr => {
    const atom = parsePrimary();

    // Number immediately followed by a unit token or bare SI prefix (e.g. `10 kOhm`, `100 pF`, `25 um^2`, `4.7k`, `50%`)
    if (atom.kind === 'num' && peek().kind === 'id' && peek(1).kind !== '(') {
      const t = peek();
      const low = t.text.toLowerCase();

      // Special case: `10 in` (inch) vs `10 in in mm` (inch then convert) vs `10 in mm`
      if (low === 'in') {
        // `10 in*lbf`, `10 in-lb`, `10 in^2`, `10 in lb`: inches in a unit (an inch-pound of torque, not a
        // conversion to pounds).
        const inchUnit = parseUnitToken('in');
        if (inchUnit) {
          const saved = pos;
          next();
          const chained = readUnitChain(inchUnit, t.text);
          if (chained !== inchUnit) return attachTorque(atom, chained) ?? attachNode(atom, chained);
          const torque = peek().kind === 'op' && peek().text === '^' ? null : attachTorque(atom, inchUnit);
          if (torque) return torque;
          pos = saved;
        }
        if (!isTopLevelInConversion(pos)) {
          next();
          if (inchUnit) return attachNode(atom, maybeScaleUnitPow(inchUnit));
        }
        return atom;
      }

      if ((!isConversionKeyword(t) || isAttosecond(pos)) && low !== 'angle') {
        const unit = parseUnitToken(t.text);
        if (unit) {
          // A unit after a number is that unit, whatever the variables and constants: `5 m` is metres even with a
          // variable `m`, `2 h` is hours, not Planck's constant (`5 * m` and `2*h` use the variable or constant).
          // `c`, `e`, `i`, `j` are not units.
          next();
          const scaled = readUnit(unit, t.text);
          return attachTorque(atom, scaled) ?? attachNode(atom, scaled);
        }

        // Resistor code: `4k7`, `2u2`, `4R7` (`10R` is 10 Ω even with a variable `R`; `10 R` and `10*R` use it).
        const rkm = !t.spaced && atom.raw !== undefined && /^\d+$/.test(atom.raw) ? RKM_RE.exec(t.text) : null;
        if (rkm && (rkm[2] || rkm[1] === 'R')) {
          next();
          const raw = `${atom.raw}${t.text}`;
          const num = numNode(Number(`${atom.raw}.${rkm[2] || '0'}e${RKM_EXP[rkm[1]]}`), raw);
          const ohm = rkm[1] === 'R' ? parseUnitToken('Ω') : null;
          return ohm ? attachNode(num, ohm) : num;
        }

        // Bare SI engineering multiplier immediately attached (`10k`, `100p`, `4.7M`, `10meg`, `10 MEG`)
        if (!t.spaced || t.text === 'meg' || t.text === 'Meg' || t.text === 'MEG') {
          const mult = lookupBarePrefix(t.text);
          if (mult !== null && !lookupConstant(t.text)) {
            next();
            return numNode(atom.value * mult, `${atom.raw ?? atom.value}${t.text}`);
          }
        }
      }
    }

    return atom;
  };

  const parsePrimary = (): Expr => {
    const t = peek();

    // Derivative shorthand: `d/dx(expr)` or `d/dt(expr)`
    if (
      t.kind === 'id' &&
      t.text === 'd' &&
      peek(1).kind === 'op' &&
      peek(1).text === '/' &&
      peek(2).kind === 'id' &&
      peek(2).text.length >= 2 &&
      peek(2).text.startsWith('d') &&
      peek(3).kind === '('
    ) {
      const varName = peek(2).text.slice(1);
      pos += 4; // consume `d`, `/`, `d<var>`, `(`
      const body = parseAdd();
      if (peek().kind !== ')') throw new CalcError(`Expected ")" in d/d${varName}(...)`);
      next();
      return callNode('diff', [body, identNode(varName)]);
    }

    if (t.kind === 'num') {
      next();
      const val = Number(t.text);
      if (!Number.isFinite(val)) throw new CalcError(`Invalid number "${t.text}"`);
      return numNode(val, t.text);
    }

    if (t.kind === '(') {
      next();
      // A conversion may be the whole content of a bracket: `(30 dBm in W) + (20 dBm in W) in dBm`.
      const inner = parseConvert();
      if (peek().kind !== ')') throw new CalcError('Missing closing parenthesis ")"');
      next();
      return inner;
    }

    if (t.kind === 'id') {
      next();
      // Function call: `name(arg1, arg2, ...)`
      if (peek().kind === '(') {
        next(); // consume '('
        const args: Expr[] = [];
        if (peek().kind !== ')') {
          args.push(parseConvert());
          while (peek().kind === ',') {
            next();
            args.push(parseConvert());
          }
        }
        if (peek().kind !== ')') throw new CalcError(`Missing ")" after arguments of ${t.text}()`);
        next();
        return callNode(t.text, args);
      }
      return identNode(t.text);
    }

    throw new CalcError(
      t.kind === 'eof'
        ? 'Unexpected end of expression'
        : `Unexpected token "${t.text}" at position ${t.pos + 1}`,
    );
  };

  const ast = parseStatement();
  if (peek().kind !== 'eof') {
    throw new CalcError(`Unexpected token "${peek().text}" at position ${peek().pos + 1}`);
  }
  return ast;
}
