// "Log this value" (ux.md, D26, D46): a rule proposed from a value selected on a line. The selection grows to the
// whole number (or word) under it; the text around it in its field (between `,` `;` `|` or TAB) is kept as it is,
// with numbers that stand alone generalised, and the value becomes a named group: `T1 31.25 C` with 31.25 selected
// gives `T1 (?<temp>-?\d+(?:\.\d+)?) C`. If the rule would find an earlier place on the line first, more of the
// line before the value is taken in until it finds the selected one. The name comes from a label (`hum:`, `temp=`),
// else a known unit (C → temp, Hz → freq), else the word before, else the word after, else the value's position.
// suggestValues recognises lines of numbers and `name:value` pairs (D26) and proposes a values capture. V1a (D527):
// suggestSteps proposes the same value as steps (steps.ts) instead of a regex.

import { readValues } from './capture';
import type { Separator, Step } from './steps';
import { runSteps } from './stepsRun';
import { escapeRegExp } from '../../logging/text';

export interface RuleSuggestion {
  /** Regex source with one named group. */
  pattern: string;
  name: string;
  /** The value as on the line and its span (UTF-16 offsets). */
  value: string;
  start: number;
  end: number;
  /** Columns for a CSV logger of it. */
  columns: string[];
  /** S6c1 (D281): the value's unit as the line writes it after the number, in the tile's form (`C` → `°C`); '' when none. */
  unit: string;
}

export interface ValuesSuggestion {
  /** Column names: the labels, `v1`, `v2`… for unlabelled values. */
  names: string[];
  labelled: boolean;
  /** Lines (of those given) that are lines of values. */
  lines: number;
}

const NUM_FIND = /[-+]?0[xX][0-9a-fA-F]+|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
const DEC = String.raw`-?\d+(?:\.\d+)?`;
const DEC_EXP = String.raw`-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?`;
const HEX = '0[xX][0-9a-fA-F]+';
const DELIM = /[,;|\t]/;
const RESERVED = new Set(['time', 'deviceTime', 'device_time', 'source', 'line', 'sent']);

const UNITS: ReadonlyArray<[RegExp, string]> = [
  [/^(?:°?[CFK]|deg[CF]?|℃)$/, 'temp'],
  [/^[µumkM]?V$/, 'voltage'],
  [/^[µumkn]?A$/, 'current'],
  [/^[kMG]?Hz$/, 'freq'],
  [/^[µumkM]?W$/, 'power'],
  [/^(?:[hk]?Pa|m?bar|psi)$/, 'press'],
  [/^(?:%RH|%rh|RH)$/, 'hum'],
  [/^%$/, 'percent'],
  [/^dB[mV]?$/, 'level'],
  [/^[kM]?(?:Ω|ohms?)$/, 'resistance'],
  [/^rpm$/i, 'speed'],
  [/^(?:[µumn]?s|sec)$/, 'duration'],
];

/**
 * S6c1 (D281): a unit word after a value, in the form a tile shows (`C`, `degC`, `℃` → `°C`; `ohm` → `Ω`; `u` → `µ`);
 * '' when the word is not a known unit. Only the word right after the number counts (`31.25 C`, `25MHz`).
 */
export function unitOf(word: string): string {
  const w = word.trim();
  if (/^(?:°?C|degC|℃)$/.test(w)) return '°C';
  if (/^(?:°F|degF|℉)$/.test(w) || w === 'F') return '°F';
  if (w === 'K') return 'K';
  if (/^%(?:RH|rh)?$/.test(w) || w === 'RH') return '%';
  let m = /^([µumkMGn]?)(V|A|W|Hz|s)$/.exec(w);
  if (m) return `${m[1] === 'u' ? 'µ' : m[1]}${m[2]}`;
  m = /^([kM]?)(?:Ω|ohms?)$/.exec(w);
  if (m) return `${m[1]}Ω`;
  if (/^(?:[hk]?Pa|m?bar|psi|dB[mV]?|rpm|ppm|lux|lx)$/.test(w)) return w;
  return '';
}

const isWord = (c: number): boolean => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;

interface Token {
  start: number;
  end: number;
  kind: 'dec' | 'exp' | 'hex' | 'word';
}

/** Standalone numbers on a line (not part of a word such as `U10`). */
function numbers(line: string): Token[] {
  const out: Token[] = [];
  NUM_FIND.lastIndex = 0;
  for (let m = NUM_FIND.exec(line); m !== null; m = NUM_FIND.exec(line)) {
    let s = m.index;
    const e = s + m[0].length;
    const c0 = m[0].charCodeAt(0);
    // A sign right after a word is not a sign; digits right after a word are part of it (`U10`). Letters right
    // after a number are its unit (`25MHz`).
    if ((c0 === 45 || c0 === 43) && s > 0 && isWord(line.charCodeAt(s - 1))) s++;
    else if (s > 0 && isWord(line.charCodeAt(s - 1))) continue;
    if (s >= e) continue;
    const t = line.slice(s, e);
    out.push({ start: s, end: e, kind: /^[-+]?0[xX]/.test(t) ? 'hex' : /[eE]/.test(t) ? 'exp' : 'dec' });
  }
  return out;
}

