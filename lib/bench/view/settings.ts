// Instrument control: the page's view settings (step U2). Framework-free. One versioned `localStorage` key holds
// everything the visitor chose about how the page looks and, since step M2, how each instrument logs (`plan`: rate
// and format, D70, D71), which the page sends with each Start; nothing else here reaches the worker, the
// instruments or the log files.
//
// A *view setting* goes through levels: the tool's default, a default per instrument model, and one instrument's
// own. A level that says nothing about a setting takes the level above's. The levels under the tool's are kept by
// *scope* (`m:<model>`, `i:<model>:<serial>`), and an instrument's chain of scopes is made in one place
// (`chainOf`), so another level (an instrument class, `c:meter`) is one more entry in that chain.
//
// TO ADD A VIEW SETTING (as step U3's card look was): a field in `ViewSettings`, its default in `VIEW_DEFAULTS`
// and its reader in `READ`. `resolve`, `inherited`, `setView`, the storage and the page's level pickers take it
// from there.

import { type DebugSettings, debugSettings, readDebugSettings, writeDebugSettings } from '../../debuglog/settings';
import { type CompressPolicy, DEFAULT_POLICY, policyFromOld, readPolicy, samePolicy } from '../log/compressPolicy';
import { DEFAULT_PLAN, type LogPlan, planOf, planRefusal } from '../log/plan';
import type { PlanLevels } from '../worker/protocol';
import { DEFAULT_FILE_SORT, type FileSort, readFileSort } from './fileFilter';
import { readZoom } from './fit';
import type { Units } from './format';
import { dropKey, readOrder } from './order';

export const SETTINGS_KEY = 'bench.settings';
export const SETTINGS_VERSION = 1;

/** The models that always have a line in the settings panel (others get one when such an instrument is there). */
export const KNOWN_MODELS: readonly string[] = ['HMC8012', 'HMC8042'];

/** How the front of a card is drawn: the tool's own, or the instrument's display (step U3). A third look, the
 * display in a drawing of the instrument's front (`panel`), was taken out in step U5, when the bench view had
 * the whole front: settings that still say it are read as `screen`. */
export type Look = 'standard' | 'screen';
export const LOOKS: readonly Look[] = ['standard', 'screen'];

export interface ViewSettings {
  /** Readings with SI prefixes (479.997 mV) or in base units (0.479997 V, as in the log files). */
  units: Units;
  /** Ids of the items of a card's back that are shown on its front too, in the order they were pinned. */
  pins: readonly string[];
  look: Look;
  /** M2 (D70, D71): the rate and format a log of it is started with; every reading in the HMC format by default. */
  plan: LogPlan;
  /** C7c: how much a card's trend shows, in minutes (1 to 1 440: a minute to a day). BL567: the trend under the
   * display (Standard's strip, Detailed's panel and its figures, Compact's small line); settings saved before BL567
   * had this one length for both, and it stays the length under the display. */
  trend: number;
  /** BL567: how much the trend on the card's turned side shows, in minutes (the same bounds); 15 by default. */
  trendBack: number;
}

/** How the instruments are laid out on the page (step U4): the grid of cards, or the bench of whole front
 * panels. A page-level choice, not one of the three-level view settings. */
export type PageView = 'cards' | 'bench';
/** The bench view's panels: two or one in a row, or one instrument at a time chosen with tabs. */
export type Density = 'two' | 'one' | 'single';
export const DENSITIES: readonly Density[] = ['two', 'one', 'single'];

export type ViewName = keyof ViewSettings;
export type ViewLevel = { readonly [K in ViewName]?: ViewSettings[K] };

/** Screen is the look a card has until the visitor chooses (the owner's choice with the redesign; it was Standard). */
export const VIEW_DEFAULTS: ViewSettings = { units: 'si', pins: [], look: 'screen', plan: DEFAULT_PLAN, trend: 1, trendBack: 15 };

