// The tool's captures (V1b; feedback-2.md "The model", D500, D540): one list for the whole tool, kept by the settings
// hub under `serial.captures`, in sessions and links. A capture is steps (V1a's StepCapture: one value), a regex (one
// value per column: named groups, or columns given with their group, unit, read and modifiers) or label=value pairs
// (one value per label listed). Value names are unique in the list; tiles (a port + a value) and loggers (a port +
// the values they pick) name them. This file holds the types and what reads them without checks: the values of the
// list, a regex's columns as the engine makes them, and where a tile's value comes from. Checks and edits are in
// captureCheck.ts, the worker's plan in capturePlan.ts, the reading of old setups in captureMigrate.ts.
// Framework-free; loaded only where the list is used (B-JS, D549).

import { regexGroups, type ColumnSpec, type DeviceTimeFormat, type ValueMod } from '../../logging/capture';
import type { RuleStep } from '../../logging/rule';
import type { StepCapture } from '../../logging/steps';
import type { LoggerEntry } from './loggers';
import { isWatchName, WATCH_PREFIX, type StripTileSpec, type TileSpec } from './tiles';

export const CAPTURES_KEY = 'serial.captures';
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

/** The hub's part (`serial.captures`). */
export interface CapturesSettings {
  list: ListCapture[];
}

/** The parts V1b's model spans: the captures, the loggers and the tiles (each a settings hub part). */
export interface ModelParts {
  captures: ListCapture[];
  loggers: LoggerEntry[];
  tiles: StripTileSpec[];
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
    count = (new RegExp(`${pattern}|`).exec('') as RegExpExecArray).length - 1;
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

/**
 * The hidden watches (D501, D550; V2a, D561): one logger per port and capture that value tiles of that port use,
 * `save: false`, holding the whole capture (so a tile added or removed never changes another capture's watch and its
 * tiles keep their history). Its name starts with a control character no name typed in the page has (the readers of
 * the new forms refuse it in a visitor's logger), and the page's lists leave it out (tiles.ts `isWatchName`).
 */
export { WATCH_PREFIX, isWatchName };
export const watchName = (port: string, capture: string): string => `${WATCH_PREFIX}${port} ${capture}`;
/** The watch's entry id (loggers' ids are `l<n>`). */
export const watchId = (port: string, capture: string): string => `w:${port}|${capture}`;

/**
 * Where a tile's numbers come from, as the values strip reads them (a logger's name and its column): a port tile from
 * the watch of its port and its value's capture and the value's column (named as the value; null when the list lacks
 * the value), a tile from before V1b from its logger and column; null for a counter tile.
 */
export function tileSourceOf(t: StripTileSpec | TileSpec, list: readonly ListCapture[]): { logger: string; column: string } | null {
  if (t.kind !== 'value') return null;
  if (!('port' in t)) return { logger: t.logger, column: t.column };
  const v = valueMap(list).get(t.value);
  return v ? { logger: watchName(t.port, v.captureId), column: t.value } : null;
}

/** The tiles and loggers that use a value ("Used by", D500). */
export function usedBy(parts: Pick<ModelParts, 'loggers' | 'tiles'>, value: string): { tiles: string[]; loggers: string[] } {
  return {
    tiles: parts.tiles.filter((t) => t.kind === 'value' && t.value === value).map((t) => t.id),
    loggers: parts.loggers.filter((e) => e.values?.includes(value)).map((e) => e.id),
  };
}

/**
 * BL667 (D730): the saving loggers of a tile's port that pick its value and take only some lines (include or exclude
 * steps). A tile is a port and a value (D500) and reads every line of the port, so it can show a value from a line
 * such a logger does not write: the tile's Inspector and the logger editor's pin say so. A raw logger is not one: it
 * writes the port's bytes as they came, whatever its steps.
 */
export function narrowerLoggers(tile: { port: string; value: string }, loggers: readonly LoggerEntry[]): LoggerEntry[] {
  return loggers.filter((e) => e.port === tile.port && e.spec.save !== false && e.spec.format !== 'raw' && (e.spec.rule?.steps?.length ?? 0) > 0 && !!e.values?.includes(tile.value));
}
