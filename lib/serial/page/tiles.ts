// The values strip (S5p, D105; design.md "Values strip"): a tile per pinned capture column of a logger (or a watch),
// over the client's ValueTrack (the latest record and a 512-sample ring per logger). A tile shows the value (number
// formatting below), its unit, the age of the last match, "No match yet" before the first, min, max and mean over a
// window (the last minute, or the last 100 values when fewer came in it) and since the logger started (TileStats, fed
// on every `values` event), a sparkline, and is stale past its limit (default 3 × the median interval). Counter tiles
// (the fire hose's) show a source's line or byte count and its rate (RateMeter).
//
// Numbers are formatted from their decimal text, not from the double, so a captured `31.20` stays 31.20, rounding is
// half away from zero on the digits written (1.005 → 1.01) and SI prefixes move the decimal point exactly. Framework-free.

import type { TilePreset } from '../devices';
import type { ValueTrack } from '../../logging/valueTrack';
import { regexGroups, type CaptureSpec } from '../../logging/capture';

export const MAX_TILES = 64;
export const MAX_DECIMALS = 9;
/** Default window for min, max and mean, ms. */
export const WINDOW_MS = 60_000;
/** Values the window takes when fewer came in its time. */
export const WINDOW_COUNT = 100;

/** What a value tile shows and how (both forms of a value tile). */
export interface TileLook {
  kind: 'value';
  /** Unique in the strip: [A-Za-z0-9_-], 1–32 characters. */
  id: string;
  label: string;
  unit: string;
  /** Fixed decimals, or null for the captured text's own (or 4 significant digits after an SI prefix). */
  decimals: number | null;
  /** SI prefixes (k, M, m, µ…): null for the unit's default (siDefault). */
  si: boolean | null;
  /** Stale after this many ms without a match, or null for 3 × the median interval. */
  staleMs: number | null;
  /** S5c3 (D168): the window of min, max, mean and the sparkline, ms (one of WINDOWS; absent: WINDOW_MS). */
  windowMs?: number;
  /** S5c3 (D168): the statistics the tile leaves out (absent: it shows them all). */
  hide?: TileStat[];
}

/** A tile of a logger's capture column (before V1b; read through captureMigrate.ts's `migrate` from V2 on). */
export interface ValueTileSpec extends TileLook {
  /** The logger's name and the capture column. */
  logger: string;
  column: string;
}

/**
 * V1b (D500, D546): a tile of a port and a value of serial.captures. `port` is D130's key, as a logger's (an open port,
 * a kept profile or an example); while it is not open the tile waits for it. Fed by the port's hidden watch
 * (capturePlan.ts); checked by portTiles.ts.
 */
export interface PortTileSpec extends TileLook {
  port: string;
  /** The port's name when the tile was made, shown while it is not open. */
  portName: string;
  /** The value's name in serial.captures. */
  value: string;
}

/** What a value tile can show besides its value (D168). */
export type TileStat = 'min' | 'max' | 'mean' | 'spark';
export const TILE_STATS: readonly TileStat[] = ['min', 'max', 'mean', 'spark'];
/** The windows the Inspector offers, ms (D168). */
export const WINDOWS: readonly number[] = [10_000, 60_000, 600_000, 3_600_000];
/** A tile's window, ms. */
export const windowOf = (t: TileLook): number => t.windowMs ?? WINDOW_MS;
/** The values a tile's window takes when fewer came in its time: the default's last 100, else only its time. */
export const countOf = (t: TileLook): number => (t.windowMs === undefined ? WINDOW_COUNT : 1);

export interface CounterTileSpec {
  kind: 'counter';
  id: string;
  /** The source's id (an example's device id, or a port's). */
  source: string;
  counts: 'lines' | 'bytes';
  label: string;
}

export type TileSpec = ValueTileSpec | CounterTileSpec;
/** V1b: the strip's tiles in the model of feedback-2.md (port + value, or a counter). */
export type StripTileSpec = PortTileSpec | CounterTileSpec;
/** The column a value tile shows: a port tile's value, an old tile's capture column. */
export const tileColumn = (t: ValueTileSpec | PortTileSpec): string => ('port' in t ? t.value : t.column);
/** V2a (D550, D561): the hidden watches that feed port tiles start their names with a control character no typed name
 * has; the page's lists, counts and warnings leave them out. */
