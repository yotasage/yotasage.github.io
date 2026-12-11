/**
 * L9a, E7a: which of the chart button's slots holds a chart now. Each chart sets its slot's name when it draws and
 * clears it when it goes; the chart's export button (FigureButton.tsx) is enabled while its slot holds a name, and the
 * Export tab (export/ExportView.tsx `shownTarget`) reads the ADC slot's name for the chart kind shown. The figures
 * themselves are built by the Export tab from its own inputs (export/inputs/), so nothing else is kept here.
 */

/** L11c: `adc` is the ADC box's chart (the tab shown). */
export type FigureSlot = 'overview' | 'chart' | 'adc';

const names = new Map<FigureSlot, string>();
const listeners = new Set<() => void>();

/** `name` is the chart's stem (the ADC box's ends in `_code_histogram` or `_transition_levels`); null when it goes. */
export function setFigure(slot: FigureSlot, name: string | null): void {
  const was = names.get(slot) ?? null;
  if (name) names.set(slot, name);
  else names.delete(slot);
  if (was !== name) for (const l of listeners) l();
}

export const figureOf = (slot: FigureSlot): string | null => names.get(slot) ?? null;

export function onFigures(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
