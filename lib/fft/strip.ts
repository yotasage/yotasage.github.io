// U4d-1 (D38): the headline strip of large figures above the plot, a configurable view of the results rail. The
// model (ordered tiles, each a figure and an optional unit), the seven presets by application, the checks of a stored
// strip, its own versioned localStorage key, and the edit a rail row's pin makes with its undo label (`editStrip`:
// one entry). What a tile shows and the other edits are in ./stripView.ts, loaded with the strip (not in the first
// load, B-JS). Framework-free; the words are keys of lib/ui/i18n/fftStrip.ts.
//
// U4d-2a: a tile may carry a limit (`limit`: ≥ or ≤ a value in the unit it was set in; pass or fail is judged in
// ./stripView.ts on the exact value its home holds, which also words it and labels its undo entry, so it stays out of
// the first load) and the strip a collapsed flag (`collapsed`: a thin bar, the plot gets the room back).
// U4d-2b: the meter view (`meter`: the tiles fill the stage in very large type) and a reference dataset (`reference`, its
// id: each tile shows its difference to that dataset's figure, ./stripView.ts tileDelta). sanitizeStrip keeps only the
// fields it knows, so a stored strip from a later version loses those parts.

import type { HistoryLabel } from '../plotter/history';
import type { FftStore } from './state/store';

/**
 * Every figure a tile can show. `M-…` is the results rail's row of that metric; `M-FUND.level` and `M-STAT.rms` are
 * a part of the f₀ and statistics rows' sub-lines; `H-2` and `H-3` the dock's Harmonics table's rows (D36: HD2 and
 * HD3 live there); `C-POWER` and `C-SNR` the Cursors tab's band power and band SNR (offered while A and B are placed);
 * `M-FUND2` a two-tone record's upper tone f₂ (U7g).
 */
export const STRIP_FIGURES = [
  'M-SNR', 'M-SNDR', 'M-ENOB', 'M-SFDR', 'M-THD', 'M-FUND', 'M-FUND.level', 'M-THDN', 'H-2', 'H-3', 'M-SFDR-NH',
  'M-NF', 'M-NINT', 'M-JIT', 'M-CYCLES', 'M-STAT', 'M-STAT.rms', 'M-IMD', 'M-IP3', 'M-ILV', 'M-FOMW', 'M-FOMS',
  'C-POWER', 'C-SNR', 'M-FUND2',
] as const;
export type StripFigure = (typeof STRIP_FIGURES)[number];

/** A tile's other unit, where its figure has two: THD and THD+N in % instead of the row's dB. */
export type StripUnit = 'pct';
export const STRIP_UNITS: Partial<Record<StripFigure, readonly StripUnit[]>> = { 'M-THD': ['pct'], 'M-THDN': ['pct'] };

/** A tile's limit (U4d-2a): the value must be ≥ (`ge`) or ≤ (`le`) `value`, in `unit` (the tile's unit when it was set). */
export interface StripLimit {
  dir: 'ge' | 'le';
  value: number;
  unit: string;
}

export interface StripTile {
  fig: StripFigure;
  /** Absent: the unit of the figure's home row. */
  unit?: StripUnit;
  limit?: StripLimit;
}

export interface StripDoc {
  tiles: StripTile[];
  /** U4d-2a: shown as a thin bar with the way back (absent: shown). */
  collapsed?: boolean;
  /** U4d-2b: the meter view, the tiles filling the stage in very large type (absent: the plot). */
  meter?: boolean;
  /** U4d-2b: the dataset (its id) each tile shows its difference to (absent: none). */
  reference?: string;
}

export const STRIP_PRESETS = ['adc', 'dac', 'fom', 'rf', 'audio', 'ilv', 'power', 'twotone'] as const;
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
  // U7g (BL324): a two-tone record's figures, no harmonics of one tone; the ADC preset becomes it with two-tone mode.
  // Four tiles: IMD's and IP3's pairs of values are wide, and six such tiles would scroll at 1024 px (BL312).
  twotone: T('M-FUND', 'M-FUND2', 'M-IMD', 'M-IP3'),
};

/**
 * U7g: the strip after two-tone mode changed from `was` to `now` (an example's own setup, D44, or the setup's box): the
 * untouched ADC preset becomes the two-tone preset and back, in the same undo entry; any other strip is the visitor's.
 */
export function stripForTwoTone(s: StripDoc, was: boolean, now: boolean): StripDoc {
  if (was === now || s.tiles.some((t) => t.limit) || !sameFigs(s.tiles, PRESET_TILES[now ? 'adc' : 'twotone'])) return s;
  return { ...s, tiles: PRESET_TILES[now ? 'twotone' : 'adc'].map((t) => ({ ...t })) };
}

export const STRIP_STORAGE_KEY = 'ys.fft.strip.v1';
export const STRIP_VERSION = 1;

export function defaultStrip(): StripDoc {
  return { tiles: PRESET_TILES.adc.map((t) => ({ ...t })) };
}

