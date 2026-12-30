// Tiles of a port and a value (V1b, D500, D546) from outside: the kept `serial.tiles`, a session's, a link's. A tile
// is read in either form: a port tile (port, value) here, a tile from before V1b (logger, column) by tiles.ts's
// checkTile, which captureMigrate.ts's `migrate` then turns into a port tile. The look (label, unit, decimals, SI,
// stale limit, window, hidden statistics) is checked by checkTile itself. Kept out of tiles.ts, which the page's
// first load carries (B-JS). Framework-free.

import { nameProblem } from '../../logging/steps';
import type { ValueInfo } from '../../logging/page/captureList';
import type { PortRef } from '../../logging/page/loggers';
import { checkTile, MAX_TILES, newTileId, type PortTileSpec, type StripTileSpec, type TileSpec } from './tiles';
import { shownPort } from '../simPorts';

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/** A port tile from outside, or null. */
export function checkPortTile(x: unknown): PortTileSpec | null {
  if (!isObj(x) || x.kind !== 'value') return null;
  const { port, portName, value } = x;
  if (typeof port !== 'string' || port === '' || port.length > 128 || nameProblem(value)) return null;
  const t = checkTile({ ...x, logger: '-', column: '-' });
  if (!t || t.kind !== 'value') return null;
  // the keys in portTile's order, so a tile kept and read back is the same object as the one made (D564)
  const { logger: _l, column: _c, kind, id, ...look } = t;
  return { kind, id, port, portName: typeof portName === 'string' ? portName.slice(0, 128) : '', value: value as string, ...look };
}

/** A tile in either form (a port tile when it names a port), or null. */
export const checkAnyTile = (x: unknown): TileSpec | PortTileSpec | null => (isObj(x) && 'port' in x ? checkPortTile(x) : checkTile(x));

/** A list of tiles in either form: ids unique, at most MAX_TILES. */
export function checkAnyTiles(x: unknown): (TileSpec | PortTileSpec)[] {
  if (!Array.isArray(x)) return [];
  const out: (TileSpec | PortTileSpec)[] = [];
  const ids = new Set<string>();
  for (const e of x) {
    const t = checkAnyTile(e);
    if (!t || ids.has(t.id)) continue;
    ids.add(t.id);
    out.push(t);
    if (out.length >= MAX_TILES) break;
  }
  return out;
}

/** A new tile of `value` on `port` (D500): labelled with the value's name and its unit. */
export function portTile(value: Pick<ValueInfo, 'name' | 'unit'>, port: PortRef, list: readonly (TileSpec | StripTileSpec)[]): PortTileSpec {
  return { kind: 'value', id: newTileId(list as TileSpec[]), port: port.key, portName: port.name, value: value.name, label: value.name, unit: value.unit, decimals: null, si: null, staleMs: null };
}

/** The list with tile `id` moved to `port` (one change: one undo entry), or null when it is not a port tile or is there already. */
export function moveTile(list: readonly StripTileSpec[], id: string, port: PortRef): StripTileSpec[] | null {
  const i = list.findIndex((t) => t.id === id);
  const t = list[i];
  if (!t || t.kind !== 'value' || t.port === port.key) return null;
  const out = list.slice();
  out[i] = { ...t, port: port.key, portName: port.name };
  return out;
}

/** The port tiles' wait (D500): the port a tile waits for (its name, else its key), or null when it is open. */
export const tileWaitsFor = (t: PortTileSpec, sourceOf: (port: string) => string | null): string | null => (sourceOf(t.port) ? null : shownPort(t.port, t.portName));