export const WATCH_PREFIX = '\u0001watch ';
export const isWatchName = (name: string): boolean => name.startsWith(WATCH_PREFIX);

const ID = /^[A-Za-z0-9_-]{1,32}$/;

export function newTileId(list: readonly TileSpec[]): string {
  const used = new Set(list.map((t) => t.id));
  for (let i = list.length + 1; ; i++) if (!used.has(`t${i}`)) return `t${i}`;
}

/** An example's tile (devices/index.ts) for its source. */
export function tileFromPreset(p: TilePreset, source: string, list: readonly TileSpec[]): TileSpec {
  const id = newTileId(list);
  return p.kind === 'value'
    ? { kind: 'value', id, logger: p.logger, column: p.capture, label: p.label, unit: p.unit ?? '', decimals: null, si: null, staleMs: null }
    : { kind: 'counter', id, source, counts: p.counts, label: p.label };
}

/** The tiles a logger's captures would give (the editor's pins, "Values in these lines"): one per named group or
 * column, with the column's unit; a name several captures share is one column (D360), as in the engine. */
export function tilesForCapture(logger: string, captures: readonly CaptureSpec[], list: readonly TileSpec[]): ValueTileSpec[] {
  const cols: { name: string; unit: string }[] = [];
  for (const capture of captures) {
    const one: { name: string; unit: string }[] = [];
    columnsOfCapture(capture, one);
    for (const c of one) {
      const k = cols.findIndex((x) => x.name === c.name);
      if (k < 0) cols.push(c);
      else if (!cols[k].unit && c.unit) cols[k].unit = c.unit;
    }
  }
  const out: ValueTileSpec[] = [];
  const all: TileSpec[] = [...list];
  for (const c of cols) {
    const t: ValueTileSpec = { kind: 'value', id: newTileId(all), logger, column: c.name, label: c.name, unit: c.unit, decimals: null, si: null, staleMs: null };
    all.push(t);
    out.push(t);
  }
  return out;
}

/** One capture's columns as the engine names them (lib/logging/capture.ts). */
function columnsOfCapture(capture: CaptureSpec, cols: { name: string; unit: string }[]): void {
  if (capture.kind === 'regex') {
    if (capture.columns?.length) for (const c of capture.columns) cols.push({ name: c.name, unit: c.unit ?? '' });
    else {
      let groups: (string | null)[] = [];
      try {
        groups = regexGroups(capture.pattern);
      } catch {
        groups = [];
      }
      // as the capture names its columns: the named groups, or `g1`… when none is named (lib/logging/capture.ts)
      for (let i = 1; i < groups.length; i++) if (groups[i] !== null && groups[i] !== 'devtime') cols.push({ name: groups[i] as string, unit: '' });
      if (cols.length === 0) for (let i = 1; i < groups.length; i++) if (groups[i] !== 'devtime') cols.push({ name: `g${i}`, unit: '' });
    }
  } else for (const n of capture.names ?? []) cols.push({ name: n, unit: '' });
}

const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : null);

/** The checked form of one tile, or null. */
export function checkTile(x: unknown): TileSpec | null {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== 'string' || !ID.test(o.id)) return null;
  const label = str(o.label, 64) ?? '';
  if (o.kind === 'counter') {
    const source = str(o.source, 128);
    if (!source) return null;
    return { kind: 'counter', id: o.id, source, counts: o.counts === 'bytes' ? 'bytes' : 'lines', label };
  }
  if (o.kind !== 'value') return null;
  const logger = str(o.logger, 64), column = str(o.column, 64);
  if (!logger || !column) return null;
  const d = o.decimals;
  const stale = o.staleMs;
  const t: ValueTileSpec = {
    kind: 'value',
    id: o.id,
    logger,
    column,
    label,
    unit: str(o.unit, 16) ?? '',
    decimals: typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= MAX_DECIMALS ? d : null,
    si: typeof o.si === 'boolean' ? o.si : null,
    staleMs: typeof stale === 'number' && Number.isFinite(stale) && stale >= 100 ? Math.min(stale, 86_400_000) : null,
  };
  if (typeof o.windowMs === 'number' && WINDOWS.includes(o.windowMs) && o.windowMs !== WINDOW_MS) t.windowMs = o.windowMs;
  if (Array.isArray(o.hide)) {
    const hide = TILE_STATS.filter((x) => (o.hide as unknown[]).includes(x));
    if (hide.length) t.hide = hide;
  }
  return t;
}

