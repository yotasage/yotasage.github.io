/**
 * Colours shared by the tools' colour pickers (`components/UI/ColorSwatchPicker.tsx`): the plotter's default trace
 * palettes and the picker's swatch list. Kept apart from `lib/plotter/types.ts` (which re-exports
 * `DEFAULT_PALETTES`) so another tool that uses the picker loads only these few lines.
 */

/**
 * Default trace colours (D24, docs/plotter/design.md §7): Okabe–Ito in its order with black last (it is the axes' ink),
 * each the light, dark or High Contrast variant of its slot. Light: darkened only as far as 3:1 on the canvas needs
 * (orange, sky blue, yellow, reddish purple); Dark: each slot at least as far from the canvas as its light variant
 * (the blue leans to violet so it stays apart from sky blue); High Contrast: 7:1 on black, with grey for the yellow
 * (the focus colour is yellow there) and white for black. A trace whose stored colour is a slot of one set is drawn
 * with the same slot of the current set (`lib/plotter/traceStyle.ts`), so a workspace made in Light looks right in
 * Dark and HC.
 */
export const DEFAULT_PALETTES = {
  light: ['#bb8100', '#4794c0', '#009e73', '#968e29', '#0072b2', '#d55e00', '#c2739f', '#000000'],
  dark: ['#e69f00', '#56b4e9', '#009e73', '#f0e442', '#5b8cff', '#d55e00', '#cc79a7', '#ffffff'],
  hc: ['#e69f00', '#56b4e9', '#29ae8a', '#b8b8b8', '#8fa8ff', '#df843c', '#d083ad', '#ffffff'],
} as const;

const SLOT_NAMES = ['orange', 'skyBlue', 'bluishGreen', 'yellow', 'blue', 'vermilion', 'reddishPurple', 'black'] as const;

/**
 * The colour picker's swatches: the eight default slots first (light set; the plotter draws them as the dark or High
 * Contrast slot on those canvases), then scope and accent colours. `key` names it (`plotter.swatch.*`, in English and
 * Norwegian).
 */
export const CURATED_SWATCHES: ReadonlyArray<{ hex: string; key: string }> = [
  ...DEFAULT_PALETTES.light.map((hex, i) => ({ hex, key: `plotter.swatch.${SLOT_NAMES[i]}` })),
  { hex: '#0f766e', key: 'plotter.swatch.teal' },
  { hex: '#dc2626', key: 'plotter.swatch.crimson' },
  { hex: '#7c3aed', key: 'plotter.swatch.violet' },
  { hex: '#facc15', key: 'plotter.swatch.scopeYellow' },
  { hex: '#38bdf8', key: 'plotter.swatch.scopeCyan' },
  { hex: '#4ade80', key: 'plotter.swatch.scopeGreen' },
  { hex: '#fb7185', key: 'plotter.swatch.scopeRose' },
  { hex: '#64748b', key: 'plotter.swatch.slate' },
];
