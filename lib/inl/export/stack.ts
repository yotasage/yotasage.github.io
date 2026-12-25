/**
 * K19a (BL488): a figure composed of several charts stacked top to bottom, as (a), (b), … in one file. Each part is
 * one of the analyser's charts (`StackPart.make`: its family's input at a size, as figureInput.ts makes them); the
 * stack holds the Export tab's look fields (frame.ts' `FrameInput`) for the whole figure and hands each part its share
 * of them: the view of its own panels, the trace looks, the names. With `shareX` the parts share one x axis (the
 * codes): one domain for all (the view's on the top panel, else the union of the parts' own), the x tick labels and
 * the x label only under the bottom part.
 *
 * Panel ids: a part's `main` panel is the part's id (`inl`, `dnl`), any other panel `<part>-<panel>`, so views,
 * axis labels and notes name them. Trace ids stay the chart's own: a trace in two parts with the same name is one
 * trace (one look, one legend entry); with another name the later part's is `<part>:<id>`.
 *
 * This file is the stack's data and its figure spec for Python, TikZ and CSV (`stackSpec`, through pyspec/index.ts);
 * the drawn figure is stackDraw.ts'. Plain TypeScript; the Export tab only.
 */
import type { ChartTheme } from '../chart/theme';
import type { ChartStyle, ChartView, FrameInput, PanelView, TraceNames, TraceStyle } from '../plot/frame';
import { legendOf, notesOf, type PyExtras } from './pyspec/common';
import type { FigureInput } from './pyspec/index';
import type { PyFigure, PyPanel, PySeries } from './pyspec/types';

/** One chart of a stack. */
export interface StackPart {
  /** Its panel id prefix and the chart kind (`inl`, `dnl`). */
  id: string;
  /** The panel letter (`a`, `b`). */
  letter: string;
  /** Its share of the plots' height. */
  share: number;
  /** K26b (BL897): its name over its top plot, after the letter (`(b) A`); absent: the letter alone. */
  name?: string;
  /** K27b (BL893): the panel that sets its x axis (default `main`; the ADC's transitions: `dnl`). */
  first?: string;
  /** The chart's family input at `width` × `height` units (no look fields: the stack hands them in). */
  make(width: number, height: number): FigureInput;
}

/** The stack's input: its parts, the theme and size, the Export tab's look over the whole figure. */
export interface StackInput extends FrameInput {
  /** The composed kind (`inl-dnl`): the scripts' comment. */
  kind: string;
  theme: ChartTheme;
  width: number;
  height: number;
  parts: readonly StackPart[];
  /** One x axis for every part (the code axis). */
  shareX: boolean;
  /** Panel letters (a), (b), … over each part. */
  letters: boolean;
  /** K27b (BL893): figures the visitor combined: every trace id is its part's (`a:inl`), so each keeps its own look; the
   *  legend names a trace once when an earlier part has its name and colour, else with the part's letter (`legendAs`). */
  own?: boolean;
}

/** The stacked figures the Export tab offers: each composed kind's charts, top to bottom. */
export const STACKS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  'inl-dnl': Object.freeze(['inl', 'dnl']),
  /** K26b (BL897): the pair's Drift model over P's and N's, each on its own log's clock (no shared x). */
  'model-pn': Object.freeze(['model', 'p', 'n']),
  /** K27b (BL893): the levels over their INL, the runs over the two directions, an ADC's code counts over its transitions. */
  'transfer-inl': Object.freeze(['transfer', 'inl']),
  'runs-updown': Object.freeze(['runs', 'updown']),
  'adc-hist-trans': Object.freeze(['adc-hist', 'adc-trans']),
});
/** K27b (BL893): the kind of a figure the visitor combined from two of the list (its charts in `ExportFigure.parts`). */
export const COMBINED = 'combined';
export const isStackKind = (kind: string): boolean => kind === COMBINED || Object.prototype.hasOwnProperty.call(STACKS, kind);
/** K27b: a chart's share of a stack's height (the ADC's transitions are two plots), its id there and its x axis' panel. */
export const partShare = (kind: string): number => (kind === 'adc-trans' ? 1.6 : 1);
export const partId = (kind: string): string => kind.replace(/^adc-/, '');
export const partFirst = (kind: string): string | undefined => (kind === 'adc-trans' ? 'dnl' : undefined);
/** K27b: how many charts high a stacked figure's page is (its charts' shares), from its kind or its own parts. */
export const stackCharts = (fig: { kind?: string; parts?: readonly { kind: string }[] }): number =>
  (fig.parts?.map((p) => p.kind) ?? STACKS[fig.kind ?? ''] ?? []).reduce((a, k) => a + partShare(k), 0);
