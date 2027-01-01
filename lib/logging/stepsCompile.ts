// V1a (D502, D523–D526): steps compiled to one regex with one named group that finds exactly what runSteps
// (stepsRun.ts) finds by doing the steps one by one. How:
// - The parts of the line a step works on are "frames": the whole line, a part that ends at the first `until`/`before`
//   text (a literal frame), a field or a word (a frame that ends at its separator characters). Every character the
//   regex takes inside a frame is guarded so it cannot be where the frame ends: separators are left out of its class,
//   and a guard `(?!text)` is put before an atom only when the frame's end text can start with a character that atom
//   matches (so `T1 (?<temp>-?\d+(?:\.\d+)?) C` has none: ` C` starts with a space, which no digit is).
// - "The first X" is a tempered skip `(?:(?!X)…)*X` (a one-character X is a negated class: `[^,]*,`), which can only
//   stop at the first X; the first narrowing step that looks for a text is the regex's own search for the first place
//   that works (no `^`), or `[\s\S]*?` after `^` and the which-lines lookaheads.
// - A read is the whole frame: the value is followed by the frame's end (its text, or a lookahead for its
//   separators or the line's end); outer frames are then closed in turn (their text found after a tempered skip).
// - Ignoring case writes each letter as a class (`[tT]`): no `i` flag or `(?i:)` (V8 12, CI's Node 22, lacks it).
// Every loop is over characters that exclude what follows it, so the regex never backtracks more than once over a
// character per place tried: linear in the line, except that the first find is tried at each place its text occurs
// (as the same hand-written regex is), and but for the n-th number: on a line with fewer, each number gives back its
// digits one by one, in every combination (BL860), so a page never runs this on a line (BL854).

import type { ColumnSpec, NumberRead, RegexCaptureSpec } from './capture';
import { firstFinds, partsOf, variants, type ReadStep, type StepCapture } from './steps';

interface Lit {
  text: string;
  ic: boolean;
}

/** What ends the frames around a place: texts that may not start there, characters that may not be there. */
interface Ctx {
  lits: readonly Lit[];
  chars: string;
  /** White space ends a frame (a word). */
  ws: boolean;
}

type Frame = { lit: Lit } | { chars: string; ws?: boolean };

/** A character class: a positive one (its source and members) or any character but some. */
type Atom = { src: string; has: (c: string) => boolean } | { not: string; ws?: boolean };

const isDigit = (c: string): boolean => c >= '0' && c <= '9';
const ONE = (ch: string, src = ch): Atom => ({ src, has: (c) => c === ch });
const A = {
  minus: ONE('-'),
  dot: ONE('.', '\\.'),
  colon: ONE(':'),
  zero: ONE('0'),
  sign: { src: '[-+]', has: (c: string) => c === '-' || c === '+' } as Atom,
  digit: { src: '\\d', has: isDigit } as Atom,
  exp: { src: '[eE]', has: (c: string) => c === 'e' || c === 'E' } as Atom,
  hex: { src: '[0-9a-fA-F]', has: (c: string) => /^[0-9a-fA-F]$/.test(c) } as Atom,
  bin: { src: '[01]', has: (c: string) => c === '0' || c === '1' } as Atom,
  x: { src: '[xX]', has: (c: string) => c === 'x' || c === 'X' } as Atom,
  b: { src: '[bB]', has: (c: string) => c === 'b' || c === 'B' } as Atom,
  ws: { src: '\\s', has: (c: string) => /\s/.test(c) } as Atom,
  wsep: { src: '[\\s,;|]', has: (c: string) => /[\s,;|]/.test(c) } as Atom,
  any: { not: '' } as Atom,
  wordChar: { not: ',;|', ws: true } as Atom,
};
const WORD_SEPS = ',;|';
/** Where a number that stands alone may start (steps.ts NUMBER_TOKEN, NOT_BEFORE_NUMBER). */
const NUMBER_START = String.raw`(?<![\w.+-])[-+]?\d`;

