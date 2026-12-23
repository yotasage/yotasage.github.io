/**
 * L9a: the session file (`.inl.json`) and the settings link (security.md S3). A session holds the page's hand edits
 * (grouping, names, colours, pairs, typed clocks, selections, visit edits, every stage setting with the limits), the
 * opened files' names and sizes, the logs' names and parts, and the shown source and picked code; never data. A link
 * holds the stage settings and the flags choice only (no file or log names), as base64url JSON in the hash `#inl=`.
 * L11c: both also keep each log's typed ADC test (mode, histogram input; typed values only): the session and the kept
 * settings by log id, the link by `logKey` (a hash of the id, so the link names no log; matched to the logs opened).
 * V4a (D37): the session's optional `plots` (views, looks, annotations) and the link's `p` (hidden traces and colours
 * per chart kind) are read leniently by plot/plotState.ts: a bad entry is dropped, never refuses the file or link.
 * H1 (D43): the session's optional `headline` (the headline strip's config, headline/config.ts), written only when it
 * is not plain DAC static and read leniently: a bad part is dropped and named in `dropped`, never refuses the file.
 * P3 (D49): the session's optional `workspace` ("theory", with `theoryTopic`), written only while the Theory tab shows
 * and read leniently (any other value is left out), so files saved on the analyser and older files are as before.
 *
 * K12: the view also keeps the chart tab, the chart's switches that are on and the dock's tab (BL276, read leniently,
 * older files have none); the link's looks carry the traces shown that the page hides until asked (BL435) and a log's
 * traces by its `logKey` (BL427, plot/plotForms.ts), and a link asked for with them each log's range, left-out stretches
 * and visit edits by `logKey` (`g`, BL277, checked as the session's are).
 *
 * Reading either is strict: JSON under a size cap (256 kB, 4 kB), a kind and a version, every field type- and
 * range-checked (the core's own `checkSettings` for every stage setting, visit edit and clock, `checkRequest` for the
 * grouping edits), unknown fields dropped, and anything wrong refused with the path of the first wrong field.
 * Framework-free (types only from the page); loaded on first use.
 */

import { checkRequest, checkSettings, PROTOCOL_LIMITS, type GroupEdit } from '../worker/protocol';
import type { LogClock, VisitEdit } from '../types';
import type { LimitForm, Limits } from '../limits';
import { LIMIT_ROWS_MAX } from '../limitRows';
import type { InlEditState, LogSelectionEdit } from '../../../components/Inl/useInlSession';
import { ARCH_FLAGS, type ArchEdit, type IdealDraft, type LinearityEdit, type StageEdit } from '../../../components/Inl/stageEdit';
import type { IdealDraftMore } from '../fullscale';
import type { LinkClock, LogLinks } from '../../../components/Inl/links';
import type { AdcEdit } from '../../../components/Inl/adcRuns';
import { readAdcMore, tidyAdcMore } from '../adc/more';
import { timeOk, typedTimes, type TimeCorrection } from '../timeCorrection';
export { withTimes } from '../timeCorrection'; // For useSessionFile.ts, which loads this file only when it is needed.
import { readPlotNote } from '../plot/annotateForm';
import type { KindLook, PlotsState } from '../plot/plotState';
import { renamedFiles } from './sessionRename';
export { followRenamed } from './sessionRename';
import { linkPlots, logKey, plotsJson, readLinkPlots, readPlots } from '../plot/plotForms';
import type { HeadDoc } from '../headline/config';
import { headlineJson, readHeadline, withSources } from '../headline/headSession';

// K12 (BL583): the page applies a link's looks through the session module, so plotForms.ts stays off the first load.
export { linkLooksOn, logKey, withLinkLooks } from '../plot/plotForms';

export const SESSION_KIND = 'inl-dnl-session';
export const LINK_KEY = 'inl';
export const SESSION_MAX_BYTES = 256 * 1024;
export const LINK_MAX_CHARS = 4096;
const MAX_LOGS = 64;
const MAX_FILES = PROTOCOL_LIMITS.files;
const NAME = 256;

