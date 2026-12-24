/**
 * Safe zero-eval recursive-descent waveform expression evaluator.
 * Supports:
 *   - Arithmetic: +, -, *, /, ^, parentheses, unary +/-
 *   - Constants: pi, e
 *   - Channel references:
 *       - Bare identifiers: c1, c2, x, time, V_out, etc.
 *       - SPICE node syntax: V(outp), I(vdd), P(R1)
 *       - Quoted ref: ch("V(outp)") or ["V(out) [TT]"]
 *   - Element-wise functions: abs, sqrt, log, log10, exp, sin, cos, tan,
 *     db20, db10, sign, pow, min, max, clip, unwrap
 *   - Signal / calculus operators: diff(y), integ(y), movavg(y, k),
 *     detrend(y), norm(y)
 *   - N4a, functions whose result has its own X (only as the whole formula; `evaluateFormula` returns that X):
 *     xcorr(a, b[, maxLag]) the normalized cross-correlation against the lag (xcorr.ts), tfmag(x, y[, nseg]),
 *     tfphase(x, y[, nseg]) and tfcoh(x, y[, nseg]) the transfer function from input x to output y by Welch
 *     averaging against frequency: magnitude in dB, phase in degrees, coherence (transfer.ts)
 */

import type { SweepInfo } from '../waveforms/spiceSweep';
import { alignInto, perRun } from './alignRuns';
import { commonGridSl, xcorrTraceSl, type OwnAxis } from './xcorr';
import { transferSl } from './transfer';
import { drain } from './worker/sliced';

export interface EvalContext {
  x: Float64Array;
  /** Map of canonical/case-insensitive channel lookup names -> Float64Array (aligned to x). */
  channels: Map<string, Float64Array>;
  /** BL758: the runs of `x` when it is a family's: the functions that read more than one sample work run by run. */
  runs?: SweepInfo['runs'];
  /**
   * O3: hears the share of the expression read so far (tokens consumed / tokens, then 1): each signal is read, aligned
   * and combined as its tokens are consumed, so the share follows the work by the expression's parts.
   */
  onProgress?: (done: number) => void;
}

type TokenKind = 'num' | 'id' | 'str' | 'op' | 'lparen' | 'rparen' | 'comma' | 'eof';

interface Token {
  kind: TokenKind;
  value: string;
  pos: number;
}

const KNOWN_FUNCTIONS = new Set([
  'abs', 'sqrt', 'log', 'ln', 'log10', 'exp',
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2',
  'db20', 'db10', 'sign', 'pow', 'min', 'max',
  'clip', 'clamp', 'unwrap', 'diff', 'integ', 'movavg', 'smooth',
  'detrend', 'norm', 'ch', 'rms', 'envelope', 'if',
  'savgol', 'lowpass', 'highpass', 'bandpass', 'delay',
  'xcorr', 'tfmag', 'tfphase', 'tfcoh',
]);

/** N4a: functions whose result has its own X (a lag or a frequency axis): allowed only as the whole formula. */
const OWN_AXIS_FUNCTIONS = new Set(['xcorr', 'tfmag', 'tfphase', 'tfcoh']);

