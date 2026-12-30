// What the serial monitor adds to the shared model of loggers and captures (lib/logging/page/, step L9a): the keys the
// settings hub keeps them under, and the third part of V1b's model, the tiles: a tile is a port and a value of the
// captures list (D500), fed by a hidden watch (D561). Small, as captureList.ts is: what needs the checks, the steps or
// loggers.ts is in modelPlan.ts (D549). Framework-free.

import { valueMap, type ListCapture, type ListParts } from '../../logging/page/captureList';
import type { LoggerEntry } from '../../logging/page/loggers';
import { WATCH_PREFIX, type StripTileSpec, type TileSpec } from './tiles';

export const LOGGERS_KEY = 'serial.loggers';
export const CAPTURES_KEY = 'serial.captures';

/** The parts V1b's model spans: the captures, the loggers and the tiles (each a settings hub part). */
export interface ModelParts extends ListParts {
  tiles: StripTileSpec[];
}

/**
 * The hidden watches (D501, D550; V2a, D561): one logger per port and capture that value tiles of that port use,
 * `save: false`, holding the whole capture (so a tile added or removed never changes another capture's watch and its
 * tiles keep their history). Its name starts with a control character no name typed in the page has (the readers of
 * the new forms refuse it in a visitor's logger), and the page's lists leave it out (tiles.ts `isWatchName`).
 */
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