export interface SessionFile {
  name: string;
  bytes: number;
  /** K24b (BL296): the file's hash, so a renamed file is found (sessionRename.ts); absent in older files. */
  sha256?: string | null;
}
export interface SessionLog {
  id: string;
  name: string;
  parts: string[];
}
export interface SessionView {
  source: string | null;
  pick: number | null;
  /** K12 (BL276): the chart tab (`sweep` or a chart kind; the page checks it is one), absent in older files. */
  chart?: string;
  /** K12: the chart's ±0.5 and ±1 LSB guides, the Runs difference view and the Pair side by side, when on. */
  half?: boolean;
  one?: boolean;
  diff?: boolean;
  side?: boolean;
  /** K26a (BL589): K9's Runs map on ±0.01 LSB and the pair's P and N (Bits side by side, the Drift model beside), when on. */
  map?: boolean;
  pn?: boolean;
  /** K12: the dock's tab while the dock shows (the page checks it is one, and shows the dock at it). */
  dock?: string;
}
export interface SessionV1 {
  kind: typeof SESSION_KIND;
  v: 1;
  saved: string;
  files: SessionFile[];
  logs: SessionLog[];
  edit: InlEditState;
  view: SessionView;
  /** V4a (D37): the charts' views, looks and annotations (plot/plotState.ts); absent in older files and when none is set. */
  plots?: PlotsState;
  /** H1 (D43): the headline strip's config; absent in older files and for plain DAC static. */
  headline?: HeadDoc;
  /** P3 (D49): saved on the Theory tab; E5a (D80): or on the Export tab; absent on the analyser and in older files. */
  workspace?: 'theory' | 'export';
  /** P3: the theory's topic shown (the page checks it is one); only with `workspace`. */
  theoryTopic?: string;
  /** E5b (D82): the Export tab's doc (lib/inl/exportTab/forms.ts version 1), read by the tab (`readExport`, lenient). */
  export?: Readonly<Record<string, unknown>>;
}
export interface LinkSettings {
  stages: StageEdit;
  flagsIn: boolean;
  /** L11c: the typed ADC tests, by log id (kept settings) or by `logKey` (link); typed values only. */
  adc?: Record<string, AdcEdit>;
  /** K27a (BL581): the typed time corrections, by log id or (link) by `logKey`; absent when none and in older ones. */
  times?: Record<string, TimeCorrection>;
  /** V4a (D37): hidden traces and colours per chart kind (the link's short form `p`, plot/plotForms.ts); left out of a link that would pass 4 kB with it. */
  looks?: Record<string, KindLook>;
  /** K12 (BL277): each log's range, left-out stretches and visit edits, by log id (written) or by `logKey` (read from
   *  the link's `g`); only in a link asked for with them. */
  logs?: Record<string, LogChoice>;
  /** K26a (BL589): the chart's switches that are on (`VIEW_FLAGS`; the link's `w`), absent when none is on or in older
   *  links (the receiver's switches then stay as they are). */
  view?: ViewFlag[];
}
/** K12 (BL277): one log's own choices a link may carry. */
export interface LogChoice {
  selection?: LogSelectionEdit;
  visits?: VisitEdit[];
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; why: string };

class Bad extends Error {}
const bad = (why: string): never => {
  throw new Bad(why);
};
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const obj = (v: unknown, p: string): Record<string, unknown> => (isObj(v) ? v : bad(`${p}: an object expected`));
const str = (v: unknown, p: string, max = NAME): string => (typeof v === 'string' && v.length <= max ? v : bad(`${p}: a text of at most ${max} characters expected`));
const bool = (v: unknown, p: string): boolean => (typeof v === 'boolean' ? v : bad(`${p}: true or false expected`));
const fin = (v: unknown, p: string, min = -1e15, max = 1e15): number => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : bad(`${p}: a number in [${min}, ${max}] expected`));
const int = (v: unknown, p: string, min: number, max: number): number => (Number.isInteger(v) ? fin(v, p, min, max) : bad(`${p}: an integer in [${min}, ${max}] expected`));
const nul = <T>(v: unknown, f: (v: unknown) => T): T | null => (v === null || v === undefined ? null : f(v));
const list = <T>(v: unknown, p: string, max: number, f: (v: unknown, p: string) => T): T[] => {
  if (!Array.isArray(v) || v.length > max) bad(`${p}: a list of at most ${max} items expected`);
  return (v as unknown[]).map((e, i) => f(e, `${p}[${i}]`));
};
const rec = <T>(v: unknown, p: string, f: (v: unknown, p: string) => T): Record<string, T> => {
  const o = obj(v, p);
  const keys = Object.keys(o);
  if (keys.length > MAX_LOGS) bad(`${p}: at most ${MAX_LOGS} entries expected`);
  const out: Record<string, T> = {};
  for (const k of keys) out[str(k, `${p} key`)] = f(o[k], `${p}[${JSON.stringify(k.slice(0, 40))}]`);
  return out;
};
/** The core's settings check on a fragment (`wrap` puts the value where the settings hold it). */
const core = (wrap: Record<string, unknown>, p: string): void => {
  const e = checkSettings({ v: 1, ...wrap });
  if (e) bad(`${p}: ${e.replace(/^settings(\.[^:]*)?: /, '')}`);
};
/** A partial settings object: each key the core does not know dropped, each it knows checked by the core. */
function partial(v: unknown, p: string, wrap: (o: Record<string, unknown>) => Record<string, unknown>): Record<string, unknown> {
  const o = obj(v, p);
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(o)) {
    if (val === undefined) continue;
    const e = checkSettings({ v: 1, ...wrap({ [k]: val }) });
    if (e && /not a field of this message/.test(e)) continue;
    if (e) bad(`${p}.${k}: ${e.replace(/^[^:]*: /, '')}`);
    out[k] = val;
  }
  return out;
}

const LIMIT = (v: unknown, p: string): number | null => nul(v, (x) => fin(x, p, 1e-9, 1e6));
const VOLT = (v: unknown, p: string): number | null => nul(v, (x) => fin(x, p, -1e6, 1e6));