const SI_MULT: Record<string, number> = {
  f: 1e-15, p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, 'μ': 1e-6,
  m: 1e-3, k: 1e3, K: 1e3, M: 1e6, meg: 1e6, MEG: 1e6, G: 1e9, T: 1e12,
};

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const n = expr.length;

  while (i < n) {
    const c = expr[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }

    // Quoted channel name: "..." or '...'
    if (c === '"' || c === "'") {
      const quote = c;
      const start = i++;
      let s = '';
      while (i < n && expr[i] !== quote) {
        s += expr[i++];
      }
      if (i >= n) throw new Error(`Unterminated string literal at position ${start}`);
      i++;
      tokens.push({ kind: 'str', value: s, pos: start });
      continue;
    }

    // Bracketed channel name: [V(outp) TT]
    if (c === '[') {
      const start = i++;
      let s = '';
      while (i < n && expr[i] !== ']') {
        s += expr[i++];
      }
      if (i >= n) throw new Error(`Unterminated bracketed channel reference at position ${start}`);
      i++;
      tokens.push({ kind: 'str', value: s.trim(), pos: start });
      continue;
    }

    // Number (supports scientific notation 1e-3 and SI suffixes like 1k, 2.5u, 10meg)
    if (/\d/.test(c) || (c === '.' && i + 1 < n && /\d/.test(expr[i + 1]))) {
      const start = i;
      while (i < n && /[\d.]/.test(expr[i])) i++;
      if (i < n && (expr[i] === 'e' || expr[i] === 'E') && i + 1 < n && /[\d+-]/.test(expr[i + 1])) {
        i++;
        if (i < n && (expr[i] === '+' || expr[i] === '-')) i++;
        while (i < n && /\d/.test(expr[i])) i++;
      }
      const numStr = expr.slice(start, i);
      let mult = 1;
      const rem = expr.slice(i);
      const megMatch = rem.match(/^(meg|MEG)(?![a-zA-Z0-9_])/);
      if (megMatch) {
        mult = 1e6;
        i += 3;
      } else if (i < n && Object.prototype.hasOwnProperty.call(SI_MULT, expr[i])) {
        const nextCh = expr[i + 1];
        if (!nextCh || !/[a-zA-Z0-9_]/.test(nextCh)) {
          mult = SI_MULT[expr[i]];
          i += 1;
        }
      }
      tokens.push({ kind: 'num', value: String(Number.parseFloat(numStr) * mult), pos: start });
      continue;
    }

    // Identifier or SPICE node like V(outp) / I(vdd)
    if (/[a-zA-Z_]/.test(c)) {
      const start = i;
      while (i < n && /[a-zA-Z0-9_.]/.test(expr[i])) i++;
      const word = expr.slice(start, i);

      // Recognize SPICE node notation: single letter V/I/P followed immediately by (node_name)
      if (/^[vViIpP]$/.test(word) && i < n && expr[i] === '(') {
        let depth = 0;
        let j = i;
        while (j < n) {
          if (expr[j] === '(') depth++;
          else if (expr[j] === ')') {
            depth--;
            if (depth === 0) {
              j++;
              break;
            }
          }
          j++;
        }
        const spiceRef = expr.slice(start, j);
        // Only treat as SPICE channel reference if interior has no operators (so v(a+b) won't falsely match)
        const inner = spiceRef.slice(2, -1);
        if (inner.length > 0 && !/[+\-*/^,]/.test(inner)) {
          i = j;
          tokens.push({ kind: 'id', value: spiceRef, pos: start });
          continue;
        }
      }

      tokens.push({ kind: 'id', value: word, pos: start });
      continue;
    }

    if (c === '(') {
      tokens.push({ kind: 'lparen', value: '(', pos: i++ });
      continue;
    }
    if (c === ')') {
      tokens.push({ kind: 'rparen', value: ')', pos: i++ });
      continue;
    }
    if (c === ',') {
      tokens.push({ kind: 'comma', value: ',', pos: i++ });
      continue;
    }
    if ('+-*/^'.includes(c)) {
      // Support ** as power operator
      if (c === '*' && i + 1 < n && expr[i + 1] === '*') {
        tokens.push({ kind: 'op', value: '^', pos: i });
        i += 2;
      } else {
        tokens.push({ kind: 'op', value: c, pos: i++ });
      }
      continue;
    }

    if ('<>!='.includes(c)) {
      const two = expr.slice(i, i + 2);
      if (two === '<=' || two === '>=' || two === '==' || two === '!=') {
        tokens.push({ kind: 'op', value: two, pos: i });
        i += 2;
        continue;
      }
      if (c === '<' || c === '>') {
        tokens.push({ kind: 'op', value: c, pos: i++ });
        continue;
      }
    }

    throw new Error(`Unexpected character "${c}" at position ${i}`);
  }

  tokens.push({ kind: 'eof', value: '', pos: n });
  return tokens;
}

type EvalVal = number | Float64Array;

