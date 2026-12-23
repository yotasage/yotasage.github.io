/**
 * V3a (D35): the frame contract of the INL & DNL analyser's charts. Every builder in `lib/inl/chart/` takes an optional
 * `ChartView` (an x and y domain per panel, absent or null = fitted to the data as before) and `ChartStyle` (per trace
 * id: hidden, colour; P5a: width, dash, markers, opacity, name, drawn by restyle.ts) and returns, beside its display list, its `traces` (what can be hidden or recoloured, listed even
 * when hidden) and its `panels` (the plot rect in px and the domains drawn, linear or log10 per axis), which the pointer
 * maths, the legend (legend.ts) and the annotations (V5) work from. With the default view and an empty style a builder
 * returns exactly the list it returned before V3a (golden.test.ts). Every panel's data are drawn inside a clip of its
 * plot rect (`plotClip`), so a zoomed domain never draws over the axes.
 * A panel that shares its x axis with another (`ChartPanel.xFrom`) reads its x domain from that panel's view.
 */
import { ratioText } from '../unitWords';
import { dashOf, type DisplayItem, type DLClip, type DLText } from '../../plotter/scene/list';
import type { LineStyle, MarkerShape } from '../../plotter/types';

export type Domain = readonly [number, number];

/** One panel's domains; absent or null = fitted to the data. */
export interface PanelView {
  x?: Domain | null;
  y?: Domain | null;
}

/** Domains per panel id (`main`, `res`, `dnl`, `inl`; see each builder). */
export interface ChartView {
  panels: Readonly<Record<string, PanelView>>;
}

export const DEFAULT_VIEW: ChartView = Object.freeze({ panels: Object.freeze({}) });

export interface TraceStyle {
  hidden?: boolean;
  /** V6a: shown, for a trace the page hides until asked (the Sweep's P, N and common mode); the page turns it into `hidden`. */
  shown?: boolean;
  /** A CSS colour replacing every colour of the trace's items. */
  colour?: string;
  /** P5a (D53): the stroke width in px of a `line` or `guide` trace's lines (`LOOK_RANGE.width`). */
  width?: number;
  /** P5a: the line style of a `line` or `guide` trace's lines (the plotter's `dashOf`; `solid` takes a dash away). */
  dash?: LineStyle;
  /** P5a: a `line` trace's markers (`none` takes its own away, a shape reshapes its own or adds them at its lines'
   * points), or a `points` trace's symbol (`none` changes nothing there). */
  marker?: MarkerShape;
  /** P5a: the markers' radius in px (`LOOK_RANGE.markerSize`), on `line` and `points` traces. */
  markerSize?: number;
  /** P5a: multiplies the alpha of every item of the trace (`LOOK_RANGE.opacity`; 1 changes nothing). */
  opacity?: number;
  /** P5a: the trace's name in the legend and Traces ▾ in place of its own. */
  label?: string;
}

/** P5a: the ranges of the looks (plotState.ts reads and clamps by them). */
export const LOOK_RANGE = Object.freeze({ width: [0.5, 6], markerSize: [2, 12], opacity: [0.1, 1], label: 80 } as const);
export const LINE_STYLES: readonly LineStyle[] = ['solid', 'dashed', 'dotted', 'dashdot'];
export const MARKER_SHAPES: readonly MarkerShape[] = ['none', 'circle', 'square', 'triangle', 'diamond', 'cross'];
/** P5a: the markers' radius when a look adds them and gives no size. */
export const LOOK_MARKER_SIZE = 3;

/** P5a: how a trace is drawn without a style, read from its first stroked line and first markers as they are put
 * (`dash` only when it is one of the plotter's line styles; `marker` `none` for a line trace with lines and no markers
 * yet). The inspector shows these where the style sets nothing. */
export interface DrawnLook {
  width?: number;
  dash?: LineStyle;
  marker?: MarkerShape;
  markerSize?: number;
}

export interface ChartStyle {
  traces: Readonly<Record<string, TraceStyle>>;
  /** K13b (BL451): the traces' order, legend top to bottom and drawn first to last (the last on top), as last set;
   * absent: the builder's own order. Ids not in it keep their place after the trace they follow by default
   * (restyle.ts `mergeOrder`; drawn by `TraceSink.done` once restyle.ts is imported). */
  order?: readonly string[];
}

export const EMPTY_STYLE: ChartStyle = Object.freeze({ traces: Object.freeze({}) });

export type TraceKind = 'line' | 'band' | 'bars' | 'points' | 'guide';

