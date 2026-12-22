/**
 * P6a: what every spec builder of `pyspec/` shares: a trace's look merged as `TraceSink.put` restyles its items
 * (frame.ts' `restyle`: colour, width and dash on lines and guides, markers on lines and points, the opacity on all),
 * the series list with the legend entry on each trace's first series, the legend's place, the notes in data units and
 * the SI prefix of an axis in volts.
 */
import { linearTicks, prefixedAxisLabel } from '../../../plotter/ticks';
import { dashOf } from '../../../plotter/scene/list';
import { LOOK_MARKER_SIZE, type ChartPanel, type ChartStyle, type ChartTrace, type FrameInput, type TraceKind, type TraceStyle } from '../../plot/frame';
import type { LegendPlace } from '../../plot/legend';
import type { InlNote } from '../../plot/annotateForm';
import { markerText } from '../../plot/annotate';
import { codeIndex } from './markers';
import { markPoint } from './marks';
import type { ChartTheme } from '../../chart/theme';
import type { PyFigure, PyFigureLook, PyFrame, LegendLoc, PyLegend, PyLook, PyNote, PyPanel, PySeries } from './types';

/** A drawn legend's place: the panel it lies in and its place there, or above the panels. */
export type LegendSpotAt = { panel: string; loc: LegendLoc } | 'above';

/** What a spec builder takes beside the chart's input: the chart's notes, its legend's place, a marker's unit. */
export interface PyExtras {
  notes?: readonly InlNote[] | null;
  legend?: LegendPlace | null;
  /** Hide the legend (as a chart drawn without one). */
  noLegend?: boolean;
  /** The unit a code marker's default label shows (`LSB`). */
  unit?: string;
  /** E7a: a marker's label from its code and value, as the drawn figure words it (annotate.ts `NoteOptions.label`). */
  label?: (code: number, value: number, trace: string, x: number) => string;
  /** K27b (BL593): where the drawn stack has its legend (look.ts `legendSpot`): a panel and place, or above. */
  spot?: LegendSpotAt | null;
  /** E7a: what an empty text box shows (the page's `inl.ann.placeholder`, as the drawn figure). */
  placeholder?: string;
}

const stroked = (kind: TraceKind): boolean => kind === 'line' || kind === 'guide';
const marked = (kind: TraceKind): boolean => kind === 'line' || kind === 'points';

/**
 * A series' look in a trace's style, as `restyle` draws its items: the colour; width and dash on a line or guide
 * trace's lines (`solid` takes a dash away); on a line trace the marker (`none` takes its own away, a shape reshapes
 * them or adds them at its points at `LOOK_MARKER_SIZE` without a size), on a points trace the symbol (`none` keeps
 * it); the size on both; the opacity times the alpha.
 */
export function lookOf(base: PyLook, s: TraceStyle | undefined, kind: TraceKind, lines = true): PyLook {
  if (!s) return base;
  const out: PyLook = { ...base };
  if (s.colour) out.colour = s.colour;
  if (stroked(kind) && lines) {
    if (s.width !== undefined) out.width = s.width;
    if (s.dash === 'solid') delete out.dash;
    else if (s.dash !== undefined) out.dash = dashOf(s.dash);
  }
  if (marked(kind)) {
    const had = !!base.marker && base.marker !== 'none';
    if (kind === 'line' && s.marker !== undefined) {
      if (s.marker === 'none') delete out.marker;
      else {
        out.marker = s.marker;
        if (!had && lines) out.markerSize = LOOK_MARKER_SIZE;
      }
    } else if (kind === 'points' && s.marker !== undefined && s.marker !== 'none') out.marker = s.marker;
    if (s.markerSize !== undefined && out.marker && out.marker !== 'none') out.markerSize = s.markerSize;
  }
  if (s.opacity !== undefined && s.opacity !== 1) out.alpha = (base.alpha ?? 1) * s.opacity;
  return out;
}

/** The series of one figure as they are made: ids in order, a trace's looks and its legend entry once. */
export class SeriesSink {
  private n = 0;
  private readonly named = new Set<string>();
  private readonly byId = new Map<string, ChartTrace>();
  constructor(traces: readonly ChartTrace[], private readonly style: ChartStyle | null | undefined) {
    for (const t of traces) this.byId.set(t.id, t);
  }

