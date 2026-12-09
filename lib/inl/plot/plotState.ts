/**
 * V4a (D37): the `plots` state of the INL & DNL analyser: the views shown per chart key (`<kind>:<source>`), the look
 * per chart kind (each trace hidden or recoloured, the legend's place) and the annotations per chart key (an opaque
 * slot that V5a types). Pure functions over plain objects for React state, and its three forms:
 *
 * - the session file's `plots` field (`plotsJson`, `readPlots`): views, looks and annotations; old files have none;
 * - the settings link's short form (`linkPlots`, `readLinkPlots`): hidden traces and colours per kind only, with no
 *   trace id that names a log (`log:<id>` is left out), hex colours, at most `LINK_PLOTS_MAX` characters;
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
import { LINE_STYLES, LOOK_RANGE, MARKER_SHAPES, type ChartStyle, type ChartView, type Domain, type PanelView, type TraceStyle } from './frame';
import type { Corner, LegendPlace } from './legend';

/** One chart kind's look: its traces' styles and where its legend sits (absent: the emptiest corner). */
export interface KindLook {
  traces: Readonly<Record<string, TraceStyle>>;
  legend?: LegendPlace;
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

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
const KIND = /^[a-z][a-z0-9-]{0,31}$/;
/** Trace ids the link may carry: fixed names with an optional index (`inl`, `run:2`, `poly:3`), never a log's id. */
const LINK_TRACE = /^[a-z][a-z0-9]{0,15}(:\d{1,4})?$/;
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNC = /^(?:rgba?|hsla?)\([0-9.,%\s]{1,40}\)$/i;
const CORNER_LIST: readonly Corner[] = ['tr', 'tl', 'br', 'bl'];

/** P5a: the looks' kind whose traces' looks hold in every chart (a log's width, markers, …), under each kind's own. */
export const ALL_KINDS = '*';
/** A kind the looks may hold: a chart kind or `ALL_KINDS`. */
export const goodLookKind = (v: unknown): v is string => v === ALL_KINDS || goodKind(v);

const goodText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max && !CONTROL.test(v);
export const goodKind = (v: unknown): v is string => typeof v === 'string' && KIND.test(v);
export const goodKey = (v: unknown): v is string => goodText(v, PLOTS_LIMITS.key) && goodKind(v.slice(0, Math.max(0, v.indexOf(':')))) && v.indexOf(':') > 0;
const goodTrace = (v: unknown): v is string => goodText(v, PLOTS_LIMITS.id);
/** A colour the charts and their SVG export may use: hex, or rgb()/hsl() with numbers only. */
export const goodColour = (v: unknown): v is string => typeof v === 'string' && (HEX.test(v) || FUNC.test(v));

/** Own entries of a record, at most `max` (the rest dropped). */
const entries = (v: unknown, max: number): [string, unknown][] => (isObj(v) ? Object.entries(v).slice(0, max) : []);

function readDomain(v: unknown): Domain | null {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const [lo, hi] = v;
  return typeof lo === 'number' && typeof hi === 'number' && Number.isFinite(lo) && Number.isFinite(hi) && hi > lo ? [lo, hi] : null;
}

function readView(v: unknown): ChartView | null {
  const panels: Record<string, PanelView> = {};
  for (const [id, pv] of entries(isObj(v) && isObj(v.panels) ? v.panels : v, PLOTS_LIMITS.panels)) {
    if (!goodTrace(id) || !isObj(pv)) continue;
    const x = readDomain(pv.x);
    const y = readDomain(pv.y);
    if (x || y) panels[id] = { ...(x ? { x } : {}), ...(y ? { y } : {}) };
  }
  return Object.keys(panels).length ? { panels } : null;
}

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

function readLook(v: unknown): KindLook | null {
  if (!isObj(v)) return null;
  const traces: Record<string, TraceStyle> = {};
  for (const [id, s] of entries(v.traces, PLOTS_LIMITS.traces)) {
    const t = goodTrace(id) ? readTraceStyle(s) : null;
    if (t) traces[id] = t;
  }
  const legend = readPlace(v.legend);
  return Object.keys(traces).length || legend ? { traces, ...(legend ? { legend } : {}) } : null;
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

/** The default reader of an annotation until V5a: a plain JSON object with a short `kind`, at most `noteChars` long. */
export function plainNote(v: unknown): PlotNote | null {
  if (!isObj(v) || !goodKind(v.kind)) return null;
  let text: string;
  try {
    text = JSON.stringify(v);
  } catch {
    return null;
  }
  return text.length <= PLOTS_LIMITS.noteChars ? (JSON.parse(text) as PlotNote) : null;
}

/**
 * The session file's `plots` field read back: every view, look and annotation checked (`readNote`, V5a's, else
 * `plainNote`), bad ones dropped; undefined when nothing is left (an old file, or nothing set).
 */
export function readPlots<A extends PlotNote = PlotNote>(v: unknown, readNote: (n: unknown) => A | null = plainNote as (n: unknown) => A | null): PlotsState<A> | undefined {
  if (!isObj(v)) return undefined;
  const views: Record<string, ChartView> = {};
  for (const [key, cv] of entries(v.views, PLOTS_LIMITS.keys)) {
    const view = goodKey(key) ? readView(cv) : null;
    if (view) views[key] = view;
  }
  const notes: Record<string, A[]> = {};
  for (const [key, list] of entries(v.notes, PLOTS_LIMITS.keys)) {
    if (!goodKey(key) || !Array.isArray(list)) continue;
    const kept = list.slice(0, PLOTS_LIMITS.notes).map((n) => readNote(n)).filter((n): n is A => n !== null);
    if (kept.length) notes[key] = kept;
  }
  const plots: PlotsState<A> = { views, looks: readLooks(v.looks), notes };
  return emptyPlots(plots) ? undefined : plots;
}

/** Whether nothing is set. */
export const emptyPlots = (p: PlotsState<PlotNote> | null | undefined): boolean =>
  !p || (Object.keys(p.views).length === 0 && Object.keys(p.looks).length === 0 && Object.keys(p.notes).length === 0);

/** The session file's `plots` field: a clean copy through the same checks as reading (`readNote`: V5a's annotate.ts
 * `readPlotNote`, else `plainNote`), or undefined when nothing is set. */
export function plotsJson<A extends PlotNote>(p: PlotsState<A> | null | undefined, readNote: (n: unknown) => PlotNote | null = plainNote): PlotsState<A> | undefined {
  return p ? readPlots<A>(JSON.parse(JSON.stringify(p)), (n) => readNote(n) as A | null) : undefined;
}

// ── The settings link's short form ─────────────────────────────────────────────────────────────────────────────

/** The link's form: per kind, `h` the hidden trace ids, `c` the colours as hex without `#`. */
export type LinkPlots = Record<string, { h?: string[]; c?: Record<string, string> }>;

/** The looks' hidden traces and hex colours for a link (no legend places, no trace id naming a log), or undefined when none or over `LINK_PLOTS_MAX`. */
export function linkPlots(looks: Readonly<Record<string, KindLook>> | null | undefined): LinkPlots | undefined {
  const out: LinkPlots = {};
  for (const [kind, look] of Object.entries(looks ?? {})) {
    if (!goodKind(kind)) continue;
    const h: string[] = [];
    const c: Record<string, string> = {};
    for (const [id, s] of Object.entries(look.traces)) {
      if (!LINK_TRACE.test(id)) continue;
      if (s.hidden) h.push(id);
      if (s.colour && HEX.test(s.colour)) c[id] = s.colour.slice(1).toLowerCase();
    }
    if (h.length || Object.keys(c).length) out[kind] = { ...(h.length ? { h } : {}), ...(Object.keys(c).length ? { c } : {}) };
  }
  if (!Object.keys(out).length) return undefined;
  return JSON.stringify(out).length <= LINK_PLOTS_MAX ? out : undefined;
}

/** A link's plots part read back as looks (bad entries dropped); undefined when none. */
export function readLinkPlots(v: unknown): Record<string, KindLook> | undefined {
  if (!isObj(v) || JSON.stringify(v).length > LINK_PLOTS_MAX) return undefined;
  const out: Record<string, KindLook> = {};
  for (const [kind, e] of entries(v, PLOTS_LIMITS.kinds)) {
    if (!goodKind(kind) || !isObj(e)) continue;
    const traces: Record<string, TraceStyle> = {};
    if (Array.isArray(e.h)) for (const id of e.h.slice(0, PLOTS_LIMITS.traces)) if (typeof id === 'string' && LINK_TRACE.test(id)) traces[id] = { hidden: true };
    for (const [id, hex] of entries(e.c, PLOTS_LIMITS.traces)) {
      if (LINK_TRACE.test(id) && typeof hex === 'string' && HEX.test(`#${hex}`)) traces[id] = { ...traces[id], colour: `#${hex.toLowerCase()}` };
    }
    if (Object.keys(traces).length) out[kind] = { traces };
  }
  return Object.keys(out).length ? out : undefined;
}

/** The looks a link brings put over the visitor's: hidden and colours per kind replaced; legend places and (P5a) the
 * looks a link does not carry (width, dash, markers, opacity, names) kept. */
export function withLinkLooks(own: Readonly<Record<string, KindLook>>, link: Readonly<Record<string, KindLook>> | undefined): Record<string, KindLook> {
  const out: Record<string, KindLook> = { ...own };
  for (const [kind, l] of Object.entries(link ?? {})) {
    const traces: Record<string, TraceStyle> = {};
    for (const [id, s] of Object.entries(own[kind]?.traces ?? {})) {
      const { hidden: _h, shown: _s, colour: _c, ...rest } = s;
      if (Object.keys(rest).length) traces[id] = rest;
    }
    for (const [id, s] of Object.entries(l.traces)) traces[id] = { ...s, ...traces[id] };
    out[kind] = { traces, ...(own[kind]?.legend ? { legend: own[kind].legend } : {}) };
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
  const all = kind === ALL_KINDS ? undefined : p.looks[ALL_KINDS]?.traces;
  if (!all) return { traces: own };
  const traces: Record<string, TraceStyle> = { ...own };
  for (const [id, s] of Object.entries(all)) traces[id] = own[id] ? { ...s, ...own[id] } : s;
  return { traces };
}
export const legendOf = (p: PlotsState<PlotNote>, kind: string): LegendPlace | undefined => p.looks[kind]?.legend;

function putLook<A extends PlotNote>(p: PlotsState<A>, kind: string, look: KindLook): PlotsState<A> {
  const looks = { ...p.looks };
  if (Object.keys(look.traces).length || look.legend) looks[kind] = look;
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

function putTrace<A extends PlotNote>(p: PlotsState<A>, kind: string, id: string, f: (s: TraceStyle) => TraceStyle): PlotsState<A> {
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

const clamp = (v: number, r: readonly [number, number]): number => Math.min(r[1], Math.max(r[0], v));

/** P5a: a trace's line width in px (`null`: its own), clamped to `LOOK_RANGE.width`; not a finite number: no change. */
export function setWidth<A extends PlotNote>(p: PlotsState<A>, kind: string, id: string, width: number | null): PlotsState<A> {
  if (width !== null && !Number.isFinite(width)) return p;
  return putTrace(p, kind, id, (s) => ({ ...s, width: width === null ? undefined : clamp(width, LOOK_RANGE.width) }));
}

/** P5a: a trace's line style (`null`: its own); not one of `LINE_STYLES`: no change. */
export function setDash<A extends PlotNote>(p: PlotsState<A>, kind: string, id: string, dash: LineStyle | null): PlotsState<A> {
  if (dash !== null && !LINE_STYLES.includes(dash)) return p;
  return putTrace(p, kind, id, (s) => ({ ...s, dash: dash ?? undefined }));
}

/** P5a: a trace's markers (`null`: its own; `none`: none on a line); not one of `MARKER_SHAPES`: no change. */
export function setMarker<A extends PlotNote>(p: PlotsState<A>, kind: string, id: string, marker: MarkerShape | null): PlotsState<A> {
  if (marker !== null && !MARKER_SHAPES.includes(marker)) return p;
  return putTrace(p, kind, id, (s) => ({ ...s, marker: marker ?? undefined }));
}

/** P5a: a trace's marker radius in px (`null`: its own), clamped to `LOOK_RANGE.markerSize`. */
export function setMarkerSize<A extends PlotNote>(p: PlotsState<A>, kind: string, id: string, size: number | null): PlotsState<A> {
  if (size !== null && !Number.isFinite(size)) return p;
  return putTrace(p, kind, id, (s) => ({ ...s, markerSize: size === null ? undefined : clamp(size, LOOK_RANGE.markerSize) }));
}

/** P5a: a trace's opacity 0.1–1 (`null` or 1: fully opaque, as drawn), clamped. */
export function setOpacity<A extends PlotNote>(p: PlotsState<A>, kind: string, id: string, opacity: number | null): PlotsState<A> {
  if (opacity !== null && !Number.isFinite(opacity)) return p;
  return putTrace(p, kind, id, (s) => ({ ...s, opacity: opacity === null ? undefined : clamp(opacity, LOOK_RANGE.opacity) }));
}

/** P5a: a trace's name in the legend (`null`, empty or only spaces: its own), trimmed and cut to `LOOK_RANGE.label`
 * characters; with a control character: no change. */
export function setLabel<A extends PlotNote>(p: PlotsState<A>, kind: string, id: string, label: string | null): PlotsState<A> {
  const t = label === null ? '' : label.trim().slice(0, LOOK_RANGE.label);
  if (t && !goodLabel(t)) return p;
  return putTrace(p, kind, id, (s) => ({ ...s, label: t || undefined }));
}

/** P5a: a trace's looks back to its own in a kind (colour, width, dash, markers, opacity, name); hidden or shown kept. */
export const resetTrace = <A extends PlotNote>(p: PlotsState<A>, kind: string, id: string): PlotsState<A> =>
  putTrace(p, kind, id, (s) => ({ hidden: s.hidden, shown: s.shown }));

/** A kind's legend placed (`null`: back to the emptiest corner). */
export function setLegend<A extends PlotNote>(p: PlotsState<A>, kind: string, place: LegendPlace | null): PlotsState<A> {
  const look = p.looks[kind] ?? { traces: {} };
  const good = place ? readPlace(place) : null;
  return putLook(p, kind, good ? { traces: look.traces, legend: good } : { traces: look.traces });
}

/** A kind's look back to its default. */
export const resetLook = <A extends PlotNote>(p: PlotsState<A>, kind: string): PlotsState<A> => putLook(p, kind, { traces: {} });

/** The view shown of a chart key set (an empty view removes it). */
export function setPlotView<A extends PlotNote>(p: PlotsState<A>, key: string, view: ChartView): PlotsState<A> {
  const views = { ...p.views };
  if (Object.keys(view.panels).length) views[key] = view;
  else delete views[key];
  return { ...p, views };
}

/** The annotations of a chart key set (an empty list removes it). */
export function setNotes<A extends PlotNote>(p: PlotsState<A>, key: string, list: readonly A[]): PlotsState<A> {
  const notes = { ...p.notes };
  if (list.length) notes[key] = list.slice(0, PLOTS_LIMITS.notes);
  else delete notes[key];
  return { ...p, notes };
}

// ── Undo labels ────────────────────────────────────────────────────────────────────────────────────────────────

export type PlotChange =
  | { kind: 'hide' | 'show' | 'colour' | 'ownColour' | 'width' | 'dash' | 'marker' | 'opacity' | 'label' | 'resetTrace'; name: string }
  | { kind: 'legend' | 'legendAuto' | 'reset' };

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
};

/** The undo label of a change ("hide B", "colour of B", "move legend"), in the page's words. */
export const plotUndoLabel = (c: PlotChange, t: PlotWords): string => t(UNDO_KEYS[c.kind], 'name' in c ? { name: c.name } : undefined);