const esc = (c: string): string => {
  if (/[\\^$.|?*+()[\]{}/]/.test(c)) return `\\${c}`;
  if (c === '\t') return '\\t';
  if (c === '\n') return '\\n';
  if (c === '\r') return '\\r';
  const k = c.charCodeAt(0);
  if (k < 0x20 || k === 0x7f) return `\\x${k.toString(16).padStart(2, '0')}`;
  if (k >= 0xd800 && k <= 0xdfff) return `\\u${k.toString(16)}`;
  return c;
};
const classEsc = (c: string): string => (/[\\\]^[-]/.test(c) ? `\\${c}` : esc(c));
const uniq = (s: string): string => [...new Set(s)].join('');
const cls = (chars: string): string => (chars.length === 1 ? esc(chars) : `[${[...chars].map(classEsc).join('')}]`);
/** Whether a pattern is one atom a quantifier can follow as it is. */
const single = (s: string): boolean => /^(?:\\.|\[(?:\\.|[^\]\\])*\]|[^\\()[\]|?*+{}^$.])$/.test(s);
const q = (s: string, quant: string): string => (s === '' ? '' : single(s) ? s + quant : `(?:${s})${quant}`);

const ctxOf = (frames: readonly Frame[]): Ctx => {
  const lits: Lit[] = [];
  let chars = '';
  let ws = false;
  for (const f of frames) {
    if ('lit' in f) lits.push(f.lit);
    else {
      chars += f.chars;
      if (f.ws) ws = true;
    }
  }
  return { lits, chars: uniq(chars), ws };
};
const withLit = (ctx: Ctx, lit: Lit): Ctx => ({ ...ctx, lits: [...ctx.lits, lit] });
const withChars = (ctx: Ctx, chars: string, ws = false): Ctx => ({ ...ctx, chars: uniq(ctx.chars + chars), ws: ctx.ws || ws });

/** A literal's own regex, unguarded (for lookaheads). */
const litSrc = (l: Lit): string => [...l.text].map((c) => cls(variants(c, l.ic))).join('');
const guard = (lits: readonly Lit[]): string => (lits.length === 0 ? '' : `(?!${lits.map(litSrc).join('|')})`);

/** One character of `atom` inside the frames of `ctx`; null when it can never be there. */
function atom(a: Atom, ctx: Ctx): string | null {
  if ('not' in a) {
    let not = a.not + ctx.chars;
    const ws = !!a.ws || ctx.ws;
    const guards: Lit[] = [];
    const out = (c: string): boolean => not.includes(c) || (ws && /\s/.test(c));
    for (const l of ctx.lits) {
      const first = variants(l.text[0], l.ic);
      if (l.text.length === 1) not += first;
      else if ([...first].some((c) => !out(c))) guards.push(l);
    }
    not = uniq(not);
    const body = (ws ? '\\s' : '') + [...not].map(classEsc).join('');
    return guard(guards) + (body === '' ? '[\\s\\S]' : `[^${body}]`);
  }
  const excl = [...ctx.chars].filter(a.has).join('');
  const wsOut = ctx.ws && a.has(' ');
  const out = (c: string): boolean => excl.includes(c) || (wsOut && /\s/.test(c));
  const guards = ctx.lits.filter((l) => [...variants(l.text[0], l.ic)].some((c) => a.has(c) && !out(c)));
  const pre = (wsOut ? '(?!\\s)' : '') + (excl ? `(?!${cls(excl)})` : '') + guard(guards);
  return pre === '' ? a.src : `${pre}${a.src}`;
}

/** A text inside the frames of `ctx`; null when it can never be there (it holds one of their separators). */
function literal(l: Lit, ctx: Ctx): string | null {
  let out = '';
  for (const ch of l.text) {
    let vs = variants(ch, l.ic);
    vs = [...vs].filter((c) => !ctx.chars.includes(c) && !(ctx.ws && /\s/.test(c))).join('');
    if (vs === '') return null;
    const guards = ctx.lits.filter((s) => [...variants(s.text[0], s.ic)].some((c) => vs.includes(c)));
    out += guard(guards) + cls(vs);
  }
  return out;
}