/** K27b: the charts drawn against the code, which may share one x axis in a stack. */
const ON_CODES = new Set(['transfer', 'inl', 'dnl', 'runs', 'updown', 'pair', 'logs', 'adc-hist', 'adc-trans']);
export const onCodes = (kind: string): boolean => ON_CODES.has(kind);
/** K26b (BL897): whether a stack's parts may share one x axis (INL over DNL on the codes; not the drift models, each
 *  on its own log's clock). */
export const stackSharesX = (kind: string): boolean => kind !== 'model-pn';

/** The units between a part's plot and the next one's (room for the letter) with a shared x axis, and without. */
export const STACK_GAP = { shared: 20, apart: 8 } as const;
/** The letters' size in chart units (the panel titles' 11, as python.ts writes them) and the room over the top plot. */
export const LETTER_PX = 11;
export const LETTER_ROOM = 18;

/** A stack's page height per part after the first, as a share of the page's own height. */
export const STACK_TALLER = 0.8;

/** K19a: the page a stack of `n` charts is drawn on: a preset's width, its height 1 + 0.8 (n − 1) times (IEEE one
 *  column 252 × 324 pt for two charts); a page without a height keeps the stack's own aspect. */
export function stackPage<S extends { heightPt: number | null }>(setup: S, n: number): S {
  return setup.heightPt !== null && setup.heightPt > 0 && n > 1 ? { ...setup, heightPt: setup.heightPt * (1 + STACK_TALLER * (n - 1)) } : setup;
}

/** The stack's id of a part's panel. */
export const stackPanelId = (part: Pick<StackPart, 'id'>, panel: string): string => (panel === 'main' ? part.id : `${part.id}-${panel}`);

/** The letter's text of part `i` (`(a)`). */
export const letterOf = (p: Pick<StackPart, 'letter'>): string => `(${p.letter})`;

/** K26b (BL897): the text over a part's top plot: its letter (when the stack has letters) and its name, or null. */
export function partTitle(s: Pick<StackInput, 'letters'>, p: Pick<StackPart, 'letter' | 'name'>): string | null {
  const t = [s.letters ? letterOf(p) : '', p.name ?? ''].filter(Boolean).join(' ');
  return t || null;
}

/** K26b: whether any part has a text over its top plot. */
export const stackTitled = (s: Pick<StackInput, 'letters' | 'parts'>): boolean => s.parts.some((p) => partTitle(s, p) !== null);

const goodX = (d: unknown): d is readonly [number, number] => Array.isArray(d) && d.length === 2 && Number.isFinite(d[0]) && Number.isFinite(d[1]) && d[1] > d[0];

/** The x domain the view sets for the stack's shared axis (the top panel's, else any part's first panel's), or null. */
export function viewX(s: Pick<StackInput, 'view' | 'parts'>): readonly [number, number] | null {
  const panels = s.view?.panels ?? {};
  for (const p of s.parts) {
    const x = panels[stackPanelId(p, p.first ?? 'main')]?.x;
    if (goodX(x)) return x;
  }
  return null;
}

