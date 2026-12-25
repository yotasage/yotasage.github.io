import { en as WORDS } from '../ui/i18n/regexExplain';
import { QuantifierMode, RegexQuantifier, RegexToken } from './types';

/** A key of the explanations' words (lib/ui/i18n/regexExplain.ts). */
export type RegexWord = keyof typeof WORDS;
/** Gives the words of an explanation in the visitor's language: the page hands in its `t`. */
export type RegexSay = (key: RegexWord, vars?: Record<string, string | number>) => string;

/** The English words, for callers without a language (the engine's own checks, unit tests). */
export const englishWords: RegexSay = (key, vars) => (vars ? WORDS[key].replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all)) : WORDS[key]);

interface ParseState {
  pattern: string;
  pos: number;
  nextTokenId: number;
  nextGroupIndex: number;
  extendedMode: boolean;
  say: RegexSay;
}

// The stem of each shorthand's and anchor's words: `regex.tok.<stem>.label` and `.desc`.
type Stem = 'd' | 'D' | 'w' | 'W' | 's' | 'S' | 't' | 'n' | 'r' | 'f' | 'v' | 'nul' | 'caret' | 'dollar' | 'b' | 'B' | 'A' | 'Z' | 'z' | 'G';
const SHORTHAND_STEMS: Record<string, Stem> = {
  '\\d': 'd', '\\D': 'D', '\\w': 'w', '\\W': 'W', '\\s': 's', '\\S': 'S',
  '\\t': 't', '\\n': 'n', '\\r': 'r', '\\f': 'f', '\\v': 'v', '\\0': 'nul',
};
const ANCHOR_STEMS: Record<string, Stem> = {
  '^': 'caret', '$': 'dollar', '\\b': 'b', '\\B': 'B', '\\A': 'A', '\\Z': 'Z', '\\z': 'z', '\\G': 'G',
};

function describeQuantifier(q: RegexQuantifier, say: RegexSay): string {
  let range: string;
  if (q.min === 0 && q.max === null) range = say('regex.tok.q.zeroOrMore');
  else if (q.min === 1 && q.max === null) range = say('regex.tok.q.oneOrMore');
  else if (q.min === 0 && q.max === 1) range = say('regex.tok.q.optional');
  else if (q.max === null) range = say('regex.tok.q.atLeast', { min: q.min });
  else if (q.min === q.max) range = q.min === 1 ? say('regex.tok.q.exactlyOne') : say('regex.tok.q.exactly', { min: q.min });
  else range = say('regex.tok.q.between', { min: q.min, max: q.max });
  return say(q.mode === 'lazy' ? 'regex.tok.q.lazy' : q.mode === 'possessive' ? 'regex.tok.q.possessive' : 'regex.tok.q.greedy', { range });
}

function tryReadQuantifier(state: ParseState): RegexQuantifier | undefined {
  const { pattern, pos } = state;
  if (pos >= pattern.length) return undefined;

  const ch = pattern[pos];
  let min = 0;
  let max: number | null = null;
  let end = pos;

  if (ch === '*') {
    min = 0;
    max = null;
    end = pos + 1;
  } else if (ch === '+') {
    min = 1;
    max = null;
    end = pos + 1;
  } else if (ch === '?') {
    min = 0;
    max = 1;
    end = pos + 1;
  } else if (ch === '{') {
    const rest = pattern.slice(pos);
    const match = rest.match(/^\{(\d+)(?:,(\d*))?\}/);
    if (!match) return undefined;
    min = Number.parseInt(match[1], 10);
    if (match[2] === undefined) {
      max = min;
    } else if (match[2] === '') {
      max = null;
    } else {
      max = Number.parseInt(match[2], 10);
    }
    end = pos + match[0].length;
  } else {
    return undefined;
  }

  let mode: QuantifierMode = 'greedy';
  if (end < pattern.length) {
    if (pattern[end] === '?') {
      mode = 'lazy';
      end += 1;
    } else if (pattern[end] === '+') {
      mode = 'possessive';
      end += 1;
    }
  }

  const raw = pattern.slice(pos, end);
  state.pos = end;
  return { raw, min, max, mode, start: pos, end };
}

