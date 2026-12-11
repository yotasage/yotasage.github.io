/**
 * V4b-2 (D36, D37): the charts' looks as the page shows them, outside React (module state with `subscribeLooks`),
 * beside plotViews.ts' views. The looks themselves live in the page state (`InlEditState.plots.looks`, so every change
 * is an entry of the page's one undo stack and the session, link and kept settings read them from there): InlTool
 * hands them here with `syncLooks(looks, commit)` after each render, and every change goes back through that `commit`
 * with its undo label (`plotUndoLabel`). A colour being picked shows at once as a preview and is committed once the
 * picking pauses (`COLOUR_MS`) or the picker closes, so dragging the native colour input is one undo entry.
 * The charts publish the traces they drew (`publishTraces`), so the Traces tab lists those of the chart shown.
 */
import { useSyncExternalStore } from 'react';
import { hasLook, lookDrawn, type ChartStyle, type ChartTrace, type TraceNames, type TraceStyle } from '../../lib/inl/plot/frame';
import { LEGEND, listWithLegend, type LegendPlace, type Measure, type MoreLabel } from '../../lib/inl/plot/legend';
import { fontCss } from '../../lib/plotter/scene/font';
import type { DisplayList } from '../../lib/plotter/scene/list';
import { font, type ChartTheme } from '../../lib/inl/chart/theme';
import { ALL_KINDS, goodColour, resetLook, setColour, setHidden, setLegend, styleOf, type KindLook, type PlotChange, type PlotsState } from '../../lib/inl/plot/plotState';
import type { PlotWords } from '../../lib/inl/plot/plotState';
import { shownViews } from '../../lib/inl/plot/view';
import { getViews } from './plotViews';
import { usePart } from './lazyPart';
import { LOOK_DRAW } from './lookDrawPart';

/** A change of the plots state, as the page's commit takes it. */
export type LookCommit = (change: PlotChange, next: (p: PlotsState) => PlotsState) => void;

export const COLOUR_MS = 350;

let looks: Readonly<Record<string, KindLook>> = {};
let commitFn: LookCommit | null = null;
let preview: { kind: string; id: string; colour: string; name: string; sent: boolean } | null = null;
let timer = 0;
const shown = new Map<string, { kind: string; traces: readonly ChartTrace[]; sig: string }>();
let version = 0;
const subs = new Set<() => void>();
const emit = () => {
  version++;
  subs.forEach((f) => f());
};

export const subscribeLooks = (f: () => void): (() => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};
const snapshot = () => version;

/** The page's looks and commit, handed over after each render (a change emits). */
export function syncLooks(next: Readonly<Record<string, KindLook>>, commit: LookCommit | null): void {
  commitFn = commit;
  if (next === looks) return;
  looks = next;
  if (preview?.sent) preview = null;
  emit();
}

export const getLooks = (): Readonly<Record<string, KindLook>> => looks;

const EMPTY: Readonly<Record<string, TraceStyle>> = Object.freeze({});
/**
 * V6a: traces hidden until the visitor shows them (kept as `shown` then, plotState.ts' `setHidden(…, byDefault)`): the
 * Sweep's P, N and common mode of an accepted pair (D34: A − B alone at first), whose lanes Overview.tsx makes only when
 * shown, so the legend and the Traces tab are the one place to show them.
 */
const DEFAULT_HIDDEN: Readonly<Record<string, ReadonlySet<string>>> = { sweep: new Set(['p', 'n', 'cm']) };
const byDefault = (kind: string, id: string): boolean => !!DEFAULT_HIDDEN[kind]?.has(id);
/** Whether a trace of a kind is hidden now (a default-hidden one until shown). */
export function traceHidden(kind: string, id: string): boolean {
  const s = looks[kind]?.traces[id];
  return byDefault(kind, id) ? !s?.shown : !!s?.hidden;
}
/** P5b: a kind's trace styles with a log's looks in every chart (`ALL_KINDS`) under the kind's own (plotState.ts' `styleOf`). */
export const kindTraces = (lk: Readonly<Record<string, KindLook>> | undefined, kind: string): Readonly<Record<string, TraceStyle>> =>
  styleOf({ views: {}, looks: lk ?? {}, notes: {} }, kind).traces;
const styles = new Map<string, { traces: unknown; all: unknown; pv: unknown; drawn: boolean; style: ChartStyle }>();
/**
 * The builder's style of a kind (stable while nothing changes), with a colour being picked shown and the default-hidden
 * traces hidden. P6c-1: a new style once the looks' drawing arrives (`lookDrawn`), so the charts draw again with it.
 */
