/**
 * V4a (D37): the `plots` state of the INL & DNL analyser: the views shown per chart key (`<kind>:<source>`), the look
 * per chart kind (each trace hidden or recoloured, the legend's place) and the annotations per chart key (an opaque
 * slot that V5a types). Pure functions over plain objects for React state, and its three forms:
 *
 * - the session file's `plots` field and the settings link's short form: plotForms.ts (K12, BL883: loaded with the
 *   session module only, not on the page's first load);
 * - the kept settings (`looksText`, `readLooks`; stored by lib/inl/memory/prefs.ts under `inl.plots.v1`): the looks.
 *
 * P5a (D53): a trace's looks (`width`, `dash`, `marker`, `markerSize`, `opacity`, `label`) sit beside hidden and colour,
 * in the session and the kept settings but never in the link; the looks' kind `ALL_KINDS` (`*`) holds a log's looks in
 * every chart, merged under a kind's own by `styleOf`.
 *
 * Reading never throws: an entry that is not what it should be (a bad id, colour, domain or place, past a count cap)
 * is dropped and the rest kept. Undo labels come from `plotUndoLabel` with the page's words (`inl.undo.*`).
 */
import type { LineStyle, MarkerShape } from '../../plotter/types';
import { LINE_STYLES, LOOK_RANGE, MARKER_SHAPES, type ChartStyle, type ChartView, type TraceStyle } from './frame';
import type { Corner, LegendPlace } from './legend';

/** One chart kind's look: its traces' styles and where its legend sits (absent: the emptiest corner). */
export interface KindLook {
  traces: Readonly<Record<string, TraceStyle>>;
  legend?: LegendPlace;
  /** K13b (BL451): the traces' order (legend and drawing), as last set in the trace inspector; restyle.ts `mergeOrder`. */
  order?: readonly string[];
}

/** An annotation, opaque here: a plain JSON object with a `kind` (V5a's types and checks: annotateForm.ts). */
export type PlotNote = Readonly<Record<string, unknown>> & { kind: string };

export interface PlotsState<A extends PlotNote = PlotNote> {
  /** The view shown per chart key (histories live in the page, view.ts). */
  views: Readonly<Record<string, ChartView>>;
  /** The look per chart kind. */
  looks: Readonly<Record<string, KindLook>>;
  /** The annotations per chart key. */
  notes: Readonly<Record<string, readonly A[]>>;
}

export const EMPTY_PLOTS: PlotsState = Object.freeze({ views: Object.freeze({}), looks: Object.freeze({}), notes: Object.freeze({}) });

/** Caps of every form. */
export const PLOTS_LIMITS = Object.freeze({ keys: 128, panels: 16, kinds: 64, traces: 64, notes: 64, noteChars: 4096, key: 300, id: 160 });
/** The link's plots part, as JSON characters (the whole link stays under session.ts's 4 kB). */
export const LINK_PLOTS_MAX = 1200;
/** The kept looks' text. */
export const LOOKS_MAX_CHARS = 65536;

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
const KIND = /^[a-z][a-z0-9-]{0,31}$/;
export const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNC = /^(?:rgba?|hsla?)\([0-9.,%\s]{1,40}\)$/i;
const CORNER_LIST: readonly Corner[] = ['tr', 'tl', 'br', 'bl'];

/** P5a: the looks' kind whose traces' looks hold in every chart (a log's width, markers, …), under each kind's own. */
export const ALL_KINDS = '*';
/** A kind the looks may hold: a chart kind or `ALL_KINDS`. */
export const goodLookKind = (v: unknown): v is string => v === ALL_KINDS || goodKind(v);

const goodText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max && !CONTROL.test(v);
export const goodKind = (v: unknown): v is string => typeof v === 'string' && KIND.test(v);
export const goodKey = (v: unknown): v is string => goodText(v, PLOTS_LIMITS.key) && goodKind(v.slice(0, Math.max(0, v.indexOf(':')))) && v.indexOf(':') > 0;
export const goodTrace = (v: unknown): v is string => goodText(v, PLOTS_LIMITS.id);
/** A colour the charts and their SVG export may use: hex, or rgb()/hsl() with numbers only. */
export const goodColour = (v: unknown): v is string => typeof v === 'string' && (HEX.test(v) || FUNC.test(v));

/** Own entries of a record, at most `max` (the rest dropped). */
export const entries = (v: unknown, max: number): [string, unknown][] => (isObj(v) ? Object.entries(v).slice(0, max) : []);