function describeCharClass(raw: string, negated: boolean, say: RegexSay): string {
  const inner = raw.slice(negated ? 2 : 1, raw.endsWith(']') ? -1 : undefined);
  if (!inner) {
    return say(negated ? 'regex.tok.class.negEmpty' : 'regex.tok.class.empty');
  }

  const parts: string[] = [];
  let i = 0;
  while (i < inner.length) {
    if (inner[i] === '\\' && i + 1 < inner.length) {
      const seq = inner.slice(i, i + 2);
      if (SHORTHAND_STEMS[seq]) {
        parts.push(say(`regex.tok.${SHORTHAND_STEMS[seq]}.label`).toLowerCase());
      } else {
        parts.push(`"${inner[i + 1]}"`);
      }
      i += 2;
      continue;
    }
    if (i + 2 < inner.length && inner[i + 1] === '-' && inner[i + 2] !== ']') {
      const from = inner[i];
      const to = inner[i + 2];
      parts.push(say('regex.tok.class.range', { from, to }));
      i += 3;
      continue;
    }
    parts.push(`"${inner[i]}"`);
    i += 1;
  }

  const summary = parts.slice(0, 6).join(', ') + (parts.length > 6 ? say('regex.tok.class.more', { count: parts.length - 6 }) : '');
  return say(negated ? 'regex.tok.class.negDesc' : 'regex.tok.class.desc', { summary });
}

function readCharClass(state: ParseState): RegexToken {
  const start = state.pos;
  const { pattern } = state;
  state.pos += 1; // consume '['
  let negated = false;
  if (state.pos < pattern.length && pattern[state.pos] === '^') {
    negated = true;
    state.pos += 1;
  }
  // A ']' right at the start of a class is literal
  if (state.pos < pattern.length && pattern[state.pos] === ']') {
    state.pos += 1;
  }
  while (state.pos < pattern.length) {
    const c = pattern[state.pos];
    if (c === '\\' && state.pos + 1 < pattern.length) {
      state.pos += 2;
      continue;
    }
    if (c === ']') {
      state.pos += 1;
      break;
    }
    state.pos += 1;
  }

  const coreRaw = pattern.slice(start, state.pos);
  const quantifier = tryReadQuantifier(state);
  const end = state.pos;
  const raw = pattern.slice(start, end);

  return {
    id: `tok_${state.nextTokenId++}`,
    kind: negated ? 'negCharClass' : 'charClass',
    raw,
    coreRaw,
    start,
    end,
    quantifier,
    label: state.say(negated ? 'regex.tok.class.negLabel' : 'regex.tok.class.label'),
    description: describeCharClass(coreRaw, negated, state.say),
    quantifierDescription: quantifier ? describeQuantifier(quantifier, state.say) : undefined,
    matchable: true,
  };
}

