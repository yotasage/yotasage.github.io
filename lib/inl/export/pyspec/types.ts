/**
 * P6a (D55): a chart of the INL & DNL analyser as a figure for matplotlib. Each chart family has a spec builder in this
 * folder (`results.ts`, `adc.ts`; P6b: compare, more, sweep) taking the same input as its display list and returning a
 * `PyFigure`: panels stacked top to bottom (their share of the height, labels with units, the limits the chart draws,
 * log and categorical axes) holding series with their data arrays and the trace's looks, the notes, and the legend's
 * place. `lib/inl/export/python.ts` writes one figure as a matplotlib script at an `ExportSetup`.
 *
 * Sizes (widths, dashes, marker radii, text) are in the chart's own units, the CSS px of the site's chart (the tick
 * text is 10); the writer prints them at the setup's points per unit. Colours are CSS colours as the chart has them
 * (the writer validates each through `pyColour`). Text is plain text: the writer escapes it, so no name starts
 * mathtext or Python code.
 */
import type { MarkerShape } from '../../../plotter/types';

/** A trace's look on one series, in chart units. */
export interface PyLook {
  colour: string;
  /** Line width (lines, guides, error bars, outlines). */
  width?: number;
  /** On/off lengths; absent or empty: solid. */
  dash?: readonly number[];
  /** Absent or `none`: no markers. */
  marker?: MarkerShape;
  /** Marker radius. */
  markerSize?: number;
  /** 0…1; absent: 1. */
  alpha?: number;
}

/**
 * Where a series' arrays come from in the chart's input (`src[array] = field`, read by the family's `…Field`), and
 * `idx` the indices taken when the series holds only some of them. Absent: the arrays are derived (a polynomial's
 * curve, the line through the limits, the histogram's bins). The writer ignores it; the checks read it.
 */
export interface PySource {
  fields: Readonly<Record<string, string>>;
  idx?: readonly number[];
}

interface SeriesBase {
  /** Unique in the figure (`s0`, `s1`, …): the artist's `gid` in the script. */
  id: string;
  /** The chart trace it draws (null: a frame item such as the zero line or the pick). */
  trace: string | null;
  /** Its legend entry (null: none; the first series of a trace carries it). */
  label: string | null;
  look: PyLook;
  src?: PySource;
}

/** A polyline; `breaks` are the indices where a new piece starts (the script puts NaN before them). */
export interface PyLine extends SeriesBase {
  kind: 'line';
  x: readonly number[];
  y: readonly number[];
  breaks?: readonly number[];
}

/** Steps over `edges` (one more than `y`): `ax.stairs`, filled or not. */
export interface PyStep extends SeriesBase {
  kind: 'step';
  edges: readonly number[];
  y: readonly number[];
  fill: boolean;
}

/** Bars of `width` (x units) at `x` (centres, or left edges with `align: 'edge'`) from 0. `hist`: the values and bin
 * edges the heights count, drawn with `ax.hist` (the heights are then matplotlib's own count). */
export interface PyBars extends SeriesBase {
  kind: 'bars';
  x: readonly number[];
  height: readonly number[];
  width: number;
  align: 'center' | 'edge';
  hist?: { values: readonly number[]; edges: readonly number[] };
}

/** Error bars ±`err` about `y` with caps `cap` long (each side, chart units). */
export interface PyErrorbar extends SeriesBase {
  kind: 'errorbar';
  x: readonly number[];
  y: readonly number[];
  err: readonly number[];
  cap: number;
}

/** A band `y ± err` filled, broken like a line. */
export interface PyBand extends SeriesBase {
  kind: 'band';
  x: readonly number[];
  y: readonly number[];
  err: readonly number[];
  breaks?: readonly number[];
}

/** Lines across the panel at each value. */
export interface PyHline extends SeriesBase {
  kind: 'hline';
  y: readonly number[];
}
export interface PyVline extends SeriesBase {
  kind: 'vline';
  x: readonly number[];
}

/** Shaded x ranges across the panel (`x0[i]`…`x1[i]`). */
export interface PyVspan extends SeriesBase {
  kind: 'vspan';
  x0: readonly number[];
  x1: readonly number[];
}

/** Markers alone; `yAxes`: y is a fraction of the panel's height (0 the bottom), x in data. */
export interface PyPoints extends SeriesBase {
  kind: 'points';
  x: readonly number[];
  y: readonly number[];
  yAxes?: boolean;
}

/** One text at (x, y): in data, or (`frame: 'axes'`) as fractions of the panel, or (`'xdata'`) x in data and y a
 * fraction; moved by (dx, dy) chart units (y up). */
export interface PyText extends SeriesBase {
  kind: 'text';
  text: string;
  x: number;
  y: number;
  frame: 'data' | 'axes' | 'xdata';
  dx?: number;
  dy?: number;
  ha: 'left' | 'center' | 'right';
  va: 'top' | 'center' | 'bottom';
  size: number;
  bold?: boolean;
}

export type PySeries = PyLine | PyStep | PyBars | PyErrorbar | PyBand | PyHline | PyVline | PyVspan | PyPoints | PyText;
export type PySeriesKind = PySeries['kind'];

export interface PyPanel {
  /** The chart's panel id (`main`, `res`, `dnl`, `inl`). */
  id: string;
  /** Its share of the panels' height (the chart's plot heights). */
  share: number;
  /** The panel whose x axis this one shares. */
  xFrom?: string;
  /** Null: no x label (a panel below carries it). */
  xLabel: string | null;
  yLabel: string;
  /** Tick labels divided by 10**yExp (the SI prefix is in `yLabel`); 0: plain. */
  yExp: number;
  /** The limits drawn (the view's, else fitted as the chart does). */
  xLim: readonly [number, number];
  yLim: readonly [number, number];
  xLog: boolean;
  yLog: boolean;
  /** Integer x ticks only (codes). */
  xInteger: boolean;
  /** Categorical x: tick labels at these positions. */
  xCategories?: { at: readonly number[]; labels: readonly string[] };
  series: PySeries[];
}

/** A note of the chart (annotateForm.ts' text box, arrow, code marker) in data units of its panel. */
export interface PyNote {
  panel: string;
  kind: 'text' | 'arrow' | 'marker';
  /** The text's anchor, the arrow's tip, the marker's point. */
  x: number;
  y: number;
  /** An arrow's tail (where its text sits). */
  x2?: number;
  y2?: number;
  text: string;
  colour: string;
  /** Chart units. */
  size: number;
}

/** The legend: matplotlib's `loc` (`best`: the emptiest place, as the chart's own legend picks a corner). */
export interface PyLegend {
  loc: 'best' | 'upper right' | 'upper left' | 'lower left' | 'lower right' | 'upper center' | 'lower center' | 'center left' | 'center right' | 'center';
  /** The panel it is drawn in. */
  panel: string;
}

/** The frame's colours (the chart theme's). */
export interface PyFrame {
  bg: string;
  plot: string;
  grid: string;
  axis: string;
  ink: string;
  ink2: string;
}

export interface PyFigure {
  /** The chart kind (`transfer`, `inl`, `dnl`, `hist`, `adc-hist`, `adc-trans`, …): the script's comment. */
  kind: string;
  /** The site's chart size in units (its aspect is the Default's). */
  width: number;
  height: number;
  /** Tick text and axis label sizes in units (10 and 10.5 on every chart). */
  tickSize: number;
  labelSize: number;
  frame: PyFrame;
  panels: PyPanel[];
  notes: PyNote[];
  legend: PyLegend | null;
}