export function styleFor(kind: string): ChartStyle {
  const own = looks[kind]?.traces ?? EMPTY;
  const all = looks[ALL_KINDS]?.traces;
  const pv = preview?.kind === kind ? preview : null;
  const c = styles.get(kind);
  const drawn = lookDrawn();
  if (c && c.traces === own && c.all === all && c.pv === pv && c.drawn === drawn) return c.style;
  const traces = all ? kindTraces(looks, kind) : own;
  const out: Record<string, TraceStyle> = { ...traces };
  for (const id of DEFAULT_HIDDEN[kind] ?? []) if (!traces[id]?.shown) out[id] = { ...traces[id], hidden: true };
  if (pv) out[pv.id] = { ...out[pv.id], colour: pv.colour };
  const style: ChartStyle = { traces: out };
  styles.set(kind, { traces: own, all, pv, drawn, style });
  return style;
}

/** Where the kind's legend was put (absent: the emptiest corner). */
export const placeOf = (kind: string): LegendPlace | undefined => looks[kind]?.legend;

/**
 * The style and legend place of a kind, a render when either changes. P6c-1 (B-JS): while the style has a look beyond
 * the colours and its drawing (the part `lookDraw`) is not there, asks for it with the wait shown; the render when it
 * arrives gets a new style.
 */
export function useKindLook(kind: string): { style: ChartStyle; place: LegendPlace | undefined } {
  useSyncExternalStore(subscribeLooks, snapshot, snapshot);
  const style = styleFor(kind);
  usePart(LOOK_DRAW, !lookDrawn() && Object.values(style.traces).some(hasLook));
  return { style, place: placeOf(kind) };
}

function send(change: PlotChange, next: (p: PlotsState) => PlotsState): void {
  commitFn?.(change, next);
}

/** P5b: a change of a trace's looks from its inspector (TraceInspector.tsx), one undo entry. */
export function sendLook(change: PlotChange, next: (p: PlotsState) => PlotsState): void {
  flushColour();
  send(change, next);
}

/** P5b (D52): the trace the Inspector's section Trace shows: its chart key (null: a log's from Logs), looks' kind and id. */
export interface TraceTarget {
  key: string | null;
  kind: string;
  id: string;
  name: string;
  /** Bumped on each opening, so the section takes the focus again. */
  seq: number;
  /** The colour field focused rather than the heading (the log's swatch in Logs). */
  colour?: boolean;
}
let target: TraceTarget | null = null;
let back: Element | null = null;
let opener: ((t: TraceTarget) => void) | null = null;
/** The page's reaction to an opening (InlTool: the log selected, the left panel or the Setup sheet shown). */
export const setTraceOpener = (f: ((t: TraceTarget) => void) | null): void => {
  opener = f;
};
export function openTrace(key: string | null, kind: string, id: string, name: string, colour = false): void {
  flushColour();
  back = typeof document === 'undefined' ? null : document.activeElement;
  target = { key, kind, id, name, seq: (target?.seq ?? 0) + 1, colour };
  emit();
  opener?.(target);
}
/** The section closed; the focus back where it was when it opened, if that is still there. */
export function closeTrace(): void {
  if (!target) return;
  target = null;
  emit();
  if (back instanceof HTMLElement && back.isConnected) back.focus();
  back = null;
}
export function useTraceTarget(): TraceTarget | null {
  useSyncExternalStore(subscribeLooks, snapshot, snapshot);
  return target;
}
/** A trace as a chart last drew it (that key's, else any chart's). */
export function shownTrace(key: string | null, id: string): ChartTrace | undefined {
  const own = key ? shown.get(key)?.traces.find((q) => q.id === id) : undefined;
  if (own) return own;
  for (const v of shown.values()) {
    const q = v.traces.find((r) => r.id === id);
    if (q) return q;
  }
  return undefined;
}

/** A trace hidden or shown (one undo entry). */
export function hideTrace(kind: string, id: string, hidden: boolean, name: string): void {
  flushColour();
  if (traceHidden(kind, id) === hidden) return;
  send({ kind: hidden ? 'hide' : 'show', name }, (p) => setHidden(p, kind, id, hidden, byDefault(kind, id)));
}

/** Several traces hidden or shown as one undo entry (Show ▾'s polynomials). */
export function hideTraces(kind: string, ids: readonly string[], hidden: boolean, name: string): void {
  flushColour();
  const todo = ids.filter((id) => traceHidden(kind, id) !== hidden);
  if (!todo.length) return;
  send({ kind: hidden ? 'hide' : 'show', name }, (p) => todo.reduce((q, id) => setHidden(q, kind, id, hidden, byDefault(kind, id)), p));
}

/**
 * W5b (D60): an Alt-click on a trace's eye in the Traces tab, as the plotter's: only it shown when another of `ids`
 * shows, else every one shown again; one undo entry ("show only B", "show every trace").
 */
