// serial.captures from outside (V1b, D548): the kept list, a session's or a link's, each capture rebuilt from known
// parts only, within the limits, in loggerCheck.ts's style (a bad entry is left out with why, the rest kept); steps
// and modifiers by V1a's own checks (checkSteps, checkMods, nameProblem). Also the list's edits that span parts:
// a value's new name (`uniqueValueName`) and its rename, which carries its tiles and loggers along (`renameValue`,
// one change of the three parts: one undo entry in the page). Framework-free.

import { captureError, type ColumnSpec, type ColumnType, type DeviceTimeFormat, type NumberRead, type RegexCaptureSpec } from '../../logging/capture';
import { checkMods, checkSteps, MAX_NAME, MAX_UNIT, nameProblem, type StepCapture } from '../../logging/steps';
import { renameInTemplate } from '../../logging/template';
import {
  CAPTURES_KEY, captureValues, isCaptureId, MAX_CAPTURE_VALUES, MAX_LIST_CAPTURES, MAX_LIST_VALUES, regexColumns, valueMap,
  type CapturesSettings, type ListCapture, type ModelParts, type PairValue,
} from './captureList';
import { MAX_PATTERN, ruleSteps, type ProblemCode } from './loggerCheck';
import type { LoggerEntry } from './loggers';

/** Why a capture was left out: loggerCheck's code, a sentence for the log and, for steps and modifiers, V1a's word key. */
export interface CaptureProblem {
  code: ProblemCode;
  detail: string;
  key?: string;
  params?: Record<string, string | number>;
}

export type CheckedCapture = { value: ListCapture; problem?: undefined } | { value?: undefined; problem: CaptureProblem };

/** The steps' check needs the compiler's `compilePattern` (stepsCompile.ts), passed in so this file does not load it. */
export type CompilePattern = (c: StepCapture) => string;

class Bad extends Error {
  constructor(readonly problem: CaptureProblem) {
    super(problem.detail);
  }
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const text = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.length <= max ? v : undefined);
const DEV_TIMES: readonly DeviceTimeFormat[] = ['seconds', 'ms', 'hms'];
const READS: readonly NumberRead[] = ['hex', 'binary', 'hms'];
const TYPES: readonly ColumnType[] = ['auto', 'number', 'text'];

function name(x: unknown): string {
  const p = nameProblem(x);
  if (p) throw new Bad({ code: 'shape', detail: `The value name “${String(x).slice(0, 40)}” is not one (${p.key}).`, key: p.key, params: p.params });
  return x as string;
}

function unit(x: unknown): string | undefined {
  if (x === undefined || x === '') return undefined;
  const u = text(x, MAX_UNIT);
  if (u === undefined) throw new Bad({ code: 'shape', detail: `A unit is longer than ${MAX_UNIT} characters.` });
  return u;
}

function mods(x: unknown): ColumnSpec['mods'] | undefined {
  if (x === undefined) return undefined;
  const m = checkMods(x);
  if (m.problem) throw new Bad({ code: 'shape', detail: `A modifier is not one (${m.problem.key}).`, key: m.problem.key, params: m.problem.params });
  return m.value.length > 0 ? m.value : undefined;
}

function column(x: unknown): ColumnSpec {
  if (!isObj(x)) throw new Bad({ code: 'shape', detail: 'A column is not one.' });
  const out: ColumnSpec = { name: name(x.name) };
  if (typeof x.group === 'string' && x.group.length > 0 && x.group.length <= 64) out.group = x.group;
  else if (Number.isInteger(x.group) && (x.group as number) >= 0 && (x.group as number) <= 999) out.group = x.group as number;
  if (TYPES.includes(x.type as ColumnType) && x.type !== 'auto') out.type = x.type as ColumnType;
  const u = unit(x.unit);
  if (u) out.unit = u;
  if (READS.includes(x.read as NumberRead)) out.read = x.read as NumberRead;
  const m = mods(x.mods);
  if (m) out.mods = m;
  return out;
}

function regex(x: Record<string, unknown>, id: string): ListCapture {
  const pattern = text(x.pattern, MAX_PATTERN);
  if (!pattern) throw new Bad({ code: 'shape', detail: `The regex is empty or longer than ${MAX_PATTERN} characters.` });
  const c: ListCapture & { kind: 'regex' } = { id, kind: 'regex', pattern };
  if (x.caseSensitive === false) c.caseSensitive = false;
  if (x.deviceTime !== undefined) {
    if (!DEV_TIMES.includes(x.deviceTime as DeviceTimeFormat)) throw new Bad({ code: 'shape', detail: 'The device time format is not one.' });
    c.deviceTime = x.deviceTime as DeviceTimeFormat;
  }
  if (x.columns !== undefined) {
    if (!Array.isArray(x.columns) || x.columns.length > MAX_CAPTURE_VALUES) throw new Bad({ code: 'limit', detail: `A regex has at most ${MAX_CAPTURE_VALUES} columns.` });
    if (x.columns.length > 0) c.columns = x.columns.map(column);
  }
  const { id: _id, kind: _k, ...rest } = c;
  const err = captureError({ kind: 'regex', ...rest } as RegexCaptureSpec);
  if (err) throw new Bad({ code: 'regex', detail: err });
  const cols = regexColumns(c.pattern, c.columns);
  if (cols.length > MAX_CAPTURE_VALUES) throw new Bad({ code: 'limit', detail: `A regex has at most ${MAX_CAPTURE_VALUES} columns.` });
  // the groups' own names are the values' names when no columns are given: each must be one (D548)
  if (!c.columns) for (const col of cols) name(col.name);
  return c;
}