export interface ChartTrace {
  /** Stable across sources (`inl`, `band`, `limit`, `poly:2`, `run:1`, …). */
  id: string;
  label: string;
  kind: TraceKind;
  /** The colour it is drawn in without a style. */
  colour: string;
  panel: string;
  /** P5a: its own look as drawn (`DrawnLook`), set once an item of it is put. */
  drawn?: DrawnLook;
  /** K13b (BL451): its place in the drawing (0 drawn first), set when its first item is put; with an order, the order's. */
  z?: number;
}

export interface ChartPanel {
  id: string;
  /** The plot rect in px. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** The domains drawn (data units, also on a log axis). */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  xLog: boolean;
  yLog: boolean;
  /** The panel whose view sets this panel's x domain (a shared x axis). */
  xFrom?: string;
  /** X is a category index (bits): integers at the category centres. */
  categorical?: boolean;
  /** K9 (BL429): the panel draws no y view (the Runs map's rows): no y wheel, key zoom, pan or box side changes it. */
  yFixed?: boolean;
  /** K24b (BL292): a few single dots, each a result: the legend keeps off them before it keeps off lines and shades. */
  sparse?: boolean;
}

/** Names of the traces by id, from the page's words; a builder's own label is used where none is given. */
export type TraceNames = Readonly<Record<string, string>>;

/** E3 (D86): the legend's place in a figure: legend.ts' corners or a dragged `{ fx, fy }`, right of or below the plots, or none. */
export type FrameLegendPlace = 'auto' | 'tr' | 'tl' | 'br' | 'bl' | 'outside-right' | 'below' | 'none' | { fx: number; fy: number };

/** The optional inputs every builder on the frame takes. */
export interface FrameInput {
  view?: ChartView | null;
  style?: ChartStyle | null;
  names?: TraceNames | null;
  /** V4b-2: false leaves out a legend the chart draws of its own (Bits, Averaging, Noise, the comparisons), for the
   * page's legend (legend.ts' `chartLegend`); absent or true draws it as before. */
  ownLegend?: boolean;
  /** E3 (D86): the Export tab's look, drawn by frameLook.ts and the Python spec, never by the builders (absent: as before). */
  title?: string;
  grid?: 'none' | 'major' | 'minor';
  frame?: 'box' | 'axes' | 'none';
  ticks?: 'in' | 'out';
  labelScale?: number;
  titleScale?: number;
  markerScale?: number;
  /** Axis labels by `<panel>.<x|y>`, over the chart's own. */
  labels?: Readonly<Record<string, string>>;
  legend?: { place: FrameLegendPlace; columns?: number; frame?: boolean };
  /** K24b (BL297): the levels are a ratio to a reference log: where the chart writes volts it writes V/V. */
  ratio?: boolean;
}

/** K28 (BL719): a place a text of the chart can stand at, and a text with its free places in order (the first is where it
 *  is), so a legend put over the finished chart can move it on (chart/adcWords.ts); `w`: its width in px. */
export interface TextSpot {
  x: number;
  y: number;
  align: 'left' | 'right';
  baseline: 'top' | 'bottom';
}
export interface PlacedText {
  item: DLText;
  w: number;
  spots: TextSpot[];
}

/** The outputs every builder on the frame adds. */
export interface FrameOutput {
  traces: ChartTrace[];
  panels: ChartPanel[];
  texts?: PlacedText[];
}

const goodDomain = (d: Domain | null | undefined, log: boolean): d is Domain =>
  !!d && Number.isFinite(d[0]) && Number.isFinite(d[1]) && d[1] > d[0] && (!log || d[0] > 0);

/** The panel's set domain of an axis, or null (fit): only a finite, increasing (and on a log axis positive) pair counts. */
export function viewDomain(view: ChartView | null | undefined, panel: string, axis: 'x' | 'y', log = false): Domain | null {
  const d = view?.panels[panel]?.[axis];
  return goodDomain(d, log) ? d : null;
}

/** Whether the view sets any domain of these panels. */
export function viewSets(view: ChartView | null | undefined, panels: readonly string[]): boolean {
  return panels.some((p) => viewDomain(view, p, 'x') !== null || viewDomain(view, p, 'y') !== null);
}

/** The clip of a panel's plot rect around its data items. */
export function plotClip(p: { x: number; y: number; w: number; h: number }, items: DisplayItem[]): DLClip {
  return { k: 'clip', x: p.x, y: p.y, w: p.w, h: p.h, items };
}

