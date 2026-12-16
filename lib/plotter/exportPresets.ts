/**
 * Publication presets of the Export dialog (E3b, ux.md §9): the printed size, the text size in points, the line
 * width, the publication font and the PNG's DPI of a figure, from the journals' author guides (sources in
 * docs/plotter/notes-E3b.md), and how a setup turns into the export's layout.
 *
 * The layout (`setupLayout`): a preset with a text size lays the figure out with its text at `PRESET_TEXT_UNITS`
 * figure units and prints `ptPerUnit = textPt / PRESET_TEXT_UNITS` points per unit, so margins, ticks and gaps keep
 * their proportions to the text at every size and the text is exactly `textPt` in the PDF, the SVG and the PNG
 * (`dpi * ptPerUnit / 72` pixels per unit). Without a text size (the Default) the figure keeps its own text sizes at
 * 0.75 pt per unit (a CSS pixel). The setup is kept in `localStorage` like the plotter's other settings; the
 * dialog shows a Reset to the default (No forced modes).
 *
 * Framework-free and small: the page loads it with the Export dialog only.
 */

import { type PubFontId, isPubFontId } from './fonts/registry';

export type ExportPresetId =
  | 'screen'
  | 'ieee-single'
  | 'ieee-double'
  | 'acs-single'
  | 'acs-double'
  | 'elsevier-single'
  | 'elsevier-double'
  | 'nature-single'
  | 'nature-double'
  | 'thesis-a4'
  | 'slide-16x9'
  | 'custom';

/** A figure's export setup. `null` keeps the figure's own: the height from its aspect ratio, its text sizes, its line widths. */
export interface ExportSetup {
  preset: ExportPresetId;
  widthPt: number;
  heightPt: number | null;
  textPt: number | null;
  /** The widest visible trace's line width in points (the others in proportion). */
  lineWidthPt: number | null;
  pubFont: PubFontId | '';
  dpi: number;
  /** The unit sizes are shown and typed in. */
  unit: SizeUnit;
}

export type SizeUnit = 'pt' | 'in' | 'mm';
export const SIZE_UNITS: readonly SizeUnit[] = ['pt', 'in', 'mm'];
/** Points per unit. */
export const PT_PER: Readonly<Record<SizeUnit, number>> = { pt: 1, in: 72, mm: 72 / 25.4 };

const mm = (v: number): number => (v * 72) / 25.4;

type PresetValues = Omit<ExportSetup, 'preset' | 'unit'> & { unit: SizeUnit };

/** The presets in the order the dialog lists them (custom last: the values of the last preset, edited). */
export const EXPORT_PRESETS: ReadonlyArray<{ id: Exclude<ExportPresetId, 'custom'> } & PresetValues> = [
  { id: 'screen', widthPt: 720, heightPt: null, textPt: null, lineWidthPt: null, pubFont: '', dpi: 300, unit: 'in' },
  { id: 'ieee-single', widthPt: 252, heightPt: 180, textPt: 8, lineWidthPt: 1, pubFont: 'stix', dpi: 600, unit: 'in' },
  { id: 'ieee-double', widthPt: 515.52, heightPt: 216, textPt: 8, lineWidthPt: 1, pubFont: 'stix', dpi: 600, unit: 'in' },
  { id: 'acs-single', widthPt: 234, heightPt: 167, textPt: 7, lineWidthPt: 0.75, pubFont: '', dpi: 600, unit: 'in' },
  { id: 'acs-double', widthPt: 504, heightPt: 216, textPt: 7, lineWidthPt: 0.75, pubFont: '', dpi: 600, unit: 'in' },
  { id: 'elsevier-single', widthPt: mm(90), heightPt: mm(64), textPt: 7, lineWidthPt: 0.75, pubFont: '', dpi: 500, unit: 'mm' },
  { id: 'elsevier-double', widthPt: mm(190), heightPt: mm(80), textPt: 7, lineWidthPt: 0.75, pubFont: '', dpi: 500, unit: 'mm' },
  { id: 'nature-single', widthPt: mm(89), heightPt: mm(64), textPt: 7, lineWidthPt: 0.75, pubFont: '', dpi: 450, unit: 'mm' },
  { id: 'nature-double', widthPt: mm(183), heightPt: mm(80), textPt: 7, lineWidthPt: 0.75, pubFont: '', dpi: 450, unit: 'mm' },
  { id: 'thesis-a4', widthPt: mm(160), heightPt: mm(100), textPt: 10, lineWidthPt: 1, pubFont: 'cmu', dpi: 300, unit: 'mm' },
  { id: 'slide-16x9', widthPt: 720, heightPt: 405, textPt: 18, lineWidthPt: 2.25, pubFont: '', dpi: 192, unit: 'in' },
];

