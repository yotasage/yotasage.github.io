// The Captures section's reading of a value fed by several tracks (BL624, D728). A file of its own because mirror.ts is
// on the page's first load (B-JS) and the section's rows are not.

import type { ValueTrack } from '../../logging/valueTrack';

/**
 * BL624 (D728): `best` becomes column `column` of `track`'s newest text that was not empty when that is newer than
 * what `best` holds (several tracks may feed one value: a tile's watch and loggers of the port).
 */
export function newerText(best: { time: number; text: string }, track: ValueTrack | undefined, column: string): void {
  const i = track ? track.columns.indexOf(column) : -1;
  if (!track || i < 0) return;
  const t = track.lastTimes[i];
  const text = track.last[i];
  if (text === '' || text === undefined || !(t >= best.time)) return;
  best.time = t;
  best.text = text;
}
