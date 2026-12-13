// W4 (R41, D680–D683): the values strip's meter view as state, in the settings hub's `tiles` part beside the fold, so
// a switch is one undo entry and a reload keeps it. Tiny and framework-free: on the first load with the strip.
import type { TilesSettings } from '../settings';

/** The patch that turns the meter view on or off (off leaves no field, so the kept form is as before W4). */
export const meterPatch = (on: boolean): Partial<TilesSettings> => ({ meter: on ? true : undefined });

/** A change of the tiles: the meter view ends with the last tile, in the same undo entry (D682), so a later first tile
 * never opens straight into it. */
export const tilesPatch = (p: Partial<TilesSettings>): Partial<TilesSettings> => (p.list?.length === 0 ? { ...p, meter: undefined } : p);

/** Whether the meter view shows: on, with a tile, and some port or log open (D683: with none the start page shows and
 * the meter waits for the first port). */
export const meterShown = (t: TilesSettings, idle: boolean): boolean => !!t.meter && t.list.length > 0 && !idle;