function pairs(x: Record<string, unknown>, id: string): ListCapture {
  if (!Array.isArray(x.values) || x.values.length === 0 || x.values.length > MAX_CAPTURE_VALUES) {
    throw new Bad({ code: 'shape', detail: `Pairs name 1 to ${MAX_CAPTURE_VALUES} values.` });
  }
  const labels = new Set<string>();
  const values = x.values.map((v): PairValue => {
    if (!isObj(v)) throw new Bad({ code: 'shape', detail: 'A pair is not one.' });
    const out: PairValue = { name: name(v.name) };
    if (v.label !== undefined && v.label !== out.name) {
      const l = text(v.label, 64);
      if (!l) throw new Bad({ code: 'shape', detail: 'A pair’s label is empty or longer than 64 characters.' });
      out.label = l;
    }
    const lab = out.label ?? out.name;
    if (labels.has(lab)) throw new Bad({ code: 'duplicate', detail: `The label “${lab}” is listed twice.` });
    labels.add(lab);
    const u = unit(v.unit);
    if (u) out.unit = u;
    const m = mods(v.mods);
    if (m) out.mods = m;
    return out;
  });
  return { id, kind: 'pairs', values };
}

/** One capture from outside, rebuilt, or why it was left out. */
export function checkListCapture(x: unknown, compile: CompilePattern): CheckedCapture {
  try {
    if (!isObj(x)) throw new Bad({ code: 'shape', detail: 'A capture is not one.' });
    if (!isCaptureId(x.id)) throw new Bad({ code: 'shape', detail: 'A capture has no id.' });
    let c: ListCapture;
    if (x.kind === 'steps') {
      const r = checkSteps(x, compile);
      if (r.problem) throw new Bad({ code: 'shape', detail: `The steps are refused (${r.problem.key}).`, key: r.problem.key, params: r.problem.params });
      c = { id: x.id, kind: 'steps', ...r.value };
    } else if (x.kind === 'regex') c = regex(x, x.id);
    else if (x.kind === 'pairs') c = pairs(x, x.id);
    else throw new Bad({ code: 'unknown', detail: 'The kind of capture is unknown.' });
    if (c.kind !== 'steps' && x.lines !== undefined) {
      const lines = ruleSteps(x.lines);
      if (lines.length > 0) c.lines = lines;
    }
    const names = captureValues(c).map((v) => v.name);
    const dup = names.find((n, i) => names.indexOf(n) !== i);
    if (dup) throw new Bad({ code: 'duplicate', detail: `The capture gives “${dup}” twice.` });
    return { value: c };
  } catch (e) {
    if (e instanceof Bad) return { problem: e.problem };
    return { problem: { code: 'shape', detail: e instanceof Error ? e.message : String(e) } };
  }
}

/**
 * A list from outside (D548): each capture checked on its own; one whose id or a value name an earlier one has is
 * left out (`duplicate`), and so are those past MAX_LIST_CAPTURES captures or MAX_LIST_VALUES values (`limit`).
 */
