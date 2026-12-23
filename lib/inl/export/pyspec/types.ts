/**
 * P6a (D55): a chart of the INL & DNL analyser as a figure for matplotlib. Each chart family has a spec builder in this
 * folder (`results.ts`, `adc.ts`; P6b-1: `compare.ts`, `more.ts`, `sweep.ts`, all reached through `index.ts`) taking the same input as its display list and returning a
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

/** Shaded x ranges across the panel (`x0[i]`…`x1[i]`); K18b: `yAxes`, from and to as fractions of the panel's height
 *  (0 the bottom; absent: all of it). */
export interface PyVspan extends SeriesBase {
  kind: 'vspan';
  x0: readonly number[];
  x1: readonly number[];
  yAxes?: readonly [number, number];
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
  /** E4c: shorter forms, in order, for when `text` fits its panel on neither side of its point (fitText.ts' fitSide).
   *  K18c (BL496): of a corner text (fitText.ts `cornerText`), the forms tried in every corner before it is backed. */
  alt?: readonly string[];
  /** K18c (BL496): a point's label (offset by dx, dy; frame `data`, or `xdata` at an edge): `sides` it may go to the
   *  point's other sides (mirrored left to right, up to down, both; an `xdata` text to the panel's other edge), the
   *  first where it covers no data and stays in its panel; `stay` it keeps its place (a run's name). Where none is
   *  free, a backing (Python's `fit_point`, tikz.ts). */
  around?: 'sides' | 'stay';
  /** K18c (BL496): where no place is free the text is left out rather than backed: the legend names its point in the
   *  same words (the Allan chart's minimum). */
  drop?: boolean;
  /** K28 (BL720): a corner text also kept clear of the guide lines and the legend, and with no free corner written over
   *  the panel's top edge at its right rather than backed (the ADC's "end-point line"; chart/adcWords.ts). */
  over?: boolean;
}

/** P6b-1: shaded y ranges across the panel (`y0[i]`…`y1[i]`). */
export interface PyHspan extends SeriesBase {
  kind: 'hspan';
  y0: readonly number[];
  y1: readonly number[];
}

/** P6b-1: the area between `lo` and `hi` over `x` (an envelope), its edges drawn in the look's width; NaN leaves a gap. */
export interface PyFill extends SeriesBase {
  kind: 'fill';
  x: readonly number[];
  lo: readonly number[];
  hi: readonly number[];
}

/**
 * P6b-1: a code × row map (`ax.pcolormesh`): `rows[k]` holds a value per code of `x` (sorted; each cell x ± 0.5, codes
 * apart leave empty cells between them), row 0 at the top; a value v takes `colours[i]` where `bounds[i]` ≤ v <
 * `bounds[i + 1]`, NaN no cell. `bar`: the colour bar's label and ticks.
 */
export interface PyMesh extends SeriesBase {
  kind: 'mesh';
  x: readonly number[];
  rows: ReadonlyArray<readonly number[]>;
  colours: readonly string[];
  bounds: readonly number[];
  bar: { label: string; ticks: readonly number[] };
}

export type PySeries = PyLine | PyStep | PyBars | PyErrorbar | PyBand | PyHline | PyVline | PyVspan | PyHspan | PyFill | PyMesh | PyPoints | PyText;
export type PySeriesKind = PySeries['kind'];

/** K27c (BL598): what a marker's key is on a trace of a chart without a code axis (marks.ts), and where each key is. */
export interface PyMarks {
  of: 'code' | 'visit' | 'time' | 'bit' | 'tau';
  key: readonly number[];
  x: readonly number[];
  y: readonly number[];
  /** The values' unit (`V` with an SI prefix) and significant figures in the label. */
  unit: string;
  digits: number;
  /** x is a clock time in ms (`visit`; else seconds from the start) or an averaging time (`tau`; else a block size). */
  timed?: boolean;
  /** x is not the visit's time but the auxiliary value. */
  aux?: boolean;
  /** How far off a key each point still answers to (a visit: half its length). */
  half?: readonly number[];
  /** Points beside or over each other: the nearest one to the pointer, not the nearest along x. */
  cloud?: boolean;
  /** Bits: each category's position, and how far beside it the series is drawn at so many px per category. */
  shift?: { at: readonly number[]; by(pxPerCategory: number): number };
  colour: string;
}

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
  /** P6b-1: categorical y (the Runs map's rows). */
  yCategories?: { at: readonly number[]; labels: readonly string[] };
  /** P6b-1: x in ms of a clock (`clock` local, `clock-utc`) written as times of day, or (`seconds`) as seconds. */
  xTime?: 'clock' | 'clock-utc' | 'seconds';
  /** P6b-1: a title over the panel, at its left (the Drift chart's code, the Averaging chart's). */
  title?: string;
  series: PySeries[];
  /** K27c (BL598): by trace, what its markers are pinned to when that is not a code on the x axis (marks.ts). */
  marks?: Readonly<Record<string, PyMarks>>;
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
  /**
   * P7: a marker's dragged label, its box's top-left from the point in chart units (y down, as `labelDx`/`labelDy`);
   * absent: the automatic place. The leader is dashed in the automatic place and solid once dragged, as on the chart.
   */
  dx?: number;
  dy?: number;
}

export type LegendLoc = 'best' | 'upper right' | 'upper left' | 'lower left' | 'lower right' | 'upper center' | 'lower center' | 'center left' | 'center right' | 'center' | 'outside right' | 'below';

/** The legend: matplotlib's `loc` (`best`: the emptiest place, as the chart's own legend picks a corner). */
export interface PyLegend {
  /** E3: `outside right` (right of the panels, at their top) and `below` (under them) are the figure's legend. */
  loc: LegendLoc;
  /** The panel it is drawn in. */
  panel: string;
  /** E3: columns (absent: 1) and its box (absent: drawn). */
  ncols?: number;
  frameon?: boolean;
  /** E3: a place the visitor chose (a corner, a dragged place): kept even where it covers data. */
  keep?: boolean;
  /** K27b (BL593): a stack's automatic legend: the places tried in order (the drawn figure's first), then above the
   *  panels; none: straight above, where the drawn figure has it. */
  places?: readonly { panel: string; loc: LegendLoc }[];
}

/** E3 (D86): the Export tab's look over the chart's own (frame.ts' `FrameInput` fields; absent: as before). */
export interface PyFigureLook {
  title?: string;
  grid?: 'none' | 'major' | 'minor';
  frame?: 'box' | 'axes' | 'none';
  ticks?: 'in' | 'out';
  labelScale?: number;
  titleScale?: number;
  /** The minor grid's colour (the theme's). */
  gridMinor: string;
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
  /**
   * P6b-1: panels in a grid (the pair side by side over its common mode); absent: stacked top to bottom in order.
   * A row's height is the largest share of its panels; columns are equal.
   */
  grid?: { rows: number; cols: number; cells: ReadonlyArray<{ panel: string; row: number; col: number; colSpan?: number }> };
  /** E3: the look (`withLook` in common.ts); absent: the chart's own. */
  look?: PyFigureLook;
}
