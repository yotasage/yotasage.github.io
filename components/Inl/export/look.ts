/**
 * E3 (D86, D87): the Export tab's look on a figure, the provider's side. `lookInput` puts a figure's trace looks over
 * the palette's (by trace order), its view, axis labels and title, and the look's grid, frame, ticks, marker scale and
 * legend on a family's chart input as frame.ts' `FrameInput` fields; the builders draw the traces in it, frameLook.ts
 * the frame (`lookChart`, `lookSource` for figures.ts' files) and the Python spec reads the same fields, so every
 * format gets one figure. `auto` in a look field leaves the field out (today's drawing). Plain TypeScript, no React;
 * loaded with the Export tab only.
 */
import { adcList } from '../../../lib/inl/chart/adc';
import { allanList, bitsList } from '../../../lib/inl/chart/arch';
import { compareList } from '../../../lib/inl/chart/compare';
import { auxList, driftModelList } from '../../../lib/inl/chart/driftfit';
import { overviewChart } from '../../../lib/inl/chart/overview';
import { resultsList } from '../../../lib/inl/chart/results';
import type { ChartTheme } from '../../../lib/inl/chart/theme';
import type { FigureSize, FigureSource } from '../../../lib/inl/export/figures';
import type { LegendSpotAt } from '../../../lib/inl/export/pyspec/common';
import type { FigureInput } from '../../../lib/inl/export/pyspec/index';
import { settlingBuilt } from '../../../lib/inl/export/pyspec/settling';
import { stackBuilt } from '../../../lib/inl/export/stackDraw';
import type { ExportFigure, LookFields } from '../../../lib/inl/exportTab/doc';
import { GREYS, paletteOf, type PaletteId } from '../../../lib/inl/exportTab/palettes';
import type { ChartTrace, FrameInput, TraceStyle } from '../../../lib/inl/plot/frame';
import { lookFigure, type Built, type LookFigure } from '../../../lib/inl/plot/frameLook';
import type { Measure, MoreLabel } from '../../../lib/inl/plot/legend';
import { noteLayout, withNotes, type InlNote, type NoteLayout, type NoteOptions } from '../../../lib/inl/plot/annotate';

/** The chart of a family's input. */
export function chartOf(fi: FigureInput): Built {
  switch (fi.family) {
    case 'results':
      return resultsList(fi.input);
    case 'adc':
      return adcList(fi.input);
    case 'compare':
      return compareList(fi.input);
    case 'bits':
      return bitsList(fi.input);
    case 'allan':
      return allanList(fi.input);
    case 'drift-model':
      return driftModelList(fi.input);
    case 'aux':
      return auxList(fi.input);
    case 'sweep':
      return overviewChart(fi.input);
    case 'settling':
      return settlingBuilt(fi.input);
    case 'stack':
      return stackBuilt(fi.input, chartOf);
  }
}

/** `fi` with `fields` over its input. */
export const withFrame = (fi: FigureInput, fields: FrameInput & { width?: number; height?: number }): FigureInput => ({ family: fi.family, input: { ...fi.input, ...fields } }) as FigureInput;

/**
 * The palette's looks by trace order. The data traces (not guides) are taken in groups of their own colour (a band
 * and its line, two references drawn alike stay alike), each group the palette's next entry: its colour; its dash on a
 * line drawn solid (a dash of its own is kept, so traces apart stay apart); its marker on points and on a line drawn
 * with markers (a line without markers gets none: thousands of codes would be a smear). Greyscale and Black draw the
 * guides grey and black. As in the Analyser: no looks.
 */
export function paletteLooks(traces: readonly ChartTrace[], id: PaletteId): Record<string, TraceStyle> {
  const out: Record<string, TraceStyle> = {};
  if (id === 'analyser') return out;
  const groups: string[] = [];
  for (const t of traces) if (t.kind !== 'guide' && !groups.includes(t.colour)) groups.push(t.colour);
  const pal = paletteOf(id, groups.length);
  for (const t of traces) {
    if (t.kind === 'guide') {
      if (id === 'grey' || id === 'black') out[t.id] = { colour: id === 'black' ? '#000000' : GREYS[1] };
      continue;
    }
    const e = pal[groups.indexOf(t.colour)];
    const s: TraceStyle = {};
    if (e.colour) s.colour = e.colour;
    if (e.dash && t.kind === 'line' && t.drawn?.dash === 'solid') s.dash = e.dash;
    if (e.marker && (t.kind === 'points' || (t.kind === 'line' && t.drawn?.marker !== undefined && t.drawn.marker !== 'none'))) s.marker = e.marker;
    if (s.colour || s.dash || s.marker) out[t.id] = s;
  }
  return out;
}

/** The frame fields of `figure` in `look` over a chart of `traces` (its plain build's, for the palette's order). */
export function lookFields(figure: ExportFigure, look: LookFields, traces: readonly ChartTrace[]): FrameInput {
  const looks: Record<string, TraceStyle> = paletteLooks(traces, look.palette);
  for (const [id, l] of Object.entries(figure.looks)) looks[id] = { ...looks[id], ...l };
  const f: FrameInput = { view: figure.view, style: { traces: looks }, ownLegend: false };
  if (figure.title.trim()) f.title = figure.title;
  if (look.grid !== 'auto') f.grid = look.grid === 'both' ? 'minor' : look.grid;
  if (look.frame !== 'auto') f.frame = look.frame;
  if (look.ticks !== 'auto') f.ticks = look.ticks;
  if (look.markerScale !== 1) f.markerScale = look.markerScale;
  if (Object.keys(figure.labels).length) f.labels = figure.labels;
  const lg = figure.legend ?? look.legend;
  if (lg.place !== 'auto' || lg.columns !== 1 || !lg.frame) f.legend = { place: lg.place, columns: lg.columns, frame: lg.frame };
  return f;
}

