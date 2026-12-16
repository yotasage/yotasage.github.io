// V1a (R24, R25; D502, D508, D520–D539): a capture as a list of steps a person builds without regex: which lines,
// then where on the line, then how to read the value, then the value's name, unit and modifiers. compileSteps
// (stepsCompile.ts) turns the steps into one regex with one named group, exactly; runSteps (stepsRun.ts) does the
// same steps one by one as text operations and is what the compile is tested against. This file holds the model,
// the helpers both share, the check of steps from outside (sessions, links) and the words of each step.
//
// The meaning of each step (docs/serial-monitor/notes-V1a.md has it in full):
// - Which lines (only at the start): `contains`, `startsWith`, `notContains` look at the whole line.
// - The steps after them work on a part of the line, at first all of it. `after` keeps what follows the first
//   `text` in it, `before` what comes before the first `text`, `between` both (the first `until` after the `text`).
//   `wordAfter` is `after`, then spaces, then one word. `field` splits by one separator character, as CSV does
//   (empty fields count). `word` counts words, which are separated by white space and `,` `;` `|`. `number` counts
//   numbers that stand alone (`[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?`, not right after a letter, digit, `_`, `.`, `+`
//   or `-`) and is the value itself.
// - The first step that looks for a text (`after`, `between`, `wordAfter` as the first narrowing step) looks for the
//   first place on the line where every later step works, as a regex does; every later step takes the first match
//   in its part. `T1 -- C, T1 31.25 C` with "between `T1 ` and ` C`, a number" gives 31.25.
// - `read` must be the whole of what is left (no spaces trimmed); without it the value is that text.
// - A step that finds nothing means the line gives no value.

import type { ValueMod } from './capture';
import { cleanMod, cleanMods, MAX_MODS, MAX_MOD_TEXT, MAX_PLACES, MAX_WORDS } from './modsCheck';

export { MAX_MODS, MAX_PLACES, MAX_WORDS } from './modsCheck';

export type Separator = ',' | ';' | '\t' | ' ' | '|';
export const SEPARATORS: readonly Separator[] = [',', ';', '\t', ' ', '|'];

export type ReadAs = 'number' | 'integer' | 'digits' | 'hex' | 'binary' | 'text' | 'time';
export const READS: readonly ReadAs[] = ['number', 'integer', 'digits', 'hex', 'binary', 'text', 'time'];

export type LineStep =
  | { kind: 'contains'; text: string; ignoreCase?: boolean }
  | { kind: 'startsWith'; text: string; ignoreCase?: boolean }
  | { kind: 'notContains'; text: string; ignoreCase?: boolean };

export type NarrowStep =
  | { kind: 'after'; text: string; ignoreCase?: boolean }
  | { kind: 'before'; text: string; ignoreCase?: boolean }
  | { kind: 'between'; text: string; until: string; ignoreCase?: boolean }
  | { kind: 'wordAfter'; text: string; ignoreCase?: boolean }
  | { kind: 'field'; n: number; sep: Separator }
  | { kind: 'word'; n: number }
  | { kind: 'number'; n: number };

export interface ReadStep {
  kind: 'read';
  as: ReadAs;
  /** `digits`: how many (1–32). */
  digits?: number;
  /** `number`: also an exponent (`1.5e-3`); default false, so a plain number is `-?\d+(?:\.\d+)?`. */
  exponent?: boolean;
}

export type Step = LineStep | NarrowStep | ReadStep;
export type StepKind = Step['kind'];

/** A capture built of steps: one value. */
export interface StepCapture {
  steps: readonly Step[];
  /** The value's name: the regex group and the column. */
  name: string;
  unit?: string;
  mods?: readonly ValueMod[];
}

export const LINE_KINDS: ReadonlySet<StepKind> = new Set(['contains', 'startsWith', 'notContains']);
/** Narrowing steps that look for a text: the first of them on a line looks for the first place that works. */
export const FINDS: ReadonlySet<StepKind> = new Set(['after', 'between', 'wordAfter']);

// --- limits (D529) -------------------------------------------------------------------------------------------------
export const MAX_STEPS = 12;
export const MAX_STEP_TEXT = 64;
export const MAX_COUNT = 64;
export const MAX_DIGITS = 32;
export const MAX_NAME = 32;
export const MAX_UNIT = 16;
/** The longest regex steps may compile to (loggerCheck.ts's MAX_PATTERN). */
export const MAX_COMPILED = 1024;

// --- shared helpers ------------------------------------------------------------------------------------------------