/** The first `l` in the frames of `ctx`: everything up to it (none of it the start of an `l`), then `l`. */
function skipTo(l: Lit, ctx: Ctx): string | null {
  const lit = literal(l, ctx);
  const any = atom(A.any, withLit(ctx, l));
  if (lit === null || any === null) return null;
  return q(any, '*') + lit;
}

class Never extends Error {}
const must = (s: string | null): string => {
  if (s === null) throw new Never();
  return s;
};

/** A read's regex with each atom guarded for `ctx`; `nonEmpty` for a word, whose text is at least one character. */
function readSrc(r: ReadStep, ctx: Ctx, nonEmpty: boolean): string {
  const at = (a: Atom): string => must(atom(a, ctx));
  const d = at(A.digit);
  const digits = q(d, '+');
  switch (r.as) {
    case 'number':
      return q(at(A.minus), '?') + digits + q(at(A.dot) + digits, '?') + (r.exponent ? q(at(A.exp) + q(at(A.sign), '?') + digits, '?') : '');
    case 'integer':
      return q(at(A.minus), '?') + digits;
    case 'digits':
      return q(d, `{${r.digits ?? 1}}`);
    case 'hex':
      return q(at(A.zero) + at(A.x), '?') + q(at(A.hex), '+');
    case 'binary':
      return q(at(A.zero) + at(A.b), '?') + q(at(A.bin), '+');
    case 'time':
      return digits + at(A.colon) + d + d + at(A.colon) + d + d + q(at(A.dot) + digits, '?');
    case 'text':
      return q(at(A.any), nonEmpty ? '+' : '*');
  }
}

/** A number that stands alone, its atoms guarded for `ctx`. */
function numberSrc(ctx: Ctx): string {
  const at = (a: Atom): string => must(atom(a, ctx));
  const digits = q(at(A.digit), '+');
  const sign = q(at(A.sign), '?');
  return `(?<![\\w.+-])${sign}${digits}${q(at(A.dot) + digits, '?')}${q(at(A.exp) + sign + digits, '?')}`;
}

/** `s` repeated `n` times. */
const times = (s: string, n: number): string => (n === 1 ? s : q(s, `{${n}}`));

/** The column a step capture gives. */
function columnOf(c: StepCapture, read: ReadStep | null, isNumberStep: boolean): ColumnSpec {
  const col: ColumnSpec = { name: c.name, group: c.name };
  const as = isNumberStep ? 'number' : read?.as ?? 'text';
  const numeric = (c.mods ?? []).some((m) => m.kind === 'scale' || m.kind === 'words' || m.kind === 'decimals');
  if (as === 'text' && !numeric) col.type = 'text';
  const reads: Partial<Record<string, NumberRead>> = { hex: 'hex', binary: 'binary', time: 'hms' };
  if (reads[as]) col.read = reads[as];
  if (c.unit) col.unit = c.unit;
  if (c.mods && c.mods.length > 0) col.mods = c.mods;
  return col;
}

/** The regex of a step capture (D502): one named group, `c.name`. Assumes checked steps (checkSteps). */
export function compilePattern(c: StepCapture): string {
  try {
    return build(c);
  } catch (e) {
    if (e instanceof Never) return `(?!)(?<${c.name}>)`;
    throw e;
  }
}

/** A step capture as today's regex capture (D501): its pattern, one column with its unit, read and modifiers. */
export function compileSteps(c: StepCapture): RegexCaptureSpec {
  const { read, narrow } = partsOf(c.steps);
  const isNumberStep = narrow.length > 0 && narrow[narrow.length - 1].kind === 'number';
  return { kind: 'regex', pattern: compilePattern(c), columns: [columnOf(c, read, isNumberStep)] };
}