const DIVISOR = (v: unknown, p: string): IdealDraft['divisor'] => (v === 'codes' || v === 'codes-1' ? v : bad(`${p}: codes or codes-1 expected`));

/** The ideal line's typed values; K5's `none` and `n` (lib/inl/fullscale.ts `IdealDraftMore`) only when present. */
function ideal(v: unknown, p: string): IdealDraft & IdealDraftMore {
  const o = obj(v, p);
  const out: IdealDraft & IdealDraftMore = {
    bits: nul(o.bits, (x) => int(x, `${p}.bits`, 1, 32)), fullScaleV: VOLT(o.fullScaleV, `${p}.fullScaleV`), zeroV: VOLT(o.zeroV, `${p}.zeroV`),
    divisor: DIVISOR(o.divisor ?? 'codes', `${p}.divisor`), diffFullScaleV: VOLT(o.diffFullScaleV, `${p}.diffFullScaleV`), diffZeroV: VOLT(o.diffZeroV, `${p}.diffZeroV`),
  };
  if (o.none !== undefined) out.none = bool(o.none, `${p}.none`);
  if (o.n !== undefined) {
    out.n = nul(o.n, (x) => {
      const n = obj(x, `${p}.n`);
      return {
        bits: nul(n.bits, (y) => int(y, `${p}.n.bits`, 1, 32)), fullScaleV: VOLT(n.fullScaleV, `${p}.n.fullScaleV`), zeroV: VOLT(n.zeroV, `${p}.n.zeroV`),
        divisor: nul(n.divisor, (y) => DIVISOR(y, `${p}.n.divisor`)),
      };
    });
  }
  return out;
}

/** K15 (BL273): a limit's form, checked: its unit, its rows (codes `from` ≤ `to`, ± `v` > 0) and whether they are a curve. */
function limitForm(v: unknown, p: string): LimitForm {
  const o = obj(v, p);
  const f: LimitForm = {};
  if (o.unit !== undefined) f.unit = o.unit === 'pctfs' || o.unit === 'v' ? o.unit : bad(`${p}.unit: pctfs or v expected`);
  if (o.rows !== undefined)
    f.rows = list(o.rows, `${p}.rows`, LIMIT_ROWS_MAX, (r, q) => {
      const x = obj(r, q);
      const from = int(x.from, `${q}.from`, -(2 ** 31) + 1, 2 ** 31 - 1);
      const to = int(x.to, `${q}.to`, from, 2 ** 31 - 1);
      return { from, to, v: fin(x.v, `${q}.v`, 1e-12, 1e6) };
    });
  if (o.curve !== undefined && bool(o.curve, `${p}.curve`)) f.curve = true;
  return f;
}

/** The stage settings (steps, levels, linearity, the ideal line, the bars and the limits), checked. */
export function readStages(v: unknown, p: string): StageEdit {
  const o = obj(v, p);
  const steps = partial(o.steps ?? {}, `${p}.steps`, (x) => ({ defaults: { steps: x } }));
  const levels = partial(o.levels ?? {}, `${p}.levels`, (x) => ({ defaults: { levels: x } }));
  const lin = partial(o.linearity ?? {}, `${p}.linearity`, (x) => ({ linearity: x }));
  const linearity: LinearityEdit = {};
  for (const k of ['combine', 'weights', 'runs', 'line', 'differential'] as const) if (k in lin) (linearity as Record<string, unknown>)[k] = lin[k];
  const interval = o.interval ?? '95';
  if (interval !== '95' && interval !== 'u') bad(`${p}.interval: 95 or u expected`);
  const lo = o.limits === undefined ? {} : obj(o.limits, `${p}.limits`);
  const limits: Limits = { inl: LIMIT(lo.inl, `${p}.limits.inl`), dnl: LIMIT(lo.dnl, `${p}.limits.dnl`) };
  // K15 (BL273): a limit's unit, rows and curve, and the check of the value alone, each only when present.
  for (const k of ['inlForm', 'dnlForm'] as const) if (lo[k] !== undefined) limits[k] = limitForm(lo[k], `${p}.limits.${k}`);
  if (lo.check !== undefined) limits.check = lo.check === 'value' ? 'value' : bad(`${p}.limits.check: value expected`);
  const out: StageEdit = { steps, levels, linearity, ideal: ideal(o.ideal ?? {}, `${p}.ideal`), interval: interval as '95' | 'u', limits };
  // K15 (BL264): the unit of the INL and DNL shown (LSB when absent).
  if (o.unit !== undefined) out.unit = o.unit === 'v' || o.unit === 'pctfs' ? o.unit : bad(`${p}.unit: v or pctfs expected`);
  if (o.drift !== undefined) {
    const d = obj(o.drift, `${p}.drift`);
    const deg = (v: unknown, q: string): number | null => nul(v, (x) => int(x, q, 0, 6));
    out.drift = { use: d.use === undefined ? false : bool(d.use, `${p}.drift.use`), offsetDegree: deg(d.offsetDegree, `${p}.drift.offsetDegree`), gainDegree: deg(d.gainDegree, `${p}.drift.gainDegree`) };
    // K24b (BL292): the change per run, only when it is on.
    if (d.runChange !== undefined) out.drift.runChange = d.runChange === 'auto' || d.runChange === 'bits' ? d.runChange : bad(`${p}.drift.runChange: auto or bits expected`);
  }
  // K7p: the Averaging, polynomial, up/down and Noise choices, each only when present.
  if (o.arch !== undefined) {
    const a = obj(o.arch, `${p}.arch`);
    const ar: ArchEdit = {};
    for (const k of ARCH_FLAGS) if (a[k] !== undefined) ar[k] = bool(a[k], `${p}.arch.${k}`);
    if (a.polySelect !== undefined) ar.polySelect = a.polySelect === 'aic' || a.polySelect === 'ftest' ? a.polySelect : bad(`${p}.arch.polySelect: ftest or aic expected`);
    out.arch = ar;
  }
  return out;
}