/** C7c: a trend's length, the choices offered and the bounds of a length of one's own (whole minutes). */
export const TREND_CHOICES: readonly number[] = [1, 5, 15, 30, 60];
export const TREND_MINUTES_MAX = 1440;
export function trendMinutesOf(v: unknown): number | undefined {
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
  const m = Math.round(v);
  return m >= 1 && m <= TREND_MINUTES_MAX ? m : undefined;
}

/** The minutes one instrument's trend under the display (`trend`) or on its turned side (`trendBack`) shows, from
 * its key alone (`<model>:<serial>`). */
export function trendMinutes(s: BenchSettings, key: string, name: 'trend' | 'trendBack' = 'trend'): number {
  const cut = key.indexOf(':');
  return resolve(s, name, chainOf(cut < 0 ? key : key.slice(0, cut), key)).value;
}

/** BL567: the minutes the trend core keeps of one instrument: the longer of its two trends, each view drawing its
 * own window from the same readings. */
export function trendKeepMinutes(s: BenchSettings, key: string): number {
  return Math.max(trendMinutes(s, key, 'trend'), trendMinutes(s, key, 'trendBack'));
}

const MAX_PINS = 40;

/** What a stored value is read as; `undefined` when it is not a value of that setting. */
const READ: { readonly [K in ViewName]: (v: unknown) => ViewSettings[K] | undefined } = {
  units: (v) => (v === 'si' || v === 'base' ? v : undefined),
  pins: (v) => {
    if (!Array.isArray(v)) return undefined;
    const out: string[] = [];
    for (const x of v) if (typeof x === 'string' && x.length > 0 && x.length < 40 && out.length < MAX_PINS && !out.includes(x)) out.push(x);
    return out;
  },
  look: (v) => (v === 'standard' || v === 'screen' ? v : v === 'panel' ? 'screen' : undefined),
  plan: (v) => (planRefusal(v) === '' ? planOf(v as LogPlan) : undefined),
  trend: trendMinutesOf,
  trendBack: trendMinutesOf,
};

const VIEW_NAMES = Object.keys(VIEW_DEFAULTS) as ViewName[];

export interface BenchSettings {
  v: typeof SETTINGS_VERSION;
  tool: ViewSettings;
  /** By scope. */
  levels: Readonly<Record<string, ViewLevel>>;
  /** Instruments (by key, `<model>:<serial>`) whose card shows its back. */
  backs: readonly string[];
  /** Ask before stopping a log that has run for `stopMinutes`. Tool level only. */
  stopAsk: boolean;
  stopMinutes: number;
  /** Cards (the default) or the bench of front panels. */
  view: PageView;
  /** The bench view's density; null takes the one that suits the window's width (`densityFor`). */
  density: Density | null;
  /** The instrument (by key) the bench view's single mode shows; '' or one that is gone: the first. */
  shown: string;
  /** Single mode's details: open or closed by the visitor; null takes the window's width (`detailsFor`). */
  details: boolean | null;
  /** K3 (D66): connect every instrument the browser may reach once the worker has started, as "Connect all" does.
   * Off by default; tool level only. Connecting stays read-only. */
  connectOnLoad: boolean;
  /** G3 (owner, 2026-12-16): after a reload of the tab, connect again the instruments that were connected in it just
   * before (kept in `sessionStorage`, lib/bench/view/session.ts), and only those. On by default; tool level only.
   * With Connect on load on as well, Connect on load's "Connect all" covers it (no second connect). */
  reconnect: boolean;
  /** C7e: the visitor's order of the cards (the rail's roster follows it) and of the bench view's fronts, by
   * instrument key (lib/bench/view/order.ts); empty: the page's own order. Settings stored before C7e have none. */
  cardOrder: readonly string[];
  frontOrder: readonly string[];
  /** C9 (BL548): the Files view's sort (lib/bench/view/fileFilter.ts); settings stored before C9: the newest first.
   * Its filters and search are kept for the visit only. */
  filesSort: FileSort;
  /** BL558: how each type of file is compressed, in the browser and in the folder (lib/bench/log/compressPolicy.ts;
   * the worker's `compress { policy }`). Settings stored before it had BL552's `compressFinished` (on by default) and
   * L3's `compressLive` (off by default), which `parseSettings` maps into it (`policyFromOld`). */
  compression: CompressPolicy;
  /** G9b: the debug log's settings (lib/debuglog/settings.ts: the SCPI trace's mode, the three caps, the triggers,
   * the capture windows and the episodes), sent with each `debugStart` and while it is on. Settings stored before G9
   * have none: the defaults. */
  debug: DebugSettings;
  /** BL568 (owner, 2026-12-18): the cards' and the bench view's fronts' zoom, a percentage of the width at which the
   * first row fits the stage's height (lib/bench/view/fit.ts); null is Fit, the default and what settings stored
   * before it get. Tool level only. */
  zoom: number | null;
}