  hidden(trace: string): boolean {
    return !!this.style?.traces[trace]?.hidden;
  }

  /** The trace's colour without a style (its own). */
  colour(trace: string): string {
    return this.byId.get(trace)?.colour ?? '#000000';
  }

  /**
   * Adds a series of `trace` (null: a frame item) to `panel` unless the trace is hidden, its look restyled; the
   * trace's first series carries its legend name unless `legend` is false.
   */
  add<S extends PySeries>(panel: PyPanel, trace: string | null, base: PyLook, s: Omit<S, 'id' | 'trace' | 'label' | 'look'>, legend = true): S | null {
    const id = `s${this.n}`;
    if (trace === null) {
      this.n++;
      const out = { ...s, id, trace: null, label: null, look: base } as S;
      panel.series.push(out);
      return out;
    }
    if (this.hidden(trace)) return null;
    this.n++;
    const t = this.byId.get(trace);
    const kind = t?.kind ?? 'line';
    const lines = s.kind !== 'points' && s.kind !== 'text' && s.kind !== 'bars' && s.kind !== 'vspan' && s.kind !== 'hspan' && s.kind !== 'band' && s.kind !== 'step' && s.kind !== 'mesh';
    const look = s.kind === 'text' ? lookOf(base, this.style?.traces[trace], 'band') : lookOf(base, this.style?.traces[trace], kind, lines);
    const label = legend && t && !this.named.has(trace) ? t.label : null;
    if (label !== null) this.named.add(trace);
    const out = { ...s, id, trace, label, look } as S;
    panel.series.push(out);
    return out;
  }
}

/** The SI exponent of a volts axis over [y0, y1] (as the chart's ticks pick it) and its label with the prefix. */
export function prefixed(label: string, y0: number, y1: number, lengthPx: number, tickPx: number): { label: string; exp: number } {
  const t = linearTicks(y0, y1, { lengthPx, vertical: true, fontPx: tickPx, prefixInLabel: true, fmt: 'si' });
  return { label: prefixedAxisLabel(label, t.exp), exp: t.exp };
}

/** A panel of the figure from the chart's panel (its limits and share). */
export function panelOf(p: ChartPanel, xLabel: string | null, yLabel: string, o: { yExp?: number; xInteger?: boolean } = {}): PyPanel {
  return {
    id: p.id,
    share: p.h,
    ...(p.xFrom ? { xFrom: p.xFrom } : {}),
    xLabel,
    yLabel,
    yExp: o.yExp ?? 0,
    xLim: [p.x0, p.x1],
    yLim: [p.y0, p.y1],
    xLog: p.xLog,
    yLog: p.yLog,
    xInteger: o.xInteger ?? false,
    series: [],
  };
}

export const frameOf = (th: ChartTheme): PyFrame => ({ bg: th.bg, plot: th.plot, grid: th.grid, axis: th.axis, ink: th.ink, ink2: th.ink2 });

const LOCS: Record<string, PyLegend['loc']> = { tr: 'upper right', tl: 'upper left', br: 'lower right', bl: 'lower left' };

/** The legend in the top panel: at its corner, the nearest of matplotlib's nine places to a dragged one, else `best`. */
export function legendOf(panels: readonly PyPanel[], place: LegendPlace | null | undefined, off: boolean | undefined): PyLegend | null {
  if (off || !panels.some((p) => p.series.some((s) => s.label !== null))) return null;
  const panel = panels[0].id;
  if (place && Number.isFinite(place.fx) && Number.isFinite(place.fy)) {
    const third = (v: number) => (v < 1 / 3 ? 0 : v > 2 / 3 ? 2 : 1);
    const h = third(place.fx as number);
    const v = third(place.fy as number);
    const loc = ([['upper left', 'upper center', 'upper right'], ['center left', 'center', 'center right'], ['lower left', 'lower center', 'lower right']] as const)[v][h];
    return { loc, panel };
  }
  return { loc: place?.corner ? LOCS[place.corner] : 'best', panel };
}

