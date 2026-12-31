// V1a (R24, D528): any regex read piece by piece, for "Explain" in the capture builder and the Guide's F5. Built on
// the site's regex tool's parser (lib/regex/parser.ts); the words are the serial monitor's own, word keys of
// lib/ui/i18n/serialCapture.ts (English and Norwegian). Loaded with the builder on first use: nothing the page loads
// first may import this file (it pulls in the parser).
//
// Each piece is a part of the source with a word key and its values, and a depth: a group's piece comes before the
// pieces inside it, one deeper. Plain text next to plain text is one piece; the usual parts of a number (`-?`, `\d+`,
// `(?:\.\d+)?`, an exponent) are one piece each, so `T1 (?<temp>-?\d+(?:\.\d+)?) C` reads as: the text `T1 `, the
// value named temp (an optional minus, one or more digits, an optional decimal part), the text ` C`.

import { parseRegexPattern } from '../../regex/parser';
import type { RegexQuantifier, RegexToken } from '../../regex/types';

export interface ExplainPiece {
  start: number;
  end: number;
  source: string;
  /** A word key of serialCapture.ts. */
  key: string;
  /** Its values; `times` (a word key) and `min`, `max`, `lazy` when a quantifier is on the piece. */
  params: Record<string, string | number>;
  depth: number;
}

const K = 'serialCapture.x.';
const Q = 'serialCapture.q.';

/** Whole tokens (with their quantifier) that read as one thing. */
const IDIOMS: Record<string, string> = {
  '-?': 'optionalMinus',
  '[-+]?': 'optionalSign',
  '[+-]?': 'optionalSign',
  '\\d+': 'digits',
  '\\d*': 'digitsAny',
  '\\d': 'digit',
  '(?:\\.\\d+)?': 'decimalPart',
  '(?:\\.\\d*)?': 'decimalPart',
  '(?:[eE][-+]?\\d+)?': 'exponentPart',
  '(?:[eE][+-]?\\d+)?': 'exponentPart',
  '[\\s\\S]*': 'anyText',
  '.*': 'anyText',
  '[\\s\\S]*?': 'anyTextLazy',
  '.*?': 'anyTextLazy',
  '\\s+': 'spaces',
  '\\s*': 'spacesAny',
  '\\w+': 'wordChars',
  '\\S+': 'nonSpaces',
  '[0-9a-fA-F]+': 'hexDigits',
  '[0-9A-Fa-f]+': 'hexDigits',
  '(?:0[xX])?': 'hexPrefix',
  '(?:0[bB])?': 'binPrefix',
  '[01]+': 'binDigits',
};

const SHORTHANDS: Record<string, string> = {
  '\\d': 'digit',
  '\\D': 'notDigit',
  '\\w': 'wordChar',
  '\\W': 'notWordChar',
  '\\s': 'space',
  '\\S': 'notSpace',
  '\\t': 'tab',
  '\\n': 'newline',
  '\\r': 'return',
};

const ANCHORS: Record<string, string> = { '^': 'lineStart', '$': 'lineEnd', '\\b': 'wordEdge', '\\B': 'notWordEdge' };

const GROUPS: Partial<Record<RegexToken['kind'], string>> = {
  group: 'group',
  nonCapturingGroup: 'together',
  lookahead: 'followedBy',
  negLookahead: 'notFollowedBy',
  lookbehind: 'precededBy',
  negLookbehind: 'notPrecededBy',
};

/** The character an escape stands for, or null when it is not one plain character. */
function escapedChar(t: RegexToken): string | null {
  if (t.kind === 'literal') return t.coreRaw.length === 1 ? t.coreRaw : null;
  if (t.kind !== 'escape' || t.coreRaw.length < 2) return null;
  const r = t.coreRaw;
  let m = /^\\x([0-9a-fA-F]{2})$/.exec(r) ?? /^\\u([0-9a-fA-F]{4})$/.exec(r) ?? /^\\u\{([0-9a-fA-F]+)\}$/.exec(r);
  if (m) return String.fromCodePoint(parseInt(m[1], 16));
  m = /^\\([^\w])$/.exec(r);
  return m ? m[1] : null;
}