/** C7e: which of the two orders. */
export type OrderName = 'cardOrder' | 'frontOrder';

export function setOrder(s: BenchSettings, name: OrderName, order: readonly string[]): BenchSettings {
  return s[name] === order ? s : { ...s, [name]: order };
}

/** C7e: an instrument forgotten completely leaves both orders. */
export function dropFromOrders(s: BenchSettings, key: string): BenchSettings {
  const cards = dropKey(s.cardOrder, key);
  const fronts = dropKey(s.frontOrder, key);
  return cards === s.cardOrder && fronts === s.frontOrder ? s : { ...s, cardOrder: cards, frontOrder: fronts };
}

/** The density a window of this width gets until the visitor chooses one: one instrument at a time on a phone,
 * one per row on a laptop, two on a wide screen (from 1500 px a front of two is wide enough to keep its
 * proportions with every legend at 10.5 px or more; step U5). */
export function densityFor(width: number): Density {
  return width < 760 ? 'single' : width < 1500 ? 'one' : 'two';
}

/** Single mode's details are open beside the front on a very wide window, else closed (the front is then the
 * largest of the three densities), until the visitor opens or closes them. */
export function detailsFor(width: number): boolean {
  return width >= 1700;
}

export function detailsOf(s: BenchSettings, width: number): boolean {
  return s.details !== null ? s.details : detailsFor(width);
}

export function setDetails(s: BenchSettings, details: boolean | null): BenchSettings {
  return s.details === details ? s : { ...s, details };
}

/** The density in use, and whether it is the visitor's own choice. */
export function densityOf(s: BenchSettings, width: number): Density {
  return s.density !== null ? s.density : densityFor(width);
}

/** The instrument single mode shows: the remembered one while it is there, else the first. */
export function shownOf(s: BenchSettings, keys: readonly string[]): string {
  return keys.includes(s.shown) ? s.shown : keys.length > 0 ? keys[0] : '';
}

export function setPageView(s: BenchSettings, view: PageView): BenchSettings {
  return s.view === view ? s : { ...s, view };
}

/** `null` goes back to the density that follows the window's width. */
export function setDensity(s: BenchSettings, density: Density | null): BenchSettings {
  return s.density === density ? s : { ...s, density };
}

/** BL568: a zoom in percent, or null for Fit (Auto). */
export function setZoom(s: BenchSettings, zoom: number | null): BenchSettings {
  const z = zoom === null ? null : readZoom(zoom);
  return s.zoom === z ? s : { ...s, zoom: z };
}

export function setShown(s: BenchSettings, key: string): BenchSettings {
  return s.shown === key ? s : { ...s, shown: key };
}

export const TOOL = 'tool';
export const STOP_MINUTES_DEFAULT = 10;
export const STOP_MINUTES_MAX = 100000;

