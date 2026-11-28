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
 */

export interface EvalContext {
  x: Float64Array;
  /** Map of canonical/case-insensitive channel lookup names -> Float64Array (aligned to x). */
  channels: Map<string, Float64Array>;
}

type TokenKind = 'num' | 'id' | 'str' | 'op' | 'lparen' | 'rparen' | 'comma' | 'eof';

interface Token {
  kind: TokenKind;
  value: string;
  pos: number;
}

const KNOWN_FUNCTIONS = new Set([
  'abs', 'sqrt', 'log', 'ln', 'log10', 'exp',
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan',
  'db20', 'db10', 'sign', 'pow', 'min', 'max',
  'clip', 'unwrap', 'diff', 'integ', 'movavg',
  'detrend', 'norm', 'ch',
]);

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

    // Number (supports scientific notation 1e-3)
    if (/\d/.test(c) || (c === '.' && i + 1 < n && /\d/.test(expr[i + 1]))) {
      const start = i;
      while (i < n && /[\d.]/.test(expr[i])) i++;
      if (i < n && (expr[i] === 'e' || expr[i] === 'E')) {
        i++;
        if (i < n && (expr[i] === '+' || expr[i] === '-')) i++;
        while (i < n && /\d/.test(expr[i])) i++;
      }
      tokens.push({ kind: 'num', value: expr.slice(start, i), pos: start });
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

export function evaluateWaveformExpression(
  expression: string,
  ctx: EvalContext
): Float64Array {
  const trimmed = expression.trim();
  if (!trimmed) throw new Error('Expression cannot be empty.');
  const tokens = tokenize(trimmed);
  let cursor = 0;
  const len = ctx.x.length;

  const peek = () => tokens[cursor];
  const consume = () => tokens[cursor++];

  const lookupChannel = (name: string): Float64Array => {
    const direct = ctx.channels.get(name) ?? ctx.channels.get(name.toLowerCase());
    if (direct) return direct;
    if (name.toLowerCase() === 'x' || name.toLowerCase() === 'time' || name.toLowerCase() === 't') {
      return ctx.x;
    }
    throw new Error(`Unknown signal "${name}". Click a signal chip below to insert an exact name.`);
  };

  function parseExpression(): EvalVal {
    return parseAdditive();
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
        return evalFunction(lower, args);
      }

      if (lower === 'pi') return Math.PI;
      if (lower === 'e') return Math.E;
      return lookupChannel(tok.value);
    }

    throw new Error(`Unexpected token "${tok.value || 'end of expression'}"`);
  }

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
      case 'clip': {
        if (args.length < 3) throw new Error('clip(sig, lo, hi) requires 3 arguments.');
        const lo = typeof args[1] === 'number' ? args[1] : args[1][0];
        const hi = typeof args[2] === 'number' ? args[2] : args[2][0];
        return mapUnary(a0, (v) => Math.max(lo, Math.min(hi, v)));
      }
      case 'diff': return computeDiff(ctx.x, toArray(a0, len));
      case 'integ': return computeInteg(ctx.x, toArray(a0, len));
      case 'movavg': {
        const k = args.length >= 2 && typeof args[1] === 'number' ? args[1] : 9;
        return computeMovAvg(toArray(a0, len), k);
      }
      case 'detrend': return computeDetrend(ctx.x, toArray(a0, len));
      case 'norm': return computeNorm(toArray(a0, len));
      case 'unwrap': return computeUnwrap(toArray(a0, len));
      default:
        throw new Error(`Unsupported function "${name}()"`);
    }
  }

  const result = parseExpression();
  if (peek().kind !== 'eof') {
    throw new Error(`Unexpected trailing token "${peek().value}"`);
  }
  return toArray(result, len);
}

/** Resample a channel onto targetX using linear interpolation so cross-run math works cleanly. */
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
  const n = targetX.length;
  const m = srcX.length;
  const out = new Float64Array(n);
  if (m === 0) return out;
  if (m === 1) {
    out.fill(srcY[0]);
    return out;
  }
  let j = 0;
  for (let i = 0; i < n; i++) {
    const tx = targetX[i];
    if (tx <= srcX[0]) {
      out[i] = srcY[0];
      continue;
    }
    if (tx >= srcX[m - 1]) {
      out[i] = srcY[m - 1];
      continue;
    }
    while (j + 1 < m - 1 && srcX[j + 1] < tx) j++;
    const x0 = srcX[j];
    const x1 = srcX[j + 1];
    const alpha = x1 > x0 ? (tx - x0) / (x1 - x0) : 0;
    out[i] = srcY[j] + (srcY[j + 1] - srcY[j]) * alpha;
  }
  return out;
}