export const DEFAULT_PRESET: ExportPresetId = 'screen';
export const EXPORT_PRESET_IDS: readonly ExportPresetId[] = [...EXPORT_PRESETS.map((p) => p.id), 'custom'];
export const EXPORT_SETUP_STORAGE_KEY = 'ys.plotter.exportSetup.v1';

/** The figure units' text size of a preset (the plot's own tick labels are 11 units). */
export const PRESET_TEXT_UNITS = 11;

/** What can be typed: `[min, max]` per field (points, DPI). */
export const SETUP_LIMITS = {
  widthPt: [72, 2000],
  heightPt: [36, 2000],
  textPt: [4, 36],
  lineWidthPt: [0.1, 6],
  dpi: [72, 1200],
} as const;

/** The longest side of a PNG in pixels (the data worker's canvas limit); a higher DPI is lowered to fit. */
export const PNG_MAX_SIDE = 8192;

const clamp = (v: number, [lo, hi]: readonly [number, number]): number => Math.min(hi, Math.max(lo, v));

export function presetSetup(id: ExportPresetId): ExportSetup {
  const p = EXPORT_PRESETS.find((q) => q.id === id) ?? EXPORT_PRESETS[0];
  const { id: pid, ...v } = p;
  return { preset: pid, ...v };
}

export const defaultSetup = (): ExportSetup => presetSetup(DEFAULT_PRESET);

/** True when `s` has the values of preset `id` (custom: never). */
export function isPresetValues(s: ExportSetup, id: ExportPresetId): boolean {
  if (id === 'custom') return false;
  const p = presetSetup(id);
  return s.widthPt === p.widthPt && s.heightPt === p.heightPt && s.textPt === p.textPt && s.lineWidthPt === p.lineWidthPt && s.pubFont === p.pubFont && s.dpi === p.dpi;
}

/** True when `s` is the default setup (the unit is the visitor's own choice and does not count). */
export const isDefaultSetup = (s: ExportSetup): boolean => s.preset === DEFAULT_PRESET && isPresetValues(s, DEFAULT_PRESET);

const numOr = (v: unknown, lim: readonly [number, number], fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lim) : fallback);
const numOrNull = (v: unknown, lim: readonly [number, number], fallback: number | null): number | null =>
  v === null ? null : typeof v === 'number' && Number.isFinite(v) ? clamp(v, lim) : fallback;

/** A setup from stored or typed values: every field checked and clamped, the default for what is missing or wrong. */
export function normalizeSetup(raw: unknown): ExportSetup {
  const d = defaultSetup();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return d;
  const o = raw as Record<string, unknown>;
  const preset = EXPORT_PRESET_IDS.includes(o.preset as ExportPresetId) ? (o.preset as ExportPresetId) : d.preset;
  const base = preset === 'custom' ? d : presetSetup(preset);
  return {
    preset,
    widthPt: numOr(o.widthPt, SETUP_LIMITS.widthPt, base.widthPt),
    heightPt: numOrNull(o.heightPt, SETUP_LIMITS.heightPt, base.heightPt),
    textPt: numOrNull(o.textPt, SETUP_LIMITS.textPt, base.textPt),
    lineWidthPt: numOrNull(o.lineWidthPt, SETUP_LIMITS.lineWidthPt, base.lineWidthPt),
    pubFont: o.pubFont === '' ? '' : isPubFontId(o.pubFont) ? o.pubFont : base.pubFont,
    dpi: Math.round(numOr(o.dpi, SETUP_LIMITS.dpi, base.dpi)),
    unit: SIZE_UNITS.includes(o.unit as SizeUnit) ? (o.unit as SizeUnit) : base.unit,
  };
}