function toArray(val: EvalVal, len: number): Float64Array {
  if (val instanceof Float64Array) return val;
  const out = new Float64Array(len);
  out.fill(val);
  return out;
}

function broadcastBinary(
  a: EvalVal,
  b: EvalVal,
  len: number,
  fn: (x: number, y: number) => number
): EvalVal {
  if (typeof a === 'number' && typeof b === 'number') return fn(a, b);
  const out = new Float64Array(len);
  if (a instanceof Float64Array && b instanceof Float64Array) {
    for (let i = 0; i < len; i++) out[i] = fn(a[i], b[i]);
  } else if (a instanceof Float64Array && typeof b === 'number') {
    for (let i = 0; i < len; i++) out[i] = fn(a[i], b);
  } else if (typeof a === 'number' && b instanceof Float64Array) {
    for (let i = 0; i < len; i++) out[i] = fn(a, b[i]);
  }
  return out;
}

function mapUnary(a: EvalVal, fn: (x: number) => number): EvalVal {
  if (typeof a === 'number') return fn(a);
  const out = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = fn(a[i]);
  return out;
}

function computeDiff(x: Float64Array, y: Float64Array): Float64Array {
  const n = y.length;
  const out = new Float64Array(n);
  if (n < 2) return out;
  const dx0 = x[1] - x[0];
  out[0] = dx0 !== 0 ? (y[1] - y[0]) / dx0 : 0;
  for (let i = 1; i < n - 1; i++) {
    const dx = x[i + 1] - x[i - 1];
    out[i] = dx !== 0 ? (y[i + 1] - y[i - 1]) / dx : 0;
  }
  const dxN = x[n - 1] - x[n - 2];
  out[n - 1] = dxN !== 0 ? (y[n - 1] - y[n - 2]) / dxN : 0;
  return out;
}

function computeInteg(x: Float64Array, y: Float64Array): Float64Array {
  const n = y.length;
  const out = new Float64Array(n);
  let acc = 0;
  for (let i = 1; i < n; i++) {
    const dx = x[i] - x[i - 1];
    if (Number.isFinite(dx) && Number.isFinite(y[i]) && Number.isFinite(y[i - 1])) {
      acc += 0.5 * (y[i] + y[i - 1]) * dx;
    }
    out[i] = acc;
  }
  return out;
}

function computeMovAvg(y: Float64Array, windowSize: number): Float64Array {
  const n = y.length;
  const k = Math.max(1, Math.min(n, Math.round(windowSize)));
  const out = new Float64Array(n);
  const half = Math.floor(k / 2);
  let sum = 0;
  let count = 0;
  let lo = 0;
  let hi = -1;
  for (let i = 0; i < n; i++) {
    const targetLo = Math.max(0, i - half);
    const targetHi = Math.min(n - 1, targetLo + k - 1);
    while (hi < targetHi) {
      hi++;
      if (Number.isFinite(y[hi])) {
        sum += y[hi];
        count++;
      }
    }
    while (lo < targetLo) {
      if (Number.isFinite(y[lo])) {
        sum -= y[lo];
        count--;
      }
      lo++;
    }
    out[i] = count > 0 ? sum / count : 0;
  }
  return out;
}

function computeDetrend(x: Float64Array, y: Float64Array): Float64Array {
  const n = y.length;
  let sx = 0, sy = 0, sxx = 0, sxy = 0, cnt = 0;
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(x[i]) && Number.isFinite(y[i])) {
      sx += x[i];
      sy += y[i];
      sxx += x[i] * x[i];
      sxy += x[i] * y[i];
      cnt++;
    }
  }
  const out = new Float64Array(n);
  if (cnt < 2) return out;
  const mx = sx / cnt;
  const my = sy / cnt;
  const denom = sxx - cnt * mx * mx;
  const slope = denom !== 0 ? (sxy - cnt * mx * my) / denom : 0;
  const intercept = my - slope * mx;
  for (let i = 0; i < n; i++) out[i] = y[i] - (slope * x[i] + intercept);
  return out;
}