/** Literal text with standalone numbers generalised. */
function generalise(text: string): string {
  let out = '';
  let at = 0;
  for (const t of numbers(text)) {
    out += escapeRegExp(text.slice(at, t.start)) + (t.kind === 'hex' ? HEX : `(?:${t.kind === 'exp' ? DEC_EXP : DEC})`);
    at = t.end;
  }
  return out + escapeRegExp(text.slice(at));
}

function identifier(s: string): string {
  let id = s.toLowerCase().replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '');
  if (id === '') return '';
  if (/^\d/.test(id)) id = `v${id}`;
  return RESERVED.has(id) ? `${id}_value` : id;
}

function nameFor(prefix: string, suffix: string, position: number): string {
  const label = /([A-Za-z_][\w.-]*)\s*[:=]\s*$/.exec(prefix);
  if (label) return identifier(label[1]);
  const unit = /^\s*([^\s\d(),;]+)/.exec(suffix);
  if (unit) for (const [re, name] of UNITS) if (re.test(unit[1])) return name;
  const before = /([A-Za-z_]\w*)\s*$/.exec(prefix);
  if (before) return identifier(before[1]);
  const after = unit ? /^[A-Za-z_]\w*/.exec(unit[1]) : null;
  if (after) return identifier(after[0]);
  return `v${position}`;
}

/** The value selected at [start, end) of `line`, grown to its number or word, with its field and the name and unit
 * the line suggests; null when nothing usable is selected. */
function selected(line: string, start: number, end: number): { tok: Token; value: string; segStart: number; segEnd: number; name: string; unit: string } | null {
  const caret = start >= end;
  while (start < end && /\s/.test(line[start])) start++;
  while (end > start && /\s/.test(line[end - 1])) end--;
  if (!caret && start >= end) return null;
  const nums = numbers(line);
  let tok: Token | undefined = nums.find((t) => t.start < Math.max(end, start + 1) && t.end > start);
  let position = 0;
  if (tok) position = nums.indexOf(tok) + 1;
  else {
    let s = start;
    let e = Math.max(end, start + 1);
    while (s > 0 && !/[\s,;|]/.test(line[s - 1])) s--;
    while (e < line.length && !/[\s,;|]/.test(line[e])) e++;
    if (s >= e || /^[\s,;|]*$/.test(line.slice(s, e))) return null;
    tok = { start: s, end: e, kind: 'word' };
  }
  const value = line.slice(tok.start, tok.end);
  let segStart = tok.start;
  while (segStart > 0 && !DELIM.test(line[segStart - 1])) segStart--;
  while (segStart < tok.start && /\s/.test(line[segStart])) segStart++;
  let segEnd = tok.end;
  while (segEnd < line.length && !DELIM.test(line[segEnd])) segEnd++;
  while (segEnd > tok.end && /\s/.test(line[segEnd - 1])) segEnd--;
  const suffix = line.slice(tok.end, segEnd);
  const name = nameFor(line.slice(segStart, tok.start), suffix, position);
  const unitWord = tok.kind === 'word' ? null : UNIT_AFTER.exec(suffix);
  return { tok, value, segStart, segEnd, name, unit: unitWord ? unitOf(unitWord[1]) : '' };
}

const UNIT_AFTER = /^\s?([^\s\d(),;:=|]+)(?=$|[\s,;|)])/;

/** A rule for the value selected at [start, end) of `line`; null when nothing usable is selected. */
export function suggestRule(line: string, start: number, end: number): RuleSuggestion | null {
  const sel = selected(line, start, end);
  if (sel === null) return null;
  const { tok, value, name, unit, segEnd } = sel;
  let { segStart } = sel;
  const suffix = line.slice(tok.end, segEnd);
  const group = `(?<${name}>${tok.kind === 'word' ? (/^\w+$/.test(value) ? '\\w+' : '[^\\s,;|]+') : tok.kind === 'hex' ? HEX : tok.kind === 'exp' ? DEC_EXP : DEC})`;
  const tail = generalise(suffix);
  for (;;) {
    let pattern = generalise(line.slice(segStart, tok.start)) + group + tail;
    let ok = false;
    try {
      const m = new RegExp(pattern, 'd').exec(line) as (RegExpExecArray & { indices?: { groups?: Record<string, [number, number]> } }) | null;
      ok = !!m && m.indices?.groups?.[name]?.[0] === tok.start;
    } catch {
      return null;
    }
    if (ok) return { pattern, name, value, start: tok.start, end: tok.end, columns: ['time', name], unit };
    if (segStart === 0) {
      pattern = `^${pattern}`;
      return { pattern, name, value, start: tok.start, end: tok.end, columns: ['time', name], unit };
    }
    segStart--;
    while (segStart > 0 && !DELIM.test(line[segStart - 1])) segStart--;
  }
}