const MODES = ['dac-staircase', 'adc-histogram', 'adc-stepped'] as const;

/** L11c: one log's typed ADC test, checked (null: automatic). */
function adcEdit(v: unknown, p: string): AdcEdit {
  const o = obj(v, p);
  const mode = nul(o.mode, (x) => ((MODES as readonly unknown[]).includes(x) ? (x as AdcEdit['mode']) : bad(`${p}.mode: ${MODES.join(', ')} or null expected`)));
  const input = nul(o.input, (x) => (x === 'ramp' || x === 'sine' ? x : bad(`${p}.input: ramp, sine or null expected`)));
  const more = readAdcMore(o.more, `${p}.more`, bad);
  return { mode, input, ...(more ? { more } : {}) };
}

/** L11c: the typed ADC tests only (entries with nothing typed left out); undefined when none is left. */
export function typedAdc(adc: Readonly<Record<string, AdcEdit>> | undefined): Record<string, AdcEdit> | undefined {
  const out: Record<string, AdcEdit> = {};
  for (const [k, e] of Object.entries(adc ?? {})) {
    const more = tidyAdcMore(e?.more);
    if (e && (e.mode !== null || e.input !== null || more)) out[k] = { mode: e.mode, input: e.input, ...(more ? { more } : {}) };
  }
  return Object.keys(out).length ? out : undefined;
}
const readAdc = (v: unknown, p: string): Record<string, AdcEdit> | undefined => (v === undefined ? undefined : typedAdc(rec(v, p, adcEdit)));

/** L11c: a link's typed ADC tests (by `logKey`) put on the logs opened (by id); a log the link does not name keeps its own. */
export function adcFromLink(adc: Readonly<Record<string, AdcEdit>> | undefined, logIds: readonly string[], own: Readonly<Record<string, AdcEdit>> | undefined): Record<string, AdcEdit> | undefined {
  if (!adc) return own ? { ...own } : undefined;
  const out: Record<string, AdcEdit> = { ...(own ?? {}) };
  for (const id of logIds) {
    const e = adc[logKey(id)];
    if (e) out[id] = { ...e };
  }
  return Object.keys(out).length ? out : undefined;
}

/** K27a (BL581): the time corrections, checked; undefined when none changes a time. */
function readTimes(v: unknown, p: string): { times?: Record<string, TimeCorrection> } {
  if (v === undefined) return {};
  const times = typedTimes(rec(v, p, (x, q) => {
    const o = obj(x, q);
    const c = { factor: o.factor ?? 1, offsetMs: o.offsetMs ?? 0 };
    return timeOk(c.factor, c.offsetMs) ? (c as TimeCorrection) : bad(`${q}: a factor and an offset in ms expected`);
  }));
  return times ? { times } : {};
}

/** K27a: a link's time corrections (by `logKey`) put on the logs opened (by id); a log the link does not name keeps its
 *  own, unless the link brings that log's range or visit edits (`fixed`): those are on the sender's uncorrected times. */
export function timesFromLink(l: Pick<LinkSettings, 'times' | 'logs'>, logIds: readonly string[], own: Readonly<Record<string, TimeCorrection>> | undefined): Record<string, TimeCorrection> | undefined {
  const out: Record<string, TimeCorrection> = { ...own };
  for (const id of logIds) {
    const k = logKey(id);
    if (l.times?.[k]) out[id] = l.times[k];
    else if (l.logs?.[k]) delete out[id];
  }
  return typedTimes(out);
}

