// V3a (R24–R27, D502, D503, D508; D580–D589; shared since L9b): the capture builder's logic, framework-free and loaded
// with the builder (components/Logging/CaptureBuilder.tsx): which step kinds fit at a place (D520's order), a new step of a kind, the
// capture a value clicked in the terminal suggests (V1a's suggestSteps, the list's own when it has the same steps),
// an example made a capture of the list (V5a), the capture as the engine runs it (with its modifiers: mods.ts is loaded
// here), its value and spans on a line, a marker for the terminal's rows, "Edit" (steps → a hand-written regex) and
// Apply: the capture checked, its renamed values carried to the loggers (renameInLists), put in the list. What else of a
// tool shows values follows the `renames` Apply gives (the serial monitor's tiles: lib/serial/page/captureApply.ts).

import '../mods';
import { createCapture, type Capture, type CaptureSpec, type ColumnSpec } from '../capture';
import { Rule } from '../rule';
import { checkSteps, LINE_KINDS, type Step, type StepKind, type StepsProblem } from '../steps';
import { compilePattern, compileSteps } from '../stepsCompile';
import { runSteps, type StepRun } from '../stepsRun';
import { suggestRule, suggestSteps } from '../suggest';
import { readValueSpans } from '../valueSpans';
import { checkListCapture, renameInLists, uniqueValueName } from './captureCheck';
import {
  captureValues, MAX_LIST_CAPTURES, MAX_LIST_VALUES, newCaptureId, regexColumns, valuesOf,
  type ListCapture, type ListParts, type RegexListCapture, type StepsListCapture,
} from './captureList';
import { pickCaptures } from './capturePlan';
import type { CaptureExample } from './captureExamples';

export { compilePattern, compileSteps, runSteps, checkSteps };
export type { StepRun };

/** Every step kind, in the menus' order (feedback-2.md's table). */
export const STEP_KINDS: readonly StepKind[] = ['contains', 'startsWith', 'notContains', 'after', 'before', 'between', 'wordAfter', 'field', 'word', 'number', 'read'];

/** 0: which lines; 1: narrow it down; 2: the value itself (a read or a number), last. */
export const phaseOf = (k: StepKind): number => (LINE_KINDS.has(k) ? 0 : k === 'read' || k === 'number' ? 2 : 1);

/** D520's order: which-lines steps, then narrowing steps, then at most one read or number, last. */
export function orderOk(kinds: readonly StepKind[]): boolean {
  let last = 0;
  for (const k of kinds) {
    const p = phaseOf(k);
    if (last === 2 || p < last) return false;
    last = p;
  }
  return true;
}

/** The kinds step `i` may be changed to, keeping the order of the others. */
export function kindsAt(steps: readonly Step[], i: number): StepKind[] {
  const ks = steps.map((s) => s.kind);
  return STEP_KINDS.filter((k) => {
    ks[i] = k;
    return orderOk(ks);
  });
}

/** "+ Add a step": each kind with the place it goes: the end when it fits there, else the latest place it fits. */
export function addable(steps: readonly Step[]): { kind: StepKind; at: number }[] {
  const ks = steps.map((s) => s.kind);
  const out: { kind: StepKind; at: number }[] = [];
  for (const k of STEP_KINDS) {
    for (let at = ks.length; at >= 0; at--) {
      const next = [...ks.slice(0, at), k, ...ks.slice(at)];
      if (orderOk(next)) {
        out.push({ kind: k, at });
        break;
      }
    }
  }
  return out;
}

/** A new step of a kind; a text step keeps the texts and the case choice of the step it replaces. */
export function newStep(kind: StepKind, from?: Step): Step {
  const text = from && 'text' in from ? from.text : '';
  const ic = from && 'ignoreCase' in from && from.ignoreCase ? { ignoreCase: true } : {};
  switch (kind) {
    case 'between':
      return { kind, text, until: from?.kind === 'between' ? from.until : '', ...ic };
    case 'field':
      return { kind, n: 1, sep: ',' };
    case 'word':
    case 'number':
      return { kind, n: from && 'n' in from ? from.n : 1 };
    case 'read':
      return { kind, as: 'number' };
    default:
      return { kind, text, ...ic };
  }
}