function readEscape(state: ParseState): RegexToken {
  const start = state.pos;
  const { pattern, say } = state;
  const next = pattern[start + 1];

  if (next === undefined) {
    state.pos += 1;
    return {
      id: `tok_${state.nextTokenId++}`,
      kind: 'escape',
      raw: '\\',
      coreRaw: '\\',
      start,
      end: state.pos,
      label: say('regex.tok.trailing.label'),
      description: say('regex.tok.trailing.desc'),
      matchable: false,
    };
  }

  const two = pattern.slice(start, start + 2);

  // Anchors like \b, \B, \A, \Z, \z, \G
  if (ANCHOR_STEMS[two]) {
    state.pos += 2;
    return {
      id: `tok_${state.nextTokenId++}`,
      kind: 'anchor',
      raw: two,
      coreRaw: two,
      start,
      end: state.pos,
      label: say(`regex.tok.${ANCHOR_STEMS[two]}.label`),
      description: say(`regex.tok.${ANCHOR_STEMS[two]}.desc`),
      matchable: false,
    };
  }

  // Shorthands like \d, \w, \s, \t, \n
  if (SHORTHAND_STEMS[two]) {
    state.pos += 2;
    const quantifier = tryReadQuantifier(state);
    const end = state.pos;
    return {
      id: `tok_${state.nextTokenId++}`,
      kind: 'shorthand',
      raw: pattern.slice(start, end),
      coreRaw: two,
      start,
      end,
      quantifier,
      label: say(`regex.tok.${SHORTHAND_STEMS[two]}.label`),
      description: say(`regex.tok.${SHORTHAND_STEMS[two]}.desc`),
      quantifierDescription: quantifier ? describeQuantifier(quantifier, state.say) : undefined,
      matchable: true,
    };
  }

  // Named backreference \k<name>
  if (next === 'k' && pattern[start + 2] === '<') {
    const closeIdx = pattern.indexOf('>', start + 3);
    if (closeIdx !== -1) {
      const name = pattern.slice(start + 3, closeIdx);
      state.pos = closeIdx + 1;
      const coreRaw = pattern.slice(start, state.pos);
      const quantifier = tryReadQuantifier(state);
      const end = state.pos;
      return {
        id: `tok_${state.nextTokenId++}`,
        kind: 'backreference',
        raw: pattern.slice(start, end),
        coreRaw,
        start,
        end,
        groupName: name,
        quantifier,
        label: say('regex.tok.backrefName.label', { name }),
        description: say('regex.tok.backrefName.desc', { name }),
        quantifierDescription: quantifier ? describeQuantifier(quantifier, state.say) : undefined,
        matchable: true,
      };
    }
  }

  // Unicode property escape \p{...} or \P{...}
  if ((next === 'p' || next === 'P') && pattern[start + 2] === '{') {
    const closeIdx = pattern.indexOf('}', start + 3);
    if (closeIdx !== -1) {
      const prop = pattern.slice(start + 3, closeIdx);
      state.pos = closeIdx + 1;
      const coreRaw = pattern.slice(start, state.pos);
      const quantifier = tryReadQuantifier(state);
      const end = state.pos;
      const negated = next === 'P';
      return {
        id: `tok_${state.nextTokenId++}`,
        kind: 'shorthand',
        raw: pattern.slice(start, end),
        coreRaw,
        start,
        end,
        quantifier,
        label: say(negated ? 'regex.tok.uniProp.negLabel' : 'regex.tok.uniProp.label', { prop }),
        description: say(negated ? 'regex.tok.uniProp.negDesc' : 'regex.tok.uniProp.desc', { prop }),
        quantifierDescription: quantifier ? describeQuantifier(quantifier, state.say) : undefined,
        matchable: true,
      };
    }
  }

  // Hex \xHH or Unicode \uHHHH / \u{...}
  if (next === 'x' && /^[0-9a-fA-F]{2}/.test(pattern.slice(start + 2))) {
    state.pos = start + 4;
    const hex = pattern.slice(start + 2, start + 4);
    const coreRaw = pattern.slice(start, state.pos);
    const quantifier = tryReadQuantifier(state);
    const end = state.pos;
    return {
      id: `tok_${state.nextTokenId++}`,
      kind: 'escape',
      raw: pattern.slice(start, end),
      coreRaw,
      start,
      end,
      quantifier,
      label: say('regex.tok.hex.label', { hex }),
      description: say('regex.tok.hex.desc', { hex, decimal: Number.parseInt(hex, 16) }),
      quantifierDescription: quantifier ? describeQuantifier(quantifier, state.say) : undefined,
      matchable: true,
    };
  }

  if (next === 'u') {
    const braceMatch = pattern.slice(start + 2).match(/^\{([0-9a-fA-F]+)\}/);
    const fourMatch = pattern.slice(start + 2).match(/^([0-9a-fA-F]{4})/);
    if (braceMatch || fourMatch) {
      const hex = braceMatch ? braceMatch[1] : fourMatch![1];
      state.pos = start + 2 + (braceMatch ? braceMatch[0].length : 4);
      const coreRaw = pattern.slice(start, state.pos);
      const quantifier = tryReadQuantifier(state);
      const end = state.pos;
      return {
        id: `tok_${state.nextTokenId++}`,
        kind: 'escape',
        raw: pattern.slice(start, end),
        coreRaw,
        start,
        end,
        quantifier,
        label: say('regex.tok.uni.label', { hex: hex.toUpperCase() }),
        description: say('regex.tok.uni.desc', { hex: hex.toUpperCase() }),
        quantifierDescription: quantifier ? describeQuantifier(quantifier, state.say) : undefined,
        matchable: true,
      };
    }
  }

  // Numeric backreference \1..\9 (or \10.. if <= known groups)
  if (next >= '1' && next <= '9') {
    let digits = next;
    let cursor = start + 2;
    while (cursor < pattern.length && pattern[cursor] >= '0' && pattern[cursor] <= '9') {
      const candidate = Number.parseInt(digits + pattern[cursor], 10);
      if (candidate < state.nextGroupIndex) {
        digits += pattern[cursor];
        cursor++;
      } else {
        break;
      }
    }
    const refIndex = Number.parseInt(digits, 10);
    state.pos = cursor;
    const coreRaw = pattern.slice(start, state.pos);
    const quantifier = tryReadQuantifier(state);
    const end = state.pos;
    return {
      id: `tok_${state.nextTokenId++}`,
      kind: 'backreference',
      raw: pattern.slice(start, end),
      coreRaw,
      start,
      end,
      refIndex,
      quantifier,
      label: say('regex.tok.backrefNum.label', { index: refIndex }),
      description: say('regex.tok.backrefNum.desc', { index: refIndex }),
      quantifierDescription: quantifier ? describeQuantifier(quantifier, state.say) : undefined,
      matchable: true,
    };
  }

  // Escaped literal character (e.g. \., \/, \+, \[, \\)
  state.pos += 2;
  const coreRaw = two;
  const quantifier = tryReadQuantifier(state);
  const end = state.pos;
  return {
    id: `tok_${state.nextTokenId++}`,
    kind: 'escape',
    raw: pattern.slice(start, end),
    coreRaw,
    start,
    end,
    quantifier,
    label: say('regex.tok.escaped.label', { char: next }),
    description: say('regex.tok.escaped.desc', { char: next }),
    quantifierDescription: quantifier ? describeQuantifier(quantifier, state.say) : undefined,
    matchable: true,
  };
}

