/**
 * V3a (D35): the frame contract of the INL & DNL analyser's charts. Every builder in `lib/inl/chart/` takes an optional
 * `ChartView` (an x and y domain per panel, absent or null = fitted to the data as before) and `ChartStyle` (per trace
 * id: hidden, colour) and returns, beside its display list, its `traces` (what can be hidden or recoloured, listed even
 * when hidden) and its `panels` (the plot rect in px and the domains drawn, linear or log10 per axis), which the pointer
 * maths, the legend (legend.ts) and the annotations (V5) work from. With the default view and an empty style a builder
 * returns exactly the list it returned before V3a (golden.test.ts). Every panel's data are drawn inside a clip of its
 * plot rect (`plotClip`), so a zoomed domain never draws over the axes.
 * A panel that shares its x axis with another (`ChartPanel.xFrom`) reads its x domain from that panel's view.
 */
import type { DisplayItem, DLClip } from '../../plotter/scene/list';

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
}

export interface ChartStyle {
  traces: Readonly<Record<string, TraceStyle>>;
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
}

/** Names of the traces by id, from the page's words; a builder's own label is used where none is given. */
export type TraceNames = Readonly<Record<string, string>>;

/** The optional inputs every builder on the frame takes. */
export interface FrameInput {
  view?: ChartView | null;
  style?: ChartStyle | null;
  names?: TraceNames | null;
  /** V4b-2: false leaves out a legend the chart draws of its own (Bits, Averaging, Noise, the comparisons), for the
   * page's legend (legend.ts' `chartLegend`); absent or true draws it as before. */
  ownLegend?: boolean;
}

/** The outputs every builder on the frame adds. */
export interface FrameOutput {
  traces: ChartTrace[];
  panels: ChartPanel[];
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

/**
 * The traces of one chart as it is built: `add` lists a trace once (a builder lists every trace its input asks for,
 * drawn in the domain or not), `put` adds a trace's item unless the style hides it, in the style's colour if it has one.
 * Without a style `put` is a plain push, so the default list is the old one.
 */
export class TraceSink {
  readonly traces: ChartTrace[] = [];
  private readonly ids = new Set<string>();
  private readonly styled: Readonly<Record<string, TraceStyle>> | null;

  constructor(style: ChartStyle | null | undefined, private readonly names: TraceNames | null | undefined) {
    this.styled = style && Object.keys(style.traces).length ? style.traces : null;
  }

  add(id: string, label: string, kind: TraceKind, colour: string, panel: string): void {
    if (this.ids.has(id)) return;
    this.ids.add(id);
    this.traces.push({ id, label: this.names?.[id] ?? label, kind, colour, panel });
  }

  hidden(id: string): boolean {
    return !!this.styled?.[id]?.hidden;
  }

  put(into: DisplayItem[], id: string, item: DisplayItem): void {
    if (!this.styled) {
      into.push(item);
      return;
    }
    const s = this.styled[id];
    if (s?.hidden) return;
    into.push(s?.colour ? recolour(item, s.colour) : item);
  }

  putAll(into: DisplayItem[], id: string, items: readonly DisplayItem[]): void {
    for (const it of items) this.put(into, id, it);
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