/** Part `i`'s own view: the stack's views of its panels under their own ids, the shared x on its main panel. */
export function partView(s: Pick<StackInput, 'view' | 'parts' | 'shareX'>, i: number, x: readonly [number, number] | null): ChartView {
  const part = s.parts[i];
  const pre = `${part.id}-`;
  const out: Record<string, PanelView> = {};
  for (const [id, v] of Object.entries(s.view?.panels ?? {})) {
    if (id === part.id) out.main = { ...v };
    else if (id.startsWith(pre)) out[id.slice(pre.length)] = { ...v };
  }
  const first = part.first ?? 'main';
  if (s.shareX) out[first] = { ...out[first], x: x ?? null };
  return { panels: out };
}

/** Part `i`'s trace looks: the stack's by the chart's own id, a `<part>:<id>` look over it. */
export function partStyle(style: ChartStyle | null | undefined, part: Pick<StackPart, 'id'>): ChartStyle | null {
  if (!style) return null;
  const traces: Record<string, TraceStyle> = {};
  const pre = `${part.id}:`;
  for (const [id, v] of Object.entries(style.traces)) if (!id.startsWith(pre)) traces[id] = v;
  for (const [id, v] of Object.entries(style.traces)) if (id.startsWith(pre)) traces[id.slice(pre.length)] = { ...traces[id.slice(pre.length)], ...v };
  return style.order ? { traces, order: style.order.map((id) => (id.startsWith(pre) ? id.slice(pre.length) : id)) } : { traces };
}

/** Part `i`'s input at `width` × `height` with the stack's theme and its share of the stack's fields (x: the shared
 *  domain, null: its own). */
export function partInput(s: StackInput, i: number, width: number, height: number, x: readonly [number, number] | null): FigureInput {
  const part = s.parts[i];
  const fi = part.make(width, height);
  const fields: FrameInput & { theme: ChartTheme } = { theme: s.theme, view: partView(s, i, x), style: partStyle(s.style, part), names: (s.names ?? null) as TraceNames | null, ownLegend: false };
  return { family: fi.family, input: { ...fi.input, ...fields } } as FigureInput;
}

/** The union of the parts' own x domains (each part's first panel), for a shared axis the view does not set. */
export function unionX(domains: ReadonlyArray<readonly [number, number] | null>): readonly [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const d of domains) {
    if (!d) continue;
    lo = Math.min(lo, d[0]);
    hi = Math.max(hi, d[1]);
  }
  return hi > lo ? [lo, hi] : null;
}

/** Trace ids taken by earlier parts, by id → label; returns the id this part's trace gets (`<part>:<id>` on a clash). */
export function traceIdIn(taken: Map<string, string>, part: Pick<StackPart, 'id'>, id: string, label: string): string {
  const had = taken.get(id);
  if (had === undefined) {
    taken.set(id, label);
    return id;
  }
  if (had === label) return id;
  const own = `${part.id}:${id}`;
  if (!taken.has(own)) taken.set(own, label);
  return own;
}

/**
 * K27b (BL893): how the legend names a trace of combined figures (`own`): `label` as it is when no earlier part has it,
 * null (not named again) when an earlier part has it in the same colour, else with its part's letter. `had` holds the
 * names so far with their colours; a name the visitor gave (`given`) is kept.
 */
export function legendAs(had: Map<string, string>, letter: string, label: string, colour: string, given: boolean): string | null {
  const c = colour.toLowerCase();
  const before = had.get(label);
  if (before === undefined) {
    had.set(label, c);
    return label;
  }
  if (before === c) return null;
  return given ? label : `${label} (${letter})`;
}

// ── The figure spec (Python, TikZ, CSV) ──────────────────────────────────────────────────────────────────────────

/**
 * The stack as one `PyFigure`: each part's spec (`spec`, pyspec/index.ts' `figureSpec`) at its share of the height,
 * its panels renamed (`stackPanelId`), lettered by their titles (`(a)` before a title of their own), the series
 * numbered again, a legend entry only for a name not yet in the legend; with `shareX` every part's first panel shares
 * the top one's x axis (`xFrom`, the same limits) and only the bottom part keeps its x label. The legend and notes are
 * the stack's (`extra`), on its panels; the look is put on by pyspec/index.ts as on every figure.
 */