const inRange = (v: unknown, r: readonly [number, number]): v is number => typeof v === 'number' && Number.isFinite(v) && v >= r[0] && v <= r[1];
/** A legend name: 1 to `LOOK_RANGE.label` characters, no control characters, not only spaces. */
export const goodLabel = (v: unknown): v is string => goodText(v, LOOK_RANGE.label) && v.trim().length > 0;

/** A trace's style read back field by field: a bad field is dropped and the good ones kept; null when none is left. */
export function readTraceStyle(v: unknown): TraceStyle | null {
  if (!isObj(v)) return null;
  const out: TraceStyle = {};
  if (v.hidden === true) out.hidden = true;
  if (v.shown === true && !out.hidden) out.shown = true;
  if (goodColour(v.colour)) out.colour = v.colour;
  if (inRange(v.width, LOOK_RANGE.width)) out.width = v.width;
  if ((LINE_STYLES as readonly unknown[]).includes(v.dash)) out.dash = v.dash as LineStyle;
  if ((MARKER_SHAPES as readonly unknown[]).includes(v.marker)) out.marker = v.marker as MarkerShape;
  if (inRange(v.markerSize, LOOK_RANGE.markerSize)) out.markerSize = v.markerSize;
  if (inRange(v.opacity, LOOK_RANGE.opacity) && v.opacity !== 1) out.opacity = v.opacity;
  if (goodLabel(v.label)) out.label = v.label;
  return Object.keys(out).length ? out : null;
}

export function readPlace(v: unknown): LegendPlace | null {
  if (!isObj(v)) return null;
  if (typeof v.corner === 'string' && (CORNER_LIST as readonly string[]).includes(v.corner)) return { corner: v.corner as Corner };
  const share = (q: unknown) => typeof q === 'number' && Number.isFinite(q) && q >= 0 && q <= 1;
  return share(v.fx) && share(v.fy) ? { fx: v.fx as number, fy: v.fy as number } : null;
}

/** K13b (BL451): a kept order read back: good trace ids, each once, at most `PLOTS_LIMITS.traces`; none: null. */
export function readOrder(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const out = [...new Set(v.filter(goodTrace))].slice(0, PLOTS_LIMITS.traces);
  return out.length ? out : null;
}

function readLook(v: unknown): KindLook | null {
  if (!isObj(v)) return null;
  const traces: Record<string, TraceStyle> = {};
  for (const [id, s] of entries(v.traces, PLOTS_LIMITS.traces)) {
    const t = goodTrace(id) ? readTraceStyle(s) : null;
    if (t) traces[id] = t;
  }
  const legend = readPlace(v.legend);
  const order = readOrder(v.order);
  return Object.keys(traces).length || legend || order ? { traces, ...(legend ? { legend } : {}), ...(order ? { order } : {}) } : null;
}

/** The looks per kind read back (bad kinds, traces, colours and places dropped). */
export function readLooks(v: unknown): Record<string, KindLook> {
  const out: Record<string, KindLook> = {};
  for (const [kind, l] of entries(v, PLOTS_LIMITS.kinds)) {
    const look = goodLookKind(kind) ? readLook(l) : null;
    if (look) out[kind] = look;
  }
  return out;
}

// ── Kept settings (lib/inl/memory/prefs.ts stores the text) ─────────────────────────────────────────────────────

/** The kept looks' text (`{ v: 1, looks }`). */
export const looksText = (looks: Readonly<Record<string, KindLook>>): string => JSON.stringify({ v: 1, looks: readLooks(JSON.parse(JSON.stringify(looks))) });

/** The kept looks read back: null when the record is damaged (not JSON, not version 1, too long), else the good entries. */
export function parseLooksText(text: string | null): Record<string, KindLook> | null {
  if (text === null) return {};
  if (text.length > LOOKS_MAX_CHARS) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObj(raw) || raw.v !== 1) return null;
  return readLooks(raw.looks);
}

// ── Changes ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The frame's style of a kind (empty when none): P5a, the looks of `ALL_KINDS` with the kind's own over them, field by field. */
export function styleOf(p: PlotsState<PlotNote>, kind: string): ChartStyle {
  const own = p.looks[kind]?.traces ?? {};
  const order = p.looks[kind]?.order;
  const all = kind === ALL_KINDS ? undefined : p.looks[ALL_KINDS]?.traces;
  if (!all) return order ? { traces: own, order } : { traces: own };
  const traces: Record<string, TraceStyle> = { ...own };
  for (const [id, s] of Object.entries(all)) traces[id] = own[id] ? { ...s, ...own[id] } : s;
  return order ? { traces, order } : { traces };
}