const WS = /\s/;
export const isWs = (c: string): boolean => WS.test(c);
/** Word separators: white space and `,` `;` `|`. */
export const isWordSep = (c: string): boolean => c === ',' || c === ';' || c === '|' || WS.test(c);

/**
 * The characters a text's character `ch` matches (D508): itself, and with `ignoreCase` its lower and upper case when
 * each is one UTF-16 unit. The compile writes these as a class (`[tT]`, no `i` flag or `(?i:)`, which V8 12 lacks).
 */
export function variants(ch: string, ignoreCase: boolean | undefined): string {
  if (!ignoreCase) return ch;
  let out = ch;
  const lo = ch.toLowerCase();
  const up = ch.toUpperCase();
  if (lo.length === 1 && !out.includes(lo)) out += lo;
  if (up.length === 1 && !out.includes(up)) out += up;
  return out;
}

/** Whether `text` is on `line` at `i`. */
export function litAt(line: string, i: number, text: string, ignoreCase: boolean | undefined): boolean {
  if (i < 0 || i + text.length > line.length) return false;
  if (!ignoreCase) return line.startsWith(text, i);
  for (let k = 0; k < text.length; k++) if (!variants(text[k], true).includes(line[i + k])) return false;
  return true;
}

/** The first place of `text` on `line` at or after `from`, −1 when none. */
export function findLit(line: string, text: string, ignoreCase: boolean | undefined, from: number): number {
  if (!ignoreCase) return line.indexOf(text, from);
  for (let i = Math.max(0, from); i + text.length <= line.length; i++) if (litAt(line, i, text, true)) return i;
  return -1;
}

/** The plain regex of a read (no guards): the interpreter tests a part against it whole. */
export function readPattern(r: ReadStep): string {
  switch (r.as) {
    case 'number':
      return String.raw`-?\d+(?:\.\d+)?` + (r.exponent ? String.raw`(?:[eE][-+]?\d+)?` : '');
    case 'integer':
      return String.raw`-?\d+`;
    case 'digits':
      return String.raw`\d{${r.digits ?? 1}}`;
    case 'hex':
      return '(?:0[xX])?[0-9a-fA-F]+';
    case 'binary':
      return '(?:0[bB])?[01]+';
    case 'time':
      return String.raw`\d+:\d\d:\d\d(?:\.\d+)?`;
    case 'text':
      return String.raw`[\s\S]*`;
  }
}

