/**
 * O2c: where the eye's mask badge ("MASK PASS", "MASK FAIL (n)") goes, so it never sits under the legend. One rule,
 * for the canvas and every export: the first corner of the eye's lane, 10 px in, in the order upper left, upper
 * right, lower left, lower right, whose box (with a 4 px gap) does not meet the legend's box; if every corner meets
 * it (a legend dragged over a small lane), just below the legend, else just above it, kept inside the lane.
 */

import type { EyeMaskResult } from '../eyePersistence';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The badge's height and its inset from the lane's edge (CSS px of the figure). */
export const EYE_BADGE_H = 20;
export const EYE_BADGE_INSET = 10;
const GAP = 4;

/** The badge's words (the same in every language, as the figure's other fixed marks). */
export function eyeBadgeText(mask: Pick<EyeMaskResult, 'passed' | 'violationCount'>): string {
  return mask.passed ? 'MASK PASS' : `MASK FAIL (${mask.violationCount})`;
}

/** Whether two boxes overlap once `a` is grown by `gap` on every side. */
export function boxesMeet(a: Box, b: Box, gap = 0): boolean {
  return a.x - gap < b.x + b.width && b.x < a.x + a.width + gap && a.y - gap < b.y + b.height && b.y < a.y + a.height + gap;
}

/** The badge's box (`w` wide) in `lane`, clear of `legend` (null: no legend). */
export function placeEyeBadge(lane: Box, w: number, legend: Box | null, h = EYE_BADGE_H): Box {
  const i = EYE_BADGE_INSET;
  const left = lane.x + i;
  const right = Math.max(left, lane.x + lane.width - i - w);
  const top = lane.y + i;
  const bottom = Math.max(top, lane.y + lane.height - i - h);
  const corners: Box[] = [
    { x: left, y: top, width: w, height: h },
    { x: right, y: top, width: w, height: h },
    { x: left, y: bottom, width: w, height: h },
    { x: right, y: bottom, width: w, height: h },
  ];
  if (!legend) return corners[0];
  for (const c of corners) if (!boxesMeet(c, legend, GAP)) return c;
  const x = Math.min(Math.max(lane.x, legend.x), Math.max(lane.x, lane.x + lane.width - w));
  const below = legend.y + legend.height + GAP + 2;
  if (below + h <= lane.y + lane.height) return { x, y: below, width: w, height: h };
  return { x, y: Math.max(lane.y, legend.y - GAP - 2 - h), width: w, height: h };
}
