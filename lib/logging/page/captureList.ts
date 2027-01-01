// A tool's captures (V1b; the serial monitor's feedback-2.md "The model", D500, D540; shared since L9a): one list for the
// whole tool, kept under a key of its own, in sessions and links. A capture is steps (V1a's StepCapture: one value), a
// regex (one value per column: named groups, or columns given with their group, unit, read and modifiers) or label=value
// pairs (one value per label listed). Value names are unique in the list; loggers (a port + the values they pick) name
// them, and so does what else a tool shows values in (the serial monitor's tiles: lib/serial/page/modelParts.ts). This
// file holds the types and what reads them without checks: the values of the list and a regex's columns as the engine
// makes them. Checks and edits are in captureCheck.ts, the worker's plan in capturePlan.ts.
// Framework-free; loaded only where the list is used (B-JS, D549).

import { regexGroups, type ColumnSpec, type DeviceTimeFormat, type ValueMod } from '../capture';
import type { RuleStep } from '../rule';
import type { StepCapture } from '../steps';
import type { LoggerEntry } from './loggers';

/** Captures in the list (D548). */
export const MAX_LIST_CAPTURES = 64;
/** Values of all captures together (D548). */
export const MAX_LIST_VALUES = 128;
/** Columns of one regex, or labels of one pairs capture (loggerCheck's MAX_COLUMNS). */
export const MAX_CAPTURE_VALUES = 64;

/** One value of a pairs capture: its name in the list, the label it has on the line (default: the name). */
export interface PairValue {
  name: string;
  label?: string;
  unit?: string;
  mods?: readonly ValueMod[];
}

export type StepsListCapture = { id: string; kind: 'steps' } & StepCapture;

export interface RegexListCapture {
  id: string;
  kind: 'regex';
  pattern: string;
  caseSensitive?: false;
  deviceTime?: DeviceTimeFormat;
  /** Absent: one value per named group (or g1…), as the engine names them; else these, each with its group. */
  columns?: ColumnSpec[];
  /** BL666 (D731): the lines it reads (include and exclude steps, from an old watch); absent: every line. */
  lines?: RuleStep[];
}

export interface PairsListCapture {
  id: string;
  kind: 'pairs';
  values: PairValue[];
  /** BL666: as in RegexListCapture. */
  lines?: RuleStep[];
}

export type ListCapture = StepsListCapture | RegexListCapture | PairsListCapture;
export type CaptureKind = ListCapture['kind'];

/** The list as a tool keeps it. */
export interface CapturesSettings {
  list: ListCapture[];
}

/** What names a value: the captures that give it and the loggers that pick it. */
export interface ListParts {
  captures: ListCapture[];
  loggers: LoggerEntry[];
}

/** A value of the list. */
export interface ValueInfo {
  name: string;
  /** '' when none. */
  unit: string;
  captureId: string;
  kind: CaptureKind;
  /** Its place among its capture's values. */
  index: number;
}

const ID = /^c(\d{1,6})$/;
export const isCaptureId = (id: unknown): id is string => typeof id === 'string' && ID.test(id);

/** A new capture id (`c1`, `c2`…), unused in the list. */
export function newCaptureId(list: readonly ListCapture[]): string {
  const used = new Set(list.map((c) => c.id));
  for (let i = list.length + 1; ; i++) if (!used.has(`c${i}`)) return `c${i}`;
}

/**
 * A regex's columns as the engine makes them (capture.ts RegexCapture), each with its group: the columns given (group
 * default: the column's name), else the named groups but `devtime`, else `g1`…, else the whole match. [] for a regex
 * that does not compile.
 */
export function regexColumns(pattern: string, columns?: readonly ColumnSpec[]): ColumnSpec[] {
  if (columns && columns.length > 0) return columns.map((c) => ({ ...c, group: c.group ?? c.name }));
  let names: (string | null)[];
  let count: number;
  try {
    names = regexGroups(pattern);
    // the empty choice first: the pattern itself is not run (capture.ts)
    count = (new RegExp(`|${pattern}`).exec('') as RegExpExecArray).length - 1;
  } catch {
    return [];
  }
  if (names.length - 1 !== count) names = [null, ...Array.from({ length: count }, () => null)];
  const dev = names.indexOf('devtime');
  const out: ColumnSpec[] = [];
  for (let i = 1; i < names.length; i++) if (names[i] !== null && names[i] !== 'devtime') out.push({ name: names[i] as string, group: i });
  if (out.length === 0) for (let i = 1; i < names.length; i++) if (i !== dev) out.push({ name: `g${i}`, group: i });
  if (out.length === 0) out.push({ name: 'match', group: 0 });
  return out;
}

/** A capture's values: names and units, in order. */
export function captureValues(c: ListCapture): { name: string; unit: string }[] {
  if (c.kind === 'steps') return [{ name: c.name, unit: c.unit ?? '' }];
  if (c.kind === 'pairs') return c.values.map((v) => ({ name: v.name, unit: v.unit ?? '' }));
  return regexColumns(c.pattern, c.columns).map((col) => ({ name: col.name, unit: col.unit ?? '' }));
}

/** Every value of the list, capture by capture. */
export function valuesOf(list: readonly ListCapture[]): ValueInfo[] {
  const out: ValueInfo[] = [];
  for (const c of list) captureValues(c).forEach((v, index) => out.push({ name: v.name, unit: v.unit, captureId: c.id, kind: c.kind, index }));
  return out;
}

/** The list's values by name (the first, should a hand-edited list hold a name twice). */
export function valueMap(list: readonly ListCapture[]): Map<string, ValueInfo> {
  const m = new Map<string, ValueInfo>();
  for (const v of valuesOf(list)) if (!m.has(v.name)) m.set(v.name, v);
  return m;
}
