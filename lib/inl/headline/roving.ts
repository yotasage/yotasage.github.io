/**
 * K13b (BL446): the headline strip's tiles as one toolbar (WAI-ARIA toolbar pattern): one Tab stop, the arrow keys
 * between its buttons (each tile and its ⋮, in reading order), Home and End to the first and last, no wrap-around (as
 * the plotter's toolbar); `presetFits` (BL447) says whether the preset's name has room under Customize… without pushing
 * a tile out of the row.
 */

/** The button an arrow key or Home/End moves to from `i` of `n` (`null`: the key is not one of the toolbar's). */
export function rovingIndex(n: number, i: number, key: string): number | null {
  if (n <= 0) return null;
  const at = Math.max(0, Math.min(n - 1, i));
  if (key === 'ArrowRight') return Math.min(n - 1, at + 1);
  if (key === 'ArrowLeft') return Math.max(0, at - 1);
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  return null;
}

/**
 * Whether the preset's name shows under Customize…: the tiles at their own widths (`natural`, padding and gaps
 * counted) fit the row's width now (`room`), less the width the name would add to the tools while it is not shown
 * (`extra`), so showing it never makes the row scroll; once shown it stays while the tiles still fit (no flicker).
 */
export function presetFits(natural: number, room: number, extra: number, shown: boolean): boolean {
  if (!(natural > 0) || !(room > 0)) return false;
  return shown ? natural <= room + 0.5 : natural + Math.max(0, extra) <= room + 0.5;
}
