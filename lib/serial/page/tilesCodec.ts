// The values strip's kept form for the settings hub (S5c3, D165): the page hands it to `new SettingsHub(store, { tiles })`
// as it does the colour rules' (rulesCodec.ts), so lib/serial/settings.ts never pulls tiles.ts into its own load. The
// list is read back through S5p's `checkTiles` (a damaged or hand-edited entry is left out, the rest kept).
import type { PartCodec, TilesSettings } from '../settings';
import { checkTiles } from './tiles';

export const TILES_KEY = 'serial.tiles';

export function readTiles(raw: string | null): TilesSettings {
  let o: unknown = null;
  if (typeof raw === 'string' && raw.length > 0 && raw.length < 262_144) {
    try {
      o = JSON.parse(raw);
    } catch {
      o = null;
    }
  }
  const r = (o && typeof o === 'object' && !Array.isArray(o) ? o : {}) as Record<string, unknown>;
  return { list: checkTiles(Array.isArray(o) ? o : r.list), collapsed: r.collapsed === true };
}

export const writeTiles = (v: TilesSettings): string => JSON.stringify({ list: checkTiles(v.list), collapsed: v.collapsed });

export const TILES_CODEC: PartCodec<'tiles'> = { key: TILES_KEY, read: readTiles, write: writeTiles };