export function checkCaptureList(x: unknown, compile: CompilePattern): { list: ListCapture[]; problems: (CaptureProblem & { index: number })[] } {
  const list: ListCapture[] = [];
  const problems: (CaptureProblem & { index: number })[] = [];
  const arr = Array.isArray(x) ? x : isObj(x) && Array.isArray(x.list) ? x.list : null;
  if (arr === null) {
    if (x !== undefined && x !== null) problems.push({ index: -1, code: 'shape', detail: 'The captures are not a list.' });
    return { list, problems };
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  arr.forEach((e, index) => {
    const r = checkListCapture(e, compile);
    if (r.problem) return problems.push({ index, ...r.problem });
    const c = r.value;
    const vs = captureValues(c).map((v) => v.name);
    if (ids.has(c.id)) return problems.push({ index, code: 'duplicate', detail: `The id “${c.id}” is taken.` });
    const taken = vs.find((n) => names.has(n));
    if (taken) return problems.push({ index, code: 'duplicate', detail: `The value name “${taken}” is taken by another capture.` });
    if (list.length >= MAX_LIST_CAPTURES) return problems.push({ index, code: 'limit', detail: `The list holds at most ${MAX_LIST_CAPTURES} captures.` });
    if (names.size + vs.length > MAX_LIST_VALUES) return problems.push({ index, code: 'limit', detail: `The list holds at most ${MAX_LIST_VALUES} values.` });
    ids.add(c.id);
    for (const n of vs) names.add(n);
    list.push(c);
  });
  return { list, problems };
}

/** The hub's reader of `serial.captures` (D548): a damaged entry is left out, the rest kept. */
export function readCaptures(raw: string | null | undefined, compile: CompilePattern): CapturesSettings {
  if (!raw || raw.length > 1_000_000) return { list: [] };
  try {
    return { list: checkCaptureList(JSON.parse(raw), compile).list };
  } catch {
    return { list: [] };
  }
}

export const writeCaptures = (v: CapturesSettings): string => JSON.stringify({ v: 1, list: v.list.slice(0, MAX_LIST_CAPTURES) });

/** The hub's codec pair (V2 adds the part `captures` to Settings and hands this in, as TILES_CODEC). */
export const capturesCodec = (compile: CompilePattern) => ({ key: CAPTURES_KEY, read: (raw: string | null) => readCaptures(raw, compile), write: writeCaptures });

/**
 * A valid value name not in `taken`, made from `base` (D552): characters other than letters, digits and `_` become
 * `_`, a name that starts with a digit or is one of a logger's own columns gets `v_` in front, cut to MAX_NAME; then
 * `_2`, `_3`… until it is free (`temperature temp` → `temperature_temp`, `Temp (C)` → `Temp_C`).
 */
export function uniqueValueName(base: string, taken: ReadonlySet<string>): string {
  let b = base.split(/[^A-Za-z0-9_]+/).filter((s) => s !== '').join('_');
  if (b === '') b = 'value';
  b = b.slice(0, MAX_NAME);
  if (nameProblem(b)) b = `v_${b}`.slice(0, MAX_NAME);
  if (!taken.has(b) && !nameProblem(b)) return b;
  for (let i = 2; ; i++) {
    const s = `_${i}`;
    const n = `${b.slice(0, MAX_NAME - s.length)}${s}`;
    if (!taken.has(n)) return n;
  }
}

/**
 * Value `from` renamed `to` across the model (D500, D553): its capture (a regex's columns given, keeping their group;
 * a pair keeps its label; steps name their group anew), the loggers that pick it (their values, columns, template,
 * throttle's columns and header: one the logger had of its own stays, else the header follows the name) and its tiles
 * (a label equal to the old name follows too). One change of three parts: the page's one undo entry.
 */
export function renameValue(parts: ModelParts, from: string, to: string): { value: ModelParts; problem?: undefined } | { value?: undefined; problem: CaptureProblem } {
  const vm = valueMap(parts.captures);
  const v = vm.get(from);
  if (!v) return { problem: { code: 'unknown', detail: `There is no value “${from}”.` } };
  if (from === to) return { value: parts };
  const bad = nameProblem(to);
  if (bad) return { problem: { code: 'shape', detail: `“${to}” is not a value name (${bad.key}).`, key: bad.key, params: bad.params } };
  if (vm.has(to)) return { problem: { code: 'duplicate', detail: `“${to}” is taken.` } };
  const captures = parts.captures.map((c): ListCapture => {
    if (c.id !== v.captureId) return c;
    if (c.kind === 'steps') return { ...c, name: to };
    if (c.kind === 'pairs') return { ...c, values: c.values.map((p) => (p.name === from ? { ...p, name: to, label: p.label ?? from } : p)) };
    return { ...c, columns: regexColumns(c.pattern, c.columns).map((col) => (col.name === from ? { ...col, name: to } : col)) };
  });
  const ren = (n: string): string => (n === from ? to : n);
  const loggers = parts.loggers.map((e): LoggerEntry => {
    if (!e.values?.includes(from)) return e;
    const out: LoggerEntry = { ...e, values: e.values.map(ren) };
    if (e.headers && from in e.headers) {
      const { [from]: h, ...rest } = e.headers;
      out.headers = { ...rest, [to]: h };
    }
    const spec = { ...e.spec };
    if (spec.columns) spec.columns = spec.columns.map(ren);
    if (spec.template !== undefined) spec.template = renameInTemplate(spec.template, ren) ?? spec.template;
    if (spec.throttle && Array.isArray(spec.throttle.onChange)) spec.throttle = { ...spec.throttle, onChange: (spec.throttle.onChange as readonly string[]).map(ren) };
    out.spec = spec;
    return out;
  });
  const tiles = parts.tiles.map((t) => (t.kind === 'value' && t.value === from ? { ...t, value: to, label: t.label === from ? to : t.label } : t));
  return { value: { captures, loggers, tiles } };
}