function build(c: StepCapture): string {
  const { lines, narrow, read } = partsOf(c.steps);
  // Between a text and a later text, read as text, works at the first place whenever it works at all, so it is
  // compiled as "the first" (linear even on a line full of the first text, D524).
  const finds = firstFinds(narrow) && !(narrow.length === 1 && narrow[0].kind === 'between' && (read === null || read.as === 'text'));
  let out = '';
  if (lines.length > 0 || !finds) out += '^';
  for (const s of lines) {
    const l = litSrc({ text: s.text, ic: !!s.ignoreCase });
    out += s.kind === 'startsWith' ? `(?=${l})` : s.kind === 'contains' ? `(?=[\\s\\S]*?${l})` : `(?![\\s\\S]*?${l})`;
  }
  if (finds && lines.length > 0) out += '[\\s\\S]*?';
  const frames: Frame[] = [];
  let nonEmpty = false;
  let value: string | null = null;
  const after = (l: Lit, first: boolean): void => {
    out += first ? must(literal(l, ctxOf(frames))) : must(skipTo(l, ctxOf(frames)));
  };
  narrow.forEach((s, i) => {
    const first = i === 0 && finds;
    const ctx = ctxOf(frames);
    // A word is not empty: the read's text takes one character or more when the word is the last step, else a
    // lookahead says a word character is there.
    nonEmpty = false;
    const word = (): void => {
      frames.push({ chars: WORD_SEPS, ws: true });
      if (i === narrow.length - 1) nonEmpty = true;
      else out += `(?=${must(atom(A.wordChar, ctxOf(frames)))})`;
    };
    switch (s.kind) {
      case 'after':
        after({ text: s.text, ic: !!s.ignoreCase }, first);
        break;
      case 'before':
        frames.push({ lit: { text: s.text, ic: !!s.ignoreCase } });
        break;
      case 'between':
        after({ text: s.text, ic: !!s.ignoreCase }, first);
        frames.push({ lit: { text: s.until, ic: !!s.ignoreCase } });
        break;
      case 'wordAfter': {
        after({ text: s.text, ic: !!s.ignoreCase }, first);
        out += q(must(atom(A.ws, ctxOf(frames))), '*');
        word();
        break;
      }
      case 'field': {
        if (s.n > 1) {
          const ch = must(atom(A.any, withChars(ctx, s.sep)));
          const sep = must(literal({ text: s.sep, ic: false }, ctx));
          out += times(q(ch, '*') + sep, s.n - 1);
        }
        frames.push({ chars: s.sep });
        break;
      }
      case 'word': {
        const sep = must(atom(A.wsep, ctx));
        const wch = must(atom(A.wordChar, ctx));
        out += q(sep, '*');
        if (s.n > 1) out += times(q(wch, '+') + q(sep, '+'), s.n - 1);
        word();
        break;
      }
      case 'number': {
        const skip = q(`(?!${NUMBER_START})${must(atom(A.any, ctx))}`, '*');
        const tok = numberSrc(ctx);
        out += skip;
        if (s.n > 1) out += times(tok + skip, s.n - 1);
        value = `(?<${c.name}>${tok})`;
        break;
      }
    }
  });
  const ctx = ctxOf(frames);
  let close = frames.length;
  if (value === null) {
    out += `(?<${c.name}>${readSrc(read ?? { kind: 'read', as: 'text' }, ctx, nonEmpty)})`;
    // The value is the whole of its frame: what ends the innermost frame follows it.
    const inner = frames[frames.length - 1];
    if (inner === undefined) out += '$';
    else if ('lit' in inner) {
      out += must(literal(inner.lit, ctxOf(frames.slice(0, -1))));
      close--;
    } else {
      const stops = [...ctx.lits.map(litSrc)];
      const chars = (ctx.ws ? '\\s' : '') + [...ctx.chars].map(classEsc).join('');
      if (chars !== '') stops.unshift(chars.length === 1 || (chars.length === 2 && chars[0] === '\\') ? chars : `[${chars}]`);
      out += `(?=${stops.join('|')}|$)`;
    }
  } else out += value;
  // Outer frames: a text frame needs its text to come.
  for (let i = close - 1; i >= 0; i--) {
    const f = frames[i];
    if ('lit' in f) out += must(skipTo(f.lit, ctxOf(frames.slice(0, i))));
  }
  return out;
}