export const DEFAULT_SETTINGS: BenchSettings = {
  v: SETTINGS_VERSION,
  tool: VIEW_DEFAULTS,
  levels: {},
  backs: [],
  stopAsk: true,
  stopMinutes: STOP_MINUTES_DEFAULT,
  view: 'cards',
  density: null,
  shown: '',
  details: null,
  connectOnLoad: false,
  reconnect: true,
  cardOrder: [],
  frontOrder: [],
  filesSort: DEFAULT_FILE_SORT,
  compression: DEFAULT_POLICY,
  debug: debugSettings(),
  zoom: null,
};

export const modelScope = (model: string): string => `m:${model}`;
export const instrumentScope = (key: string): string => `i:${key}`;

/** An instrument's scopes, its own first. A level between (an instrument class) goes in here. */
export function chainOf(model: string, key: string): string[] {
  return [instrumentScope(key), modelScope(model)];
}

export interface Resolved<K extends ViewName> {
  value: ViewSettings[K];
  /** The scope that said it, or `TOOL`. */
  from: string;
}

/** A setting as it holds for a chain of scopes (nearest first). */
export function resolve<K extends ViewName>(s: BenchSettings, name: K, chain: readonly string[]): Resolved<K> {
  for (let i = 0; i < chain.length; i++) {
    const level = s.levels[chain[i]];
    if (level !== undefined) {
      const v = level[name];
      if (v !== undefined) return { value: v as ViewSettings[K], from: chain[i] };
    }
  }
  return { value: s.tool[name], from: TOOL };
}

/** What a scope of the chain would take if it said nothing: the setting from the levels above it. */
export function inherited<K extends ViewName>(s: BenchSettings, name: K, chain: readonly string[], scope: string): Resolved<K> {
  return resolve(s, name, chain.slice(chain.indexOf(scope) + 1));
}

/** Whether a scope says something of its own about a setting. */
export function isSet(s: BenchSettings, name: ViewName, scope: string): boolean {
  const level = s.levels[scope];
  return level !== undefined && level[name] !== undefined;
}

/** BL530: the log plans as levels for the worker's `plans` (the tool's, each model's and each instrument's that
 * says one), so an instrument it has not seen yet takes the visitor's plan when it connects. */
export function planLevels(s: BenchSettings): PlanLevels {
  const models: Record<string, LogPlan> = {};
  const keys: Record<string, LogPlan> = {};
  for (const [scope, level] of Object.entries(s.levels)) {
    const p = level.plan;
    if (p === undefined) continue;
    if (scope.startsWith('m:')) models[scope.slice(2)] = p;
    else if (scope.startsWith(INSTRUMENT)) keys[scope.slice(INSTRUMENT.length)] = p;
  }
  return { tool: s.tool.plan, models, keys };
}

/** A setting at one level; `undefined` makes that level take the one above's again (the tool's goes to its default). */
export function setView<K extends ViewName>(s: BenchSettings, scope: string, name: K, value: ViewSettings[K] | undefined): BenchSettings {
  if (scope === TOOL) return { ...s, tool: { ...s.tool, [name]: value === undefined ? VIEW_DEFAULTS[name] : value } };
  const levels: Record<string, ViewLevel> = { ...s.levels };
  const level: { -readonly [N in ViewName]?: ViewSettings[N] } = { ...levels[scope] };
  if (value === undefined) delete level[name];
  else level[name] = value;
  let any = false;
  for (const n of VIEW_NAMES) if (level[n] !== undefined) any = true;
  if (any) levels[scope] = level;
  else delete levels[scope];
  return { ...s, levels };
}

/** How many levels under the tool's say something of their own about a setting. */
export function countSet(s: BenchSettings, name: ViewName): number {
  let n = 0;
  for (const scope in s.levels) if (s.levels[scope][name] !== undefined) n++;
  return n;
}

/** A setting taken out of every level under the tool's: every instrument takes the tool's again. */
export function clearView(s: BenchSettings, name: ViewName): BenchSettings {
  let out = s;
  for (const scope of Object.keys(s.levels)) if (s.levels[scope][name] !== undefined) out = setView(out, scope, name, undefined);
  return out;
}

