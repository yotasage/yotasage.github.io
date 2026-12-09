// U4d-1 (D38): the headline strip of large figures above the plot, a configurable view of the results rail. The
// model (ordered tiles, each a figure and an optional unit), the seven presets by application, the checks of a stored
// strip, its own versioned localStorage key, and the edit a rail row's pin makes with its undo label (`editStrip`:
// one entry). What a tile shows and the other edits are in ./stripView.ts, loaded with the strip (not in the first
// load, B-JS). Framework-free; the words are keys of lib/ui/i18n/fftStrip.ts.
//
// Room for U4d-2: a tile may later carry a limit (`limit?: { lo?: number; hi?: number }`) and the strip a meter view,
// a reference dataset and a collapsed flag (`meter?`, `reference?`, `collapsed?`): sanitizeStrip keeps only the fields
// it knows, so a stored strip from a later version loses those parts and keeps its tiles.

import type { HistoryLabel } from '../plotter/history';
import type { FftStore } from './state/store';

/**
 * Every figure a tile can show. `M-…` is the results rail's row of that metric; `M-FUND.level` and `M-STAT.rms` are
 * a part of the f₀ and statistics rows' sub-lines; `H-2` and `H-3` the dock's Harmonics table's rows (D36: HD2 and
 * HD3 live there); `C-POWER` and `C-SNR` the Cursors tab's band power and band SNR (offered while A and B are placed).
 */
export const STRIP_FIGURES = [
  'M-SNR', 'M-SNDR', 'M-ENOB', 'M-SFDR', 'M-THD', 'M-FUND', 'M-FUND.level', 'M-THDN', 'H-2', 'H-3', 'M-SFDR-NH',
  'M-NF', 'M-NINT', 'M-JIT', 'M-CYCLES', 'M-STAT', 'M-STAT.rms', 'M-IMD', 'M-IP3', 'M-ILV', 'M-FOMW', 'M-FOMS',
  'C-POWER', 'C-SNR',
] as const;
export type StripFigure = (typeof STRIP_FIGURES)[number];

/** A tile's other unit, where its figure has two: THD and THD+N in % instead of the row's dB. */
export type StripUnit = 'pct';
export const STRIP_UNITS: Partial<Record<StripFigure, readonly StripUnit[]>> = { 'M-THD': ['pct'], 'M-THDN': ['pct'] };

export interface StripTile {
  fig: StripFigure;
  /** Absent: the unit of the figure's home row. */
  unit?: StripUnit;
}

export interface StripDoc {
  tiles: StripTile[];
}

export const STRIP_PRESETS = ['adc', 'dac', 'fom', 'rf', 'audio', 'ilv', 'power'] as const;
export type StripPreset = (typeof STRIP_PRESETS)[number];

const T = (...figs: (StripFigure | [StripFigure, StripUnit])[]): StripTile[] =>
  figs.map((f) => (Array.isArray(f) ? { fig: f[0], unit: f[1] } : { fig: f }));
const ADC = T('M-SNR', 'M-SNDR', 'M-ENOB', 'M-SFDR', 'M-THD', 'M-FUND');

/** D38's presets, from figures the engine computes (RMS is the statistics row's AC RMS). */
export const PRESET_TILES: Readonly<Record<StripPreset, readonly StripTile[]>> = {
  adc: ADC,
  dac: [...ADC, ...T('M-NF', 'M-IMD')],
  fom: T('M-ENOB', 'M-SNDR', 'M-FOMW', 'M-FOMS', 'M-SFDR', 'M-JIT'),
  rf: T('M-IMD', 'M-IP3', 'M-SFDR', 'M-NF', 'M-NINT', 'M-FUND'),
  audio: T('M-THDN', 'M-THD', 'M-SNR', 'H-2', 'H-3', 'M-FUND'),
  ilv: T('M-ILV', 'M-SFDR', 'M-SNDR', 'M-ENOB'),
  power: T('M-FUND', 'M-FUND.level', ['M-THD', 'pct'], 'H-2', 'H-3', 'M-STAT.rms'),
};

export const STRIP_STORAGE_KEY = 'ys.fft.strip.v1';
export const STRIP_VERSION = 1;

export function defaultStrip(): StripDoc {
  return { tiles: PRESET_TILES.adc.map((t) => ({ ...t })) };
}

export function presetStrip(p: StripPreset): StripDoc {
  return { tiles: PRESET_TILES[p].map((t) => ({ ...t })) };
}

const sameTile = (a: StripTile, b: StripTile) => a.fig === b.fig && a.unit === b.unit;
export const sameStrip = (a: StripDoc, b: StripDoc) => a.tiles.length === b.tiles.length && a.tiles.every((t, i) => sameTile(t, b.tiles[i]));

/** The preset the strip is, or 'custom' once edited away from every preset. */
export function presetOf(s: StripDoc): StripPreset | 'custom' {
  return STRIP_PRESETS.find((p) => sameStrip(s, { tiles: PRESET_TILES[p] as StripTile[] })) ?? 'custom';
}