const finite = Number.isFinite;
const inLim = (lim: readonly [number, number], v: number): boolean => v >= Math.min(lim[0], lim[1]) && v <= Math.max(lim[0], lim[1]);

/**
 * The chart's notes in data units: text boxes and arrows as they are stored; a code marker at its trace's point for
 * that code (the first line or points series of the trace holding it; a marker whose trace or code is gone is left
 * out, as the chart leaves it orphaned), labelled as the chart labels it. P6b-1: a note whose anchor (a box's point,
 * an arrow's tip, a marker's point) is outside its panel's limits is left out, as the chart's clip hides it. E7a: a
 * marker's label and an empty box's text as the drawn figure has them (`words`, the page's; `text · value`).
 */
export function notesOf(notes: readonly InlNote[] | null | undefined, panels: readonly PyPanel[], unit = '', words: Pick<PyExtras, 'label' | 'placeholder'> = {}): PyNote[] {
  const out: PyNote[] = [];
  for (const n of notes ?? []) {
    const panel = panels.find((p) => p.id === n.subplot);
    if (!panel) continue;
    const size = typeof n.fontSize === 'number' && finite(n.fontSize) ? n.fontSize : 10.5;
    const seen = (x: number, y: number) => inLim(panel.xLim, x) && inLim(panel.yLim, y);
    if (n.kind === 'textbox') {
      if (finite(n.x) && finite(n.y) && seen(n.x, n.y)) out.push({ panel: panel.id, kind: 'text', x: n.x, y: n.y, text: n.text || (words.placeholder ?? ''), colour: n.color, size });
    } else if (n.kind === 'arrow') {
      if (finite(n.x) && finite(n.y) && seen(n.x, n.y)) {
        const tail = finite(n.x2 as number) && finite(n.y2 as number);
        out.push({ panel: panel.id, kind: 'arrow', x: n.x, y: n.y, ...(tail ? { x2: n.x2, y2: n.y2 } : {}), text: n.text, colour: n.color, size });
      }
    } else {
      let at: { x: number; y: number } | null = null;
      if (panel.marks) at = markPoint(panel.marks, n.trace, n.code);
      else for (const s of panel.series) {
        if (s.trace !== n.trace || (s.kind !== 'line' && s.kind !== 'points' && s.kind !== 'bars')) continue;
        const ys = s.kind === 'bars' ? s.height : s.y;
        // K25a (BL433): at the code, else at the transition below it (an ADC's INL), as markers.ts' source finds it.
        const i = codeIndex(s.x, n.code);
        if (i >= 0 && finite(ys[i]) && !(s.kind === 'points' && s.yAxes)) {
          at = { x: s.x[i], y: ys[i] };
          break;
        }
      }
      if (!at || !seen(at.x, at.y)) continue;
      const value = words.label ? words.label(n.code, at.y, n.trace, at.x) : markerText(n.code, at.y, unit);
      const label = n.showLabel === false ? '' : n.text ? `${n.text} · ${value}` : value;
      const dragged = finite(n.labelDx as number) && finite(n.labelDy as number);
      out.push({ panel: panel.id, kind: 'marker', x: at.x, y: at.y, text: label, colour: n.color, size, ...(dragged ? { dx: n.labelDx, dy: n.labelDy } : {}) });
    }
  }
  return out;
}

/** The indices of `a` where `keep` holds. */
export function where(n: number, keep: (i: number) => boolean): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep(i)) out.push(i);
  return out;
}

/** `a` at `idx` as a plain array (all of it without `idx`). */
export function pick(a: ArrayLike<number>, idx?: readonly number[]): number[] {
  return idx ? idx.map((i) => a[i]) : Array.from(a);
}

/** The starts of the pieces a line breaks into (`brk[i]` set: a missing code before i). */
export function breaksOf(brk: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 1; i < brk.length; i++) if (brk[i]) out.push(i);
  return out;
}

const scaleOf = (v: number | undefined): number | undefined => (v !== undefined && Number.isFinite(v) && v > 0 && v !== 1 ? Math.min(3, Math.max(0.5, v)) : undefined);