/** One setting that one instrument has of its own. */
export interface Override {
  /** The instrument's key, `<model>:<serial>`. */
  key: string;
  model: string;
  serial: string;
  name: ViewName;
  value: ViewSettings[ViewName];
  /** The level the instrument takes the setting from once this is cleared: its model's scope, or `TOOL`. */
  above: string;
}

const INSTRUMENT = 'i:';

/**
 * Every setting that an instrument has of its own, from the settings alone (so also for instruments that are not
 * connected now): by instrument key, and within one instrument in the order of `VIEW_DEFAULTS`. The face a card
 * shows (`backs`) is where the visitor left the page, not a setting, and is not here.
 */
export function overrides(s: BenchSettings): Override[] {
  const out: Override[] = [];
  const scopes: string[] = [];
  for (const scope in s.levels) if (scope.startsWith(INSTRUMENT)) scopes.push(scope);
  scopes.sort();
  for (const scope of scopes) {
    const level = s.levels[scope];
    const key = scope.slice(INSTRUMENT.length);
    const cut = key.indexOf(':');
    const model = cut < 0 ? key : key.slice(0, cut);
    const above = s.levels[modelScope(model)];
    for (const name of VIEW_NAMES) {
      const value = level[name];
      if (value !== undefined) out.push({ key, model, serial: cut < 0 ? '' : key.slice(cut + 1), name, value, above: above !== undefined && above[name] !== undefined ? modelScope(model) : TOOL });
    }
  }
  return out;
}

/** One instrument takes one setting from its model or the tool again. */
export function clearOverride(s: BenchSettings, key: string, name: ViewName): BenchSettings {
  return isSet(s, name, instrumentScope(key)) ? setView(s, instrumentScope(key), name, undefined) : s;
}

/** Every instrument takes every setting from its model or the tool again; the models' own settings stay. */
export function clearOverrides(s: BenchSettings): BenchSettings {
  let levels: Record<string, ViewLevel> | null = null;
  for (const scope in s.levels) {
    if (!scope.startsWith(INSTRUMENT)) continue;
    if (levels === null) levels = { ...s.levels };
    delete levels[scope];
  }
  return levels === null ? s : { ...s, levels };
}

/** A list of pins with one id put in at the end, or taken out. */
export function togglePin(pins: readonly string[], id: string): string[] {
  return pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id];
}

export function showsBack(s: BenchSettings, key: string): boolean {
  return s.backs.includes(key);
}

/** Which face the cards of these instruments show; the others' stay as they are. */
export function setBacks(s: BenchSettings, keys: readonly string[], back: boolean): BenchSettings {
  const rest = s.backs.filter((k) => !keys.includes(k));
  return { ...s, backs: back ? [...rest, ...keys].slice(-200) : rest };
}

export function setStop(s: BenchSettings, ask: boolean, minutes: number): BenchSettings {
  return { ...s, stopAsk: ask, stopMinutes: readMinutes(minutes) ?? s.stopMinutes };
}

/** K3 (D66): "Connect all" when the page loads, on or off. */
export function setConnectOnLoad(s: BenchSettings, on: boolean): BenchSettings {
  return s.connectOnLoad === on ? s : { ...s, connectOnLoad: on };
}

/** G3: "Reconnect after a reload", on or off. */
export function setReconnect(s: BenchSettings, on: boolean): BenchSettings {
  return s.reconnect === on ? s : { ...s, reconnect: on };
}

/** BL558: the compression table (a cell changed through compressPolicy.ts `setMode`, or Reset to defaults). */
export function setCompression(s: BenchSettings, p: CompressPolicy): BenchSettings {
  return samePolicy(s.compression, p) ? s : { ...s, compression: p };
}

/** G9b: the debug log's settings (read back through readDebugSettings, so an odd value never reaches the worker). */
export function setDebug(s: BenchSettings, d: DebugSettings): BenchSettings {
  const next = readDebugSettings(writeDebugSettings(d));
  return JSON.stringify(next) === JSON.stringify(s.debug) ? s : { ...s, debug: next };
}