export const isStripFigure = (v: unknown): v is StripFigure => typeof v === 'string' && (STRIP_FIGURES as readonly string[]).includes(v);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** A stored or sent strip checked: unknown figures, repeats and units a figure does not have are dropped and named. */
export function sanitizeStrip(raw: unknown, problems: string[] = [], at = 'strip'): StripDoc {
  if (raw === undefined) return defaultStrip();
  if (!isObj(raw) || !Array.isArray(raw.tiles)) {
    problems.push(at);
    return defaultStrip();
  }
  const tiles: StripTile[] = [];
  let dropped = false;
  for (const t of raw.tiles.slice(0, STRIP_FIGURES.length * 2)) {
    if (!isObj(t) || !isStripFigure(t.fig) || tiles.some((x) => x.fig === t.fig)) {
      dropped = true;
      continue;
    }
    const tile: StripTile = { fig: t.fig };
    if (t.unit !== undefined) {
      if (typeof t.unit === 'string' && (STRIP_UNITS[t.fig] as readonly string[] | undefined)?.includes(t.unit)) tile.unit = t.unit as StripUnit;
      else dropped = true;
    }
    tiles.push(tile);
  }
  if (dropped || raw.tiles.length > STRIP_FIGURES.length * 2) problems.push(`${at}.tiles`);
  return { tiles };
}

/** The visitor's strip kept under its own key (read at a start without a session; written on every change). */
export function loadStrip(storage: Pick<Storage, 'getItem'> | null): StripDoc {
  try {
    const text = storage?.getItem(STRIP_STORAGE_KEY);
    if (!text || text.length > 8192) return defaultStrip();
    const raw: unknown = JSON.parse(text);
    if (!isObj(raw) || raw.v !== STRIP_VERSION) return defaultStrip();
    return sanitizeStrip({ tiles: raw.tiles });
  } catch {
    return defaultStrip();
  }
}

export function serializeStrip(s: StripDoc): string {
  return JSON.stringify({ v: STRIP_VERSION, tiles: s.tiles });
}

/** Writes the strip under its key unless it is there already (a full storage is no error: the session keeps it). */
export function saveStrip(storage: Pick<Storage, 'getItem' | 'setItem'> | null, s: StripDoc): void {
  try {
    const text = serializeStrip(s);
    if (storage && storage.getItem(STRIP_STORAGE_KEY) !== text) storage.setItem(STRIP_STORAGE_KEY, text);
  } catch {
    /* quota or private mode */
  }
}

// ---- Edits (each one undo entry; the label names what changed) -------------------------------------------------

/** Adds the figure at the end, or takes it away when it is on the strip (a pin, a tick box). */
export function toggleFigure(s: StripDoc, fig: StripFigure): StripDoc {
  return s.tiles.some((t) => t.fig === fig) ? { tiles: s.tiles.filter((t) => t.fig !== fig) } : { tiles: [...s.tiles, { fig }] };
}

/** The undo entry's label for a change of the strip (`fft.undo.strip*`, worded by the page with the figure's name). */
export function stripLabel(before: StripDoc, after: StripDoc): HistoryLabel {
  const preset = presetOf(after);
  const b = before.tiles.map((t) => t.fig);
  const a = after.tiles.map((t) => t.fig);
  const added = a.filter((f) => !b.includes(f));
  const removed = b.filter((f) => !a.includes(f));
  if (added.length + removed.length > 1 && preset !== 'custom') return { key: 'fft.undo.stripPreset', params: { preset } };
  if (added.length === 1 && removed.length === 0) return { key: 'fft.undo.stripAdd', params: { fig: added[0] } };
  if (removed.length === 1 && added.length === 0) return { key: 'fft.undo.stripRemove', params: { fig: removed[0] } };
  if (added.length === 0 && removed.length === 0) {
    const unit = after.tiles.find((t) => before.tiles.some((x) => x.fig === t.fig && x.unit !== t.unit));
    if (unit) return { key: 'fft.undo.stripUnit', params: { fig: unit.fig, unit: unit.unit ?? 'db' } };
    // A move: the tile that went furthest.
    let moved: StripFigure | null = null;
    let far = 0;
    for (const f of a) {
      const d = Math.abs(a.indexOf(f) - b.indexOf(f));
      if (d > far) [moved, far] = [f, d];
    }
    if (moved) return { key: 'fft.undo.stripMove', params: { fig: moved } };
  }
  if (preset !== 'custom') return { key: 'fft.undo.stripPreset', params: { preset } };
  return { key: 'fft.undo.stripEdit' };
}

/** The figure a rail row pins (the row's metric; every rail row has one). */
export function figureOfMetric(id: string): StripFigure | null {
  return isStripFigure(id) && id.startsWith('M-') ? id : null;
}

/** One undo entry for a change of the strip, labelled with what changed (nothing when it is the same). */
export function editStrip(store: FftStore, edit: (s: StripDoc) => StripDoc): void {
  const cur = store.getState().history.present.strip;
  const next = edit(cur);
  if (sameStrip(cur, next)) return;
  store.dispatch({ type: 'apply', doc: { strip: next }, label: stripLabel(cur, next) });
}
