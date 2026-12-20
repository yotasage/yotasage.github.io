/**
 * K12 (BL583): the two outside forms of plotState.ts's `plots` state, moved here so they load with the session module
 * (lib/inl/export/session.ts, loaded on first use) and not on the page's first load:
 *
 * - the session file's `plots` field (`plotsJson`, `readPlots`): views, looks and annotations; old files have none;
 * - the settings link's short form (`linkPlots`, `readLinkPlots`): per chart kind the hidden traces (`h`), the hex
 *   colours (`c`) and (K12, BL435) the traces shown that the page hides until asked (`s`, V6a's `shown`: the Sweep's
 *   P, N and common mode), at most `LINK_PLOTS_MAX` characters. Trace ids are fixed names with an optional index
 *   (`inl`, `run:2`), or (K12, BL427) a trace named by a log, `log:<id>`, written as `log:<logKey(id)>` so the link
 *   names no log, and put back on the logs opened by `linkLooksOn` (as the ADC tests are). The looks' kind `*` (a log
 *   hidden or recoloured in every chart) is carried too.
 *
 * Reading never throws: a bad entry is dropped and the rest kept.
 */
import type { ChartView, Domain, PanelView, TraceStyle } from './frame';
import { entries, goodKey, goodKind, goodLookKind, goodTrace, HEX, isObj, LINK_PLOTS_MAX, PLOTS_LIMITS, readLooks, type KindLook, type PlotNote, type PlotsState } from './plotState';

/** L11c: a log id as the link keeps it: FNV-1a (32 bits) of its UTF-16 units in base 36, so the link names no log. */
export function logKey(id: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  return `k${(h >>> 0).toString(36)}`;
}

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

/** Whether nothing is set. */
export const emptyPlots = (p: PlotsState<PlotNote> | null | undefined): boolean =>
  !p || (Object.keys(p.views).length === 0 && Object.keys(p.looks).length === 0 && Object.keys(p.notes).length === 0);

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

/** The session file's `plots` field: a clean copy through the same checks as reading (`readNote`: V5a's annotate.ts
 * `readPlotNote`, else `plainNote`), or undefined when nothing is set. */
export function plotsJson<A extends PlotNote>(p: PlotsState<A> | null | undefined, readNote: (n: unknown) => PlotNote | null = plainNote): PlotsState<A> | undefined {
  return p ? readPlots<A>(JSON.parse(JSON.stringify(p)), (n) => readNote(n) as A | null) : undefined;
}

// ── The settings link's short form ─────────────────────────────────────────────────────────────────────────────

/** The link's form: per kind, `h` the hidden trace ids, `c` the colours as hex without `#`, `s` the traces shown. */
export type LinkPlots = Record<string, { h?: string[]; c?: Record<string, string>; s?: string[] }>;

/** Trace ids the link may carry: fixed names with an optional index (`inl`, `run:2`, `poly:3`), never a log's id. */
const LINK_TRACE = /^[a-z][a-z0-9]{0,15}(:\d{1,4})?$/;
/** K12 (BL427): a trace named by a log, as the link writes it (`log:` and the log's `logKey`). */
const LINK_LOG = /^log:k[0-9a-z]{1,7}$/;
const linkId = (id: unknown): id is string => typeof id === 'string' && (LINK_TRACE.test(id) || LINK_LOG.test(id));

/** A trace id as the link writes it: a fixed name as it is, `log:<id>` by its log's key, anything else null. */
const toLinkId = (id: string): string | null => (LINK_TRACE.test(id) ? id : id.startsWith('log:') && id.length > 4 ? `log:${logKey(id.slice(4))}` : null);

/** The looks' hidden, shown and hex-coloured traces for a link (no legend places, no other looks; a log's trace by its
 *  key), or undefined when none or over `LINK_PLOTS_MAX`. */