/** A copy of `item` with every colour (fill, stroke, marker or text colour) set to `colour`. */
export function recolour(item: DisplayItem, colour: string): DisplayItem {
  switch (item.k) {
    case 'rect':
    case 'rrect':
    case 'path': {
      const out = { ...item };
      if (item.fill !== undefined) out.fill = colour;
      if (item.stroke) out.stroke = { ...item.stroke, color: colour };
      return out;
    }
    case 'markers':
    case 'text':
      return { ...item, color: colour };
    case 'clip':
      return { ...item, items: item.items.map((it) => recolour(it, colour)) };
    default:
      return item;
  }
}

/** P5a: whether a style sets a look the items show beyond hidden and colour (an opacity of 1 changes nothing). */
export const hasLook = (s: TraceStyle | null | undefined): boolean =>
  !!s && (s.width !== undefined || s.dash !== undefined || s.marker !== undefined || s.markerSize !== undefined || (s.opacity !== undefined && s.opacity !== 1));

/** The plotter's line style of a dash pattern (absent or empty: solid), undefined for a pattern of its own. */
export function lineStyleOf(dash: readonly number[] | undefined): LineStyle | undefined {
  if (!dash || !dash.length) return 'solid';
  for (const s of LINE_STYLES) {
    const a = dashOf(s);
    if (a.length === dash.length && a.every((v, i) => v === dash[i])) return s;
  }
  return undefined;
}

/** What a line trace in a marker look has drawn so far: the markers added at its lines, or its own markers ('own'). */
export type LineMarks = { into: DisplayItem[]; item: DisplayItem }[] | 'own';

/** P6c-1 (B-JS): how `TraceSink.put` draws an item of a trace whose style has a look (restyle.ts). */
export type LookPut = (into: DisplayItem[], id: string, item: DisplayItem, s: TraceStyle, kind: TraceKind, marks: Map<string, LineMarks>) => void;
let lookPut: LookPut | null = null;
/** K13b (BL451): how `TraceSink.done` puts the traces in a style's order (restyle.ts `orderTraces`; until it is
 * imported a chart draws in its own order). */
export type OrderDone = (traces: ChartTrace[], order: readonly string[], lists: ReadonlySet<DisplayItem[]>, owner: ReadonlyMap<DisplayItem, string>) => ChartTrace[];
let orderDone: OrderDone | null = null;
/** Set by restyle.ts when it is imported. */
export const setOrderDone = (f: OrderDone): void => {
  orderDone = f;
};

/** Set by restyle.ts when it is imported. */
export const setLookPut = (f: LookPut): void => {
  lookPut = f;
};
/** Whether a look beyond the colour is drawn now (restyle.ts imported); until then such a trace draws in its colour alone. */
export const lookDrawn = (): boolean => lookPut !== null;

/**
 * The traces of one chart as it is built: `add` lists a trace once (a builder lists every trace its input asks for,
 * drawn in the domain or not), `put` adds a trace's item unless the style hides it, restyled by its look.
 * Without a style `put` is a plain push, so the default list is the old one; with a style and no look beyond the colour
 * it recolours as before V3a's goldens. P5a: a look beyond the colour (width, dash, markers, opacity) is drawn by
 * restyle.ts' `putLook` (P6c-1: out of the first load, set by importing it; the colour alone until then). Each
 * trace's `drawn` look is read from its first items.
 */
export class TraceSink {
  readonly traces: ChartTrace[] = [];
  private readonly byId = new Map<string, ChartTrace>();
  private readonly styled: Readonly<Record<string, TraceStyle>> | null;
  private readonly lineMarks = new Map<string, LineMarks>();
  /** K13b (BL451): with an order, which trace each item put belongs to and the lists they went into. */
  private readonly order: readonly string[] | null;
  private readonly owner = new Map<DisplayItem, string>();
  private readonly lists = new Set<DisplayItem[]>();
  private drawnN = 0;

  constructor(style: ChartStyle | null | undefined, private readonly names: TraceNames | null | undefined, private readonly ratio?: boolean) {
    this.styled = style && Object.keys(style.traces).length ? style.traces : null;
    this.order = style?.order?.length ? style.order : null;
  }

  /**
   * The traces, in the style's order when it has one (K13b, BL451): then every list items were put into has its
   * traces' items put back into the places they took, in that order (stable within a trace), so the later traces
   * draw over the earlier ones; the other items (axes, grid, the pick) keep their places. Called once, when built.
   */
  done(): ChartTrace[] {
    return this.order && orderDone ? orderDone(this.traces, this.order, this.lists, this.owner) : this.traces;
  }

