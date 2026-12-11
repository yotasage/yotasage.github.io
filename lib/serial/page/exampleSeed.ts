// S6c1 (D280): what an example sets up on its first open (examples.md "Opens with"): its loggers as page entries of its
// port (`starts: 'open'` on, `manual` off; the engine's `fromPreset` makes the spec, from preset.ts so that the engine
// stays off the first load, D330; a tile's unit becomes its capture column's unit, as "Log this value" does, D281)
// and its tiles naming those loggers, even when a name had to be made unique. Which examples have been set up is kept
// under `serial.examplesSeen`, so a logger or tile the visitor removed is not brought back on the next open.
// Framework-free (Node tests in exampleSeed.test.ts).

import { regexGroups, type ColumnSpec, type RegexCaptureSpec } from '../logger/capture';
import type { LoggerSpec } from '../logger/logger';
import { fromPreset } from '../logger/preset';
import type { LoggerPreset, TilePreset } from '../devices';
import { newLoggerId, nextColour, uniqueName, type LoggerEntry, type PortRef } from './loggers';
import { MAX_TILES, tileFromPreset, type TileSpec } from './tiles';

export const EXAMPLES_SEEN_KEY = 'serial.examplesSeen';

/** The examples already set up (device ids); a bad or missing value is none. */
export function readSeen(raw: string | null | undefined): Set<string> {
  try {
    const x: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string' && v.length <= 64).slice(0, 64) : []);
  } catch {
    return new Set();
  }
}

export const writeSeen = (seen: ReadonlySet<string>): string => JSON.stringify([...seen]);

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