function putLook<A extends PlotNote>(p: PlotsState<A>, kind: string, look: KindLook): PlotsState<A> {
  const looks = { ...p.looks };
  if (Object.keys(look.traces).length || look.legend || look.order?.length) looks[kind] = look;
  else delete looks[kind];
  return { ...p, looks };
}

/** A style without its unset fields, in the stored order (hidden or shown, colour, then P5a's looks). */
function cleanStyle(s: TraceStyle): TraceStyle {
  const out: TraceStyle = s.hidden ? { hidden: true } : s.shown ? { shown: true } : {};
  if (s.colour) out.colour = s.colour;
  if (s.width !== undefined) out.width = s.width;
  if (s.dash !== undefined) out.dash = s.dash;
  if (s.marker !== undefined) out.marker = s.marker;
  if (s.markerSize !== undefined) out.markerSize = s.markerSize;
  if (s.opacity !== undefined && s.opacity !== 1) out.opacity = s.opacity;
  if (s.label) out.label = s.label;
  return out;
}

export function putTrace<A extends PlotNote>(p: PlotsState<A>, kind: string, id: string, f: (s: TraceStyle) => TraceStyle): PlotsState<A> {
  const look = p.looks[kind] ?? { traces: {} };
  const s = cleanStyle(f({ ...look.traces[id] }));
  const traces = { ...look.traces };
  if (Object.keys(s).length) traces[id] = s;
  else delete traces[id];
  return putLook(p, kind, { ...look, traces });
}

/** A trace of a kind hidden or shown; `byDefault`: one the page hides until asked (V6a), kept as `shown` when shown. */
export const setHidden = <A extends PlotNote>(p: PlotsState<A>, kind: string, id: string, hidden: boolean, byDefault = false): PlotsState<A> =>
  putTrace(p, kind, id, (s) => (byDefault ? { ...s, hidden: undefined, shown: hidden ? undefined : true } : { ...s, hidden: hidden || undefined, shown: undefined }));

/** A trace of a kind in a colour (`null`: its own colour again). A colour that is not allowed changes nothing. */
export function setColour<A extends PlotNote>(p: PlotsState<A>, kind: string, id: string, colour: string | null): PlotsState<A> {
  if (colour !== null && !goodColour(colour)) return p;
  return putTrace(p, kind, id, (s) => ({ ...s, colour: colour ?? undefined }));
}

/** A kind's legend placed (`null`: back to the emptiest corner). */
export function setLegend<A extends PlotNote>(p: PlotsState<A>, kind: string, place: LegendPlace | null): PlotsState<A> {
  const look = p.looks[kind] ?? { traces: {} };
  const good = place ? readPlace(place) : null;
  const { legend: _, ...rest } = look;
  return putLook(p, kind, good ? { ...rest, legend: good } : rest);
}

/** A kind's look back to its default. */
export const resetLook = <A extends PlotNote>(p: PlotsState<A>, kind: string): PlotsState<A> => putLook(p, kind, { traces: {} });

// ── Undo labels ────────────────────────────────────────────────────────────────────────────────────────────────

export type PlotChange =
  | { kind: 'hide' | 'show' | 'colour' | 'ownColour' | 'width' | 'dash' | 'marker' | 'opacity' | 'label' | 'resetTrace' | 'order'; name: string }
  | { kind: 'solo'; name: string }
  | { kind: 'legend' | 'legendAuto' | 'reset' | 'allTraces' };

/** The words, as the page's `t`. */
export type PlotWords = (key: string, vars?: Record<string, string | number>) => string;

const UNDO_KEYS: Record<PlotChange['kind'], string> = {
  hide: 'inl.undo.hideTrace',
  show: 'inl.undo.showTrace',
  colour: 'inl.undo.traceColour',
  ownColour: 'inl.undo.traceOwnColour',
  legend: 'inl.undo.moveLegend',
  legendAuto: 'inl.undo.legendAuto',
  reset: 'inl.undo.resetLook',
  width: 'inl.undo.traceWidth',
  dash: 'inl.undo.traceDash',
  marker: 'inl.undo.traceMarker',
  opacity: 'inl.undo.traceOpacity',
  label: 'inl.undo.traceName',
  resetTrace: 'inl.undo.traceReset',
  order: 'inl.undo.traceOrder',
  solo: 'inl.undo.soloTrace',
  allTraces: 'inl.undo.allTraces',
};

/** The undo label of a change ("hide B", "colour of B", "move legend"), in the page's words. */
export const plotUndoLabel = (c: PlotChange, t: PlotWords): string => t(UNDO_KEYS[c.kind], 'name' in c ? { name: c.name } : undefined);