/** A number that stands alone, read at a place (sticky). */
export const NUMBER_TOKEN = /[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/y;
/** A number does not start right after one of these. */
export const NOT_BEFORE_NUMBER = /[\w.+-]/;

/** The steps in their three parts (checkSteps has checked their order). */
export function partsOf(steps: readonly Step[]): { lines: LineStep[]; narrow: NarrowStep[]; read: ReadStep | null } {
  const lines: LineStep[] = [];
  const narrow: NarrowStep[] = [];
  let read: ReadStep | null = null;
  for (const s of steps) {
    if (s.kind === 'read') read = s;
    else if (LINE_KINDS.has(s.kind)) lines.push(s as LineStep);
    else narrow.push(s as NarrowStep);
  }
  return { lines, narrow, read };
}

/** Whether the first narrowing step looks for the first place on the line that works (see the head). */
export function firstFinds(narrow: readonly NarrowStep[]): boolean {
  return narrow.length > 0 && FINDS.has(narrow[0].kind);
}

// --- the check of steps from outside (D529) ------------------------------------------------------------------------

/** Why steps were refused: a word key of lib/ui/i18n/serialCapture.ts and its values. */
export interface StepsProblem {
  key: string;
  params: Record<string, string | number>;
}

export type CheckedSteps<T> = { value: T; problem?: undefined } | { value?: undefined; problem: StepsProblem };

class Refused extends Error {
  constructor(readonly key: string, readonly params: Record<string, string | number> = {}) {
    super(key);
  }
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const P = 'serialCapture.err.';
const RESERVED = new Set(['time', 'deviceTime', 'device_time', 'source', 'line', 'sent', 'devtime', 'port']);
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

function str(x: unknown, what: string, at: number, empty = false): string {
  if (typeof x !== 'string' || (!empty && x === '')) throw new Refused(`${P}text`, { step: at, what });
  if (x.length > MAX_STEP_TEXT) throw new Refused(`${P}long`, { step: at, max: MAX_STEP_TEXT });
  return x;
}

function count(x: unknown, at: number, max: number): number {
  if (!Number.isInteger(x) || (x as number) < 1 || (x as number) > max) throw new Refused(`${P}count`, { step: at, max });
  return x as number;
}

function step(x: unknown, at: number): Step {
  if (!isObj(x)) throw new Refused(`${P}shape`, { step: at });
  const ic = x.ignoreCase === true ? { ignoreCase: true } : {};
  switch (x.kind) {
    case 'contains':
    case 'startsWith':
    case 'notContains':
    case 'after':
    case 'before':
    case 'wordAfter':
      return { kind: x.kind, text: str(x.text, 'text', at), ...ic };
    case 'between':
      return { kind: 'between', text: str(x.text, 'text', at), until: str(x.until, 'until', at), ...ic };
    case 'field':
      if (!SEPARATORS.includes(x.sep as Separator)) throw new Refused(`${P}sep`, { step: at });
      return { kind: 'field', n: count(x.n, at, MAX_COUNT), sep: x.sep as Separator };
    case 'word':
    case 'number':
      return { kind: x.kind, n: count(x.n, at, MAX_COUNT) };
    case 'read': {
      if (!READS.includes(x.as as ReadAs)) throw new Refused(`${P}read`, { step: at });
      const r: ReadStep = { kind: 'read', as: x.as as ReadAs };
      if (r.as === 'digits') r.digits = count(x.digits, at, MAX_DIGITS);
      if (r.as === 'number' && x.exponent === true) r.exponent = true;
      return r;
    }
  }
  throw new Refused(`${P}kind`, { step: at });
}

/** Steps in order: which lines first, a read last, nothing after a number. Throws Refused. */
function order(steps: readonly Step[]): void {
  let narrowed = false;
  steps.forEach((s, i) => {
    const at = i + 1;
    if (LINE_KINDS.has(s.kind)) {
      if (narrowed) throw new Refused(`${P}linesFirst`, { step: at });
    } else narrowed = true;
    if (s.kind === 'read' && i !== steps.length - 1) throw new Refused(`${P}readLast`, { step: at });
    if (s.kind === 'number' && i !== steps.length - 1) throw new Refused(`${P}numberLast`, { step: at });
  });
}

function catching<T>(f: () => T): CheckedSteps<T> {
  try {
    return { value: f() };
  } catch (e) {
    if (e instanceof Refused) return { problem: { key: e.key, params: e.params } };
    throw e;
  }
}

/** Why one modifier is not one (modsCheck.ts's cleanMod has the rules). */
function modProblem(x: unknown): StepsProblem {
  const m = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  const n = (v: unknown, nonzero = false): boolean => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e300 && !(nonzero && v === 0);
  const t = (v: unknown, empty = false): StepsProblem | null =>
    typeof v !== 'string' || (!empty && v === '') ? { key: `${P}text`, params: { step: 0, what: 'mod' } } : v.length > MAX_MOD_TEXT ? { key: `${P}long`, params: { step: 0, max: MAX_MOD_TEXT } } : null;
  switch (m.kind) {
    case 'replace':
      return t(m.find) ?? t(m.with, true) ?? { key: `${P}mod`, params: {} };
    case 'scale': {
      const what = !n(m.factor) ? 'factor' : m.div !== undefined && !n(m.div, true) ? 'div' : 'offset';
      return { key: `${P}modNumber`, params: { what } };
    }
    case 'words':
      return { key: `${P}words`, params: { max: MAX_WORDS } };
    case 'decimals':
      return { key: `${P}places`, params: { max: MAX_PLACES } };
  }
  return { key: `${P}mod`, params: {} };
}

/** Modifiers from outside, rebuilt from known parts only (unknown fields dropped), or why they were refused. */
export function checkMods(x: unknown): CheckedSteps<ValueMod[]> {
  const value = cleanMods(x);
  if (value !== null) return { value };
  if (!Array.isArray(x)) return { problem: { key: `${P}mod`, params: {} } };
  if (x.length > MAX_MODS) return { problem: { key: `${P}manyMods`, params: { max: MAX_MODS } } };
  return { problem: modProblem(x.find((m) => cleanMod(m) === null)) };
}

/** The value's name: a regex group name that is not one of a logger's own columns. */
export function nameProblem(name: unknown): StepsProblem | null {
  if (typeof name !== 'string' || !NAME.test(name) || name.length > MAX_NAME) return { key: `${P}name`, params: { max: MAX_NAME } };
  if (RESERVED.has(name)) return { key: `${P}reserved`, params: { name } };
  return null;
}

/**
 * A step capture from outside (a session, a link, the builder), rebuilt from known parts only, in order, within the
 * limits, and compiled: `compile` is compileSteps (passed in so this file does not load the compiler).
 */
export function checkSteps(x: unknown, compile: (c: StepCapture) => string): CheckedSteps<StepCapture> {
  return catching(() => {
    if (!isObj(x) || !Array.isArray(x.steps)) throw new Refused(`${P}shape`, { step: 0 });
    if (x.steps.length > MAX_STEPS) throw new Refused(`${P}manySteps`, { max: MAX_STEPS });
    const steps = x.steps.map((s, i) => step(s, i + 1));
    order(steps);
    const bad = nameProblem(x.name);
    if (bad) throw new Refused(bad.key, bad.params);
    const out: StepCapture = { steps, name: x.name as string };
    if (x.unit !== undefined && x.unit !== '') {
      if (typeof x.unit !== 'string' || x.unit.length > MAX_UNIT) throw new Refused(`${P}unit`, { max: MAX_UNIT });
      out.unit = x.unit;
    }
    if (x.mods !== undefined) {
      const m = checkMods(x.mods);
      if (m.problem) throw new Refused(m.problem.key, m.problem.params);
      if (m.value.length > 0) out.mods = m.value;
    }
    if (compile(out).length > MAX_COMPILED) throw new Refused(`${P}tooLong`, { max: MAX_COMPILED });
    return out;
  });
}

// --- words (D530) --------------------------------------------------------------------------------------------------

/** A translate function: a word key and its values to text (the page's `t`). */
export type Words = (key: string, vars?: Record<string, string | number>) => string;

const SEP_KEY: Record<Separator, string> = { ',': 'comma', ';': 'semicolon', '\t': 'tab', ' ': 'space', '|': 'bar' };

/** One step as a word key and its values; `sep` and `ignoreCase` are worded by `stepText`. */
export function stepWords(s: Step): StepsProblem {
  const k = 'serialCapture.step.';
  switch (s.kind) {
    case 'between':
      return { key: `${k}between`, params: { text: s.text, until: s.until } };
    case 'field':
      return { key: `${k}field`, params: { n: s.n, sep: `serialCapture.sep.${SEP_KEY[s.sep]}` } };
    case 'word':
    case 'number':
      return { key: `${k}${s.kind}`, params: { n: s.n } };
    case 'read':
      return { key: `${k}read.${s.as === 'number' && s.exponent ? 'numberExp' : s.as}`, params: s.as === 'digits' ? { n: s.digits ?? 1 } : {} };
    default:
      return { key: `${k}${s.kind}`, params: { text: s.text } };
  }
}

/** One step in words. */
export function stepText(s: Step, t: Words): string {
  const w = stepWords(s);
  const params = { ...w.params };
  if (typeof params.sep === 'string') params.sep = t(params.sep);
  const text = t(w.key, params);
  return 'ignoreCase' in s && s.ignoreCase ? `${text} ${t('serialCapture.step.anyCase')}` : text;
}

/** One modifier as a word key and its values. */
export function modWords(m: ValueMod): StepsProblem {
  const k = 'serialCapture.mod.';
  switch (m.kind) {
    case 'replace':
      return { key: `${k}replace`, params: { find: m.find, with: m.with } };
    case 'scale':
      return { key: `${k}scale`, params: { factor: m.factor, div: m.div ?? 1, offset: m.offset ?? 0 } };
    case 'words':
      return { key: `${k}words`, params: { list: m.words.map((w) => `${w.text} → ${w.value}`).join(', ') } };
    case 'decimals':
      return { key: `${k}decimals`, params: { n: m.places } };
    default:
      return { key: `${k}${m.kind}`, params: {} };
  }
}

/** A step capture read as sentences, one per step, then the value (for the builder's summary and the Guide). */
export function stepsWords(c: StepCapture, t: Words): string[] {
  const out = c.steps.map((s) => stepText(s, t));
  if (!c.steps.some((s) => s.kind === 'read' || s.kind === 'number')) out.push(t('serialCapture.step.read.text'));
  let value = t(c.unit ? 'serialCapture.step.valueUnit' : 'serialCapture.step.value', { name: c.name, unit: c.unit ?? '' });
  if (c.mods && c.mods.length > 0) value += ` ${t('serialCapture.step.then', { mods: c.mods.map((m) => { const w = modWords(m); return t(w.key, w.params); }).join(', ') })}`;
  out.push(value);
  return out;
}
