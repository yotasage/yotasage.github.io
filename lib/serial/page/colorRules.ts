// Colour rules (S5p, D104; ux.md "Colour rules"): plain text or a regex, the whole line or only the matches, a text or
// background colour from the swatch list (lib/ui/swatches.ts), in priority order (the first rule in the list wins
// where two overlap). Applied to a drawn row: the row's style spans (the device's ANSI runs, RowModel's spanStart,
// spanEnd, spanStyle) are split where a rule's colour starts or ends, and each piece carries the rule that colours its
// text and its background (a rule's colour wins over the device's for its target; bold and the rest stay). Rules see
// the line's text only (as find, D37: no `u` flag). Plain text and patterns that cannot run away (patternCost.ts) are
// searched here; any other pattern in a worker (BL858, D732), and its matches come with the line (`apply`). Built-in suggestions (error, warn, ok) are offered off, one click
// adds one. Kept in localStorage under COLOURS_KEY. Framework-free.

import type { ColourRulePreset } from '../devices';
import { cannotRunAway } from '../../logging/patternCost';
import type { LinePattern, Marks } from '../../logging/worker/lineTrial';
import type { PatternMarks } from '../../logging/worker/patternMarks';
import { escapeRegExp } from '../find';
import { DEFAULT_PALETTES } from '../../ui/swatches';
import type { ColorRule } from './ruleTypes';

export const COLOURS_KEY = 'serial.colours';
export const COLOURS_VERSION = 1;
export const MAX_RULES = 64;
export const MAX_RULE_TEXT = 1024;
/** Most coloured matches per rule on one line (as the worker's, lineTrial.ts). */
export const MAX_RULE_MATCHES = 256;

export type { ColorRule } from './ruleTypes';

/** Light-set swatches (lib/ui/swatches.ts) the suggestions and the examples' styles use. */
export const RULE_COLOURS = { red: '#dc2626', amber: '#bb8100', green: '#009e73', blue: '#4794c0', slate: '#64748b' } as const;

/** ux.md's suggestions, off until the visitor adds one. */
export const SUGGESTIONS: readonly Omit<ColorRule, 'id'>[] = [
  { text: '\\b(?:error|fail(?:ed|ure)?)\\b', regex: true, caseSensitive: false, scope: 'line', target: 'fg', colour: RULE_COLOURS.red, on: false },
  { text: '\\bwarn(?:ing)?\\b', regex: true, caseSensitive: false, scope: 'line', target: 'fg', colour: RULE_COLOURS.amber, on: false },
  { text: '\\b(?:ok|pass(?:ed)?)\\b', regex: true, caseSensitive: false, scope: 'match', target: 'fg', colour: RULE_COLOURS.green, on: false },
];

const PRESET_COLOUR: Readonly<Record<ColourRulePreset['style'], string>> = {
  error: RULE_COLOURS.red, warn: RULE_COLOURS.amber, ok: RULE_COLOURS.green, note: RULE_COLOURS.blue,
};

const ID = /^[A-Za-z0-9_-]{1,32}$/;
const HEX = /^#[0-9a-fA-F]{6}$/;

export function newRuleId(list: readonly ColorRule[]): string {
  const used = new Set(list.map((r) => r.id));
  for (let i = list.length + 1; ; i++) if (!used.has(`c${i}`)) return `c${i}`;
}

/** An example's colour rule (devices/index.ts): the regex over the whole line, in its style's colour, on. */
export function ruleFromPreset(p: ColourRulePreset, list: readonly ColorRule[]): ColorRule {
  return { id: newRuleId(list), text: p.pattern, regex: true, caseSensitive: true, scope: 'line', target: 'fg', colour: PRESET_COLOUR[p.style], on: true };
}

/** The colour to draw in a theme: a default trace slot's light colour becomes the same slot of the theme's set (as the
 * plotter does), any other colour stays. */
export function themeColour(hex: string, theme: 'light' | 'dark' | 'hc'): string {
  const i = (DEFAULT_PALETTES.light as readonly string[]).indexOf(hex);
  return i < 0 ? hex : DEFAULT_PALETTES[theme][i];
}

