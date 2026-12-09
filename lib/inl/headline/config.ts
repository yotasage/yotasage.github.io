/**
 * H1 (D40–D44; notes-H0.md §1–§3): the headline strip's model, framework-free and in the first load (D46). The 23
 * figures, each with its home (the rail row's `data-k`) per source kind, its units (the first is the row's own), the
 * limit it may carry and whether a difference to a reference applies; the three presets and `presetOf`; the edits
 * with their undo words (lib/ui/i18n/inlHead.ts); `sanitize` with the caps of §3, used by the kept record
 * `inl.headline.v1` (memory/prefs.ts) and the session's optional `headline` (export/session.ts). The tiles' values,
 * sub-lines and reasons are view.ts's, loaded with the strip.
 */

export const FIG_IDS = ['inl', 'dnl', 'missing', 'mono', 'offset', 'gain', 'limits', 'lsb', 'resolution', 'zero', 'rms', 'runs', 'readings', 'levels', 'cm', 'pick', 'input', 'amplitude', 'range', 'steps', 'overdrive', 'beta', 'samples'] as const;
export type FigId = (typeof FIG_IDS)[number];
export type SourceKind = 'dac' | 'adc';
/** LSB, volts, % of full scale, bits, a count. */
export type HeadUnit = 'lsb' | 'v' | 'pctfs' | 'bits' | 'n';
/** inspector: the Inspector's INL/DNL limits and per-code verdict (D44); own: the verdict row's Pass/Fail; mono: "must
 *  be monotonic"; lohi, lo, hi: the bounds a limit may have. */
export type LimitKind = 'inspector' | 'own' | 'mono' | 'lohi' | 'lo' | 'hi' | null;

export interface Fig {
  /** The rail row's key on a DAC source and on an ADC log (null: the figure is not computed there). */
  dac: string | null;
  adc: string | null;
  /** The units on a DAC source and on an ADC log, the row's own first (none: a state or words). */
  units: readonly HeadUnit[];
  adcUnits: readonly HeadUnit[];
  limit: LimitKind;
  /** Whether a reference source adds "Δ to B: …". */
  delta: boolean;
}

const L: HeadUnit[] = ['lsb'];
const V: HeadUnit[] = ['v'];
const N: HeadUnit[] = ['n'];
const f = (dac: string | null, adc: string | null, units: HeadUnit[], adcUnits: HeadUnit[], limit: LimitKind, delta: boolean): Fig => ({ dac, adc, units, adcUnits, limit, delta });

export const FIGS: Readonly<Record<FigId, Fig>> = {
  inl: f('inl', 'max-inl', ['lsb', 'v'], L, 'inspector', true),
  dnl: f('dnl', 'max-dnl', ['lsb', 'v'], L, 'inspector', true),
  missing: f('missing', 'missing', N, N, 'hi', true),
  mono: f('mono', null, [], [], 'mono', false),
  offset: f('offset', 'offset', ['lsb', 'pctfs', 'v'], L, 'lohi', true),
  gain: f('gain', 'gain', ['lsb', 'pctfs'], ['lsb', 'pctfs'], 'lohi', true),
  limits: f('limits', null, [], [], 'own', false),
  lsb: f('lsb', 'lsb', V, V, 'lohi', true),
  resolution: f('resolution', null, ['bits'], [], 'lo', true),
  zero: f('zero', null, V, [], 'lohi', true),
  rms: f('rms', 'rms', L, L, 'hi', true),
  runs: f('runs', null, [], [], null, false),
  readings: f('readings', null, N, [], 'lo', true),
  levels: f('levels', null, N, [], 'lohi', true),
  cm: f('cm', null, V, [], 'lohi', false),
  pick: f('pick', null, [], [], null, false),
  input: f(null, 'input', [], [], null, false),
  amplitude: f(null, 'amplitude', L, L, 'lohi', true),
  range: f(null, 'range', [], [], null, false),
  steps: f(null, 'steps', N, N, 'lo', true),
  overdrive: f(null, 'overdrive', [], [], null, false),
  beta: f(null, 'beta', L, L, 'hi', true),
  samples: f(null, 'samples', N, N, 'lo', true),
};