  add(id: string, label: string, kind: TraceKind, colour: string, panel: string): void {
    if (this.byId.has(id)) return;
    const t: ChartTrace = { id, label: this.styled?.[id]?.label || (this.names?.[id] ?? (this.ratio ? ratioText(label) : label)), kind, colour, panel };
    this.byId.set(id, t);
    this.traces.push(t);
  }

  hidden(id: string): boolean {
    return !!this.styled?.[id]?.hidden;
  }

  put(into: DisplayItem[], id: string, item: DisplayItem): void {
    if (this.order) {
      const n = into.length;
      this.putStyled(into, id, item);
      this.lists.add(into);
      for (let i = n; i < into.length; i++) this.owner.set(into[i], id);
      return;
    }
    this.putStyled(into, id, item);
  }

  private putStyled(into: DisplayItem[], id: string, item: DisplayItem): void {
    const t = this.byId.get(id);
    if (t) {
      if (t.z === undefined) t.z = this.drawnN++;
      noteDrawn(t, item);
    }
    if (!this.styled) {
      into.push(item);
      return;
    }
    const s = this.styled[id];
    if (!s) {
      into.push(item);
      return;
    }
    if (s.hidden) return;
    if (!hasLook(s) || !lookPut) {
      into.push(s.colour ? recolour(item, s.colour) : item);
      return;
    }
    lookPut(into, id, item, s, t?.kind ?? 'line', this.lineMarks);
  }

  putAll(into: DisplayItem[], id: string, items: readonly DisplayItem[]): void {
    for (const it of items) this.put(into, id, it);
  }
}

/** Reads a trace's own look from an item put (its first stroked path and its first markers). */
function noteDrawn(t: ChartTrace, item: DisplayItem): void {
  if (item.k === 'clip') {
    for (const c of item.items) noteDrawn(t, c);
    return;
  }
  if (item.k === 'path' && item.stroke) {
    if (t.drawn?.width !== undefined) return;
    const d: DrawnLook = (t.drawn ??= {});
    d.width = item.stroke.width;
    const ls = lineStyleOf(item.stroke.dash);
    if (ls) d.dash = ls;
    if (t.kind === 'line' && d.marker === undefined) d.marker = 'none';
  } else if (item.k === 'markers') {
    if (t.drawn?.markerSize !== undefined) return;
    const d: DrawnLook = (t.drawn ??= {});
    d.marker = item.shape;
    d.markerSize = item.size;
  }
}

/** A linear panel from a layout's rect and domains. */
export function linearPanel(id: string, x: number, y: number, w: number, h: number, x0: number, x1: number, y0: number, y1: number, extra: Partial<ChartPanel> = {}): ChartPanel {
  return { id, x, y, w, h, x0, x1, y0, y1, xLog: false, yLog: false, ...extra };
}

/** Pixel → data on a panel's x axis (log10 on a log axis). */
export function panelXValue(p: ChartPanel, px: number): number {
  const f = (px - p.x) / p.w;
  return p.xLog ? 10 ** (Math.log10(p.x0) + f * (Math.log10(p.x1) - Math.log10(p.x0))) : p.x0 + f * (p.x1 - p.x0);
}

/** Pixel → data on a panel's y axis (log10 on a log axis). */
export function panelYValue(p: ChartPanel, py: number): number {
  const f = (p.y + p.h - py) / p.h;
  return p.yLog ? 10 ** (Math.log10(p.y0) + f * (Math.log10(p.y1) - Math.log10(p.y0))) : p.y0 + f * (p.y1 - p.y0);
}

/** Data → pixel on a panel's x axis. */
export function panelX(p: ChartPanel, v: number): number {
  return p.xLog ? p.x + ((Math.log10(v) - Math.log10(p.x0)) / (Math.log10(p.x1) - Math.log10(p.x0))) * p.w : p.x + ((v - p.x0) / (p.x1 - p.x0)) * p.w;
}

/** Data → pixel on a panel's y axis. */
export function panelY(p: ChartPanel, v: number): number {
  return p.yLog ? p.y + p.h - ((Math.log10(v) - Math.log10(p.y0)) / (Math.log10(p.y1) - Math.log10(p.y0))) * p.h : p.y + p.h - ((v - p.y0) / (p.y1 - p.y0)) * p.h;
}