function computeNorm(y: Float64Array): Float64Array {
  const n = y.length;
  let maxAbs = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(y[i]);
    if (Number.isFinite(a) && a > maxAbs) maxAbs = a;
  }
  const out = new Float64Array(n);
  const scale = maxAbs > 0 ? 1 / maxAbs : 1;
  for (let i = 0; i < n; i++) out[i] = y[i] * scale;
  return out;
}

function computeUnwrap(y: Float64Array): Float64Array {
  const n = y.length;
  const out = new Float64Array(n);
  if (n === 0) return out;
  out[0] = y[0];
  let offset = 0;
  for (let i = 1; i < n; i++) {
    const d = y[i] - y[i - 1];
    if (d > 180) offset -= 360;
    else if (d < -180) offset += 360;
    out[i] = y[i] + offset;
  }
  return out;
}

/** Quadratic/cubic Savitzky-Golay smoothing filter with closed-form Gram weights for odd window (5..51). */
function computeSavgol(y: Float64Array, windowSize: number): Float64Array {
  const n = y.length;
  if (n < 5) return new Float64Array(y);
  let w = Math.max(5, Math.min(51, Math.round(windowSize)));
  if (w % 2 === 0) w += 1;
  if (w > n) w = n % 2 === 0 ? Math.max(5, n - 1) : n;
  const m = (w - 1) / 2;

  // Closed-form quadratic/cubic Savitzky-Golay weights for center point:
  // c_i = (3*m^2 + 3*m - 1 - 5*i^2) / ((2m+3)(2m+1)(2m-1)/3)
  const denom = ((2 * m + 3) * (2 * m + 1) * (2 * m - 1)) / 3;
  const weights = new Float64Array(w);
  let wSum = 0;
  for (let k = -m; k <= m; k++) {
    const wt = (3 * m * m + 3 * m - 1 - 5 * k * k) / denom;
    weights[k + m] = wt;
    wSum += wt;
  }
  for (let i = 0; i < w; i++) weights[i] /= wSum;

  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let acc = 0;
    for (let k = -m; k <= m; k++) {
      let idx = i + k;
      if (idx < 0) idx = -idx;
      if (idx >= n) idx = 2 * n - 2 - idx;
      idx = Math.max(0, Math.min(n - 1, idx));
      acc += y[idx] * weights[k + m];
    }
    out[i] = acc;
  }
  return out;
}

function estimateDt(x: Float64Array): number {
  const n = x.length;
  if (n < 2) return 1;
  const dt = (x[n - 1] - x[0]) / (n - 1);
  return Number.isFinite(dt) && dt > 0 ? dt : 1;
}

/** Zero-phase 2nd-order Butterworth biquad (filtfilt) lowpass filter. */
function computeLowpass(x: Float64Array, y: Float64Array, fc: number): Float64Array {
  const n = y.length;
  if (n < 4 || !(fc > 0)) return new Float64Array(y);
  const fs = 1 / estimateDt(x);
  const clampedFc = Math.min(fs * 0.45, Math.max(fs * 1e-5, fc));
  const k = Math.tan((Math.PI * clampedFc) / fs);
  const norm = 1 / (1 + Math.SQRT2 * k + k * k);
  const b0 = k * k * norm;
  const b1 = 2 * b0;
  const b2 = b0;
  const a1 = 2 * (k * k - 1) * norm;
  const a2 = (1 - Math.SQRT2 * k + k * k) * norm;

  const pass = (src: Float64Array, reverse: boolean): Float64Array => {
    const out = new Float64Array(n);
    const startVal = reverse ? src[n - 1] : src[0];
    let x1 = startVal, x2 = startVal, y1 = startVal, y2 = startVal;
    for (let j = 0; j < n; j++) {
      const idx = reverse ? n - 1 - j : j;
      const x0 = Number.isFinite(src[idx]) ? src[idx] : x1;
      const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      out[idx] = y0;
      x2 = x1; x1 = x0; y2 = y1; y1 = y0;
    }
    return out;
  };
  return pass(pass(y, false), true);
}