export const isFig = (v: unknown): v is FigId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(FIGS, v);
/** A figure's units on a source kind, or on either (the units a stored tile may name). */
export function unitsOf(fig: FigId, kind?: SourceKind): readonly HeadUnit[] {
  const q = FIGS[fig];
  return kind === 'dac' ? q.units : kind === 'adc' ? q.adcUnits : [...new Set([...q.units, ...q.adcUnits])];
}

// ── The config ─────────────────────────────────────────────────────────────────────────────────────────────────

/** A limit kept in the unit it was typed in (so a change of the tile's unit never moves it), or "must be monotonic". */
export type HeadLimit = { lo?: number; hi?: number; unit: HeadUnit } | { mono: true };
export interface HeadTile {
  fig: FigId;
  /** Absent: the row's own unit. */
  unit?: HeadUnit;
  limit?: HeadLimit;
}
export interface HeadDoc {
  v: 1;
  tiles: readonly HeadTile[];
  collapsed?: boolean;
  meter?: boolean;
  /** The source the tiles are compared with (session and undo, never kept). */
  reference?: string;
  /** H2b: DAC static chosen or edited by the visitor, so it shows as it is on an ADC log too (absent: by source). */
  chosen?: true;
}

export const HEAD_LIMITS = Object.freeze({ tiles: 32, reference: 160, keptChars: 8192 });
export const INL_HEADLINE_KEY = 'inl.headline.v1';

export const PRESET_IDS = ['dac', 'adc', 'production'] as const;
export type PresetId = (typeof PRESET_IDS)[number];
/** D41: figures only, never units or limits. */
export const PRESETS: Readonly<Record<PresetId, readonly FigId[]>> = {
  dac: ['inl', 'dnl', 'mono', 'missing', 'offset', 'gain'],
  adc: ['dnl', 'inl', 'missing', 'rms', 'offset', 'gain'],
  production: ['limits', 'inl', 'dnl', 'missing', 'mono'],
};
export const DEFAULT_HEAD: HeadDoc = Object.freeze({ v: 1, tiles: Object.freeze(PRESETS.dac.map((fig) => Object.freeze({ fig }))) });

/** The preset the tiles equal (its figures in its order, each in its own unit; limits do not count), else custom. */
export function presetOf(tiles: readonly HeadTile[]): PresetId | 'custom' {
  return PRESET_IDS.find((p) => PRESETS[p].length === tiles.length && tiles.every((q, i) => q.fig === PRESETS[p][i] && !q.unit)) ?? 'custom';
}

/** H2b: the strip by source kind (DAC static as it comes, never chosen or limited): ADC static on an ADC log. */
export const autoHead = (d: HeadDoc): boolean => presetOf(d.tiles) === 'dac' && !d.chosen && d.tiles.every((q) => !q.limit);

/** DAC static as it comes: nothing for the session file to keep. */
export const plainHead = (d: HeadDoc): boolean => autoHead(d) && !d.collapsed && !d.meter && d.reference === undefined;

/** H2a, H2b: the strip a source kind shows: by source (`autoHead`) it is ADC static on an ADC log (the presets of
 *  notes-H0.md §2 by the shown kind); any other strip, DAC static chosen included, shows as it is. */
export function shownTiles(doc: HeadDoc, kind: SourceKind): HeadDoc {
  if (kind !== 'adc' || !autoHead(doc)) return doc;
  return { ...doc, tiles: PRESETS.adc.map((fig) => ({ fig })) };
}

/** The figure whose home is the rail row `k` on a source kind (the pins, H2b). */
export const figOf = (kind: SourceKind, k: string): FigId | undefined => FIG_IDS.find((f) => FIGS[f][kind] === k);

// ── Edits and their undo words ─────────────────────────────────────────────────────────────────────────────────