/** The rule's regex error in the browser's words, or null. */
export function ruleError(r: Pick<ColorRule, 'text' | 'regex' | 'caseSensitive'>): string | null {
  if (r.text === '') return 'The text is empty.';
  try {
    compile(r);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

const compile = (r: Pick<ColorRule, 'text' | 'regex' | 'caseSensitive'>): RegExp =>
  new RegExp(r.regex ? r.text : escapeRegExp(r.text), r.caseSensitive ? 'g' : 'gi');

/** The checked form of one rule, or null. */
export function checkRule(x: unknown): ColorRule | null {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== 'string' || !ID.test(o.id)) return null;
  if (typeof o.text !== 'string' || o.text === '' || o.text.length > MAX_RULE_TEXT) return null;
  if (typeof o.colour !== 'string' || !HEX.test(o.colour)) return null;
  return {
    id: o.id,
    text: o.text,
    regex: o.regex === true,
    caseSensitive: o.caseSensitive !== false,
    scope: o.scope === 'match' ? 'match' : 'line',
    target: o.target === 'bg' ? 'bg' : 'fg',
    colour: o.colour.toLowerCase(),
    on: o.on !== false,
  };
}

/** A checked list: bad entries and repeated ids dropped (a rule whose regex does not compile is kept, and shows its
 * error in the editor). */
export function checkRules(x: unknown): ColorRule[] {
  if (!Array.isArray(x)) return [];
  const out: ColorRule[] = [];
  const ids = new Set<string>();
  for (const e of x) {
    const r = checkRule(e);
    if (!r || ids.has(r.id)) continue;
    ids.add(r.id);
    out.push(r);
    if (out.length >= MAX_RULES) break;
  }
  return out;
}

export function readRules(json: string | null | undefined): ColorRule[] {
  if (!json) return [];
  try {
    const raw = JSON.parse(json) as { rules?: unknown } | null;
    return checkRules(raw && typeof raw === 'object' ? raw.rules : null);
  } catch {
    return [];
  }
}

export const writeRules = (list: readonly ColorRule[]): string => JSON.stringify({ v: COLOURS_VERSION, rules: list.slice(0, MAX_RULES) });

// --- applying --------------------------------------------------------------------------------------------------------

/** A row's style spans (RowModel's fields). */
export interface SpanInput {
  spans: number;
  spanStart: Uint16Array;
  spanEnd: Uint16Array;
  spanStyle: Uint16Array;
}

/** The spans split by the rules: `fg[i]` and `bg[i]` are 1 + the index in `ColorRuleSet.colours` (0: the device's). */
export interface RuleSpans extends SpanInput {
  fg: Uint8Array;
  bg: Uint8Array;
  /** A rule coloured part of the line. */
  hit: boolean;
}

export function newRuleSpans(): RuleSpans {
  return { spans: 0, spanStart: new Uint16Array(16), spanEnd: new Uint16Array(16), spanStyle: new Uint16Array(16), fg: new Uint8Array(16), bg: new Uint8Array(16), hit: false };
}

function grow(o: RuleSpans, n: number): void {
  if (o.spanStart.length >= n) return;
  const cap = Math.max(n, o.spanStart.length * 2);
  const g16 = (a: Uint16Array) => {
    const b = new Uint16Array(cap);
    b.set(a);
    return b;
  };
  const g8 = (a: Uint8Array) => {
    const b = new Uint8Array(cap);
    b.set(a);
    return b;
  };
  o.spanStart = g16(o.spanStart);
  o.spanEnd = g16(o.spanEnd);
  o.spanStyle = g16(o.spanStyle);
  o.fg = g8(o.fg);
  o.bg = g8(o.bg);
}

interface Compiled {
  /** The rule's regex when it is searched here, else null: `pattern` is searched in the worker. */
  re: RegExp | null;
  pattern: LinePattern | null;
  line: boolean;
  bg: boolean;
  /** 1 + index in `colours`. */
  colour: number;
  id: string;
}

const NO_MARKS: readonly number[] = [];

/**
 * The enabled rules compiled once (make a new set when the rules or the theme change). `apply` is allocation-free after
 * the first long line: the scratch arrays grow and are reused.
 */
export class ColorRuleSet {
  /** Colours to draw, in the theme; RuleSpans' `fg` and `bg` index them from 1. */
  readonly colours: string[] = [];
  /** Rules whose regex does not compile: id → message. */
  readonly errors = new Map<string, string>();
  /** Rules turned off as too slow (id → ms of the search that did it). */
  readonly paused = new Map<string, number>();
  /** BL668 (D727): told when a rule is turned off as too slow (its id, the ms of the search that did it). */
  onPause: ((id: string, ms: number) => void) | null = null;
  /** BL858: where the patterns are searched, once it is loaded; a view taps it. */
  tried: PatternMarks | null = null;
  private rules: Compiled[] = [];
  private fgOwn = new Uint8Array(256);
  private bgOwn = new Uint8Array(256);
  /** Matched ranges this line: [rule index, start, end] triples. */
  private hits = new Int32Array(3 * 64);

  constructor(list: readonly ColorRule[], theme: 'light' | 'dark' | 'hc' = 'light') {
    for (const r of list) {
      if (!r.on) continue;
      let re: RegExp;
      try {
        re = compile(r);
      } catch (e) {
        this.errors.set(r.id, e instanceof Error ? e.message : String(e));
        continue;
      }
      const c = themeColour(r.colour, theme);
      let k = this.colours.indexOf(c);
      if (k < 0) k = this.colours.push(c) - 1;
      const line = r.scope === 'line', here = !r.regex || cannotRunAway(r.text);
      this.rules.push({ re: here ? re : null, pattern: here ? null : { source: re.source, flags: re.flags, whole: line }, line, bg: r.target === 'bg', colour: k + 1, id: r.id });
      if (this.rules.length >= 255) break;
    }
  }

  get size(): number {
    return this.rules.length;
  }

  /** The patterns to search in the worker, by the rules' places (null: searched here, or turned off); empty for none. */
  patterns(): (LinePattern | null)[] {
    const out = this.rules.map((c) => (this.paused.has(c.id) ? null : c.pattern));
    return out.some((p) => p) ? out : [];
  }

  /** D721, BL858: the worker found rule `i` too slow (`patterns`' numbering), or ended on it: it colours nothing more. */
  pause(i: number, ms: number): void {
    const c = this.rules[i];
    if (!c || this.paused.has(c.id)) return;
    this.paused.set(c.id, ms);
    this.onPause?.(c.id, ms);
  }

  /**
   * BL668 (D727): a rule turned off as too slow searches again (the visitor's "Turn on again"), judged anew. False when
   * it was not off.
   */
  resume(id: string): boolean {
    return this.paused.delete(id);
  }

  private pushHit(n: number, rule: number, s: number, e: number): number {
    if (3 * n + 3 > this.hits.length) {
      const h = new Int32Array(this.hits.length * 2);
      h.set(this.hits);
      this.hits = h;
    }
    this.hits[3 * n] = rule;
    this.hits[3 * n + 1] = s;
    this.hits[3 * n + 2] = e;
    return n + 1;
  }

  /** The line's spans with the rules' colours into `out` (reused). With no rule matching, `out` is the input's copy.
   * `marks`: the worker's matches of `patterns()` on this line. */
  apply(text: string, input: SpanInput, out: RuleSpans, marks: Marks = null): RuleSpans {
    const len = text.length, got = marks ?? NO_MARKS;
    let nh = 0;
    const rules = this.rules;
    for (let r = 0; r < rules.length; r++) {
      const c = rules[r], re = c.re;
      if (!re) {
        // (the marks may be of the open line a moment ago, which was shorter or longer)
        for (let i = 0; i < got.length; i += 3) {
          if (got[i] === r && got[i + 1] < len) nh = this.pushHit(nh, r, got[i + 1], c.line ? len : Math.min(len, got[i + 2]));
        }
        continue;
      }
      re.lastIndex = 0;
      if (c.line) {
        if (re.test(text)) nh = this.pushHit(nh, r, 0, len);
        continue;
      }
      let k = 0;
      for (let m = re.exec(text); m !== null && k < MAX_RULE_MATCHES; m = re.exec(text)) {
        const s = m.index, e = s + m[0].length;
        if (e === s) {
          re.lastIndex = s + 1;
          continue;
        }
        nh = this.pushHit(nh, r, s, e);
        k++;
      }
    }
    return nh === 0 ? copySpans(text, input, out) : this.paint(text, input, out, nh);
  }

  private paint(text: string, input: SpanInput, out: RuleSpans, nh: number): RuleSpans {
    const len = text.length;
    if (this.fgOwn.length < len) {
      this.fgOwn = new Uint8Array(Math.max(len, this.fgOwn.length * 2));
      this.bgOwn = new Uint8Array(this.fgOwn.length);
    }
    const fo = this.fgOwn, bo = this.bgOwn, h = this.hits;
    fo.fill(0, 0, len);
    bo.fill(0, 0, len);
    // lowest priority first, so the first rule in the list paints last and wins
    for (let i = nh - 1; i >= 0; i--) {
      const c = this.rules[h[3 * i]];
      (c.bg ? bo : fo).fill(c.colour, h[3 * i + 1], h[3 * i + 2]);
    }
    let n = 0;
    const one = input.spans === 0;
    const spans = one ? 1 : input.spans;
    for (let s = 0; s < spans; s++) {
      const a = one ? 0 : input.spanStart[s];
      const b = one ? len : input.spanEnd[s];
      const st = one ? 0 : input.spanStyle[s];
      let p = a;
      while (p < b) {
        const f = fo[p], g = bo[p];
        let q = p + 1;
        while (q < b && fo[q] === f && bo[q] === g) q++;
        if (n >= out.spanStart.length) grow(out, n + 1);
        out.spanStart[n] = p;
        out.spanEnd[n] = q;
        out.spanStyle[n] = st;
        out.fg[n] = f;
        out.bg[n] = g;
        n++;
        p = q;
      }
    }
    out.spans = n;
    out.hit = true;
    return out;
  }
}

function copySpans(text: string, input: SpanInput, out: RuleSpans): RuleSpans {
  const n = input.spans === 0 && text.length > 0 ? 1 : input.spans;
  grow(out, n);
  if (input.spans === 0) {
    if (n) {
      out.spanStart[0] = 0;
      out.spanEnd[0] = text.length;
      out.spanStyle[0] = 0;
    }
  } else {
    out.spanStart.set(input.spanStart.subarray(0, n));
    out.spanEnd.set(input.spanEnd.subarray(0, n));
    out.spanStyle.set(input.spanStyle.subarray(0, n));
  }
  out.fg.fill(0, 0, n);
  out.bg.fill(0, 0, n);
  out.spans = n;
  out.hit = false;
  return out;
}