/** Move a step up (−1) or down (+1) when the order allows it; null when it does not. */
export function moveStep(steps: readonly Step[], i: number, d: -1 | 1): Step[] | null {
  const j = i + d;
  if (j < 0 || j >= steps.length) return null;
  const out = [...steps];
  [out[i], out[j]] = [out[j], out[i]];
  return orderOk(out.map((s) => s.kind)) ? out : null;
}

/** The step a problem of checkSteps is about (0-based), or −1 (the name, the unit, the modifiers, the whole). */
export const problemStep = (p: StepsProblem): number => (typeof p.params.step === 'number' && p.params.step > 0 ? p.params.step - 1 : -1);

// --- making a capture ----------------------------------------------------------------------------------------------

const taken = (list: readonly ListCapture[], but?: string): Set<string> => new Set(valuesOf(list.filter((c) => c.id !== but)).map((v) => v.name));

/** A new empty capture (steps, no name yet). */
export const emptyCapture = (list: readonly ListCapture[]): StepsListCapture => ({ id: newCaptureId(list), kind: 'steps', steps: [], name: '' });

/**
 * "Capture this value" (D581): the steps V1a's suggestSteps proposes for the value at [start, end) of `line` as a new
 * capture with a free name, or the list's own capture with the same steps; a regex (suggestRule) when no steps find it;
 * null when the click is on no value.
 */
export function suggestedCapture(list: readonly ListCapture[], line: string, start: number, end: number): { capture: ListCapture; isNew: boolean } | null {
  const st = suggestSteps(line, start, end);
  if (st) {
    const key = JSON.stringify(st.steps);
    const same = list.find((x): x is StepsListCapture => x.kind === 'steps' && JSON.stringify(x.steps) === key);
    if (same) return { capture: same, isNew: false };
    return { capture: { id: newCaptureId(list), kind: 'steps', steps: st.steps, name: uniqueValueName(st.name, taken(list)), ...(st.unit ? { unit: st.unit } : {}) }, isNew: true };
  }
  const r = suggestRule(line, start, end);
  if (!r) return null;
  const name = uniqueValueName(r.name, taken(list));
  return { capture: { id: newCaptureId(list), kind: 'regex', pattern: r.pattern, columns: [{ name, group: r.name, ...(r.unit ? { unit: r.unit } : {}) }] }, isNew: true };
}

/** An example (V5a, D620) as a capture of the list with `id`, each value name made free in the list. */
export function exampleCapture(list: readonly ListCapture[], ex: CaptureExample, id: string): ListCapture {
  const t = taken(list, id);
  const free = (n: string): string => {
    const f = uniqueValueName(n, t);
    t.add(f);
    return f;
  };
  const c = ex.capture;
  if (c.kind === 'steps') return { ...c, id, name: free(c.name) };
  return { ...c, id, values: c.values.map((v) => ({ ...v, label: v.label ?? v.name, name: free(v.name) })) };
}

/** "Edit" (D583): steps turned into the hand-written regex they compile to, with the value's unit, read and modifiers. */
export function toRegex(c: StepsListCapture): RegexListCapture {
  const spec = compileSteps(c);
  return { id: c.id, kind: 'regex', pattern: spec.pattern, columns: (spec.columns ?? []).map((col) => ({ ...col })) as ColumnSpec[] };
}

/** A regex capture's columns written out (the named groups, or g1…), each with its group, so the builder can edit them. */
export function regexWithColumns(c: RegexListCapture): RegexListCapture {
  const old = c.columns ?? [];
  const cols = regexColumns(c.pattern);
  if (cols.length === 0) return { ...c, columns: old.length > 0 ? [...old] : undefined };
  return {
    ...c,
    columns: cols.map((col) => {
      // a named group by its name (as the engine reads `group`), g1… and the whole match by number
      const group = typeof col.group === 'number' && col.name !== `g${col.group}` && col.name !== 'match' ? col.name : col.group;
      const was = old.find((o) => String(o.group ?? o.name) === String(group));
      return was ? { ...was, group } : { ...col, group };
    }),
  };
}