export function presetStrip(p: StripPreset): StripDoc {
  return { tiles: PRESET_TILES[p].map((t) => ({ ...t })) };
}

export const sameLimit = (a?: StripLimit, b?: StripLimit) => a === b || (!!a && !!b && a.dir === b.dir && a.value === b.value && a.unit === b.unit);
export const sameFigs = (a: StripTile[], b: readonly StripTile[]) => a.length === b.length && a.every((t, i) => t.fig === b[i].fig && t.unit === b[i].unit);
export const sameStrip = (a: StripDoc, b: StripDoc) =>
  !a.collapsed === !b.collapsed && !a.meter === !b.meter && a.reference === b.reference && sameFigs(a.tiles, b.tiles) && a.tiles.every((t, i) => sameLimit(t.limit, b.tiles[i].limit));


function sanitizeLimit(v: unknown): StripLimit | null {
  if (!isObj(v) || (v.dir !== 'ge' && v.dir !== 'le') || typeof v.value !== 'number' || !Number.isFinite(v.value)) return null;
  if (typeof v.unit !== 'string' || v.unit.length > 24) return null;
  return { dir: v.dir, value: v.value, unit: v.unit };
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
    if (t.limit !== undefined) {
      const l = sanitizeLimit(t.limit);
      if (l) tile.limit = l;
      else dropped = true;
    }
    tiles.push(tile);
  }
  if (dropped || raw.tiles.length > STRIP_FIGURES.length * 2) problems.push(`${at}.tiles`);
  const out: StripDoc = { tiles };
  for (const k of ['collapsed', 'meter'] as const) {
    if (raw[k] === true) out[k] = true;
    else if (raw[k] !== undefined && raw[k] !== false) problems.push(`${at}.${k}`);
  }
  const ref = raw.reference;
  if (typeof ref === 'string' && ref && ref.length <= 64) out.reference = ref;
  else if (ref !== undefined) problems.push(`${at}.reference`);
  return out;
}

/** The visitor's strip kept under its own key (read at a start without a session; written on every change). */
export function loadStrip(storage: Pick<Storage, 'getItem'> | null): StripDoc {
  try {
    const text = storage?.getItem(STRIP_STORAGE_KEY);
    if (!text || text.length > 8192) return defaultStrip();
    const raw: unknown = JSON.parse(text);
    if (!isObj(raw) || raw.v !== STRIP_VERSION) return defaultStrip();
    return sanitizeStrip(raw);
  } catch {
    return defaultStrip();
  }
}


// ---- Edits (each one undo entry; the label names what changed) -------------------------------------------------

/** Adds the figure at the end, or takes it away when it is on the strip (a pin, a tick box). */
export function toggleFigure(s: StripDoc, fig: StripFigure): StripDoc {
  return { ...s, tiles: s.tiles.some((t) => t.fig === fig) ? s.tiles.filter((t) => t.fig !== fig) : [...s.tiles, { fig }] };
}


/** The label of a rail row's pin: the figure added to the strip or taken off. */
export const pinLabel = (fig: StripFigure) => (_: StripDoc, after: StripDoc): HistoryLabel => ({
  key: after.tiles.some((t) => t.fig === fig) ? 'fft.undo.stripAdd' : 'fft.undo.stripRemove',
  params: { fig },
});

/** The figure a rail row pins (the row's metric; every rail row has one). */
export function figureOfMetric(id: string): StripFigure | null {
  return isStripFigure(id) && id.startsWith('M-') ? id : null;
}

/** U4d-2b: the meter view (the tiles fill the stage; it shows a collapsed strip again), or the plot back. */
export function setMeter(s: StripDoc, on: boolean): StripDoc {
  if (!s.meter === !on) return s;
  const { meter: _m, collapsed: _c, ...rest } = s;
  return on ? { ...rest, meter: true } : s.collapsed ? { ...rest, collapsed: true } : rest;
}

/**
 * X2b-1b: the meter view on or off as one undo entry, worded as ./stripView `changeLabel` words it: key 6, from the
 * first load, so it answers before the strip's chunk is there (components/Fft/FftTool.tsx).
 */
export function toggleMeter(store: FftStore): void {
  editStrip(store, (s) => setMeter(s, !s.meter), (_a, b) => ({ key: b.meter ? 'fft.undo.stripMeter' : 'fft.undo.stripPlot' }));
}

/**
 * One undo entry for a change of the strip, labelled with what changed (nothing when it is the same): `label` is
 * `pinLabel` for a rail row's pin, ./stripView.ts `changeLabel` for every edit the strip's chunk makes. (U4d-2a moved the
 * full labels, `presetOf` and the key's writer to ./stripView.ts, out of the first load: B-JS.)
 */
export function editStrip(store: FftStore, edit: (s: StripDoc) => StripDoc, label: (a: StripDoc, b: StripDoc) => HistoryLabel): void {
  const cur = store.getState().history.present.strip;
  const next = edit(cur);
  if (sameStrip(cur, next)) return;
  store.dispatch({ type: 'apply', doc: { strip: next }, label: label(cur, next) });
}