/** C9: the Files view's sort. */
export function setFilesSort(s: BenchSettings, sort: FileSort): BenchSettings {
  return s.filesSort.by === sort.by && s.filesSort.desc === sort.desc ? s : { ...s, filesSort: { by: sort.by, desc: sort.desc } };
}

function readMinutes(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= STOP_MINUTES_MAX ? v : undefined;
}

/** The time (ms) a log must have run for before stopping it asks; `Infinity` when it never asks. */
export function stopAfterMs(s: BenchSettings): number {
  return s.stopAsk ? s.stopMinutes * 60000 : Infinity;
}

function readLevel(raw: unknown): ViewLevel | undefined {
  if (raw === null || typeof raw !== 'object') return undefined;
  const level: { -readonly [N in ViewName]?: ViewSettings[N] } = {};
  let any = false;
  for (const n of VIEW_NAMES) {
    const v = READ[n]((raw as Record<string, unknown>)[n]);
    if (v !== undefined) {
      (level as Record<string, unknown>)[n] = v;
      any = true;
    }
  }
  return any ? level : undefined;
}

/**
 * The stored text as settings. Anything that is not this version's shape (no text, bad JSON, another version, a
 * field of the wrong kind) falls back to the default, field by field, and never throws.
 */
export function parseSettings(text: string | null | undefined): BenchSettings {
  if (text === null || text === undefined || text === '') return DEFAULT_SETTINGS;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return DEFAULT_SETTINGS;
  }
  if (raw === null || typeof raw !== 'object' || (raw as { v?: unknown }).v !== SETTINGS_VERSION) return DEFAULT_SETTINGS;
  const o = raw as Record<string, unknown>;
  const tool: ViewSettings = { ...VIEW_DEFAULTS, ...readLevel(o.tool) };
  const levels: Record<string, ViewLevel> = {};
  if (o.levels !== null && typeof o.levels === 'object' && !Array.isArray(o.levels)) {
    let n = 0;
    for (const scope of Object.keys(o.levels as object)) {
      const level = readLevel((o.levels as Record<string, unknown>)[scope]);
      if (level !== undefined && n++ < 500) levels[scope] = level;
    }
  }
  const backs: string[] = [];
  if (Array.isArray(o.backs)) for (const k of o.backs) if (typeof k === 'string' && backs.length < 200 && !backs.includes(k)) backs.push(k);
  return {
    v: SETTINGS_VERSION,
    tool,
    levels,
    backs,
    stopAsk: typeof o.stopAsk === 'boolean' ? o.stopAsk : true,
    stopMinutes: readMinutes(o.stopMinutes) ?? STOP_MINUTES_DEFAULT,
    view: o.view === 'bench' ? 'bench' : 'cards',
    density: o.density === 'two' || o.density === 'one' || o.density === 'single' ? o.density : null,
    shown: typeof o.shown === 'string' && o.shown.length < 120 ? o.shown : '',
    details: typeof o.details === 'boolean' ? o.details : null,
    connectOnLoad: o.connectOnLoad === true,
    // Settings stored before G3 have no such field: on, the default.
    reconnect: o.reconnect !== false,
    // C7e: none before it (the page's own order).
    cardOrder: readOrder(o.cardOrder),
    frontOrder: readOrder(o.frontOrder),
    // C9: none before it (the newest first).
    filesSort: readFileSort(o.filesSort),
    // BL558: before it, BL552's "Compress finished files" (none before BL552: on) and L3's "Compress while logging"
    // (none before L3: off); a stored table rules, its missing cells from those.
    compression: readPolicy(o.compression, policyFromOld(o.compressFinished !== false, o.compressLive === true)),
    // G9b: none before it (the defaults); each odd value back to its default on its own.
    debug: readDebugSettings(o.debug),
    // BL568: none before it (Fit).
    zoom: readZoom(o.zoom),
  };
}

export function serializeSettings(s: BenchSettings): string {
  return JSON.stringify(s);
}