function readGroup(state: ParseState): RegexToken {
  const start = state.pos;
  const { pattern, say } = state;
  state.pos += 1; // consume '('

  let kind: RegexToken['kind'] = 'group';
  let groupIndex: number | undefined;
  let groupName: string | undefined;
  let label = '';
  let description = '';
  let matchable = true;

  if (pattern[state.pos] === '?') {
    const rest = pattern.slice(state.pos);

    // Inline comment (?#...)
    if (rest.startsWith('?#')) {
      const closeIdx = pattern.indexOf(')', state.pos + 2);
      state.pos = closeIdx === -1 ? pattern.length : closeIdx + 1;
      const raw = pattern.slice(start, state.pos);
      return {
        id: `tok_${state.nextTokenId++}`,
        kind: 'comment',
        raw,
        coreRaw: raw,
        start,
        end: state.pos,
        label: say('regex.tok.inlineComment.label'),
        description: say('regex.tok.inlineComment.desc'),
        matchable: false,
      };
    }

    // Python named backreference (?P=name)
    const pyBackref = rest.match(/^\?P=([A-Za-z_][A-Za-z0-9_]*)\)/);
    if (pyBackref) {
      state.pos += pyBackref[0].length;
      const coreRaw = pattern.slice(start, state.pos);
      const quantifier = tryReadQuantifier(state);
      const end = state.pos;
      return {
        id: `tok_${state.nextTokenId++}`,
        kind: 'backreference',
        raw: pattern.slice(start, end),
        coreRaw,
        start,
        end,
        groupName: pyBackref[1],
        quantifier,
        label: say('regex.tok.backrefName.label', { name: pyBackref[1] }),
        description: say('regex.tok.backrefPy.desc', { name: pyBackref[1] }),
        quantifierDescription: quantifier ? describeQuantifier(quantifier, state.say) : undefined,
        matchable: true,
      };
    }

    // Standalone inline modifier (?imsx-imsx)
    const inlineMod = rest.match(/^\?([imsxuU-]+)\)/);
    if (inlineMod) {
      state.pos += inlineMod[0].length;
      const raw = pattern.slice(start, state.pos);
      return {
        id: `tok_${state.nextTokenId++}`,
        kind: 'inlineFlag',
        raw,
        coreRaw: raw,
        start,
        end: state.pos,
        label: say('regex.tok.inlineFlags.label', { flags: inlineMod[1] }),
        description: say('regex.tok.inlineFlags.desc', { flags: inlineMod[1] }),
        matchable: false,
      };
    }

    // Non-capturing group (?:...) or scoped flags (?i:...)
    const scopedNonCap = rest.match(/^\?([imsx-]*):/);
    if (scopedNonCap) {
      kind = 'nonCapturingGroup';
      state.pos += scopedNonCap[0].length;
      label = scopedNonCap[1] ? say('regex.tok.scoped.label', { flags: scopedNonCap[1] }) : say('regex.tok.nonCap.label');
      description = scopedNonCap[1] ? say('regex.tok.scoped.desc', { flags: scopedNonCap[1] }) : say('regex.tok.nonCap.desc');
    } else if (rest.startsWith('?=')) {
      kind = 'lookahead';
      state.pos += 2;
      matchable = false;
      label = say('regex.tok.lookahead.label');
      description = say('regex.tok.lookahead.desc');
    } else if (rest.startsWith('?!')) {
      kind = 'negLookahead';
      state.pos += 2;
      matchable = false;
      label = say('regex.tok.negLookahead.label');
      description = say('regex.tok.negLookahead.desc');
    } else if (rest.startsWith('?<=')) {
      kind = 'lookbehind';
      state.pos += 3;
      matchable = false;
      label = say('regex.tok.lookbehind.label');
      description = say('regex.tok.lookbehind.desc');
    } else if (rest.startsWith('?<!')) {
      kind = 'negLookbehind';
      state.pos += 3;
      matchable = false;
      label = say('regex.tok.negLookbehind.label');
      description = say('regex.tok.negLookbehind.desc');
    } else {
      // Named capturing group (?<name>...) or (?P<name>...)
      const namedMatch = rest.match(/^\?P?<([A-Za-z_][A-Za-z0-9_]*)>/);
      if (namedMatch) {
        kind = 'namedGroup';
        groupIndex = state.nextGroupIndex++;
        groupName = namedMatch[1];
        state.pos += namedMatch[0].length;
        label = say('regex.tok.named.label', { index: groupIndex, name: groupName });
        description = say('regex.tok.named.desc', { index: groupIndex, name: groupName });
      } else {
        // Fallback capturing group
        kind = 'group';
        groupIndex = state.nextGroupIndex++;
        label = say('regex.tok.group.label', { index: groupIndex });
        description = say('regex.tok.group.desc', { index: groupIndex });
      }
    }
  } else {
    kind = 'group';
    groupIndex = state.nextGroupIndex++;
    label = say('regex.tok.group.label', { index: groupIndex });
    description = say('regex.tok.group.descDollar', { index: groupIndex });
  }

  const children = parseSequence(state, true);
  if (state.pos < pattern.length && pattern[state.pos] === ')') {
    state.pos += 1;
  }

  const coreRaw = pattern.slice(start, state.pos);
  const quantifier = matchable ? tryReadQuantifier(state) : undefined;
  const end = state.pos;
  const raw = pattern.slice(start, end);

  return {
    id: `tok_${state.nextTokenId++}`,
    kind,
    raw,
    coreRaw,
    start,
    end,
    groupIndex,
    groupName,
    quantifier,
    label,
    description,
    quantifierDescription: quantifier ? describeQuantifier(quantifier, state.say) : undefined,
    children,
    matchable,
  };
}