export type HeadEdit =
  | { kind: 'add'; fig: FigId; at?: number }
  | { kind: 'remove'; fig: FigId }
  | { kind: 'move'; fig: FigId; to: number }
  | { kind: 'unit'; fig: FigId; unit: HeadUnit }
  | { kind: 'preset'; preset: PresetId | 'auto' }
  | { kind: 'limit'; fig: FigId; limit: HeadLimit | null }
  | { kind: 'reference'; ref: string | null }
  | { kind: 'collapse'; on: boolean }
  | { kind: 'meter'; on: boolean };

const sameLimit = (a: HeadLimit | undefined, b: HeadLimit | undefined): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const without = (q: HeadTile, k: 'unit' | 'limit'): HeadTile => {
  const out = { ...q };
  delete out[k];
  return out;
};
const put = <K extends 'collapsed' | 'meter' | 'reference' | 'chosen'>(d: HeadDoc, k: K, v: HeadDoc[K] | undefined): HeadDoc => {
  const out = { ...d };
  if (v === undefined || v === false) delete out[k];
  else out[k] = v;
  return out;
};
/** H2b: tiles the visitor edited; DAC static so reached is `chosen` (it stays DAC static on an ADC log). */
const withTiles = (d: HeadDoc, tiles: HeadTile[]): HeadDoc => put({ ...d, tiles }, 'chosen', presetOf(tiles) === 'dac' ? true : undefined);

/** The doc after an edit; the same object when nothing changes or the edit is refused (a 33rd tile, a unit the figure
 *  has not, an INL/DNL limit, which is the Inspector's, a bad limit or reference). */
export function editHead(d: HeadDoc, e: HeadEdit): HeadDoc {
  const at = 'fig' in e ? d.tiles.findIndex((q) => q.fig === e.fig) : -1;
  const tiles = [...d.tiles];
  switch (e.kind) {
    case 'add':
      if (at >= 0 || tiles.length >= HEAD_LIMITS.tiles || !isFig(e.fig)) return d;
      tiles.splice(Math.max(0, Math.min(e.at ?? tiles.length, tiles.length)), 0, { fig: e.fig });
      return withTiles(d, tiles);
    case 'remove':
      if (at < 0) return d;
      tiles.splice(at, 1);
      return withTiles(d, tiles);
    case 'move': {
      const to = Math.max(0, Math.min(Math.round(e.to), tiles.length - 1));
      if (at < 0 || to === at) return d;
      tiles.splice(to, 0, ...tiles.splice(at, 1));
      return withTiles(d, tiles);
    }
    case 'unit': {
      const us = unitsOf(e.fig);
      if (at < 0 || !us.includes(e.unit) || (tiles[at].unit ?? us[0]) === e.unit) return d;
      const rest = without(tiles[at], 'unit');
      tiles[at] = e.unit === us[0] ? rest : { ...rest, unit: e.unit };
      return withTiles(d, tiles);
    }
    case 'preset': {
      if (e.preset === 'auto') return autoHead(d) ? d : put({ ...d, tiles: DEFAULT_HEAD.tiles }, 'chosen', undefined);
      if (presetOf(tiles) === e.preset && (e.preset !== 'dac' || d.chosen)) return d;
      const by = new Map(tiles.map((q) => [q.fig, q.limit]));
      return withTiles(d, PRESETS[e.preset].map((fig) => (by.get(fig) ? { fig, limit: by.get(fig)! } : { fig })));
    }
    case 'limit': {
      if (at < 0) return d;
      const lim = e.limit === null ? undefined : goodLimit(e.fig, e.limit);
      if ((e.limit !== null && !lim) || sameLimit(tiles[at].limit, lim)) return d;
      const rest = without(tiles[at], 'limit');
      tiles[at] = lim ? { ...rest, limit: lim } : rest;
      return withTiles(d, tiles);
    }
    case 'reference': {
      const ref = e.ref === null ? undefined : goodRef(e.ref);
      if ((e.ref !== null && ref === undefined) || ref === d.reference) return d;
      return put(d, 'reference', ref);
    }
    case 'collapse':
      return !!d.collapsed === e.on ? d : put(d, 'collapsed', e.on);
    case 'meter':
      return !!d.meter === e.on ? d : put(d, 'meter', e.on);
  }
}