/** L12b: one log's reference, code and auxiliary logs, checked. */
function links(v: unknown, p: string): LogLinks {
  const o = obj(v, p);
  // K24b (BL296): a linked log's clock, absent in older files.
  const clockIn = (x: unknown, q: string): LinkClock => {
    const c = obj(x, q);
    return { offsetMs: c.offsetMs === undefined ? 0 : fin(c.offsetMs, `${q}.offsetMs`, -1e13, 1e13), ...(c.fit !== undefined && bool(c.fit, `${q}.fit`) ? { fit: true } : {}) };
  };
  const id = (x: unknown, q: string): string | null => nul(x, (y) => str(y, q, PROTOCOL_LIMITS.name));
  const reference = nul(o.reference, (x) => {
    const r = obj(x, `${p}.reference`);
    const mode = r.mode ?? 'ratio';
    if (mode !== 'ratio' && mode !== 'difference') bad(`${p}.reference.mode: ratio or difference expected`);
    if (r.match !== undefined && r.match !== 'nearest') bad(`${p}.reference.match: nearest expected`);
    return {
      log: str(r.log, `${p}.reference.log`, PROTOCOL_LIMITS.name), mode: mode as 'ratio' | 'difference', ...clockIn(r, `${p}.reference`), ...(r.match ? { match: 'nearest' as const } : {}),
      ...(r.maxGapS === undefined ? {} : { maxGapS: fin(r.maxGapS, `${p}.reference.maxGapS`, 0, 1e9) }),
    };
  });
  return { reference, codeLog: id(o.codeLog, `${p}.codeLog`), auxiliary: id(o.auxiliary, `${p}.auxiliary`), ...(o.codeClock === undefined ? {} : { codeClock: clockIn(o.codeClock, `${p}.codeClock`) }), ...(o.auxClock === undefined ? {} : { auxClock: clockIn(o.auxClock, `${p}.auxClock`) }) };
}

function clock(v: unknown, p: string): LogClock {
  const o = obj(v, p);
  const c: LogClock = { offsetMs: fin(o.offsetMs, `${p}.offsetMs`), ratePpm: fin(o.ratePpm, `${p}.ratePpm`, -1e6, 1e6), refMs: nul(o.refMs, (x) => fin(x, `${p}.refMs`)), auto: bool(o.auto, `${p}.auto`) };
  core({ pairs: [{ p: 'p', n: 'n', settings: { useClock: c } }] }, p);
  return c;
}

function selection(v: unknown, p: string): LogSelectionEdit {
  const o = obj(v, p);
  return {
    fromMs: nul(o.fromMs, (x) => fin(x, `${p}.fromMs`)), toMs: nul(o.toMs, (x) => fin(x, `${p}.toMs`)),
    exclusions: list(o.exclusions ?? [], `${p}.exclusions`, PROTOCOL_LIMITS.list, (e, q) => {
      if (!Array.isArray(e) || e.length !== 2) bad(`${q}: [from, to] expected`);
      return [fin((e as unknown[])[0], `${q}[0]`), fin((e as unknown[])[1], `${q}[1]`)] as [number, number];
    }),
  };
}

function visitEdits(v: unknown, p: string): VisitEdit[] {
  const out = list(v, p, PROTOCOL_LIMITS.list, (e, q) => {
    const o = obj(e, q);
    return { kind: o.kind, atMs: o.atMs } as VisitEdit;
  });
  core({ logs: { x: { visits: out } } }, p);
  return out;
}

function groupEdits(v: unknown, p: string): GroupEdit[] {
  if (!Array.isArray(v) || v.length > PROTOCOL_LIMITS.logs) bad(`${p}: a list of at most ${PROTOCOL_LIMITS.logs} items expected`);
  const out = (v as unknown[]).map((e, i): GroupEdit => {
    const o = obj(e, `${p}[${i}]`);
    if (o.kind === 'move') return { kind: 'move', part: o.part as string, to: (o.to ?? null) as string | null };
    if (o.kind === 'split') return { kind: 'split', log: o.log as string, at: o.at as string };
    if (o.kind === 'join') return { kind: 'join', logs: o.logs as string[] };
    if (o.kind === 'remove') return { kind: 'remove', parts: o.parts as string[], ...(o.open !== undefined ? { open: o.open as string[] } : {}) };
    return bad(`${p}[${i}].kind: move, split, join or remove expected`);
  });
  const c = checkRequest({ v: 1, id: 0, type: 'group', edits: out });
  if ('why' in c) bad(`${p}: ${c.why.replace(/^[^:]*: /, '')}`);
  return out;
}

const HEX_COLOUR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
/** P5a (D53): a log's colour, a palette index 0–63 (as before) or a hex colour. */
const logColourOf = (x: unknown, q: string): number | string =>
  typeof x === 'string' ? (HEX_COLOUR.test(x) ? x : bad(`${q}: a palette index in [0, 63] or a hex colour expected`)) : int(x, q, 0, 63);

/** The page's hand edits, checked, unknown fields dropped. */
export function readEdit(v: unknown, p: string): InlEditState {
  const o = obj(v, p);
  return {
    edits: groupEdits(o.edits ?? [], `${p}.edits`),
    names: rec(o.names ?? {}, `${p}.names`, (x, q) => str(x, q, 120)),
    colours: rec(o.colours ?? {}, `${p}.colours`, logColourOf),
    pairs: list(o.pairs ?? [], `${p}.pairs`, 8, (x, q) => {
      const e = obj(x, q);
      return { p: str(e.p, `${q}.p`, PROTOCOL_LIMITS.name), n: str(e.n, `${q}.n`, PROTOCOL_LIMITS.name) };
    }),
    clocks: rec(o.clocks ?? {}, `${p}.clocks`, clock),
    dismissed: list(o.dismissed ?? [], `${p}.dismissed`, MAX_LOGS, (x, q) => str(x, q, 2 * PROTOCOL_LIMITS.name + 1)),
    selections: rec(o.selections ?? {}, `${p}.selections`, selection),
    flagsIn: o.flagsIn === undefined ? false : bool(o.flagsIn, `${p}.flagsIn`),
    stages: readStages(o.stages ?? {}, `${p}.stages`),
    visitEdits: rec(o.visitEdits ?? {}, `${p}.visitEdits`, visitEdits),
    ...(o.links === undefined ? {} : { links: rec(o.links, `${p}.links`, links) }),
    ...withAdc(readAdc(o.adc, `${p}.adc`)),
    ...readTimes(o.times, `${p}.times`),
  };
}

