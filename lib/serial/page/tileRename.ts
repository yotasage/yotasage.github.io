// W5 (R39, D694): "Rename" from the tile itself (a double-click or F2 on a tile of the values strip) asks Inspector ›
// Tile, loaded lazily and perhaps not shown yet, to put the focus in its "Name on the tile" field. The ask waits here
// until the field takes it: at once when it is shown (the event), else when it mounts. Framework-free.

export const TILE_RENAME_EVENT = 'serial:tile-rename';

let pending: string | null = null;

/** Asks the field of tile `id` for the focus. */
export function askRename(id: string): void {
  pending = id;
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(TILE_RENAME_EVENT, { detail: id }));
}

/** True (once) when the focus was asked for tile `id`. */
export function takeRename(id: string): boolean {
  if (pending !== id) return false;
  pending = null;
  return true;
}