/** The page's words, as its `t`. */
export type HeadWords = (key: string, vars?: Record<string, string | number>) => string;

const numText = (x: number): string => String(x).replace('-', '−');
/** A limit in words: "≤ 0.5 LSB", "≥ 9 bits", "−1 … 1 % FS", "must be monotonic". */
export function limitText(l: HeadLimit, t: HeadWords): string {
  if ('mono' in l) return t('inl.head.lim.mono');
  const u = l.unit === 'n' ? '' : t(`inl.head.unit.${l.unit}`);
  const vars = { lo: numText(l.lo ?? 0), hi: numText(l.hi ?? 0), u: u ? ` ${u}` : '' };
  return t(l.lo === undefined ? 'inl.head.lim.hi' : l.hi === undefined ? 'inl.head.lim.lo' : 'inl.head.lim.both', vars);
}

/** The undo entry's words ("Headline: add Gain error"); null for collapse and the meter view, which are views, not
 *  undo (D43). The page pushes an entry only when `editHead` gave a new doc. */
export function headUndoLabel(e: HeadEdit, t: HeadWords): string | null {
  const what = 'fig' in e ? t(`inl.head.fig.${e.fig}`) : '';
  switch (e.kind) {
    case 'collapse':
    case 'meter':
      return null;
    case 'unit':
      return t('inl.head.undo.unit', { what, u: t(`inl.head.unit.${e.unit}`) });
    case 'preset':
      return t('inl.head.undo.preset', { what: t(`inl.head.preset.${e.preset}`) });
    case 'limit':
      return e.limit ? t('inl.head.undo.limit', { what, lim: limitText(e.limit, t) }) : t('inl.head.undo.noLimit', { what });
    case 'reference':
      return e.ref === null ? t('inl.head.undo.noRef') : t('inl.head.undo.ref', { name: e.ref });
    default:
      return t(`inl.head.undo.${e.kind}`, { what });
  }
}

// ── Reading stored forms (kept record, session field) ─────────────────────────────────────────────────────────

const CONTROL = /[\u0000-\u001f\u007f]/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e15;
const goodRef = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 && v.length <= HEAD_LIMITS.reference && !CONTROL.test(v) ? v : undefined);

/** A limit the figure may carry, normalised, or undefined. */
export function goodLimit(fig: FigId, v: unknown): HeadLimit | undefined {
  const kind = FIGS[fig].limit;
  if (!isObj(v)) return undefined;
  if (kind === 'mono') return v.mono === true ? { mono: true } : undefined;
  if (kind !== 'lohi' && kind !== 'lo' && kind !== 'hi') return undefined;
  const unit = v.unit as HeadUnit;
  if (!unitsOf(fig).includes(unit)) return undefined;
  const lo = v.lo === undefined ? undefined : fin(v.lo) ? v.lo : NaN;
  const hi = v.hi === undefined ? undefined : fin(v.hi) ? v.hi : NaN;
  if (Number.isNaN(lo) || Number.isNaN(hi) || (lo === undefined && hi === undefined)) return undefined;
  if ((kind === 'lo' && hi !== undefined) || (kind === 'hi' && lo !== undefined) || (lo !== undefined && hi !== undefined && lo > hi)) return undefined;
  return { ...(lo !== undefined ? { lo } : {}), ...(hi !== undefined ? { hi } : {}), unit };
}

/** A stored doc read back: every bad part dropped and named by its path (a bad tile, unit, limit, flag or
 *  reference), never the rest; null (the whole named) when it is no object or not version 1. */