/** V1a (D527): steps proposed from a value clicked on a line, with the name and unit the line suggests. */
export interface StepsSuggestion {
  steps: Step[];
  name: string;
  unit: string;
  /** The value as on the line and its span. */
  value: string;
  start: number;
  end: number;
}

const WORD_SEP = /[\s,;|]/;

/**
 * Steps for the value selected at [start, end) of `line` (V1a, D527): the same value, name and unit as suggestRule,
 * as steps a person reads. In order of preference, the first whose steps find the selected value on its line:
 * the text before it in its field and a unit after it (`T1 31.25 C` → between `T1 ` and ` C`), the label before a
 * whole word (`temp=21.4,` → the word after `temp=`), the text before it and the character after it; its field
 * (`$GPGGA,…,4807.038,N` → lines that start with `$GPGGA,`, field 3 split by `,`); its place among the numbers on
 * the line. Each number is read as a number (with an exponent when it has one) or a hex number; a word as text.
 * Null when nothing usable is selected or no steps find it.
 */
export function suggestSteps(line: string, start: number, end: number): StepsSuggestion | null {
  const sel = selected(line, start, end);
  if (sel === null) return null;
  const { tok, value, segStart, segEnd, name, unit } = sel;
  const read: Step[] = tok.kind === 'word' ? [] : [tok.kind === 'hex' ? { kind: 'read', as: 'hex' } : tok.kind === 'exp' ? { kind: 'read', as: 'number', exponent: true } : { kind: 'read', as: 'number' }];
  const out = (steps: Step[]): StepsSuggestion | null => {
    const r = runSteps(steps, line);
    return r.start === tok.start && r.end === tok.end ? { steps, name, unit, value, start: tok.start, end: tok.end } : null;
  };
  const tries: Step[][] = [];
  // The text before it: from the last word before it in its field, then from earlier words on the line (words as
  // the word step counts them: separated by white space and , ; |).
  const suffix = line.slice(tok.end, segEnd);
  const unitWord = tok.kind === 'word' ? null : UNIT_AFTER.exec(suffix);
  const whole = tok.end === line.length || WORD_SEP.test(line[tok.end]);
  const froms: number[] = [];
  for (let i = tok.start; i > 0 && froms.length < 4; ) {
    while (i > 0 && WORD_SEP.test(line[i - 1])) i--;
    while (i > 0 && !WORD_SEP.test(line[i - 1])) i--;
    if (i < segStart && froms.length === 0) break;
    froms.push(i);
  }
  for (const from of froms) {
    const label = line.slice(from, tok.start);
    if (label.trim() === '') continue;
    if (unitWord && unit !== '') tries.push([{ kind: 'between', text: label, until: suffix.slice(0, unitWord[0].length) }, ...read]);
    else if (whole) tries.push([{ kind: 'wordAfter', text: label.trimEnd() }, ...read]);
    else tries.push([{ kind: 'between', text: label, until: line[tok.end] }, ...read]);
  }
  // Its field.
  let fs = tok.start;
  while (fs > 0 && !DELIM.test(line[fs - 1])) fs--;
  let fe = tok.end;
  while (fe < line.length && !DELIM.test(line[fe])) fe++;
  if (line.slice(fs, fe) === value && (fs > 0 || fe < line.length)) {
    const sep = (fs > 0 ? line[fs - 1] : line[fe]) as Separator;
    let n = 1;
    for (let i = line.indexOf(sep); i >= 0 && i < fs; i = line.indexOf(sep, i + 1)) n++;
    const head = line.slice(0, line.indexOf(sep));
    const lines: Step[] = n > 1 && head !== '' && !/^[-+.\d\s]*$/.test(head) ? [{ kind: 'startsWith', text: head + sep }] : [];
    if (n <= 64) tries.push([...lines, { kind: 'field', n, sep }, ...read]);
  }
  for (const steps of tries) {
    const s = out(steps);
    if (s) return s;
  }
  // Its place among the numbers on the line.
  if (tok.kind !== 'word') {
    for (let n = 1; n <= 64; n++) {
      const r = runSteps([{ kind: 'number', n }], line);
      if (r.value === null || r.start > tok.start) break;
      const s = out([{ kind: 'number', n }]);
      if (s) return s;
    }
  }
  return null;
}

/** A values capture (D26) when at least half of the non-empty lines are lines of values; null otherwise. */
export function suggestValues(lines: readonly string[]): ValuesSuggestion | null {
  const labels: string[] = [];
  const values: string[] = [];
  const names: string[] = [];
  const seen = new Set<string>();
  let used = 0;
  let count = 0;
  let labelled = false;
  for (const line of lines) {
    if (line.trim() === '') continue;
    used++;
    const n = readValues(line, labels, values);
    if (n <= 0) continue;
    count++;
    for (let k = 0; k < n; k++) {
      const name = labels[k] || `v${k + 1}`;
      if (labels[k]) labelled = true;
      if (!seen.has(name)) {
        seen.add(name);
        names.push(name);
      }
    }
  }
  if (count === 0 || count * 2 < used) return null;
  return { names, labelled, lines: count };
}