/**
 * E3 (D86): the Export tab's look of a chart input (frame.ts' `FrameInput` fields, drawn by frameLook.ts) on its figure:
 * axis labels over the chart's (an x label only where the chart has one), marker sizes times the marker scale, the
 * legend's place, columns and box (`none`: no legend), and the title, grid, frame, ticks and text scales for the
 * writer. An input without them gives the figure as it was (the same object).
 */
export function withLook(fig: PyFigure, f: FrameInput & { theme?: ChartTheme }): PyFigure {
  const title = f.title && f.title.trim() ? f.title : undefined;
  const ms = f.markerScale !== undefined && Number.isFinite(f.markerScale) && f.markerScale > 0 && f.markerScale !== 1 ? f.markerScale : 1;
  if (!title && !f.grid && !f.frame && !f.ticks && !f.labels && !f.legend && ms === 1 && scaleOf(f.labelScale) === undefined && scaleOf(f.titleScale) === undefined) return fig;
  const panels = fig.panels.map((p): PyPanel => {
    const q: PyPanel = { ...p };
    const y = f.labels?.[`${p.id}.y`];
    const x = f.labels?.[`${p.id}.x`];
    if (typeof y === 'string' && y) q.yLabel = y;
    if (typeof x === 'string' && x && p.xLabel !== null) q.xLabel = x;
    if (ms !== 1) q.series = p.series.map((s) => (s.look.markerSize !== undefined ? ({ ...s, look: { ...s.look, markerSize: s.look.markerSize * ms } } as PySeries) : s));
    return q;
  });
  let legend = fig.legend;
  if (f.legend && legend) {
    const pl = f.legend.place;
    if (pl === 'none') legend = null;
    else {
      const loc: PyLegend['loc'] =
        pl === 'outside-right' ? 'outside right' : pl === 'below' ? 'below' : typeof pl === 'object' ? (legendOf(panels, pl, false)?.loc ?? 'best') : pl === 'auto' ? 'best' : LOCS[pl];
      const cols = Math.max(1, Math.min(6, Math.floor(f.legend.columns ?? 1) || 1));
      const keep = typeof pl === 'object' || (pl !== 'auto' && pl !== 'outside-right' && pl !== 'below');
      legend = { ...legend, loc, ...(cols > 1 ? { ncols: cols } : {}), ...(f.legend.frame === false ? { frameon: false } : {}), ...(keep ? { keep: true } : {}) };
    }
  }
  const look: PyFigureLook = { gridMinor: f.theme?.gridMinor ?? '#eef0f4' };
  if (title) look.title = title;
  if (f.grid) look.grid = f.grid;
  if (f.frame) look.frame = f.frame;
  if (f.ticks) look.ticks = f.ticks;
  const lsc = scaleOf(f.labelScale);
  const tsc = scaleOf(f.titleScale);
  if (lsc !== undefined) look.labelScale = lsc;
  if (tsc !== undefined) look.titleScale = tsc;
  return { ...fig, panels, legend, look };
}

const INNER: readonly LegendLoc[] = ['upper right', 'upper left', 'lower left', 'lower right'];

/**
 * K27b (BL593): a figure of several charts with its legend where the drawn figure has it (`spot`): an automatic one is
 * tried there first, then in every panel's corners (one free in the script's own layout), then above; one drawn above
 * goes straight above; a place the visitor chose names the panel it lies in. Outside places stay as they are.
 */
export function withSpot(fig: PyFigure, spot: LegendSpotAt | null | undefined): PyFigure {
  const lg = fig.legend;
  if (!spot || !lg || lg.loc === 'below' || lg.loc === 'outside right') return fig;
  if (lg.keep) return spot === 'above' ? fig : { ...fig, legend: { ...lg, ...spot } };
  if (spot === 'above') return { ...fig, legend: { ...lg, places: [] } };
  const rest = fig.panels.flatMap((p) => INNER.map((loc) => ({ panel: p.id, loc }))).filter((q) => q.panel !== spot.panel || q.loc !== spot.loc);
  return { ...fig, legend: { ...lg, places: [spot, ...rest] } };
}
