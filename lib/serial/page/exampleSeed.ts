// S6c1 (D280): what an example sets up on its first open (examples.md "Opens with"): its loggers as page entries of its
// port (`starts: 'open'` on, `manual` off; the engine's `fromPreset` makes the spec, from preset.ts so that the engine
// stays off the first load, D330; a tile's unit becomes its capture column's unit, as "Log this value" does, D281)
// and its tiles naming those loggers, even when a name had to be made unique. Which examples have been set up is kept
// under `serial.examplesSeen`, so a logger or tile the visitor removed is not brought back on the next open.
// Framework-free (Node tests in exampleSeed.test.ts).

import { regexGroups, type ColumnSpec, type RegexCaptureSpec } from '../../logging/capture';
import type { LoggerSpec } from '../../logging/logger';
import { fromPreset } from '../logger/preset';
import type { LoggerPreset, TilePreset } from '../devices';
import { uniqueValueName } from '../../logging/page/captureCheck';
import { MAX_LIST_CAPTURES, MAX_LIST_VALUES, newCaptureId, valuesOf, type ListCapture, type StepsListCapture } from '../../logging/page/captureList';
import { newLoggerId, nextColour, uniqueName, type LoggerEntry, type PortRef } from '../../logging/page/loggers';
import { MAX_TILES, tileFromPreset, type PortTileSpec, type StripTileSpec, type TileSpec } from './tiles';

export { EXAMPLES_SEEN_KEY, readSeen, writeSeen } from './examplesSeen';

/**
 * A preset's spec (the engine's `fromPreset`) for the page: named `name`, its start left to the entry's on/off (a
 * `manual` preset is an entry that is off), and the units its tiles give on its capture's columns.
 */
export function presetSpec(p: LoggerPreset, name: string, tiles: readonly TilePreset[]): LoggerSpec {
  const { start: _s, rule, captures, columns, ...base } = fromPreset(p);
  const spec: LoggerSpec = { ...base, name };
  if (rule?.steps?.length) spec.rule = rule;
  if (captures?.length) {
    const unit = new Map<string, string>();
    for (const t of tiles) if (t.kind === 'value' && t.logger === p.name && t.unit) unit.set(t.capture, t.unit);
    spec.captures = captures.map((capture) => {
      if (capture.kind !== 'regex' || !unit.size) return capture;
      const cap: RegexCaptureSpec = { ...capture };
      const names = regexGroups(capture.pattern).filter((g): g is string => g !== null && g !== 'devtime');
      cap.columns = names.map((n): ColumnSpec => (unit.has(n) ? { name: n, unit: unit.get(n) as string } : { name: n }));
      return cap;
    });
  }
  if (columns?.length) spec.columns = [...columns];
  return spec;
}

/**
 * An example's loggers and tiles added to the lists the page holds (`loggers`, `tiles`), for its port. Returns null when
 * it has neither. A tile whose logger is not among the example's own is left out.
 */
export function exampleSetup(
  dev: { loggers: readonly LoggerPreset[]; tiles: readonly TilePreset[] },
  port: PortRef,
  loggers: readonly LoggerEntry[],
  tiles: readonly TileSpec[],
  palette: readonly string[],
): { loggers: LoggerEntry[]; tiles: TileSpec[] } | null {
  if (dev.loggers.length === 0 && dev.tiles.length === 0) return null;
  const outL = [...loggers];
  const names = new Map<string, string>();
  for (const p of dev.loggers) {
    const name = uniqueName(outL, p.name);
    names.set(p.name, name);
    outL.push({ id: newLoggerId(outL), port: port.key, portName: port.name, spec: presetSpec(p, name, dev.tiles), on: p.starts === 'open', colour: nextColour(outL, palette), dest: 'browser' });
  }
  const outT = [...tiles];
  for (const p of dev.tiles) {
    if (outT.length >= MAX_TILES) break;
    if (p.kind === 'value') {
      const logger = names.get(p.logger);
      if (!logger) continue;
      outT.push(tileFromPreset({ ...p, logger }, port.key, outT));
    } else outT.push(tileFromPreset(p, port.key, outT));
  }
  return { loggers: outL, tiles: outT };
}