function computeHighpass(x: Float64Array, y: Float64Array, fc: number): Float64Array {
  const lp = computeLowpass(x, y, fc);
  const out = new Float64Array(y.length);
  for (let i = 0; i < y.length; i++) out[i] = y[i] - lp[i];
  return out;
}

function computeBandpass(x: Float64Array, y: Float64Array, fLow: number, fHigh: number): Float64Array {
  const lo = Math.min(fLow, fHigh);
  const hi = Math.max(fLow, fHigh);
  return computeLowpass(x, computeHighpass(x, y, lo), hi);
}

function computeDelay(x: Float64Array, y: Float64Array, dt: number): Float64Array {
  const n = Math.min(x.length, y.length);
  const out = new Float64Array(n);
  if (n === 0) return out;
  const shiftedX = new Float64Array(n);
  for (let i = 0; i < n; i++) shiftedX[i] = x[i] - dt;
  // An X that goes back (a sweep up and down): each rising stretch is delayed on its own (BL752).
  let s = 0;
  for (let i = 1; i < n; i++) {
    if (!(x[i] < x[i - 1])) continue;
    alignInto(x.subarray(s, i), y.subarray(s, i), shiftedX.subarray(s, i), out.subarray(s, i));
    s = i;
  }
  if (s === 0) return alignChannelToX(x, y, shiftedX);
  alignInto(x.subarray(s, n), y.subarray(s, n), shiftedX.subarray(s), out.subarray(s));
  return out;
}

function computeRollingRms(y: Float64Array, windowSize: number): Float64Array {
  const n = y.length;
  const sq = new Float64Array(n);
  for (let i = 0; i < n; i++) sq[i] = y[i] * y[i];
  const avg = computeMovAvg(sq, windowSize);
  for (let i = 0; i < n; i++) avg[i] = Math.sqrt(Math.max(0, avg[i]));
  return avg;
}

function computeEnvelope(x: Float64Array, y: Float64Array): Float64Array {
  const n = y.length;
  const absArr = new Float64Array(n);
  for (let i = 0; i < n; i++) absArr[i] = Math.abs(y[i]);
  const w = Math.max(5, Math.min(41, Math.round(n / 40)));
  const env = computeMovAvg(absArr, w);
  for (let i = 0; i < n; i++) env[i] *= Math.SQRT2;
  return env;
}

/**
 * The formula's values on `ctx.x`, as before N4a. A formula whose result has its own X (`xcorr`, `tfmag`, `tfphase`,
 * `tfcoh`) is refused here: `evaluateFormula` returns it with that X.
 */
export function evaluateWaveformExpression(expression: string, ctx: EvalContext): Float64Array {
  const r = evaluateFormula(expression, ctx);
  if (r.x) throw new Error('This formula gives values over its own X (lag or frequency); it is kept as a dataset of its own.');
  return r.y;
}

