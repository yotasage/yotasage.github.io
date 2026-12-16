// The values strip's page logic that needs no browser and stays on the first load (S5c3, D165–D172; V2a, D561): which
// loggers keep the tab awake (D11) and a tile's move in the strip. The list-based parts (the offer, pins, tiles of a
// port and a value) are in model.ts, loaded on first use. Framework-free (Node tests in values.test.ts).
import type { LoggerInfo } from '../worker/protocol';
import { isWatchName, type StripTileSpec } from './tiles';

/** Loggers that need the tab awake (D11, D172): running, waiting for their start, or paused; the hidden watches that
 * feed tiles are not the visitor's loggers (D561). */
export const activeLoggers = (infos: readonly LoggerInfo[]): number =>
  infos.reduce((n, i) => n + ((i.state === 'running' || i.state === 'armed' || i.state === 'paused') && !isWatchName(i.name) ? 1 : 0), 0);

/** A tile moved by `by` places in the strip (the Inspector's ← →), or null at an end. */
export function moved(tiles: readonly StripTileSpec[], id: string, by: -1 | 1): StripTileSpec[] | null {
  const i = tiles.findIndex((t) => t.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= tiles.length) return null;
  const out = [...tiles];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