const withAdc = (adc: Record<string, AdcEdit> | undefined): { adc?: Record<string, AdcEdit> } => (adc ? { adc } : {});

function guard<T>(f: () => T): Parsed<T> {
  try {
    return { ok: true, value: f() };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, why: e.message };
    return { ok: false, why: e instanceof Error ? e.message : String(e) };
  }
}

/** The session as the text of a `.inl.json` file. */
export function sessionText(s: Omit<SessionV1, 'kind' | 'v'>): string {
  // V4b-2: the page keeps its looks in the edit (for undo); the file has them once, in `plots`.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  // H2b: the headline's tiles live in the edit too (undo); the file has the whole headline once, in `headline`.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { adc, plots: _inEdit, head: _head, ...edit } = s.edit;
  const plots = plotsJson(s.plots, readPlotNote);
  const headline = headlineJson(s.headline);
  const out: SessionV1 = { kind: SESSION_KIND, v: 1, saved: s.saved, files: s.files, logs: s.logs, edit: { ...edit, ...withAdc(typedAdc(adc)) }, view: { source: s.view.source, pick: s.view.pick, ...viewMore(s.view) }, ...(plots ? { plots } : {}), ...(headline ? { headline } : {}), ...workspaceJson(s), ...exportOf(s.export) };
  return JSON.stringify(out, null, 1) + '\n';
}

const WORD = /^[a-z][a-z0-9-]{0,23}$/;
/** K12 (BL276) and K26a (BL589): the chart's switches the session file and the settings link keep when on. */
export const VIEW_FLAGS = ['half', 'one', 'diff', 'side', 'map', 'pn'] as const;
export type ViewFlag = (typeof VIEW_FLAGS)[number];
/** K12 (BL276): the view's chart tab, switches and dock tab, written and read leniently: a short word or a switch that
 *  is on, anything else left out (older files have none; the page checks the words against its own lists). */
function viewMore(o: object): Omit<SessionView, 'source' | 'pick'> {
  const v = o as Readonly<Record<string, unknown>>;
  const out: Omit<SessionView, 'source' | 'pick'> = {};
  if (typeof v.chart === 'string' && WORD.test(v.chart)) out.chart = v.chart;
  for (const k of VIEW_FLAGS) if (v[k] === true) out[k] = true;
  if (typeof v.dock === 'string' && WORD.test(v.dock)) out.dock = v.dock;
  return out;
}

/** E5b (D82): the Export tab's doc as given (a plain object; the tab checks it as it reads it). */
const exportOf = (v: unknown): Pick<SessionV1, 'export'> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? { export: v as Readonly<Record<string, unknown>> } : {});

/** P3 (D49): the workspace fields of a session, only when it was saved on the Theory tab (a topic: a short word) or
 *  (E5a, D80) on the Export tab. */
function workspaceJson(s: { workspace?: unknown; theoryTopic?: unknown }): Pick<SessionV1, 'workspace' | 'theoryTopic'> {
  if (s.workspace === 'export') return { workspace: 'export' };
  if (s.workspace !== 'theory') return {};
  const topic = typeof s.theoryTopic === 'string' && /^[a-z]{1,24}$/.test(s.theoryTopic) ? s.theoryTopic : null;
  return { workspace: 'theory', ...(topic ? { theoryTopic: topic } : {}) };
}