export function checkTiles(x: unknown): TileSpec[] {
  if (!Array.isArray(x)) return [];
  const out: TileSpec[] = [];
  const ids = new Set<string>();
  for (const e of x) {
    const t = checkTile(e);
    if (!t || ids.has(t.id)) continue;
    ids.add(t.id);
    out.push(t);
    if (out.length >= MAX_TILES) break;
  }
  return out;
}

// --- numbers ---------------------------------------------------------------------------------------------------------

/** Units that take SI prefixes by default (`C` is left out: the examples' `C` is degrees Celsius). */
const SI_UNITS = new Set(['V', 'A', 'W', 'Hz', 'Ω', 'ohm', 'F', 'H', 's', 'm', 'g', 'Pa', 'J', 'S', 'Wh', 'VA', 'var', 'B', 'b', 'bit', 'baud', 'lux', 'lx', 'N', 'T', 'Wb', 'K']);

export const siDefault = (unit: string): boolean => SI_UNITS.has(unit);

const PREFIXES = ['q', 'r', 'y', 'z', 'a', 'f', 'p', 'n', 'µ', 'm', '', 'k', 'M', 'G', 'T', 'P', 'E', 'Z', 'Y', 'R', 'Q'];
const PREFIX0 = 10;

/** A decimal: (−1)^neg × digits × 10^exp, digits without leading zeros ('' for zero). */
interface Dec {
  neg: boolean;
  digits: string;
  exp: number;
}