/** `s` with `patch` applied: a changed value makes it Custom unless the result is a preset's own values. */
export function editSetup(s: ExportSetup, patch: Partial<Omit<ExportSetup, 'preset'>>): ExportSetup {
  const next = normalizeSetup({ ...s, ...patch, preset: 'custom' });
  if (Object.keys(patch).every((k) => k === 'unit')) return { ...next, preset: s.preset };
  const same = EXPORT_PRESETS.find((p) => isPresetValues(next, p.id));
  return same ? { ...next, preset: same.id } : next;
}

function storage(): Storage | null {
  try {
    const st = (globalThis as { localStorage?: Storage }).localStorage;
    return st && typeof st.getItem === 'function' ? st : null;
  } catch {
    return null;
  }
}

/**
 * The remembered setup under `key`, or the default (no storage, nothing stored, or not valid). Another tool that uses
 * these presets keeps its own setup under its own key (the FFT tool's `ys.fft.exportSetup.v1`, U2a-1).
 */
export function loadSetup(key: string = EXPORT_SETUP_STORAGE_KEY): ExportSetup {
  const st = storage();
  if (!st) return defaultSetup();
  try {
    const text = st.getItem(key);
    return text ? normalizeSetup(JSON.parse(text)) : defaultSetup();
  } catch {
    return defaultSetup();
  }
}

/** Remembers `s` under `key`; the default is remembered by forgetting. */
export function saveSetup(s: ExportSetup, key: string = EXPORT_SETUP_STORAGE_KEY): void {
  const st = storage();
  if (!st) return;
  try {
    if (isDefaultSetup(s) && s.unit === defaultSetup().unit) st.removeItem(key);
    else st.setItem(key, JSON.stringify(s));
  } catch {
    /* a full or refused storage: the setup lasts this visit */
  }
}

/** The layout an export is made with (see the file's header). */
export interface SetupLayout {
  /** Points per figure unit. */
  ptPerUnit: number;
  /** Figure units. */
  widthU: number;
  heightU: number;
  widthPt: number;
  heightPt: number;
  /** Text size and widest line width in figure units (undefined: the figure's own). */
  textSize?: number;
  lineWidth?: number;
  /** The PNG's DPI (lowered when the image would pass `PNG_MAX_SIDE`), pixels per unit and size. */
  dpi: number;
  pngScale: number;
  pngW: number;
  pngH: number;
}

/** `s`'s layout for a figure of `aspect` (width / height) when the setup leaves the height to the figure. */
export function setupLayout(s: ExportSetup, aspect: number): SetupLayout {
  const k = s.textPt !== null ? s.textPt / PRESET_TEXT_UNITS : 0.75;
  const a = Number.isFinite(aspect) && aspect > 0 ? Math.max(0.6, aspect) : 1.6;
  const widthPt = s.widthPt;
  const heightPt = s.heightPt ?? widthPt / a;
  const widthU = widthPt / k;
  const heightU = heightPt / k;
  let dpi = s.dpi;
  const side = (Math.max(widthPt, heightPt) * dpi) / 72;
  if (side > PNG_MAX_SIDE) dpi = Math.floor((PNG_MAX_SIDE * 72) / Math.max(widthPt, heightPt));
  const pngScale = (dpi * k) / 72;
  return {
    ptPerUnit: k,
    widthU,
    heightU,
    widthPt,
    heightPt,
    ...(s.textPt !== null ? { textSize: PRESET_TEXT_UNITS } : {}),
    ...(s.lineWidthPt !== null ? { lineWidth: s.lineWidthPt / k } : {}),
    dpi,
    pngScale,
    pngW: Math.max(1, Math.round(widthU * pngScale)),
    pngH: Math.max(1, Math.round(heightU * pngScale)),
  };
}

/** A size in points shown in `unit` (pt to 0.1, in to 0.01, mm to 0.1). */
export function formatSize(pt: number, unit: SizeUnit): string {
  const v = pt / PT_PER[unit];
  const d = unit === 'in' ? 100 : 10;
  return String(Math.round(v * d) / d);
}

/** A typed size in `unit` as points, or null when it is not a positive number. */
export function parseSize(text: string, unit: SizeUnit): number | null {
  const v = Number(text.trim().replace(',', '.'));
  return Number.isFinite(v) && v > 0 ? v * PT_PER[unit] : null;
}