export function sanitize(v: unknown, path: string): { doc: HeadDoc | null; dropped: string[] } {
  const dropped: string[] = [];
  if (!isObj(v)) return { doc: null, dropped: [path] };
  if (v.v !== 1) return { doc: null, dropped: [`${path}.v`] };
  const tiles: HeadTile[] = [];
  if (!Array.isArray(v.tiles)) dropped.push(`${path}.tiles`);
  (Array.isArray(v.tiles) ? v.tiles : []).forEach((q: unknown, i: number) => {
    const p = `${path}.tiles[${i}]`;
    if (!isObj(q) || !isFig(q.fig) || tiles.some((x) => x.fig === q.fig) || tiles.length >= HEAD_LIMITS.tiles) return void dropped.push(p);
    const tile: HeadTile = { fig: q.fig };
    const us = unitsOf(q.fig);
    if (q.unit !== undefined) {
      if (us.includes(q.unit as HeadUnit)) {
        if (q.unit !== us[0]) tile.unit = q.unit as HeadUnit;
      } else dropped.push(`${p}.unit`);
    }
    if (q.limit !== undefined) {
      const lim = goodLimit(q.fig, q.limit);
      if (lim) tile.limit = lim;
      else dropped.push(`${p}.limit`);
    }
    tiles.push(tile);
  });
  const doc: HeadDoc = { v: 1, tiles: Array.isArray(v.tiles) ? tiles : DEFAULT_HEAD.tiles };
  for (const k of ['collapsed', 'meter', 'chosen'] as const) {
    if (v[k] === undefined) continue;
    if (typeof v[k] === 'boolean') {
      if (v[k]) doc[k] = true;
    } else dropped.push(`${path}.${k}`);
  }
  if (v.reference !== undefined) {
    const ref = goodRef(v.reference);
    if (ref === undefined) dropped.push(`${path}.reference`);
    else doc.reference = ref;
  }
  return { doc, dropped };
}

/** The kept record's text (`{ v: 1, tiles, collapsed?, meter? }`; the reference is not kept). */
export function headKeptText(d: HeadDoc): string {
  return JSON.stringify({ v: 1, tiles: d.tiles, ...(d.chosen ? { chosen: true } : {}), ...(d.collapsed ? { collapsed: true } : {}), ...(d.meter ? { meter: true } : {}) });
}

/** The kept record read back: `remove` when it is damaged (not JSON, too long, no object, not version 1), else the
 *  good parts (a reference in it is ignored). */
export function parseHeadKept(text: string | null): { doc: HeadDoc; dropped: string[]; remove: boolean } {
  if (text === null) return { doc: DEFAULT_HEAD, dropped: [], remove: false };
  let raw: unknown;
  try {
    raw = text.length > HEAD_LIMITS.keptChars ? undefined : JSON.parse(text);
  } catch {
    raw = undefined;
  }
  const { doc, dropped } = sanitize(raw, INL_HEADLINE_KEY);
  if (!doc) return { doc: DEFAULT_HEAD, dropped, remove: true };
  delete doc.reference;
  return { doc, dropped, remove: false };
}

/** The session's `headline`: the whole doc, or nothing for plain DAC static (so older files stay byte for byte). */
export const headlineJson = (d: HeadDoc | null | undefined): HeadDoc | undefined => (d && !plainHead(d) ? d : undefined);

/** A session's `headline` read back (absent: no doc); bad parts dropped and named. */
export function readHeadline(v: unknown): { doc?: HeadDoc; dropped: string[] } {
  if (v === undefined) return { dropped: [] };
  const { doc, dropped } = sanitize(v, 'headline');
  return doc ? { doc, dropped } : { dropped };
}

/** The reference dropped (and named) when no source of that id opened. */
export function withSources(d: HeadDoc, ids: readonly string[]): { doc: HeadDoc; dropped: string[] } {
  return d.reference === undefined || ids.includes(d.reference) ? { doc: d, dropped: [] } : { doc: put(d, 'reference', undefined), dropped: ['headline.reference'] };
}