/** N4a: the formula's values, with `x` the result's own X when it has one (else null: the values are on `ctx.x`). */
export function evaluateFormula(expression: string, ctx: EvalContext): { x: Float64Array | null; y: Float64Array } {
  let own: OwnAxis | null = null;
  const trimmed = expression.trim();
  if (!trimmed) throw new Error('Expression cannot be empty.');
  const tokens = tokenize(trimmed);
  let cursor = 0;
  const len = ctx.x.length;

  const peek = () => tokens[cursor];
  const consume = () => {
    const tk = tokens[cursor++];
    ctx.onProgress?.(Math.min(0.99, cursor / tokens.length));
    return tk;
  };

  const lookupChannel = (name: string): Float64Array => {
    const direct = ctx.channels.get(name) ?? ctx.channels.get(name.toLowerCase());
    if (direct) return direct;
    if (name.toLowerCase() === 'x' || name.toLowerCase() === 'time' || name.toLowerCase() === 't') {
      return ctx.x;
    }
    throw new Error(`Unknown signal "${name}". Click a signal chip below to insert an exact name.`);
  };

  function parseExpression(): EvalVal {
    return parseComparison();
  }

  function parseComparison(): EvalVal {
    let left = parseAdditive();
    while (
      peek().kind === 'op' &&
      (peek().value === '<' || peek().value === '<=' || peek().value === '>' || peek().value === '>=' || peek().value === '==' || peek().value === '!=')
    ) {
      const op = consume().value;
      const right = parseAdditive();
      left = broadcastBinary(left, right, len, (a, b) => {
        if (op === '<') return a < b ? 1 : 0;
        if (op === '<=') return a <= b ? 1 : 0;
        if (op === '>') return a > b ? 1 : 0;
        if (op === '>=') return a >= b ? 1 : 0;
        if (op === '==') return Math.abs(a - b) <= 1e-12 ? 1 : 0;
        return Math.abs(a - b) > 1e-12 ? 1 : 0;
      });
    }
    return left;
  }

  function parseAdditive(): EvalVal {
    let left = parseMultiplicative();
    while (peek().kind === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseMultiplicative();
      left = broadcastBinary(left, right, len, op === '+' ? (a, b) => a + b : (a, b) => a - b);
    }
    return left;
  }

  function parseMultiplicative(): EvalVal {
    let left = parseUnary();
    while (peek().kind === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parseUnary();
      left = broadcastBinary(
        left,
        right,
        len,
        op === '*' ? (a, b) => a * b : (a, b) => (b === 0 ? Number.NaN : a / b)
      );
    }
    return left;
  }

  function parseUnary(): EvalVal {
    if (peek().kind === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const operand = parseUnary();
      return op === '-' ? mapUnary(operand, (v) => -v) : operand;
    }
    return parsePower();
  }

  function parsePower(): EvalVal {
    let base = parsePrimary();
    if (peek().kind === 'op' && peek().value === '^') {
      consume();
      const exp = parseUnary();
      base = broadcastBinary(base, exp, len, (a, b) => Math.pow(a, b));
    }
    return base;
  }

  function parsePrimary(): EvalVal {
    const tok = peek();

    if (tok.kind === 'num') {
      consume();
      const v = Number.parseFloat(tok.value);
      if (!Number.isFinite(v)) throw new Error(`Invalid number "${tok.value}"`);
      return v;
    }

    if (tok.kind === 'str') {
      consume();
      return lookupChannel(tok.value);
    }

    if (tok.kind === 'lparen') {
      consume();
      const val = parseExpression();
      if (peek().kind !== 'rparen') throw new Error('Missing closing parenthesis ")"');
      consume();
      return val;
    }

    if (tok.kind === 'id') {
      const at = cursor;
      consume();
      const lower = tok.value.toLowerCase();

      // Function call
      if (peek().kind === 'lparen' && KNOWN_FUNCTIONS.has(lower)) {
        consume(); // '('
        if (lower === 'ch') {
          const argTok = peek();
          if (argTok.kind !== 'str' && argTok.kind !== 'id') {
            throw new Error('ch(...) expects a quoted signal name, e.g. ch("V(out)")');
          }
          consume();
          if (peek().kind !== 'rparen') throw new Error('Missing ")" after ch(...)');
          consume();
          return lookupChannel(argTok.value);
        }

        const args: EvalVal[] = [];
        if (peek().kind !== 'rparen') {
          args.push(parseExpression());
          while (peek().kind === 'comma') {
            consume();
            args.push(parseExpression());
          }
        }
        if (peek().kind !== 'rparen') throw new Error(`Missing ")" in ${tok.value}(...)`);
        consume();
        if (OWN_AXIS_FUNCTIONS.has(lower)) {
          if (at !== 0 || peek().kind !== 'eof') throw new Error(`${lower}() gives values over its own X (lag or frequency), so it must be the whole formula.`);
          own = evalOwnAxis(lower, args);
          return own.y;
        }
        return evalFunction(lower, args);
      }

      if (lower === 'pi') return Math.PI;
      if (lower === 'e') return Math.E;
      return lookupChannel(tok.value);
    }

    throw new Error(`Unexpected token "${tok.value || 'end of expression'}"`);
  }

  function evalOwnAxis(name: string, args: EvalVal[]): OwnAxis {
    if (args.length < 2 || typeof args[0] === 'number' || typeof args[1] === 'number') throw new Error(`${name}(a, b) needs two signals.`);
    const extra = args[2];
    const opt = extra === undefined ? null : typeof extra === 'number' ? extra : extra[0];
    if (name === 'xcorr') return drain(xcorrTraceSl(ctx.x, args[0], args[1], opt));
    const g = drain(commonGridSl(ctx.x, args[0], args[1], Infinity, () => undefined));
    const t = drain(transferSl(g.a, g.b, g.dt, opt));
    return { x: t.f, y: name === 'tfmag' ? t.magDb : name === 'tfphase' ? t.phaseDeg : t.coherence };
  }

  /** `fn` over the record, or over each run of a family. */
  const along = (val: EvalVal, fn: (x: Float64Array, y: Float64Array) => Float64Array) => perRun(ctx.x, toArray(val, len), ctx.runs, fn);

  function evalFunction(name: string, args: EvalVal[]): EvalVal {
    if (args.length === 0) throw new Error(`${name}() requires at least one argument.`);
    const a0 = args[0];
    switch (name) {
      case 'abs': return mapUnary(a0, Math.abs);
      case 'sqrt': return mapUnary(a0, (v) => Math.sqrt(Math.max(0, v)));
      case 'log':
      case 'ln': return mapUnary(a0, (v) => Math.log(Math.max(v, 1e-18)));
      case 'log10': return mapUnary(a0, (v) => Math.log10(Math.max(v, 1e-18)));
      case 'exp': return mapUnary(a0, Math.exp);
      case 'sin': return mapUnary(a0, Math.sin);
      case 'cos': return mapUnary(a0, Math.cos);
      case 'tan': return mapUnary(a0, Math.tan);
      case 'asin': return mapUnary(a0, Math.asin);
      case 'acos': return mapUnary(a0, Math.acos);
      case 'atan': return mapUnary(a0, Math.atan);
      case 'atan2': {
        if (args.length < 2) throw new Error('atan2(y, x) requires 2 arguments.');
        return broadcastBinary(a0, args[1], len, Math.atan2);
      }
      case 'sign': return mapUnary(a0, Math.sign);
      case 'db20': return mapUnary(a0, (v) => 20 * Math.log10(Math.max(Math.abs(v), 1e-18)));
      case 'db10': return mapUnary(a0, (v) => 10 * Math.log10(Math.max(Math.abs(v), 1e-18)));
      case 'pow': {
        if (args.length < 2) throw new Error('pow(a, b) requires 2 arguments.');
        return broadcastBinary(a0, args[1], len, Math.pow);
      }
      case 'min': {
        if (args.length < 2) throw new Error('min(a, b) requires 2 arguments.');
        return broadcastBinary(a0, args[1], len, Math.min);
      }
      case 'max': {
        if (args.length < 2) throw new Error('max(a, b) requires 2 arguments.');
        return broadcastBinary(a0, args[1], len, Math.max);
      }
      case 'clip':
      case 'clamp': {
        if (args.length < 3) throw new Error(`${name}(sig, lo, hi) requires 3 arguments.`);
        const lo = typeof args[1] === 'number' ? args[1] : args[1][0];
        const hi = typeof args[2] === 'number' ? args[2] : args[2][0];
        return mapUnary(a0, (v) => Math.max(lo, Math.min(hi, v)));
      }
      case 'if': {
        if (args.length < 3) throw new Error('if(cond, thenVal, elseVal) requires 3 arguments.');
        const cArr = toArray(a0, len);
        const tArr = toArray(args[1], len);
        const fArr = toArray(args[2], len);
        const out = new Float64Array(len);
        for (let i = 0; i < len; i++) out[i] = cArr[i] !== 0 ? tArr[i] : fArr[i];
        return out;
      }
      case 'diff': return along(a0, computeDiff);
      case 'integ': return along(a0, computeInteg);
      case 'movavg':
      case 'smooth': {
        const k = args.length >= 2 && typeof args[1] === 'number' ? args[1] : 9;
        return along(a0, (_x, y) => computeMovAvg(y, k));
      }
      case 'rms': {
        const k = args.length >= 2 && typeof args[1] === 'number' ? args[1] : 31;
        return along(a0, (_x, y) => computeRollingRms(y, k));
      }
      case 'envelope': return along(a0, computeEnvelope);
      case 'detrend': return along(a0, computeDetrend);
      case 'norm': return computeNorm(toArray(a0, len));
      case 'unwrap': return along(a0, (_x, y) => computeUnwrap(y));
      case 'savgol': {
        const w = args.length >= 2 && typeof args[1] === 'number' ? args[1] : 11;
        return along(a0, (_x, y) => computeSavgol(y, w));
      }
      case 'lowpass': {
        if (args.length < 2) throw new Error('lowpass(sig, fc) requires cutoff frequency fc.');
        const fc = typeof args[1] === 'number' ? args[1] : args[1][0];
        return along(a0, (x, y) => computeLowpass(x, y, fc));
      }
      case 'highpass': {
        if (args.length < 2) throw new Error('highpass(sig, fc) requires cutoff frequency fc.');
        const fc = typeof args[1] === 'number' ? args[1] : args[1][0];
        return along(a0, (x, y) => computeHighpass(x, y, fc));
      }
      case 'bandpass': {
        if (args.length < 3) throw new Error('bandpass(sig, fLow, fHigh) requires 3 arguments.');
        const f1 = typeof args[1] === 'number' ? args[1] : args[1][0];
        const f2 = typeof args[2] === 'number' ? args[2] : args[2][0];
        return along(a0, (x, y) => computeBandpass(x, y, f1, f2));
      }
      case 'delay': {
        if (args.length < 2) throw new Error('delay(sig, dt) requires shift amount dt.');
        const dt = typeof args[1] === 'number' ? args[1] : args[1][0];
        return along(a0, (x, y) => computeDelay(x, y, dt));
      }
      default:
        throw new Error(`Unsupported function "${name}()"`);
    }
  }

  const result = parseExpression();
  if (peek().kind !== 'eof') {
    throw new Error(`Unexpected trailing token "${peek().value}"`);
  }
  const out = own ? (own as OwnAxis).y : toArray(result, len);
  ctx.onProgress?.(1);
  return { x: own ? (own as OwnAxis).x : null, y: out };
}