const DEC = /^\s*([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?\s*$/;

/** A number's decimal text (a captured text as written, else the double's shortest form); null when not a number. */
export function parseDecimal(x: string | number): Dec | null {
  let s: string;
  if (typeof x === 'number') {
    if (!Number.isFinite(x)) return null;
    s = String(x);
  } else s = x.replace(',', '.');
  const hex = /^\s*([+-]?)0[xX]([0-9a-fA-F]+)\s*$/.exec(s);
  if (hex) return parseDecimal((hex[1] === '-' ? -1 : 1) * parseInt(hex[2], 16));
  const m = DEC.exec(s);
  if (!m || (m[2] === '' && (m[3] ?? '') === '')) return null;
  const frac = m[3] ?? '';
  let digits = (m[2] + frac).replace(/^0+/, '');
  let exp = (m[4] ? Number(m[4]) : 0) - frac.length;
  if (digits === '') exp = -frac.length;
  return { neg: m[1] === '-' && digits !== '', digits, exp };
}

/** Rounds to `places` after the point, half away from zero: digits × 10^−places. */
function roundTo(d: Dec, places: number): Dec {
  const { digits, exp } = d;
  if (exp >= -places) return { neg: d.neg, digits: digits === '' ? '' : digits + '0'.repeat(exp + places), exp: -places };
  const drop = -places - exp;
  if (drop > digits.length) return { neg: false, digits: '', exp: -places };
  let kept = digits.slice(0, digits.length - drop);
  if (digits.charCodeAt(digits.length - drop) >= 53 /* '5' */) {
    let i = kept.length - 1;
    const a = kept.split('');
    while (i >= 0 && a[i] === '9') a[i--] = '0';
    kept = i < 0 ? '1' + a.join('') : (a[i] = String.fromCharCode(a[i].charCodeAt(0) + 1), a.join(''));
  }
  kept = kept.replace(/^0+/, '');
  return { neg: d.neg && kept !== '', digits: kept, exp: -places };
}

/** Position of the leading digit: floor(log10 |x|); −Infinity for zero. */
const magnitude = (d: Dec): number => (d.digits === '' ? -Infinity : d.digits.length - 1 + d.exp);

function fixedText(d: Dec, places: number, comma: boolean): string {
  let s = d.digits.padStart(places + 1, '0');
  if (places > 0) s = `${s.slice(0, s.length - places)}${comma ? ',' : '.'}${s.slice(s.length - places)}`;
  return (d.neg ? '−' : '') + s;
}

export interface NumberFormat {
  /** Fixed decimals, or null for the text's own (with SI: the same precision, or 4 significant digits for a double). */
  decimals: number | null;
  si: boolean;
  /** Decimal comma (Norwegian). */
  comma?: boolean;
}

export interface Formatted {
  /** The number ('−' as the minus sign). */
  text: string;
  /** The SI prefix ('' for none), written before the unit. */
  prefix: string;
}

/**
 * A value for a tile. `x` is the captured text (exact) or a number (a mean: its shortest decimal form); `places` is
 * the decimals to use when `decimals` is null and `x` is a number (the column's own, so a mean shows as its values do).
 */
export function formatValue(x: string | number, f: NumberFormat, places?: number): Formatted | null {
  const d = parseDecimal(x);
  if (!d) return null;
  const comma = !!f.comma;
  const fromDouble = typeof x === 'number' && places === undefined;
  const own = typeof x === 'number' && places !== undefined ? places : Math.max(0, -d.exp);
  if (!f.si) {
    const p = f.decimals ?? own;
    return { text: fixedText(roundTo(d, p), p, comma), prefix: '' };
  }
  const mag = magnitude(d);
  if (mag === -Infinity) {
    const p = f.decimals ?? (fromDouble ? 0 : own);
    return { text: fixedText(roundTo(d, p), p, comma), prefix: '' };
  }
  let e3 = Math.max(-PREFIX0, Math.min(PREFIX0, Math.floor(mag / 3)));
  for (;;) {
    const scaled: Dec = { neg: d.neg, digits: d.digits, exp: d.exp - 3 * e3 };
    // auto: 4 significant digits at most, and no finer than the value was written
    const sig4 = Math.max(0, 3 - (Math.max(mag, 3 * e3) - 3 * e3));
    let p = f.decimals ?? (fromDouble ? sig4 : Math.min(Math.max(0, own + 3 * e3), sig4));
    p = Math.min(p, 15);
    const r = roundTo(scaled, p);
    if (magnitude(r) >= 3 && e3 < PREFIX0) {
      e3++;
      continue;
    }
    let text = fixedText(r, p, comma);
    if (f.decimals === null && fromDouble && p > 0) text = text.replace(/[.,]?0+$/, '');
    return { text, prefix: PREFIXES[PREFIX0 + e3] };
  }
}

/** The decimals a captured text was written with (`31.20` → 2). */
export const textPlaces = (text: string): number => {
  const d = parseDecimal(text);
  return d ? Math.max(0, -d.exp) : 0;
};

/** An age in the largest whole unit for "2 s ago" (the page words it); 'now' under a second. */
export function ageParts(ms: number): { n: number; unit: 'now' | 's' | 'min' | 'h' | 'd' } {
  if (!(ms >= 1000)) return { n: 0, unit: 'now' };
  if (ms < 60_000) return { n: Math.floor(ms / 1000), unit: 's' };
  if (ms < 3_600_000) return { n: Math.floor(ms / 60_000), unit: 'min' };
  if (ms < 86_400_000) return { n: Math.floor(ms / 3_600_000), unit: 'h' };
  return { n: Math.floor(ms / 86_400_000), unit: 'd' };
}

// --- statistics ------------------------------------------------------------------------------------------------------

export interface Stats {
  n: number;
  min: number;
  max: number;
  mean: number;
}

const EMPTY: Stats = Object.freeze({ n: 0, min: NaN, max: NaN, mean: NaN });

/**
 * Min, max and mean of column `c` over the window: the values of the last `windowMs` before `now`, or the last `count`
 * values when fewer came in that time. NaN values (text in a number column) are left out.
 */
export function windowStats(track: ValueTrack, c: number, now: number, windowMs = WINDOW_MS, count = WINDOW_COUNT): Stats {
  const k = track.columns.length, cap = track.capacity, n = track.count;
  if (n === 0 || c < 0 || c >= k) return EMPTY;
  const from = now - windowMs;
  let taken = 0, vn = 0, min = Infinity, max = -Infinity, sum = 0;
  for (let i = 0; i < n; i++) {
    const j = (track.head - 1 - i + cap) % cap;
    if (track.times[j] < from && taken >= count) break;
    taken++;
    const v = track.values[j * k + c];
    if (v !== v) continue;
    vn++;
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return vn ? { n: vn, min, max, mean: sum / vn } : EMPTY;
}

/**
 * What a tile keeps across `values` events for one column: min, max, mean and count since the logger started (the ring
 * holds only the last 512), the median interval for the stale limit, and the decimals the values are written with.
 * `observe` takes the samples newer than the last one seen; a column change (the logger was edited) starts over.
 */
export class TileStats {
  n = 0;
  min = Infinity;
  max = -Infinity;
  sum = 0;
  /** Decimals of the latest captured text. */
  places = 0;
  /** Median interval of the last samples, ms (NaN with fewer than 3). */
  interval = NaN;
  private last = -Infinity;
  private columns: string[] | null = null;

  constructor(readonly column: string) {}

  /** Takes the new samples; false when nothing was new. */
  observe(track: ValueTrack): boolean {
    if (track.columns !== this.columns) {
      if (this.columns && track.columns.join('\u0000') !== this.columns.join('\u0000')) this.reset();
      this.columns = track.columns;
    }
    const c = track.columns.indexOf(this.column);
    const n = track.count;
    if (c < 0 || n === 0 || !(track.time > this.last)) return false;
    const k = track.columns.length, cap = track.capacity;
    let i = 0;
    while (i < n && track.times[(track.head - 1 - i + cap) % cap] > this.last) i++;
    for (let s = i - 1; s >= 0; s--) {
      const j = (track.head - 1 - s + cap) % cap;
      const v = track.values[j * k + c];
      if (v !== v) continue;
      this.n++;
      this.sum += v;
      if (v < this.min) this.min = v;
      if (v > this.max) this.max = v;
    }
    this.last = track.time;
    this.places = textPlaces(track.texts[c] ?? '');
    const m = Math.min(n, 65);
    if (m >= 4) {
      const d = new Float64Array(m - 1);
      for (let s = 0; s < m - 1; s++) {
        const a = (track.head - 1 - s + cap) % cap, b = (track.head - 2 - s + cap) % cap;
        d[s] = track.times[a] - track.times[b];
      }
      d.sort();
      const h = d.length >> 1;
      this.interval = d.length & 1 ? d[h] : (d[h - 1] + d[h]) / 2;
    }
    return true;
  }

  reset(): void {
    this.n = 0;
    this.min = Infinity;
    this.max = -Infinity;
    this.sum = 0;
    this.interval = NaN;
    this.last = -Infinity;
  }

  get stats(): Stats {
    return this.n ? { n: this.n, min: this.min, max: this.max, mean: this.sum / this.n } : EMPTY;
  }
}

export interface TileView {
  /** 'none': "No match yet"; 'number' or 'text' (a text capture is shown as it is). */
  state: 'none' | 'number' | 'text';
  label: string;
  value: Formatted | null;
  /** The raw text for 'text' (and the number as captured). */
  raw: string;
  unit: string;
  /** ms since the last match (NaN before the first). */
  age: number;
  stale: boolean;
  /** Over the window, and since the logger started; texts in the tile's format. */
  window: Stats;
  total: Stats;
  minText: string;
  maxText: string;
  meanText: string;
}

/** A value tile as drawn at `now` (the line clock the track's times are in). `track` undefined: the logger is gone or
 * has not run. */
export function tileView(spec: ValueTileSpec | PortTileSpec, track: ValueTrack | undefined, stats: TileStats | null, now: number, comma = false): TileView {
  const col = tileColumn(spec);
  const c = track ? track.columns.indexOf(col) : -1;
  const base = { label: spec.label || col, unit: spec.unit, window: EMPTY, total: stats?.stats ?? EMPTY, minText: '', maxText: '', meanText: '' };
  if (!track || c < 0 || track.count === 0 || track.time !== track.time) {
    return { ...base, state: 'none', value: null, raw: '', age: NaN, stale: false };
  }
  const raw = track.texts[c] ?? '';
  const age = now - track.time;
  const limit = spec.staleMs ?? (stats && stats.interval === stats.interval ? 3 * stats.interval : Infinity);
  const f: NumberFormat = { decimals: spec.decimals, si: spec.si ?? siDefault(spec.unit), comma };
  const value = formatValue(raw, f);
  if (!value) return { ...base, state: 'text', value: null, raw, age, stale: age > limit };
  const places = textPlaces(raw);
  const w = windowStats(track, c, now, windowOf(spec), countOf(spec));
  const fmt = (v: number) => (v === v ? (formatValue(v, f, places)?.text ?? '') : '');
  return { ...base, state: 'number', value, raw, age, stale: age > limit, window: w, minText: fmt(w.min), maxText: fmt(w.max), meanText: fmt(w.mean) };
}

/**
 * A sparkline's SVG path in a w × h box over column `c`: the last `windowMs` or the last `count` values (whichever
 * holds more), scaled to their own range; a NaN breaks the line. '' with fewer than 2 points.
 */
export function sparkPath(track: ValueTrack, c: number, now: number, w: number, h: number, windowMs = WINDOW_MS, count = WINDOW_COUNT): string {
  const k = track.columns.length, cap = track.capacity, n = track.count;
  if (n < 2 || c < 0 || c >= k) return '';
  let m = 0;
  while (m < n && (m < count || track.times[(track.head - 1 - m + cap) % cap] >= now - windowMs)) m++;
  if (m < 2) return '';
  let lo = Infinity, hi = -Infinity;
  const t0 = track.times[(track.head - m + cap) % cap], t1 = track.times[(track.head - 1 + cap) % cap];
  for (let i = 0; i < m; i++) {
    const v = track.values[((track.head - m + i + cap) % cap) * k + c];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (lo === Infinity) return '';
  const sx = t1 > t0 ? w / (t1 - t0) : 0, sy = hi > lo ? h / (hi - lo) : 0;
  let d = '', pen = false;
  for (let i = 0; i < m; i++) {
    const j = (track.head - m + i + cap) % cap;
    const v = track.values[j * k + c];
    if (v !== v) {
      pen = false;
      continue;
    }
    const x = sx ? (track.times[j] - t0) * sx : (i * w) / (m - 1);
    const y = sy ? h - (v - lo) * sy : h / 2;
    d += `${pen ? 'L' : 'M'}${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`;
    pen = true;
  }
  return d;
}

/**
 * A counter tile's rate: totals pushed with their times (each batch); `rate` is per second over the last `span` ms
 * (default 1 s; the oldest sample kept is just before it).
 */
export class RateMeter {
  private t: number[] = [];
  private v: number[] = [];

  constructor(readonly span = 1000) {}

  push(time: number, total: number): void {
    const n = this.t.length;
    if (n && total < this.v[n - 1]) {
      // the counter was reset (a cleared source)
      this.t = [];
      this.v = [];
    }
    this.t.push(time);
    this.v.push(total);
    let drop = 0;
    while (drop < this.t.length - 2 && this.t[drop + 1] <= time - this.span) drop++;
    if (drop) {
      this.t.splice(0, drop);
      this.v.splice(0, drop);
    }
  }

  get total(): number {
    return this.v.length ? this.v[this.v.length - 1] : 0;
  }

  /** Per second; 0 with one sample. */
  get rate(): number {
    const n = this.t.length;
    if (n < 2) return 0;
    const dt = this.t[n - 1] - this.t[0];
    return dt > 0 ? ((this.v[n - 1] - this.v[0]) * 1000) / dt : 0;
  }
}