// --- running it ----------------------------------------------------------------------------------------------------

/** The capture as the engine runs it (the worker's spec, modifiers included), or null when it does not compile. */
export function engineSpec(c: ListCapture): CaptureSpec | null {
  try {
    const picks = captureValues(c).map((v) => ({ value: v.name, header: v.name }));
    if (picks.length === 0) return null;
    return pickCaptures([c], picks, compileSteps).captures[0] ?? null;
  } catch {
    return null;
  }
}

export interface ValueSpan {
  name: string;
  start: number;
  end: number;
}

/** What the capture gives on a line: each value's text and number (after reads and modifiers) and where it is. */
export interface LineValues {
  ok: boolean;
  values: { name: string; unit: string; text: string; num: number }[];
  spans: ValueSpan[];
}


/** A RegExp with indices finding the values of a steps or regex capture; group names to value names. */
export function spanRegex(c: Exclude<ListCapture, { kind: 'pairs' }>): { re: RegExp; groups: { group: string | number; name: string }[] } | null {
  try {
    const pattern = c.kind === 'steps' ? compilePattern(c) : c.pattern;
    const cols = c.kind === 'steps' ? [{ group: c.name, name: c.name }] : regexColumns(c.pattern, c.columns).map((col) => ({ group: col.group ?? col.name, name: col.name }));
    const flags = c.kind === 'regex' && c.caseSensitive === false ? 'di' : 'd';
    return { re: new RegExp(pattern, flags), groups: cols };
  } catch {
    return null;
  }
}

type Indexed = RegExpExecArray & { indices?: ([number, number] | undefined)[] & { groups?: Record<string, [number, number] | undefined> } };

/** The value spans of `re` on a line: flat [start, end, start, end…], at most `max` pairs. */
export function spansOn(s: { re: RegExp; groups: { group: string | number; name: string }[] }, text: string, out: ValueSpan[] = [], max = 16): ValueSpan[] {
  const { re, groups } = s;
  re.lastIndex = 0;
  for (let guard = 0; guard < max; guard++) {
    const m = re.exec(text) as Indexed | null;
    if (!m?.indices) break;
    for (const g of groups) {
      const at = typeof g.group === 'number' ? m.indices[g.group] : m.indices.groups?.[g.group];
      if (at && at[1] > at[0]) out.push({ name: g.name, start: at[0], end: at[1] });
    }
    if (!re.global) break;
    if (m[0].length === 0) re.lastIndex++;
  }
  return out;
}

/** Finds a capture's value spans on a line, pushed onto `out`. */
export type SpanFinder = (text: string, out: ValueSpan[]) => ValueSpan[];

/**
 * The finder of a capture's value spans. Steps and a regex: the capture's regex with indices. Pairs (BL628, D729): the
 * engine's own reading of the line with positions (`readValueSpans`), so a value is marked exactly when it is
 * captured: a value without a label (v1, v2…), none on a line that holds a word, the last of a label given twice.
 * A capture with lines of its own (BL666) marks nothing on the others.
 */
export function spanFinder(c: ListCapture): SpanFinder | null {
  const find = finderOf(c);
  if (!find || c.kind === 'steps' || !c.lines) return find;
  const rule = new Rule({ steps: c.lines });
  return (text, out) => (rule.test(text) ? find(text, out) : out);
}

function finderOf(c: ListCapture): SpanFinder | null {
  if (c.kind === 'pairs') {
    const names = new Map<string, string>();
    for (const v of c.values) names.set(v.label ?? v.name, v.name);
    const labels: string[] = [];
    const at: number[] = [];
    return (text, out) => {
      const n = readValueSpans(text, labels, at);
      const first = out.length;
      for (let k = 0; k < n; k++) {
        const name = names.get(labels[k] || `v${k + 1}`);
        if (name === undefined) continue;
        for (let j = first; j < out.length; j++) {
          if (out[j].name !== name) continue;
          out.splice(j, 1);
          break;
        }
        out.push({ name, start: at[2 * k], end: at[2 * k + 1] });
      }
      return out;
    };
  }
  const s = spanRegex(c);
  return s ? (text, out) => spansOn(s, text, out) : null;
}