/** A family's input with `figure`'s look in `look` (`traces`: the plain chart's, built here when not given). */
export function lookInput(fi: FigureInput, figure: ExportFigure, look: LookFields, traces?: readonly ChartTrace[]): FigureInput {
  const tr = traces ?? chartOf(withFrame(fi, { view: figure.view, style: null, ownLegend: false })).traces;
  return withFrame(fi, lookFields(figure, look, tr));
}

/** Whether the legend is kept strictly off the data: a stack's (BL702) and a comparison's with a limit per code range or
 *  a curve (BL599), which the page draws with no legend over it to match. */
const strictLegend = (fi: FigureInput): boolean => fi.family === 'stack' || (fi.family === 'compare' && !!fi.input.guides.inlPath);

/** The figure of a looked input (`lookInput`) at `width` × `height` units, drawn by frameLook.ts (BL702: a stack's legend
 *  is strictly off the data). */
export function lookChart(fi: FigureInput, width: number, height: number, measure?: Measure, more?: MoreLabel): LookFigure {
  const th = (fi.input as { theme: ChartTheme }).theme;
  return lookFigure((w, h) => chartOf(withFrame(fi, { width: w, height: h })), fi.input, th, width, height, measure, more, strictLegend(fi));
}

const PLACES = [['upper left', 'upper center', 'upper right'], ['center left', 'center', 'center right'], ['lower left', 'lower center', 'lower right']] as const;

/** K27b (BL593): where a drawn stack has its legend, for its Python and TikZ (common.ts `withSpot`): the panel it lies
 *  in and the nearest of the nine places there, or above; null for one chart (its scripts place their own) or no legend. */
export function legendSpot(fi: FigureInput, fig: LookFigure): LegendSpotAt | null {
  const L = fig.legend;
  if (fi.family !== 'stack' || !L || !fig.panels.length) return null;
  const over = (p: { x: number; y: number; w: number; h: number }) => Math.max(0, Math.min(p.x + p.w, L.x + L.w) - Math.max(p.x, L.x)) * Math.max(0, Math.min(p.y + p.h, L.y + L.h) - Math.max(p.y, L.y));
  const p = fig.panels.reduce((a, b) => (over(b) > over(a) ? b : a));
  if (!(over(p) > 0)) return 'above';
  // The place by the room left on each side of it in the panel: at an edge, or in the middle.
  const third = (at: number, size: number, from: number, room: number) => {
    const free = room - size;
    const f = free > 0 ? (at - from) / free : 0.5;
    return f < 1 / 3 ? 0 : f > 2 / 3 ? 2 : 1;
  };
  return { panel: p.id, loc: PLACES[third(L.y, L.h, p.y, p.h)][third(L.x, L.w, p.x, p.w)] };
}

/** The place of `fi`'s legend as drawn at its own size (a stack's; null for any other figure, which is not drawn). */
export const spotOf = (fi: FigureInput, measure?: Measure, more?: MoreLabel): LegendSpotAt | null =>
  fi.family === 'stack' ? legendSpot(fi, lookChart(fi, fi.input.width, fi.input.height, measure, more)) : null;

/** E5b: what `lookSource` also does: draws the figure's text and arrow notes over its plots, and hands the plain
 *  build (its traces, panels and list at the figure's view, without the look) to `seen`, for the settings' rows. */
export interface LookExtra {
  notes?: readonly InlNote[];
  /** E6m: the markers' source and words (figureInput.ts `FigureMake.notes`); without it a marker is not drawn. */
  noteOpts?: NoteOptions;
  seen?(plain: Built): void;
  /** K19b (BL490): the panels as drawn with the look and the notes' layout on them (null without notes), in the
   *  figure's units, each time it is built: the preview's hit tests, drags and placing. */
  placed?(panels: LookFigure['panels'], notes: NoteLayout | null): void;
}

/**
 * figures.ts' source of a figure: `make` gives the family's input at a theme and size (an E2 builder), drawn with the
 * look; the palette's trace order is read once per theme.
 */
export function lookSource(make: (theme: ChartTheme, width: number, height: number) => FigureInput, figure: ExportFigure, look: LookFields, size: FigureSize, measure?: Measure, more?: MoreLabel, extra: LookExtra = {}): FigureSource {
  let traces: readonly ChartTrace[] | null = null;
  let seen: ChartTheme | null = null;
  return {
    size,
    build(theme, s) {
      const fi = make(theme, s.width, s.height);
      if (!traces || seen !== theme) {
        const plain = chartOf(withFrame(fi, { view: figure.view, style: null, ownLegend: false }));
        traces = plain.traces;
        seen = theme;
        extra.seen?.(plain);
      }
      const lf = lookChart(lookInput(fi, figure, look, traces), s.width, s.height, measure, more);
      const nl = extra.notes?.length ? noteLayout(extra.notes, lf.panels, theme, extra.noteOpts) : null;
      extra.placed?.(lf.panels, nl);
      return nl ? withNotes(lf.list, nl) : lf.list;
    },
  };
}