/** Plain text: a literal (any length) or an escaped character, without a quantifier. */
const plain = (t: RegexToken): boolean => !t.quantifier && (t.kind === 'literal' || escapedChar(t) !== null);
const plainText = (t: RegexToken): string => (t.kind === 'literal' ? t.coreRaw : (escapedChar(t) as string));

function times(q: RegexQuantifier): Record<string, string | number> {
  const max = q.max ?? -1;
  const key = q.min === 0 && q.max === 1 ? 'optional' : q.max === null ? (q.min === 0 ? 'any' : q.min === 1 ? 'oneOrMore' : 'atLeast') : q.min === q.max ? 'exactly' : 'range';
  return { times: `${Q}${key}`, min: q.min, max, lazy: q.mode === 'lazy' ? 1 : 0 };
}

function pieceOf(t: RegexToken, source: string, depth: number): ExplainPiece {
  const base = { start: t.start, end: t.end, source: source.slice(t.start, t.end), depth };
  const idiom = IDIOMS[t.raw];
  if (idiom) return { ...base, key: K + idiom, params: {} };
  if (/^\\d\{\d+\}$/.test(t.raw) && t.quantifier) return { ...base, key: `${K}digitsN`, params: { n: t.quantifier.min } };
  const q = t.quantifier ? times(t.quantifier) : {};
  switch (t.kind) {
    case 'namedGroup':
      return { ...base, key: `${K}value`, params: { name: t.groupName ?? '', ...q } };
    case 'charClass':
    case 'negCharClass':
      return { ...base, key: K + (t.kind === 'charClass' ? 'oneOf' : 'noneOf'), params: { chars: t.coreRaw.replace(/^\[\^?|\]$/g, ''), ...q } };
    case 'shorthand':
      return { ...base, key: K + (SHORTHANDS[t.coreRaw] ?? 'property'), params: { source: t.coreRaw, ...q } };
    case 'anchor':
      return { ...base, key: K + (ANCHORS[t.coreRaw] ?? 'other'), params: { source: t.coreRaw } };
    case 'alternation':
      return { ...base, key: `${K}or`, params: {} };
    case 'backreference':
      return { ...base, key: `${K}sameAs`, params: { ref: t.groupName ?? t.refIndex ?? '', ...q } };
    case 'dot':
      return { ...base, key: `${K}anyChar`, params: q };
    case 'literal':
    case 'escape': {
      const c = escapedChar(t);
      if (c !== null) return { ...base, key: `${K}text`, params: { text: c, ...q } };
      break;
    }
    default: {
      const g = GROUPS[t.kind];
      if (g) return { ...base, key: K + g, params: { n: t.groupIndex ?? 0, ...q } };
    }
  }
  return { ...base, key: `${K}other`, params: { source: base.source } };
}

function walk(tokens: readonly RegexToken[], source: string, depth: number, out: ExplainPiece[]): void {
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (plain(t)) {
      let j = i;
      let text = '';
      while (j < tokens.length && plain(tokens[j])) text += plainText(tokens[j++]);
      const end = tokens[j - 1].end;
      out.push({ start: t.start, end, source: source.slice(t.start, end), key: `${K}text`, params: { text }, depth });
      i = j - 1;
      continue;
    }
    const p = pieceOf(t, source, depth);
    out.push(p);
    if (t.children && t.children.length > 0 && !IDIOMS[t.raw]) walk(t.children, source, depth + 1, out);
  }
}

/** A regex source read piece by piece (D528): its pieces in order, each group before what is inside it. */
export function explainRegex(source: string): ExplainPiece[] {
  const out: ExplainPiece[] = [];
  walk(parseRegexPattern(source), source, 0, out);
  return out;
}

/** A translate function: a word key and its values to text (the page's `t`). */
export type Words = (key: string, vars?: Record<string, string | number>) => string;

/** One piece in words, with how many times when it has a quantifier. */
export function pieceText(p: ExplainPiece, t: Words): string {
  const what = t(p.key, p.params);
  if (typeof p.params.times !== 'string') return what;
  const n = t(p.params.times, p.params);
  return p.params.lazy ? `${what}, ${n} ${t(`${Q}lazy`)}` : `${what}, ${n}`;
}