/** A marker for the terminal's rows (D582): the value spans of a line as [start, end…], or null when it gives none. */
export function markerOf(c: ListCapture): ((text: string) => number[] | null) | null {
  const find = spanFinder(c);
  if (!find) return null;
  const sp: ValueSpan[] = [];
  return (text) => {
    if (sp.length !== 0) sp.length = 0;
    find(text, sp);
    if (sp.length === 0) return null;
    const out: number[] = [];
    for (const x of sp) out.push(x.start, x.end);
    return out;
  };
}

/** A runner of the capture on single lines (its engine capture and its span finder, made once). */
export interface LineRunner {
  run(text: string): LineValues;
}

export function lineRunner(c: ListCapture): LineRunner | null {
  const spec = engineSpec(c);
  if (!spec) return null;
  let cap: Capture;
  try {
    cap = createCapture(spec);
  } catch {
    return null;
  }
  const find = spanFinder(c);
  const units = captureValues(c);
  return {
    run(text: string): LineValues {
      let ok = false;
      try {
        ok = cap.exec(text);
      } catch {
        ok = false;
      }
      if (!ok) return { ok: false, values: [], spans: [] };
      const values = cap.columns.map((col, i) => ({ name: col.name, unit: units[i]?.unit ?? col.unit ?? '', text: cap.texts[i] ?? '', num: cap.nums[i] }));
      return { ok: values.some((v) => v.text !== ''), values, spans: find ? find(text, []) : [] };
    },
  };
}

// --- Apply (D580) --------------------------------------------------------------------------------------------------

export interface ApplyProblem {
  key: string;
  params: Record<string, string | number>;
}

/** What Apply made: the two lists, whether the capture is new in its list, and the values renamed ([from, to], in order). */
export interface Applied {
  value: ListParts;
  added: boolean;
  renames: readonly (readonly [from: string, to: string])[];
  problem?: undefined;
}

/**
 * The capture put in the list (D580): checked as a capture from outside would be, its value names free among the other
 * captures' values; a capture already in the list keeps its place, and a value renamed (same place among its values)
 * carries the loggers that pick it along (renameInLists, D553).
 */
export function applyInLists(parts: ListParts, c: ListCapture): Applied | { value?: undefined; problem: ApplyProblem } {
  const checked = checkListCapture(c, compilePattern);
  if (checked.problem) {
    const p = checked.problem;
    return { problem: p.key ? { key: p.key, params: p.params ?? {} } : { key: 'serialCapture.b.err.bad', params: { detail: p.detail } } };
  }
  const value = checked.value;
  const names = captureValues(value).map((v) => v.name);
  const others = taken(parts.captures, c.id);
  const clash = names.find((n) => others.has(n));
  if (clash) return { problem: { key: 'serialCapture.b.err.taken', params: { name: clash } } };
  const before = parts.captures.find((x) => x.id === c.id);
  if (!before) {
    if (parts.captures.length >= MAX_LIST_CAPTURES) return { problem: { key: 'serialCapture.b.err.full', params: { max: MAX_LIST_CAPTURES } } };
    if (valuesOf(parts.captures).length + names.length > MAX_LIST_VALUES) return { problem: { key: 'serialCapture.b.err.values', params: { max: MAX_LIST_VALUES } } };
    return { value: { captures: [...parts.captures, value], loggers: parts.loggers }, added: true, renames: [] };
  }
  let p = parts;
  const renames: [string, string][] = [];
  const old = captureValues(before).map((v) => v.name);
  if (old.length === names.length) {
    // (two of its names swapped clash half way and are refused as taken)
    for (let i = 0; i < old.length; i++) {
      if (old[i] === names[i]) continue;
      const r = renameInLists(p, old[i], names[i]);
      if (r.problem) return { problem: { key: 'serialCapture.b.err.taken', params: { name: names[i] } } };
      p = r.value;
      renames.push([old[i], names[i]]);
    }
  }
  return { value: { captures: p.captures.map((x) => (x.id === c.id ? value : x)), loggers: p.loggers }, added: false, renames };
}