/** A step capture's recipe: two with the same steps, modifiers and unit are one capture of the list (V2b, D572). */
const stepsRecipe = (c: Omit<StepsListCapture, 'id'>): string => JSON.stringify([c.steps, c.mods ?? [], c.unit ?? '']);

/**
 * V2b (D572, D573): an example's setup in the captures model, its values made of steps (the presets' `captures`, V5a's
 * D623) in place of its rules: each step capture joins the list (the list's own when it has the same recipe, else a new
 * id from `newCaptureId` and its name through `uniqueValueName`), each logger with step captures picks their values
 * (its CSV header staying the preset's column name when the name had to change, so the files are as before), and each
 * value tile is a tile of the port and its value. A preset without step captures (a text logger), or one whose
 * captures no longer fit the list (D548), is an entry of the old form, which `migrate` reads as before (D506); so is
 * a tile of such a logger. Null when the example has no loggers and no tiles.
 */
export function exampleModel(
  dev: { loggers: readonly LoggerPreset[]; tiles: readonly TilePreset[] },
  port: PortRef,
  parts: { captures: readonly ListCapture[]; loggers: readonly LoggerEntry[]; tiles: readonly (TileSpec | StripTileSpec)[] },
  palette: readonly string[],
): { captures: ListCapture[]; loggers: LoggerEntry[]; tiles: (TileSpec | StripTileSpec)[] } | null {
  if (dev.loggers.length === 0 && dev.tiles.length === 0) return null;
  const list = [...parts.captures];
  const taken = new Set(valuesOf(list).map((v) => v.name));
  const outL = [...parts.loggers];
  /** Per preset name: its logger's name, and for a logger of values each preset column's value. */
  const made = new Map<string, { name: string; values: Map<string, string> | null }>();
  for (const p of dev.loggers) {
    const name = uniqueName(outL, p.name);
    const base = presetSpec(p, name, dev.tiles);
    const caps = p.captures ?? [];
    const fresh = caps.filter((c) => !list.some((x) => x.kind === 'steps' && stepsRecipe(x) === stepsRecipe(c)));
    const fits = caps.length > 0 && list.length + fresh.length <= MAX_LIST_CAPTURES && taken.size + fresh.length <= MAX_LIST_VALUES;
    const entry: LoggerEntry = { id: newLoggerId(outL), port: port.key, portName: port.name, spec: base, on: p.starts === 'open', colour: nextColour(outL, palette), dest: 'browser' };
    if (!fits) {
      made.set(p.name, { name, values: null });
      outL.push(entry);
      continue;
    }
    const values = new Map<string, string>();
    for (const c of caps) {
      const same = list.find((x): x is StepsListCapture => x.kind === 'steps' && stepsRecipe(x) === stepsRecipe(c));
      if (same) {
        values.set(c.name, same.name);
        continue;
      }
      const v = uniqueValueName(c.name, taken);
      taken.add(v);
      list.push({ ...c, id: newCaptureId(list), name: v });
      values.set(c.name, v);
    }
    const { captures: _c, ...spec } = base;
    if (spec.columns) spec.columns = spec.columns.map((n) => values.get(n) ?? n);
    const picked = caps.map((c) => values.get(c.name) as string);
    const headers: Record<string, string> = {};
    for (const c of caps) if (values.get(c.name) !== c.name) headers[values.get(c.name) as string] = c.name;
    outL.push({ ...entry, spec, values: picked, ...(Object.keys(headers).length > 0 ? { headers } : {}) });
    made.set(p.name, { name, values });
  }
  const outT: (TileSpec | StripTileSpec)[] = [...parts.tiles];
  for (const p of dev.tiles) {
    if (outT.length >= MAX_TILES) break;
    if (p.kind !== 'value') {
      outT.push(tileFromPreset(p, port.key, outT as TileSpec[]));
      continue;
    }
    const m = made.get(p.logger);
    if (!m) continue;
    const t = tileFromPreset({ ...p, logger: m.name }, port.key, outT as TileSpec[]);
    const value = m.values?.get(p.capture);
    if (t.kind !== 'value' || value === undefined || !('logger' in t)) {
      outT.push(t);
      continue;
    }
    const { logger: _l, column: _col, kind, id, ...look } = t;
    const pt: PortTileSpec = { kind, id, port: port.key, portName: port.name, value, ...look };
    outT.push(pt);
  }
  return { captures: list, loggers: outL, tiles: outT };
}
