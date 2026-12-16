// The values strip's kept form for the settings hub (S5c3, D165; V2a, D560): `serial.tiles`, the tiles in order,
// whether the strip is folded and whether it shows as meters (W4, D680: written only when on, so a kept strip from
// before reads as off). Read in either form (tiles of a port and a value, tiles of a logger's column from before
// V2a, which model.ts migrates with the loggers, D506); the hub takes this codec from the model part (`adopt`), so the
// page's first load carries none of it. A damaged or hand-edited entry is left out, the rest kept.
import type { PartCodec } from '../settings';
import { checkAnyTiles } from './portTiles';
import type { PortTileSpec, StripTileSpec, TileSpec } from './tiles';

export const TILES_KEY = 'serial.tiles';

/** The kept strip with tiles in either form. */
export function readAnyTiles(raw: string | null): { list: (TileSpec | PortTileSpec)[]; collapsed: boolean; meter?: true } {
  let o: unknown = null;
  if (typeof raw === 'string' && raw.length > 0 && raw.length < 262_144) {
    try {
      o = JSON.parse(raw);
    } catch {
      o = null;
    }
  }
  const r = (o && typeof o === 'object' && !Array.isArray(o) ? o : {}) as Record<string, unknown>;
  return { list: checkAnyTiles(Array.isArray(o) ? o : r.list), collapsed: r.collapsed === true, ...(r.meter === true ? { meter: true as const } : {}) };
}

const isStrip = (t: TileSpec | StripTileSpec): t is StripTileSpec => t.kind === 'counter' || 'port' in t;

/** The kept strip in the new form only (a tile from before needs its logger: model.ts's keptParts reads those). */
export function readTiles(raw: string | null): { list: StripTileSpec[]; collapsed: boolean; meter?: true } {
  const t = readAnyTiles(raw);
  return { ...t, list: t.list.filter(isStrip) };
}

export const writeTiles = (v: { list: readonly StripTileSpec[]; collapsed: boolean; meter?: boolean }): string =>
  JSON.stringify({ list: checkAnyTiles(v.list), collapsed: v.collapsed, ...(v.meter === true ? { meter: true } : {}) });

export const TILES_CODEC: PartCodec<'tiles'> = { key: TILES_KEY, read: readTiles, write: writeTiles };