export function soloTrace(kind: string, id: string, ids: readonly string[], name: string): void {
  flushColour();
  const others = ids.some((q) => q !== id && !traceHidden(kind, q));
  const want = (q: string): boolean => others && q !== id;
  const todo = ids.filter((q) => traceHidden(kind, q) !== want(q));
  if (!todo.length) return;
  send(others ? { kind: 'solo', name } : { kind: 'allTraces' }, (p) => todo.reduce((q, r) => setHidden(q, kind, r, want(r), byDefault(kind, r)), p));
}

/** A colour picked for a trace: shown at once, committed when the picking pauses (`now`: at once). */
export function colourTrace(kind: string, id: string, colour: string, name: string, now = false): void {
  if (!goodColour(colour)) return;
  if (preview && !preview.sent && (preview.kind !== kind || preview.id !== id)) flushColour();
  preview = { kind, id, colour, name, sent: false };
  window.clearTimeout(timer);
  emit();
  if (now) flushColour();
  else timer = window.setTimeout(flushColour, COLOUR_MS);
}

/** The colour being picked committed (one undo entry), if any. */
export function flushColour(): void {
  window.clearTimeout(timer);
  const pv = preview;
  if (!pv || pv.sent) return;
  pv.sent = true;
  if (looks[pv.kind]?.traces[pv.id]?.colour === pv.colour) {
    preview = null;
    emit();
    return;
  }
  send({ kind: 'colour', name: pv.name }, (p) => setColour(p, pv.kind, pv.id, pv.colour));
}

/** A trace's own colour again. */
export function ownColour(kind: string, id: string, name: string): void {
  flushColour();
  if (!looks[kind]?.traces[id]?.colour) return;
  send({ kind: 'ownColour', name }, (p) => setColour(p, kind, id, null));
}

/** The legend put at `place` (null: back to the emptiest corner). */
export function moveLegend(kind: string, place: LegendPlace | null): void {
  flushColour();
  if (!place && !looks[kind]?.legend) return;
  send(place ? { kind: 'legend' } : { kind: 'legendAuto' }, (p) => setLegend(p, kind, place));
}

/** A kind's looks back to their defaults. */
export function resetKind(kind: string): void {
  flushColour();
  if (!looks[kind]) return;
  send({ kind: 'reset' }, (p) => resetLook(p, kind));
}

/** The traces a chart drew (emits only when they change). */
export function publishTraces(key: string, kind: string, traces: readonly ChartTrace[]): void {
  const sig = traces.map((t) => `${t.id}\u0001${t.label}\u0001${t.colour}\u0001${t.kind}`).join('\u0002');
  if (shown.get(key)?.sig === sig) return;
  shown.set(key, { kind, traces, sig });
  emit();
}

/** The traces of a chart key as last drawn, a render when they or the looks change. */
export function useShownTraces(key: string | null): { kind: string; traces: readonly ChartTrace[] } | null {
  useSyncExternalStore(subscribeLooks, snapshot, snapshot);
  return key ? shown.get(key) ?? null : null;
}

/** The session file's `plots`: the views shown now and the edit's looks and notes. */
export function sessionPlots(edit: { plots?: PlotsState }): PlotsState {
  return { views: shownViews(getViews()), looks: edit.plots?.looks ?? {}, notes: edit.plots?.notes ?? {} };
}

let measureCtx: CanvasRenderingContext2D | null = null;
const measures = new Map<string, Measure>();
/** Text widths of the legend's font on a canvas of the page's own (an estimate without one). */
export function legendMeasure(th: ChartTheme): Measure | undefined {
  const css = fontCss(font(th.sans, LEGEND.fontPx));
  const have = measures.get(css);
  if (have) return have;
  if (typeof document === 'undefined') return undefined;
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return undefined;
  const ctx = measureCtx;
  const m: Measure = (s) => {
    ctx.font = css;
    return ctx.measureText(s).width;
  };
  measures.set(css, m);
  return m;
}

/** A built chart's list with the kind's looks' legend in its automatic place (the report). */
export function reportLegend(c: Parameters<typeof listWithLegend>[0], th: ChartTheme, looks: Readonly<Record<string, KindLook>> | undefined, kind: string): DisplayList {
  return listWithLegend(c, th, { traces: kindTraces(looks, kind) }, null, legendMeasure(th), legendMore());
}

let namesOf: { t: PlotWords; names: TraceNames; more: MoreLabel } | null = null;
/** The page's words for the traces the charts have no words of their own for (`names` of every builder). */
export function traceNames(t: PlotWords): TraceNames {
  if (namesOf?.t === t) return namesOf.names;
  const names: TraceNames = Object.freeze(Object.fromEntries(['band', 'bars', 'half', 'one', 'limit', 'carry', 'largest', 'visits'].map((id) => [id, t(`inl.trace.${id}`)])));
  namesOf = { t, names, more: (n) => t('inl.looks.more', { n }) };
  return names;
}

/** V6a (BL430): the words of a long legend's "+ n more" row in the page's language (English before the first chart). */
export function legendMore(): MoreLabel | undefined {
  return namesOf?.more;
}