function isSpecialAtomChar(ch: string): boolean {
  return (
    ch === '\\' ||
    ch === '[' ||
    ch === '(' ||
    ch === ')' ||
    ch === '|' ||
    ch === '^' ||
    ch === '$' ||
    ch === '.' ||
    ch === '*' ||
    ch === '+' ||
    ch === '?' ||
    ch === '{'
  );
}

function isQuantifierStart(pattern: string, idx: number): boolean {
  if (idx >= pattern.length) return false;
  const ch = pattern[idx];
  if (ch === '*' || ch === '+' || ch === '?') return true;
  if (ch === '{') {
    return /^\{\d+(?:,\d*)?\}/.test(pattern.slice(idx));
  }
  return false;
}

function parseSequence(state: ParseState, stopAtCloseParen: boolean): RegexToken[] {
  const tokens: RegexToken[] = [];
  const { pattern, say } = state;

  while (state.pos < pattern.length) {
    const ch = pattern[state.pos];

    if (stopAtCloseParen && ch === ')') {
      break;
    }

    // Extended (/x) mode whitespace & # comments
    if (state.extendedMode) {
      if (/\s/.test(ch)) {
        state.pos += 1;
        continue;
      }
      if (ch === '#') {
        const start = state.pos;
        while (state.pos < pattern.length && pattern[state.pos] !== '\n') {
          state.pos += 1;
        }
        const raw = pattern.slice(start, state.pos);
        tokens.push({
          id: `tok_${state.nextTokenId++}`,
          kind: 'comment',
          raw,
          coreRaw: raw,
          start,
          end: state.pos,
          label: say('regex.tok.verbose.label'),
          description: say('regex.tok.verbose.desc'),
          matchable: false,
        });
        continue;
      }
    }

    if (ch === '|') {
      const start = state.pos;
      state.pos += 1;
      tokens.push({
        id: `tok_${state.nextTokenId++}`,
        kind: 'alternation',
        raw: '|',
        coreRaw: '|',
        start,
        end: state.pos,
        label: say('regex.tok.alt.label'),
        description: say('regex.tok.alt.desc'),
        matchable: false,
      });
      continue;
    }

    if (ch === '^' || ch === '$') {
      const start = state.pos;
      state.pos += 1;
      tokens.push({
        id: `tok_${state.nextTokenId++}`,
        kind: 'anchor',
        raw: ch,
        coreRaw: ch,
        start,
        end: state.pos,
        label: say(`regex.tok.${ANCHOR_STEMS[ch]}.label`),
        description: say(`regex.tok.${ANCHOR_STEMS[ch]}.desc`),
        matchable: false,
      });
      continue;
    }

    if (ch === '.') {
      const start = state.pos;
      state.pos += 1;
      const quantifier = tryReadQuantifier(state);
      const end = state.pos;
      tokens.push({
        id: `tok_${state.nextTokenId++}`,
        kind: 'dot',
        raw: pattern.slice(start, end),
        coreRaw: '.',
        start,
        end,
        quantifier,
        label: say('regex.tok.dot.label'),
        description: say('regex.tok.dot.desc'),
        quantifierDescription: quantifier ? describeQuantifier(quantifier, state.say) : undefined,
        matchable: true,
      });
      continue;
    }

    if (ch === '[') {
      tokens.push(readCharClass(state));
      continue;
    }

    if (ch === '\\') {
      tokens.push(readEscape(state));
      continue;
    }

    if (ch === '(') {
      tokens.push(readGroup(state));
      continue;
    }

    // Plain literal characters: group consecutive unquantified literals into one clean literal token,
    // while keeping a quantified final character as its own token!
    const start = state.pos;
    if (isQuantifierStart(pattern, state.pos + 1)) {
      state.pos += 1;
      const coreRaw = ch;
      const quantifier = tryReadQuantifier(state);
      const end = state.pos;
      tokens.push({
        id: `tok_${state.nextTokenId++}`,
        kind: 'literal',
        raw: pattern.slice(start, end),
        coreRaw,
        start,
        end,
        quantifier,
        label: say('regex.tok.literal.label', { text: coreRaw }),
        description: say('regex.tok.literal.descOne', { text: coreRaw }),
        quantifierDescription: quantifier ? describeQuantifier(quantifier, state.say) : undefined,
        matchable: true,
      });
      continue;
    }

    let litEnd = state.pos + 1;
    while (litEnd < pattern.length) {
      const c = pattern[litEnd];
      if (isSpecialAtomChar(c)) break;
      if (state.extendedMode && (/\s/.test(c) || c === '#')) break;
      // Stop before a character that has a quantifier attached to it
      if (isQuantifierStart(pattern, litEnd + 1)) break;
      litEnd += 1;
    }

    state.pos = litEnd;
    const coreRaw = pattern.slice(start, litEnd);
    tokens.push({
      id: `tok_${state.nextTokenId++}`,
      kind: 'literal',
      raw: coreRaw,
      coreRaw,
      start,
      end: litEnd,
      label: say('regex.tok.literal.label', { text: coreRaw }),
      description: say(coreRaw.length === 1 ? 'regex.tok.literal.descOne' : 'regex.tok.literal.descMany', { text: coreRaw }),
      matchable: true,
    });
  }

  return tokens;
}

/** The parts of a pattern with their explanations, in English unless `say` gives another language's words. */
export function parseRegexPattern(pattern: string, extendedMode = false, say: RegexSay = englishWords): RegexToken[] {
  if (!pattern) return [];
  const state: ParseState = {
    pattern,
    pos: 0,
    nextTokenId: 1,
    nextGroupIndex: 1,
    extendedMode,
    say,
  };
  return parseSequence(state, false);
}

export function flattenTokens(tokens: readonly RegexToken[]): RegexToken[] {
  const out: RegexToken[] = [];
  const walk = (list: readonly RegexToken[]) => {
    for (const tok of list) {
      out.push(tok);
      if (tok.children && tok.children.length > 0) {
        walk(tok.children);
      }
    }
  };
  walk(tokens);
  return out;
}