/** A `.inl.json` file's text read back, or why it is refused; `dropped` names the bad parts of its `headline` left out. */
export function parseSession(text: string): Parsed<SessionV1> & { dropped?: string[] } {
  let dropped: string[] = [];
  const r = guard(() => {
    if (typeof text !== 'string' || text.length > SESSION_MAX_BYTES) bad(`the file is larger than ${SESSION_MAX_BYTES / 1024} kB`);
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      bad('not JSON');
    }
    const o = obj(raw, 'session');
    if (o.kind !== SESSION_KIND) bad(`session.kind: ${SESSION_KIND} expected`);
    if (o.v !== 1) bad('session.v: version 1 expected');
    const view = o.view === undefined ? {} : obj(o.view, 'session.view');
    const plots = readPlots(o.plots, readPlotNote);
    const head = readHeadline(o.headline);
    dropped = head.dropped;
    return {
      kind: SESSION_KIND, v: 1,
      saved: o.saved === undefined ? '' : str(o.saved, 'session.saved', 40),
      files: list(o.files ?? [], 'session.files', MAX_FILES, (x, q) => {
        const f = obj(x, q);
        return { name: str(f.name, `${q}.name`, PROTOCOL_LIMITS.name), bytes: int(f.bytes, `${q}.bytes`, 0, 2 ** 53 - 1), ...(typeof f.sha256 === 'string' && /^[0-9a-f]{64}$/.test(f.sha256) ? { sha256: f.sha256 } : {}) };
      }),
      logs: list(o.logs ?? [], 'session.logs', MAX_LOGS, (x, q) => {
        const l = obj(x, q);
        return { id: str(l.id, `${q}.id`, PROTOCOL_LIMITS.name), name: str(l.name, `${q}.name`, PROTOCOL_LIMITS.name), parts: list(l.parts ?? [], `${q}.parts`, MAX_FILES, (y, r) => str(y, r, PROTOCOL_LIMITS.name + 40)) };
      }),
      edit: readEdit(o.edit ?? {}, 'session.edit'),
      view: { source: nul(view.source, (x) => str(x, 'session.view.source', PROTOCOL_LIMITS.name)), pick: nul(view.pick, (x) => int(x, 'session.view.pick', -(2 ** 31), 2 ** 31)), ...viewMore(view) },
      ...(plots ? { plots } : {}),
      ...(head.doc ? { headline: head.doc } : {}),
      ...workspaceJson(o),
      ...exportOf(o.export),
    } satisfies SessionV1;
  });
  return r.ok && dropped.length ? { ...r, dropped } : r;
}

// ── Settings link ───────────────────────────────────────────────────────────────────────────────────────────────

function b64url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64url(s: string): string {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) bad('the link is not base64url');
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/** K12 (BL277): the logs' choices worth a link (a range, a left-out stretch or a visit edit), by `logKey`. */
function linkLogs(logs: Readonly<Record<string, LogChoice>> | undefined): Record<string, { s?: LogSelectionEdit; e?: VisitEdit[] }> | undefined {
  const out: Record<string, { s?: LogSelectionEdit; e?: VisitEdit[] }> = {};
  for (const [id, c] of Object.entries(logs ?? {})) {
    const sel = c.selection && (c.selection.fromMs !== null || c.selection.toMs !== null || c.selection.exclusions.length) ? c.selection : null;
    const e = c.visits?.length ? c.visits : null;
    if (sel || e) out[logKey(id)] = { ...(sel ? { s: sel } : {}), ...(e ? { e } : {}) };
  }
  return Object.keys(out).length ? out : undefined;
}

/** The hash of a settings link (`#inl=…`), or null when it would pass the 4 kB cap. K12 (BL277): with `logs`, the
 *  logs' choices too (`g`), and null when they do not fit; the looks are left out first. */
export function linkHash(s: LinkSettings): string | null {
  const typed = typedAdc(s.adc);
  const adc = typed ? Object.fromEntries(Object.entries(typed).map(([id, e]) => [logKey(id), e])) : undefined;
  const times = typedTimes(s.times);
  const byKey = times && Object.fromEntries(Object.entries(times).map(([id, c]) => [logKey(id), c]));
  const g = linkLogs(s.logs);
  const w = s.view?.filter((f) => (VIEW_FLAGS as readonly string[]).includes(f));
  const base = { v: 1, stages: s.stages, flagsIn: s.flagsIn, ...withAdc(adc), ...(byKey ? { times: byKey } : {}), ...(g ? { g } : {}), ...(w?.length ? { w } : {}) };
  const p = linkPlots(s.looks);
  const hash = `#${LINK_KEY}=${b64url(JSON.stringify(base))}`;
  if (p) {
    // V4a: the looks only when the whole link stays under the cap with them; today's content never gives way.
    const withLooks = `#${LINK_KEY}=${b64url(JSON.stringify({ ...base, p }))}`;
    if (withLooks.length <= LINK_MAX_CHARS) return withLooks;
  }
  return hash.length <= LINK_MAX_CHARS ? hash : null;
}

/** K12 (BL277): a link's logs' choices (by `logKey`) put on the logs opened (by id): their range and left-out stretches
 *  and visit edits replaced; `missed` counts the link's logs no opened log matches. */
export function logsFromLink(logs: Readonly<Record<string, LogChoice>> | undefined, logIds: readonly string[], edit: Pick<InlEditState, 'selections' | 'visitEdits'>): { selections: Record<string, LogSelectionEdit>; visitEdits: Record<string, VisitEdit[]>; missed: number } {
  const selections = { ...edit.selections };
  const visitEdits = { ...edit.visitEdits };
  let hit = 0;
  for (const id of logIds) {
    const c = logs?.[logKey(id)];
    if (!c) continue;
    hit++;
    if (c.selection) selections[id] = c.selection;
    if (c.visits) visitEdits[id] = c.visits;
  }
  return { selections, visitEdits, missed: Object.keys(logs ?? {}).length - hit };
}

