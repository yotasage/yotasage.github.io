// The values strip's page logic that needs no browser (S5c3, D165–D172): "Values in these lines" (D26) as a logger
// entry, a capture column's pin, tiles that follow a renamed logger, what the offer leaves out, and which loggers keep
// the tab awake (D11). Framework-free (Node tests in values.test.ts).
import { regexGroups } from '../logger/capture';
import type { LoggerSpec } from '../logger/logger';
import type { LoggerInfo } from '../worker/protocol';
import { newLoggerId, uniqueName, type LoggerEntry, type PortRef } from './loggers';
import { MAX_TILES, tilesForCapture, type TileSpec } from './tiles';

/** "Values in these lines" (D26, D170): a CSV logger of the values the lines carry, by their labels (or v1, v2…). */
export function valuesSpec(names: readonly string[], name = 'values'): LoggerSpec {
  return { name, format: 'csv', capture: { kind: 'values', names: [...names] }, columns: ['time', ...names] };
}

export function valuesEntry(list: readonly LoggerEntry[], names: readonly string[], port: PortRef, colour: string): LoggerEntry {
  return { id: newLoggerId(list), port: port.key, portName: port.name, spec: valuesSpec(names, uniqueName(list, 'values')), on: true, colour, dest: 'browser' };
}

/** The tiles of `columns` (all when omitted) of a logger's capture that the strip does not show yet (D166). */
export function pinsFor(tiles: readonly TileSpec[], e: LoggerEntry, columns?: readonly string[]): TileSpec[] {
  const have = (c: string) => tiles.some((t) => t.kind === 'value' && t.logger === e.spec.name && t.column === c);
  const add = tilesForCapture(e.spec.name, e.spec.capture, tiles).filter((t) => (!columns || columns.includes(t.column)) && !have(t.column));
  return add.slice(0, Math.max(0, MAX_TILES - tiles.length));
}

/** The tile of a logger's column, if pinned. */
export const pinOf = (tiles: readonly TileSpec[], logger: string, column: string): TileSpec | undefined =>
  tiles.find((t) => t.kind === 'value' && t.logger === logger && t.column === column);

/**
 * Tiles follow a logger renamed in the editor (D165: a tile names its logger, as session files and links keep it):
 * the list with the new names, or null when nothing changed. A name another logger still has is left alone.
 */
export function renamedTiles(tiles: readonly TileSpec[], before: readonly LoggerEntry[], after: readonly LoggerEntry[]): TileSpec[] | null {
  const map = new Map<string, string>();
  const now = new Set(after.map((e) => e.spec.name));
  for (const a of after) {
    const b = before.find((x) => x.id === a.id);
    if (b && b.spec.name !== a.spec.name && !now.has(b.spec.name)) map.set(b.spec.name, a.spec.name);
  }
  if (map.size === 0) return null;
  let changed = false;
  const out = tiles.map((t) => {
    if (t.kind !== 'value' || !map.has(t.logger)) return t;
    changed = true;
    return { ...t, logger: map.get(t.logger) as string };
  });
  return changed ? out : null;
}

/**
 * True when a logger of the port already takes these values (the offer is not made again): a values capture of them,
 * or (S6c1, an example's own logger, D280) a regex capture with a group of each name.
 */
export function hasValuesLogger(list: readonly LoggerEntry[], port: string, names: readonly string[]): boolean {
  return list.some((e) => {
    const c = e.spec.capture;
    if (e.port !== port || !c) return false;
    if (c.kind === 'regex') {
      let groups: (string | null)[] = [];
      try {
        groups = regexGroups(c.pattern);
      } catch {
        return false;
      }
      return names.every((n) => groups.includes(n));
    }
    const have = c.names;
    return !have || names.every((n) => have.includes(n));
  });
}

/** Loggers that need the tab awake (D11, D172): running, waiting for their start, or paused. */
export const activeLoggers = (infos: readonly LoggerInfo[]): number =>
  infos.reduce((n, i) => n + (i.state === 'running' || i.state === 'armed' || i.state === 'paused' ? 1 : 0), 0);

/** A tile moved by `by` places in the strip (the Inspector's ← →), or null at an end. */
export function moved(tiles: readonly TileSpec[], id: string, by: -1 | 1): TileSpec[] | null {
  const i = tiles.findIndex((t) => t.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= tiles.length) return null;
  const out = [...tiles];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
