/**
 * L9a: the charts the page shows, as builders an export can call with the print look (lib/inl/export/figures.ts).
 * Each chart registers its builder when it draws (the same input as on screen, without hover and drag) and removes
 * it when it goes; the Export menu and the charts' own export buttons read them here.
 */
import type { FigureSize, FigureSource } from '../../lib/inl/export/figures';
import type { ChartTheme } from '../../lib/inl/chart/theme';
import type { FigureInput } from '../../lib/inl/export/pyspec/index';
import type { PyExtras } from '../../lib/inl/export/pyspec/common';

/** L11c: `adc` is the ADC box's chart (the tab shown). */
export type FigureSlot = 'overview' | 'settling' | 'chart' | 'adc';

/**
 * P6b-2: `build(theme, size)` draws the chart at `size` (figure units; an export setup's layout, figures.ts
 * `figureLayout`); `size` is the chart's own, which the Default preset and the one-click exports use.
 */
export interface Figure extends FigureSource {
  /** The file name's stem (made safe on download) and the PDF's title. */
  name: string;
  /** P7: what the export dialog and Export ▾ call it, in the page's words ("A − B · INL"); `name` where absent. */
  title?: string;
  /**
   * P6c-2 (D55): the chart's input at `size` with its family and the notes and legend place as on screen, for the
   * Python figure (pyspec/index.ts `figureSpec`); absent for a chart without one (the settling chart).
   */
  py?(theme: ChartTheme, size: FigureSize): [FigureInput, PyExtras?];
}

const figures = new Map<FigureSlot, Figure>();
const listeners = new Set<() => void>();

export function setFigure(slot: FigureSlot, f: Figure | null): void {
  const was = figures.get(slot)?.name ?? null;
  if (f) figures.set(slot, f);
  else figures.delete(slot);
  if (was !== (f?.name ?? null)) for (const l of listeners) l();
}

/** P7: a figure's title, the source's name before the chart's (the chart's alone without a source). */
export const figureTitle = (source: string | null | undefined, chart: string): string => (source ? `${source} · ${chart}` : chart);

export const figureOf = (slot: FigureSlot): Figure | null => figures.get(slot) ?? null;

export function onFigures(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The size of an exported chart tab, in figure units (0.8 pt each: 608 × 352 pt). */
export const CHART_W = 760;
export const CHART_H = 440;
/** The exported chart tab's own size. */
export const CHART_SIZE: FigureSize = { width: CHART_W, height: CHART_H };