export function linkPlots(looks: Readonly<Record<string, KindLook>> | null | undefined): LinkPlots | undefined {
  const out: LinkPlots = {};
  for (const [kind, look] of Object.entries(looks ?? {})) {
    if (!goodLookKind(kind)) continue;
    const h: string[] = [];
    const s: string[] = [];
    const c: Record<string, string> = {};
    for (const [id, st] of Object.entries(look.traces)) {
      const lid = toLinkId(id);
      if (!lid) continue;
      if (st.hidden) h.push(lid);
      else if (st.shown) s.push(lid);
      if (st.colour && HEX.test(st.colour)) c[lid] = st.colour.slice(1).toLowerCase();
    }
    if (h.length || s.length || Object.keys(c).length) out[kind] = { ...(h.length ? { h } : {}), ...(Object.keys(c).length ? { c } : {}), ...(s.length ? { s } : {}) };
  }
  if (!Object.keys(out).length) return undefined;
  return JSON.stringify(out).length <= LINK_PLOTS_MAX ? out : undefined;
}

/** A link's plots part read back as looks (bad entries dropped; a log's trace still by its key); undefined when none. */
export function readLinkPlots(v: unknown): Record<string, KindLook> | undefined {
  if (!isObj(v) || JSON.stringify(v).length > LINK_PLOTS_MAX) return undefined;
  const out: Record<string, KindLook> = {};
  for (const [kind, e] of entries(v, PLOTS_LIMITS.kinds)) {
    if (!goodLookKind(kind) || !isObj(e)) continue;
    const traces: Record<string, TraceStyle> = {};
    if (Array.isArray(e.h)) for (const id of e.h.slice(0, PLOTS_LIMITS.traces)) if (linkId(id)) traces[id] = { hidden: true };
    if (Array.isArray(e.s)) for (const id of e.s.slice(0, PLOTS_LIMITS.traces)) if (linkId(id) && !traces[id]) traces[id] = { shown: true };
    for (const [id, hex] of entries(e.c, PLOTS_LIMITS.traces)) {
      if (linkId(id) && typeof hex === 'string' && HEX.test(`#${hex}`)) traces[id] = { ...traces[id], colour: `#${hex.toLowerCase()}` };
    }
    if (Object.keys(traces).length) out[kind] = { traces };
  }
  return Object.keys(out).length ? out : undefined;
}

/** K12 (BL427): a link's looks with each log's trace (`log:<key>`) put on the opened log of that key (`log:<id>`);
 *  a key no opened log has is left out, as is a kind left empty. */
export function linkLooksOn(link: Readonly<Record<string, KindLook>> | undefined, logIds: readonly string[]): Record<string, KindLook> | undefined {
  if (!link) return undefined;
  const byKey = new Map(logIds.map((id) => [`log:${logKey(id)}`, `log:${id}`]));
  const out: Record<string, KindLook> = {};
  for (const [kind, l] of Object.entries(link)) {
    const traces: Record<string, TraceStyle> = {};
    for (const [id, s] of Object.entries(l.traces)) {
      const to = LINK_LOG.test(id) ? byKey.get(id) : id;
      if (to) traces[to] = s;
    }
    if (Object.keys(traces).length) out[kind] = { traces };
  }
  return Object.keys(out).length ? out : undefined;
}

/** The looks a link brings put over the visitor's: hidden, shown and colours per kind replaced; legend places and (P5a)
 * the looks a link does not carry (width, dash, markers, opacity, names) kept. */
export function withLinkLooks(own: Readonly<Record<string, KindLook>>, link: Readonly<Record<string, KindLook>> | undefined): Record<string, KindLook> {
  const out: Record<string, KindLook> = { ...own };
  for (const [kind, l] of Object.entries(link ?? {})) {
    const traces: Record<string, TraceStyle> = {};
    for (const [id, s] of Object.entries(own[kind]?.traces ?? {})) {
      const { hidden: _h, shown: _s, colour: _c, ...rest } = s;
      if (Object.keys(rest).length) traces[id] = rest;
    }
    for (const [id, s] of Object.entries(l.traces)) traces[id] = { ...s, ...traces[id] };
    out[kind] = { traces, ...(own[kind]?.legend ? { legend: own[kind].legend } : {}), ...(own[kind]?.order ? { order: own[kind].order } : {}) };
  }
  return out;
}