export function stackSpec(s: StackInput, extra: PyExtras, spec: (fi: FigureInput) => PyFigure): PyFigure {
  const n = s.parts.length;
  const total = s.parts.reduce((a, p) => a + (p.share > 0 ? p.share : 1), 0);
  const heights = s.parts.map((p) => Math.max(60, (s.height * (p.share > 0 ? p.share : 1)) / total));
  let x = s.shareX ? viewX(s) : null;
  if (s.shareX && !x) x = unionX(s.parts.map((_, i) => spec(partInput(s, i, s.width, heights[i], null)).panels[0]?.xLim ?? null));
  const figs = s.parts.map((_, i) => spec(partInput(s, i, s.width, heights[i], x)));
  const panels: PyPanel[] = [];
  const taken = new Map<string, string>();
  const labels = new Set<string>();
  const named = new Map<string, string>();
  let k = 0;
  figs.forEach((f, i) => {
    const part = s.parts[i];
    const sum = f.panels.reduce((a, p) => a + p.share, 0) || 1;
    const ids = new Map(f.panels.map((p) => [p.id, stackPanelId(part, p.id)]));
    const traceIds = new Map<string, string>();
    const before = new Map(named);
    f.panels.forEach((p, j) => {
      const series = p.series.map((q): PySeries => {
        let trace = q.trace;
        if (trace !== null) {
          if (!traceIds.has(trace)) traceIds.set(trace, s.own ? `${part.id}:${trace}` : traceIdIn(taken, part, trace, q.label ?? trace));
          trace = traceIds.get(trace) as string;
        }
        let label = q.label;
        if (label !== null && s.own) {
          const base = label;
          label = legendAs(before, part.letter, base, q.look.colour ?? '', !!s.style?.traces[trace ?? '']?.label);
          if (label === base && !named.has(base)) named.set(base, (q.look.colour ?? '').toLowerCase());
        } else if (label !== null) {
          if (labels.has(label)) label = null;
          else labels.add(label);
        }
        const src = q.src ? { ...q.src, fields: Object.fromEntries(Object.entries(q.src.fields).map(([a, v]) => [a, `${part.id}:${v}`])) } : undefined;
        return { ...q, id: `s${k++}`, trace, label, ...(src ? { src } : {}) } as PySeries;
      });
      const q: PyPanel = { ...p, id: ids.get(p.id) as string, share: (p.share / sum) * (heights[i] / s.height), series };
      if (p.marks) q.marks = Object.fromEntries(Object.entries(p.marks).map(([id, m]) => [traceIds.get(id) ?? id, m]));
      if (p.xFrom) q.xFrom = ids.get(p.xFrom) ?? p.xFrom;
      if (s.shareX && i > 0) q.xFrom = panels[0].id;
      if (s.shareX && i < n - 1) q.xLabel = null;
      if (s.shareX && x) q.xLim = [x[0], x[1]];
      const lt = j === 0 ? partTitle(s, part) : null;
      if (lt) q.title = p.title ? `${lt} ${p.title}` : lt;
      panels.push(q);
    });
  });
  const top = figs[0];
  return {
    kind: s.kind,
    width: s.width,
    height: s.height,
    tickSize: top.tickSize,
    labelSize: top.labelSize,
    frame: top.frame,
    panels,
    notes: notesOf(extra.notes, panels, extra.unit, extra),
    legend: legendOf(panels, extra.legend, extra.noLegend),
  };
}

/** The input array a stack series' `src` names (`<part>:<field>`, the part's own field). */
export function stackField(s: StackInput, name: string, field: (fi: FigureInput, name: string) => ArrayLike<number>): ArrayLike<number> {
  const at = name.indexOf(':');
  const i = s.parts.findIndex((p) => p.id === name.slice(0, at));
  if (at < 0 || i < 0) return [];
  return field(partInput(s, i, s.width, s.height, null), name.slice(at + 1));
}
