// The capture builder's Apply in the serial monitor (step L9b): the shared half puts the capture in the list and takes the
// loggers along (lib/logging/page/captureBuild.ts `applyInLists`); the tiles follow the values it renamed. Loaded with the
// builder, as captureBuild.ts is. Framework-free.

import { applyInLists, type ApplyProblem } from '../../logging/page/captureBuild';
import type { ListCapture } from '../../logging/page/captureList';
import { renameTiles } from './modelPlan';
import type { ModelParts } from './modelParts';

/** The capture put in the list, its renamed values carried to loggers and tiles (D580). One change of the three parts: one undo entry. */
export function applyCapture(parts: ModelParts, c: ListCapture): { value: ModelParts; added: boolean; problem?: undefined } | { value?: undefined; problem: ApplyProblem } {
  const r = applyInLists(parts, c);
  if (!('added' in r)) return { problem: r.problem };
  let tiles = parts.tiles;
  for (const [from, to] of r.renames) tiles = renameTiles(tiles, from, to);
  return { value: { ...r.value, tiles }, added: r.added };
}