/**
 * N4a: the signal names a formula reads (bare names, quoted names and `ch(...)` arguments; not functions, `pi`, `e`
 * or the X names `x`, `time`, `t`), so a formula trace can be evaluated again when one of them changes (an X offset).
 */
export function formulaNames(expression: string): string[] {
  const out = new Set<string>();
  let tokens: Token[];
  try {
    tokens = tokenize(expression.trim());
  } catch {
    return [];
  }
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.kind === 'str') out.add(t.value);
    else if (t.kind === 'id') {
      const lower = t.value.toLowerCase();
      if (tokens[i + 1]?.kind === 'lparen' && KNOWN_FUNCTIONS.has(lower)) continue;
      if (lower === 'pi' || lower === 'e' || lower === 'x' || lower === 'time' || lower === 't') continue;
      out.add(t.value);
    }
  }
  return [...out];
}

/**
 * Resample a channel onto targetX using linear interpolation so cross-run math works cleanly. Neither is a family of
 * runs here, though targetX may go back (alignRuns.ts `alignSignal` reads families).
 */
export function alignChannelToX(
  srcX: Float64Array,
  srcY: Float64Array,
  targetX: Float64Array
): Float64Array {
  if (
    srcX.length === targetX.length &&
    srcX.length > 0 &&
    srcX[0] === targetX[0] &&
    srcX[srcX.length - 1] === targetX[targetX.length - 1]
  ) {
    return srcY;
  }
  const out = new Float64Array(targetX.length);
  alignInto(srcX, srcY, targetX, out);
  return out;
}