/** The settings of a page hash: null when it holds no `inl=`, else the settings or why they are refused. */
export function parseLinkHash(hash: string): Parsed<LinkSettings> | null {
  const m = /(?:^#|&)inl=([^&]*)/.exec(hash);
  if (!m) return null;
  return guard(() => {
    // K19b (BL494): the cap is the settings' own part (`#inl=…`); the Export tab's figures may follow it as `&inlx=`.
    if (m[1].length + LINK_KEY.length + 2 > LINK_MAX_CHARS) bad(`the link is longer than ${LINK_MAX_CHARS} characters`);
    let raw: unknown;
    try {
      raw = JSON.parse(unb64url(m[1]));
    } catch (e) {
      if (e instanceof Bad) throw e;
      bad('the link does not hold settings');
    }
    const o = obj(raw, 'link');
    if (o.v !== 1) bad('link.v: version 1 expected');
    const looks = readLinkPlots(o.p);
    const logs = o.g === undefined ? undefined : rec(o.g, 'link.g', (x, q): LogChoice => {
      const c = obj(x, q);
      return { ...(c.s === undefined ? {} : { selection: selection(c.s, `${q}.s`) }), ...(c.e === undefined ? {} : { visits: visitEdits(c.e, `${q}.e`) }) };
    });
    // K26a (BL589): the switches on, short words; a word this page does not know is left out (a newer page's).
    const w = o.w === undefined ? [] : list(o.w, 'link.w', 16, (x, q) => str(x, q, 24)).filter((f): f is ViewFlag => (VIEW_FLAGS as readonly string[]).includes(f));
    return { stages: readStages(o.stages ?? {}, 'link.stages'), flagsIn: o.flagsIn === undefined ? false : bool(o.flagsIn, 'link.flagsIn'), ...withAdc(readAdc(o.adc, 'link.adc')), ...readTimes(o.times, 'link.times'), ...(looks ? { looks } : {}), ...(logs && Object.keys(logs).length ? { logs } : {}), ...(w.length ? { view: [...new Set(w)] } : {}) };
  });
}

/** L10: the stage settings kept per browser (`inl.settings.v1`, written by `settingsText` of lib/inl/memory/prefs.ts) read back with the link's checks (null when none are kept). */
export function parseStoredSettings(text: string | null): Parsed<LinkSettings> | null {
  if (text === null) return null;
  return guard(() => {
    if (text.length > SESSION_MAX_BYTES) bad(`the stored settings are larger than ${SESSION_MAX_BYTES / 1024} kB`);
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      bad('the stored settings are not JSON');
    }
    const o = obj(raw, 'stored');
    if (o.v !== 1) bad('stored.v: version 1 expected');
    return { stages: readStages(o.stages ?? {}, 'stored.stages'), flagsIn: o.flagsIn === undefined ? false : bool(o.flagsIn, 'stored.flagsIn'), ...withAdc(readAdc(o.adc, 'stored.adc')), ...readTimes(o.times, 'stored.times') };
  });
}

// ── Applying a session to the opened files ─────────────────────────────────────────────────────────────────────

export interface OpenedPart {
  id: string;
  fileName: string;
  bytes: number;
  sha256?: string | null;
}

/** The session's file names not among the opened parts' (by name; K24b: nor found under another by their hash). */
export function missingFiles(s: SessionV1, parts: readonly OpenedPart[]): string[] {
  const have = new Set([...parts.map((q) => q.fileName), ...renamedFiles(s, parts).keys()]);
  return [...new Set(s.files.map((f) => f.name))].filter((n) => !have.has(n));
}

/** H2b (D43): a session's headline for the page: its tiles (the edit's `head`, the views left out) with a reference to a
 *  source that did not open dropped and named, and its views; null when the file has none (the page keeps its own). */
export function sessionHead(s: SessionV1, ids: readonly string[]): { head: HeadDoc; collapsed: boolean; meter: boolean; dropped: string[] } | null {
  if (!s.headline) return null;
  const { collapsed, meter, ...tiles } = s.headline;
  const r = withSources(tiles, ids);
  return { head: r.doc, collapsed: !!collapsed, meter: !!meter, dropped: r.dropped };
}

/**
 * The session's edits with its part ids turned into the opened parts' (the same id, else the same name and size,
 * else the same name: a file saved again keeps its place). Log ids are made from log names and stay as they are.
 */
export function remapEdit(s: SessionV1, parts: readonly OpenedPart[]): InlEditState {
  const byId = new Set(parts.map((q) => q.id));
  const fileOf = (id: string) => {
    const m = /^(.*):(\d+):(\d*)$/.exec(id);
    return m ? { name: m[1], bytes: Number(m[2]) } : null;
  };
  const map = (id: string): string => {
    if (byId.has(id)) return id;
    const f = fileOf(id);
    if (!f) return id;
    return (parts.find((q) => q.fileName === f.name && q.bytes === f.bytes) ?? parts.find((q) => q.fileName === f.name))?.id ?? id;
  };
  const edits = s.edit.edits.map((e): GroupEdit => (e.kind === 'move' ? { ...e, part: map(e.part) } : e.kind === 'split' ? { ...e, at: map(e.at) } : e.kind === 'remove' ? { ...e, parts: e.parts.map(map), ...(e.open ? { open: e.open.map(map) } : {}) } : e));
  return { ...s.edit, edits };
}
