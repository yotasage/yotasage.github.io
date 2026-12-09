// U1a (architecture.md §5): the FFT tool's document, the part of its state that undo covers (D20) and the autosave
// keeps (D21): setup, signal, plot choices, markers and cursors (U3a: bins of `binGrid`), the datasets' metadata (never
// their samples) and D18's bookkeeping (the fields the visitor chose, the fs and N that followed the data). The view
// (limits) and the ui (workspace, open panels) sit beside it, outside undo. Framework-free; every check of untrusted
// input is here so the session, the stored records and the link share it.

import { defaultStrip, sanitizeStrip, type StripDoc } from '../strip';
import type {
  ParsedDataset,
  PlotTabId,
  PlotThemeId,
  ResolvedWindowKind,
  Setup,
  SignalDef,
  SignalKind,
  SignalUnit,
  SpectrumScale,
  YAxisUnit,
} from '../types';
import type { WaveformFormat } from '../../waveforms/types';
import type { BuiltinPresetId } from '../data/presets';
import { createDefaultSetup } from '../metrics/setupDefaults';
import { DEFAULT_SPECTRUM_SCALE, isPlotTheme, isWindowKind, isYAxisUnit } from './settings';

// ---- Types ---------------------------------------------------------------------------------------------------

export type DatasetSource = 'file' | 'preset' | 'received';

/** What the store keeps of a dataset: its name and the defaults D18 needs; the samples stay with the page/worker by id. */
export interface DatasetMeta {
  id: string;
  name: string;
  format: WaveformFormat;
  rows: number;
  columnCount: number;
  source: DatasetSource;
  presetId?: BuiltinPresetId;
  /** The dataset's defaults (ParsedDataset's `default*` fields) and the unit of its default signal column. */
  defaults: DatasetDefaults;
}

export interface DatasetDefaults {
  timeCol: number | null;
  sigACol: number;
  sigBCol: number | null;
  kind: SignalKind;
  fs: number | null;
  fullScale: number | null;
  bits: number | null;
  band: [number, number] | null;
  interleaveChannels: number;
  twoTone: boolean;
  unitA: SignalUnit;
}

export interface DatasetsDoc {
  /** In the order they were opened. */
  list: DatasetMeta[];
  activeId: string | null;
  compareIds: string[];
}

export type WindowViewId = 'shape' | 'response';

export interface PlotChoices {
  tab: PlotTabId;
  yUnit: YAxisUnit;
  scale: SpectrumScale;
  xScale: 'linear' | 'log';
  theme: PlotThemeId;
  showMarkers: boolean;
  showIdealFloor: boolean;
  showNoiseFloor: boolean;
  windowView: WindowViewId;
  windowCompare: ResolvedWindowKind | null;
  windowed: boolean;
  windowAtF0: boolean;
  /**
   * U1c-3a (D22): the other shown datasets' spectra (`datasets.compareIds` but the analysed one) drawn over the
   * analysed one on the Spectrum view; the Compare dock tab's toggle.
   */
  compare: boolean;
}

/**
 * U3a: the bins that cursors and markers sit on: the spectrum they were placed on, bin k at k·df, `bins` bins (0 …
 * bins − 1). A result on another grid (fs or N changed) shows them at the same frequency, re-binned (state/marks.ts).
 */
export interface BinGrid {
  df: number;
  bins: number;
}

/** U3a: a pinned marker: a bin of `FftDoc.binGrid` (its frequency derived) and the visitor's name for it. */
export interface Marker {
  id: string;
  bin: number;
  name?: string;
}

/** U3a: cursors A and B, each a bin of `FftDoc.binGrid` when placed, and the one the keys move. */
export interface CursorsDoc {
  a?: number;
  b?: number;
  active: 'a' | 'b';
}

/** D18: fs and N that followed the opened data, each with the visitor's own value before it (the chips' way back). */
export interface FollowedValue {
  own: number;
}
export type Followed = { fs?: FollowedValue; n?: FollowedValue };

export interface FftDoc {
  setup: Setup;
  /** D18: the setup fields the visitor chose; they are kept when a dataset is opened or chosen. */
  owned: (keyof Setup)[];
  followed: Followed;
  signal: SignalDef;
  plot: PlotChoices;
  markers: Marker[];
  cursors: CursorsDoc;
  /** U3a: the grid the markers' and cursors' bins refer to; null while none is placed. */
  binGrid: BinGrid | null;
  datasets: DatasetsDoc;
  /** U4d-1 (D38): the headline strip's tiles (lib/fft/strip.ts); also kept under its own key `ys.fft.strip.v1`. */
  strip: StripDoc;
  /** U8c (D42): the callouts the visitor moved; absent when none is. In the session, never in the link. */
  labels?: FftLabels;
  /**
   * U8d (D43): the visitor's notes on the plot; absent when there are none. In the session (checked off the first
   * load: session.ts `rawNotes`, ./notesCheck), never in the link.
   */
  notes?: FftNote[];
}

/**
 * U8d (D43): a note on a plot tab, in the tab's data coordinates (the plotter's PlotAnnotation, mapped by
 * lib/fft/plot/figureNotes.ts). A textbox's anchor is its box's left middle; an arrow's (`x`, `y`) is its tip and
 * (`x2`, `y2`) its tail, where its label sits. A spectrum note keeps the unit and scale it was placed in and is shown only
 * in them; a window note only in its view (Shape or Response). Limits and checks: ./notes, ./notesCheck.
 */
export interface FftNote {
  /** `n<1–6 digits>`, unique in the document (compared only, never an object key). */
  id: string;
  kind: 'textbox' | 'arrow';
  tab: PlotTabId;
  x: number;
  y: number;
  /** The arrow's tail (arrows only). */
  x2?: number;
  y2?: number;
  /** Line breaks kept; other control characters removed (./notes `noteText`). */
  text: string;
  /** Spectrum notes: the unit and scale they were placed in. */
  unit?: YAxisUnit;
  scale?: SpectrumScale;
  /** Window notes: the view they were placed in. */
  view?: WindowViewId;
}

/** U8c (D42): the tabs whose callouts can be moved. */
export const LABEL_TABS = ['spectrum', 'intnoise'] as const;
export type LabelTab = (typeof LABEL_TABS)[number];
/** A moved callout: its box's top-left minus its pin, in CSS px (the figure's `labelDx`, `labelDy`). */
export type LabelOffset = readonly [number, number];
/**
 * U8c (D42): the moved callouts per tab, by the figure's marker id (`f0`, `f1`, `f2`, `H<order>`, `IM<i>`, `spur`,
 * `pin-<marker id>`). The figure clamps each inside the plot, so a stored offset only has to be finite and bounded.
 */
export type FftLabels = Partial<Record<LabelTab, Readonly<Record<string, LabelOffset>>>>;
/** At most this many moved callouts per tab (a two-tone record at 10 harmonics marks 108 products, 64 pins). */
export const LABELS_MAX = 256;

/** A figure marker id a moved callout may be kept under. */
export function isLabelId(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  if (v.startsWith('pin-')) return isId(v.slice(4));
  return /^(?:f[012]|H\d{1,3}|IM\d{1,3}|spur)$/.test(v);
}

/** A stored callout offset: two finite numbers, each at most LEGEND_OFFSET_MAX from the pin. */
export const isLabelOffset = (v: unknown): v is LabelOffset =>
  Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= LEGEND_OFFSET_MAX);

/**
 * The labels with only the entries `keep` keeps: the same object when every one stays (and each tab's record when
 * all of its stay), undefined when nothing is left.
 */
export function filterLabels(labels: FftLabels | undefined, keep: (tab: LabelTab, id: string) => boolean): FftLabels | undefined {
  if (!labels) return labels;
  const out: FftLabels = {};
  let gone = false;
  for (const tab of LABEL_TABS) {
    const rec = labels[tab];
    if (!rec) continue;
    const ids = Object.keys(rec);
    const kept = ids.filter((id) => keep(tab, id));
    if (kept.length < ids.length) gone = true;
    if (kept.length) out[tab] = kept.length < ids.length ? Object.fromEntries(kept.map((id) => [id, rec[id]])) : rec;
  }
  return !gone ? labels : Object.keys(out).length ? out : undefined;
}

/** The labels without the pinned markers' entries whose marker is not in `keep` (marker ids, without `pin-`). */
export function dropPinLabels(labels: FftLabels | undefined, keep: ReadonlySet<string>): FftLabels | undefined {
  return filterLabels(labels, (_, id) => !id.startsWith('pin-') || keep.has(id.slice(4)));
}

export type ViewLimits = { x: [number, number] | null; y: [number, number] | null };

/** U2b-2: where the visitor dragged a tab's legend, in CSS px from its corner (the plot's upper right). */
export type LegendOffset = { x: number; y: number };

/** The farthest a stored legend offset may be from its corner (CSS px); the page keeps it inside the plot anyway. */
export const LEGEND_OFFSET_MAX = 4000;
/** At most this many hidden series are kept, each id at most 64 characters. */
export const HIDDEN_MAX = 32;

/** Pan and zoom per plot tab, the legend's place and the hidden series (outside undo, autosaved with the session). */
export interface FftView {
  limits: Partial<Record<PlotTabId, ViewLimits>>;
  /** U2b-2: the legend's offset per tab; absent: its corner. */
  legend?: Partial<Record<PlotTabId, LegendOffset>>;
  /**
   * U2b-2: the figure's series (trace ids) hidden from the legend that have no other home: the analysed spectrum, the
   * Time tab's signal and common mode, Integrated noise's density and sum, the Window tab's curves. A Compare overlay
   * hides through `datasets.compareIds` and "Window at f0" through its Show-menu toggle, never here.
   */
  hidden?: string[];
}

/** U1c-3b (D22): the Analyzer is the only workspace (Compare is a dock tab, U1c-3a; the examples are in the Datasets
 *  section); a saved 'compare' or 'examples' is read as the Analyzer. U7 (D40): 'theory' is saved while the Theory tab
 *  shows and read back as the Analyzer with `openTheory` (legacyWorkspace), so a reload on Theory comes back to it. */
export type FftWorkspace = 'analyzer' | 'theory';

export interface FftUi {
  workspace: FftWorkspace;
  /** Open (true) or closed panels and Inspector sections by id. */
  panels: Record<string, boolean>;
}

// ---- Limits --------------------------------------------------------------------------------------------------

export const DOC_LIMITS = Object.freeze({
  name: 200,
  id: 64,
  datasets: 64,
  markers: 64,
  label: 48,
  /** U3a: the most bins a grid may have (a 2^32-point DFT's half plus one). */
  bins: 2 ** 31 + 1,
  panels: 64,
  columns: 1 << 20,
  rows: 2 ** 31,
});

export const PLOT_TABS: readonly PlotTabId[] = ['spectrum', 'time', 'harmonics', 'window', 'intnoise'];
/** The workspaces kept in the store as read; 'theory' (U7) is read through LEGACY_WORKSPACES as the Analyzer. */
export const WORKSPACES: readonly FftWorkspace[] = ['analyzer'];
/** The workspace Compare was until U1c-3a: old sessions and links that name it open the Analyzer with Compare on. */
export const LEGACY_COMPARE_WORKSPACE = 'compare';
/** The workspaces before U1c-3b (Compare, Examples) and the Theory tab (U7), each read as the Analyzer without a problem. */
export const LEGACY_WORKSPACES: readonly string[] = [LEGACY_COMPARE_WORKSPACE, 'examples', 'theory'];

/** What a session or old link that names a workspace asks the page to open (U1c-3a, U1c-3b; D22): the Compare dock
 *  tab with the overlays on for 'compare', the Theory tab for 'theory' (U7, D40), nothing more for 'examples'. */
export function legacyWorkspace(ws: unknown): { openCompare?: true; openTheory?: true } {
  if (ws === LEGACY_COMPARE_WORKSPACE) return { openCompare: true };
  if (ws === 'theory') return { openTheory: true };
  return {};
}
const SIGNAL_KINDS: readonly SignalKind[] = ['single', 'diff', 'cm'];
const SIGNAL_UNITS: readonly SignalUnit[] = ['V', 'A', 'code', 'none'];
const SOURCES: readonly DatasetSource[] = ['file', 'preset', 'received'];
const PRESET_IDS: readonly BuiltinPresetId[] = ['adc-12bit', 'non-coherent', 'variable-step', 'delta-sigma', 'two-tone', 'interleaved-4ch'];
const SETUP_KEYS = Object.keys(createDefaultSetup()) as (keyof Setup)[];

/** Records longer than this are averaged (Welch) over every sample by default (the page's LONG_RECORD). */
export const LONG_RECORD = 65536;

// ---- Defaults and D18 ----------------------------------------------------------------------------------------

export function defaultPlot(): PlotChoices {
  return {
    tab: 'spectrum',
    yUnit: 'dBFS',
    scale: DEFAULT_SPECTRUM_SCALE,
    xScale: 'linear',
    theme: 'auto',
    showMarkers: true,
    showIdealFloor: true,
    showNoiseFloor: true,
    windowView: 'shape',
    windowCompare: null,
    windowed: false,
    windowAtF0: false,
    compare: false,
  };
}

export function defaultSignal(): SignalDef {
  return { kind: 'single', timeCol: null, colA: 0, colB: null, gain: 1, offset: 0, unit: 'V' };
}

export function defaultDoc(): FftDoc {
  return {
    setup: createDefaultSetup(),
    owned: [],
    followed: {},
    signal: defaultSignal(),
    plot: defaultPlot(),
    markers: [],
    cursors: { active: 'a' },
    binGrid: null,
    datasets: { list: [], activeId: null, compareIds: [] },
    strip: defaultStrip(),
  };
}

export function defaultView(): FftView {
  return { limits: {} };
}

export function defaultUi(): FftUi {
  return { workspace: 'analyzer', panels: {} };
}

/** The store's record of a dataset the page holds. */
export function metaOf(ds: ParsedDataset, source: DatasetSource, presetId?: BuiltinPresetId): DatasetMeta {
  const meta: DatasetMeta = {
    id: ds.id,
    name: ds.name,
    format: ds.format,
    rows: ds.rows,
    columnCount: ds.columns.length,
    source,
    defaults: {
      timeCol: ds.defaultTimeCol,
      sigACol: ds.defaultSigACol,
      sigBCol: ds.defaultSigBCol,
      kind: ds.defaultKind,
      fs: ds.defaultFs,
      fullScale: ds.defaultFullScale,
      bits: ds.defaultBits,
      band: ds.defaultBand ? [ds.defaultBand[0], ds.defaultBand[1]] : null,
      interleaveChannels: ds.defaultInterleaveChannels ?? 1,
      twoTone: ds.defaultTwoTone ?? false,
      unitA: ds.columns[ds.defaultSigACol]?.unit === 'A' ? 'A' : 'V',
    },
  };
  if (presetId) meta.presetId = presetId;
  return meta;
}

export function defaultSignalFor(meta: DatasetMeta): SignalDef {
  const d = meta.defaults;
  return { kind: d.kind, timeCol: d.timeCol, colA: d.sigACol, colB: d.sigBCol, gain: 1, offset: 0, unit: d.unitA };
}

export function defaultSetupFor(meta: DatasetMeta): Setup {
  const d = meta.defaults;
  const long = meta.rows > LONG_RECORD;
  return createDefaultSetup({
    fs: d.fs ?? 1e6,
    start: 0,
    n: meta.rows,
    ...(long ? { estimator: 'welch' as const, welchSegments: Math.max(2, Math.min(64, Math.round((2 * meta.rows) / LONG_RECORD - 1))) } : {}),
    fullScale: d.fullScale,
    bits: d.bits,
    band: d.band,
    interleaveChannels: d.interleaveChannels,
    twoToneMode: d.twoTone,
  });
}

/**
 * D18: the setup for a dataset being opened or chosen. The fields the visitor chose (`owned`) are kept; the rest are
 * the dataset's defaults. fs and N follow the data (fs only when the data has one; Start goes back to 0), and the
 * visitor's own fs and N come back as chips with a way back.
 */
export function carrySetup(meta: DatasetMeta, cur: Setup, owned: readonly (keyof Setup)[]): { next: Setup; followed: Followed } {
  const base = defaultSetupFor(meta);
  const next: Setup = { ...base };
  const keep = next as unknown as Record<string, unknown>;
  for (const k of owned) if (k !== 'fs' && k !== 'n' && k !== 'start') keep[k] = cur[k];
  const followed: Followed = {};
  if (owned.includes('fs')) {
    if (meta.defaults.fs == null) next.fs = cur.fs;
    else if (cur.fs !== base.fs) followed.fs = { own: cur.fs };
  }
  const ownN = Math.min(cur.n, meta.rows);
  if (owned.includes('n') && ownN !== base.n && ownN >= 16) followed.n = { own: ownN };
  return { next, followed };
}

// ---- Checks of untrusted input -------------------------------------------------------------------------------

export const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isIndex = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < max;
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);

/** A string id: 1..64 characters, no control characters. */
export function isId(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= DOC_LIMITS.id && !/[\u0000-\u001f\u007f]/.test(v);
}

/** A display text cut to `max` characters with control characters removed; null when not a string. */
export function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);
}

/** Each field of a signal checked; a wrong one keeps `base`'s and is named in `problems`. */
export function sanitizeSignal(raw: unknown, base: SignalDef = defaultSignal(), problems: string[] = [], at = 'signal'): SignalDef {
  if (!isRecord(raw)) {
    if (raw !== undefined) problems.push(at);
    return { ...base };
  }
  const out: SignalDef = { ...base };
  const take = <K extends keyof SignalDef>(k: K, ok: (v: unknown) => boolean) => {
    if (raw[k] === undefined) return;
    if (ok(raw[k])) out[k] = raw[k] as SignalDef[K];
    else problems.push(`${at}.${k}`);
  };
  take('kind', (v) => oneOf(SIGNAL_KINDS, v));
  take('timeCol', (v) => v === null || isIndex(v, DOC_LIMITS.columns));
  take('colA', (v) => isIndex(v, DOC_LIMITS.columns));
  take('colB', (v) => v === null || isIndex(v, DOC_LIMITS.columns));
  take('gain', (v) => isFiniteNum(v) && Math.abs(v) <= 1e15);
  take('offset', (v) => isFiniteNum(v) && Math.abs(v) <= 1e15);
  take('unit', (v) => oneOf(SIGNAL_UNITS, v));
  return out;
}

/** Plot choices checked against their allow-lists; a wrong field keeps `base`'s and is named. */
export function sanitizePlot(raw: unknown, base: PlotChoices = defaultPlot(), problems: string[] = [], at = 'plot'): PlotChoices {
  if (!isRecord(raw)) {
    if (raw !== undefined) problems.push(at);
    return { ...base };
  }
  const out: PlotChoices = { ...base };
  const take = <K extends keyof PlotChoices>(k: K, ok: (v: unknown) => boolean) => {
    if (raw[k] === undefined) return;
    if (ok(raw[k])) out[k] = raw[k] as PlotChoices[K];
    else problems.push(`${at}.${k}`);
  };
  const bool = (v: unknown) => typeof v === 'boolean';
  take('tab', (v) => oneOf(PLOT_TABS, v));
  take('yUnit', isYAxisUnit);
  take('scale', (v) => v === 'tone' || v === 'noise');
  take('xScale', (v) => v === 'linear' || v === 'log');
  take('theme', isPlotTheme);
  take('showMarkers', bool);
  take('showIdealFloor', bool);
  take('showNoiseFloor', bool);
  take('windowView', (v) => v === 'shape' || v === 'response');
  take('windowCompare', (v) => v === null || (isWindowKind(v) && v !== 'auto'));
  take('windowed', bool);
  take('windowAtF0', bool);
  take('compare', bool);
  return out;
}

function checkList<T>(raw: unknown, max: number, check: (v: unknown) => T | null, problems: string[], at: string): T[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    problems.push(at);
    return [];
  }
  if (raw.length > max) problems.push(`${at}: ${raw.length} > ${max}`);
  const out: T[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < Math.min(raw.length, max); i++) {
    const v = check(raw[i]);
    const id = v && (v as { id?: unknown }).id;
    if (v === null || (typeof id === 'string' && seen.has(id))) {
      problems.push(`${at}[${i}]`);
      continue;
    }
    if (typeof id === 'string') seen.add(id);
    out.push(v);
  }
  return out;
}

/** U3a: a bin grid (df > 0 and finite, 1 … 2^31 + 1 bins), else null. */
export function checkBinGrid(v: unknown): BinGrid | null {
  if (!isRecord(v) || !isFiniteNum(v.df) || !(v.df > 0) || !Number.isInteger(v.bins) || (v.bins as number) < 1 || (v.bins as number) > DOC_LIMITS.bins) return null;
  return { df: v.df, bins: v.bins as number };
}

/** A marker on a grid of `bins` bins: an id, an integer bin under `bins`, a name of at most 48 characters. */
export function checkMarker(v: unknown, bins: number = DOC_LIMITS.bins): Marker | null {
  if (!isRecord(v) || !isId(v.id) || !isIndex(v.bin, bins)) return null;
  const m: Marker = { id: v.id, bin: v.bin };
  if (v.name !== undefined) {
    const name = cleanText(v.name, DOC_LIMITS.label);
    if (name === null) return null;
    if (name.trim()) m.name = name;
  }
  return m;
}

/** Markers on `grid` (none without one: each is then named in `problems`); bad or repeated ones dropped and named. */
export function sanitizeMarkers(raw: unknown, grid: BinGrid | null, problems: string[] = [], max: number = DOC_LIMITS.markers): Marker[] {
  if (raw === undefined) return [];
  if (!grid) {
    if (!Array.isArray(raw) || raw.length) problems.push('markers');
    return [];
  }
  return checkList(raw, max, (v) => checkMarker(v, grid.bins), problems, 'markers');
}

/** Cursors on `grid`: a cursor that is not a bin of it is dropped and named; `active` 'a' unless 'b'. */
export function sanitizeCursors(raw: unknown, grid: BinGrid | null, problems: string[] = []): CursorsDoc {
  const out: CursorsDoc = { active: 'a' };
  if (raw === undefined) return out;
  if (!isRecord(raw)) {
    problems.push('cursors');
    return out;
  }
  if (raw.active === 'b') out.active = 'b';
  else if (raw.active !== 'a' && raw.active !== undefined) problems.push('cursors.active');
  for (const k of ['a', 'b'] as const) {
    const v = raw[k];
    if (v === undefined) continue;
    if (grid && isIndex(v, grid.bins)) out[k] = v;
    else problems.push(`cursors.${k}`);
  }
  return out;
}

const posOrNull = (v: unknown): v is number | null => v === null || (isFiniteNum(v) && v > 0);

export function checkDatasetMeta(v: unknown): DatasetMeta | null {
  if (!isRecord(v) || !isId(v.id) || !isRecord(v.defaults)) return null;
  const name = cleanText(v.name, DOC_LIMITS.name);
  if (name === null || typeof v.format !== 'string' || !/^[a-z0-9-]{1,24}$/.test(v.format)) return null;
  if (!isIndex(v.rows, DOC_LIMITS.rows) || !isIndex(v.columnCount, DOC_LIMITS.columns + 1) || !oneOf(SOURCES, v.source)) return null;
  if (v.presetId !== undefined && !oneOf(PRESET_IDS, v.presetId)) return null;
  const d = v.defaults;
  const band = d.band;
  const bandOk = band === null || (Array.isArray(band) && band.length === 2 && isFiniteNum(band[0]) && isFiniteNum(band[1]) && band[0] <= band[1]);
  if (
    !(d.timeCol === null || isIndex(d.timeCol, DOC_LIMITS.columns)) ||
    !isIndex(d.sigACol, DOC_LIMITS.columns) ||
    !(d.sigBCol === null || isIndex(d.sigBCol, DOC_LIMITS.columns)) ||
    !oneOf(SIGNAL_KINDS, d.kind) ||
    !posOrNull(d.fs) ||
    !posOrNull(d.fullScale) ||
    !(d.bits === null || (Number.isInteger(d.bits) && (d.bits as number) >= 1 && (d.bits as number) <= 64)) ||
    !bandOk ||
    !(Number.isInteger(d.interleaveChannels) && (d.interleaveChannels as number) >= 1 && (d.interleaveChannels as number) <= 64) ||
    typeof d.twoTone !== 'boolean' ||
    !oneOf(SIGNAL_UNITS, d.unitA)
  )
    return null;
  const meta: DatasetMeta = {
    id: v.id,
    name,
    format: v.format as WaveformFormat,
    rows: v.rows,
    columnCount: v.columnCount,
    source: v.source,
    defaults: {
      timeCol: d.timeCol as number | null,
      sigACol: d.sigACol as number,
      sigBCol: d.sigBCol as number | null,
      kind: d.kind as SignalKind,
      fs: d.fs as number | null,
      fullScale: d.fullScale as number | null,
      bits: d.bits as number | null,
      band: band === null ? null : [(band as number[])[0], (band as number[])[1]],
      interleaveChannels: d.interleaveChannels as number,
      twoTone: d.twoTone,
      unitA: d.unitA as SignalUnit,
    },
  };
  if (v.presetId !== undefined) meta.presetId = v.presetId as BuiltinPresetId;
  return meta;
}

export function sanitizeDatasets(raw: unknown, problems: string[] = []): DatasetsDoc {
  if (!isRecord(raw)) {
    if (raw !== undefined) problems.push('datasets');
    return { list: [], activeId: null, compareIds: [] };
  }
  const list = checkList(raw.list, DOC_LIMITS.datasets, checkDatasetMeta, problems, 'datasets.list');
  const ids = new Set(list.map((m) => m.id));
  let activeId: string | null = null;
  if (raw.activeId !== null && raw.activeId !== undefined) {
    if (typeof raw.activeId === 'string' && ids.has(raw.activeId)) activeId = raw.activeId;
    else problems.push('datasets.activeId');
  }
  if (activeId === null && list.length) activeId = list[list.length - 1].id;
  const compareIds: string[] = [];
  if (raw.compareIds !== undefined) {
    if (!Array.isArray(raw.compareIds)) problems.push('datasets.compareIds');
    else
      for (const id of raw.compareIds.slice(0, DOC_LIMITS.datasets))
        if (typeof id === 'string' && ids.has(id) && !compareIds.includes(id)) compareIds.push(id);
        else problems.push('datasets.compareIds');
  }
  return { list, activeId, compareIds };
}

function sanitizeOwned(raw: unknown, problems: string[]): (keyof Setup)[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    problems.push('owned');
    return [];
  }
  const out: (keyof Setup)[] = [];
  for (const k of raw.slice(0, SETUP_KEYS.length * 2))
    if (typeof k === 'string' && (SETUP_KEYS as string[]).includes(k)) {
      if (!out.includes(k as keyof Setup)) out.push(k as keyof Setup);
    } else problems.push('owned');
  return out;
}

function sanitizeFollowed(raw: unknown, problems: string[]): Followed {
  if (raw === undefined) return {};
  if (!isRecord(raw)) {
    problems.push('followed');
    return {};
  }
  const out: Followed = {};
  for (const k of ['fs', 'n'] as const) {
    const f = raw[k];
    if (f === undefined) continue;
    if (isRecord(f) && isFiniteNum(f.own) && f.own > 0) out[k] = { own: f.own };
    else problems.push(`followed.${k}`);
  }
  return out;
}

export function checkLimits(v: unknown): ViewLimits | null {
  if (!isRecord(v)) return null;
  const pair = (p: unknown): [number, number] | null | undefined => {
    if (p === null || p === undefined) return null;
    if (Array.isArray(p) && p.length === 2 && isFiniteNum(p[0]) && isFiniteNum(p[1]) && p[0] < p[1]) return [p[0], p[1]];
    return undefined;
  };
  const x = pair(v.x);
  const y = pair(v.y);
  return x === undefined || y === undefined ? null : { x, y };
}

export function sanitizeView(raw: unknown, problems: string[] = []): FftView {
  const view = defaultView();
  if (raw === undefined) return view;
  if (!isRecord(raw) || !isRecord(raw.limits)) {
    problems.push('view');
    return view;
  }
  for (const tab of Object.keys(raw.limits)) {
    const lim = checkLimits(raw.limits[tab]);
    if (oneOf(PLOT_TABS, tab) && lim) view.limits[tab] = lim;
    else problems.push(`view.limits.${tab.slice(0, 16)}`);
  }
  if (raw.legend !== undefined) {
    if (!isRecord(raw.legend)) problems.push('view.legend');
    else {
      const legend: Partial<Record<PlotTabId, LegendOffset>> = {};
      for (const tab of Object.keys(raw.legend)) {
        const o = raw.legend[tab];
        const ok = (v: unknown) => isFiniteNum(v) && Math.abs(v) <= LEGEND_OFFSET_MAX;
        if (oneOf(PLOT_TABS, tab) && isRecord(o) && ok(o.x) && ok(o.y)) legend[tab] = { x: o.x as number, y: o.y as number };
        else problems.push(`view.legend.${tab.slice(0, 16)}`);
      }
      if (Object.keys(legend).length) view.legend = legend;
    }
  }
  if (raw.hidden !== undefined) {
    if (!Array.isArray(raw.hidden)) problems.push('view.hidden');
    else {
      const hidden = [...new Set(raw.hidden.filter(isSeriesId))].slice(0, HIDDEN_MAX);
      if (hidden.length !== raw.hidden.length) problems.push('view.hidden');
      if (hidden.length) view.hidden = hidden;
    }
  }
  return view;
}

/**
 * U8c (D42): moved callouts read back (a session file): known tabs, figure marker ids (isLabelId), finite offsets within
 * LEGEND_OFFSET_MAX, at most LABELS_MAX a tab. Every dropped entry is named `labels.<tab>.<id>` (the first 16 a tab,
 * then `labels.<tab>.…`); undefined when nothing is kept.
 */
export function sanitizeLabels(raw: unknown, problems: string[] = []): FftLabels | undefined {
  if (raw === undefined) return undefined;
  const out: FftLabels = {};
  if (!isRecord(raw)) problems.push('labels');
  else
    for (const tab of Object.keys(raw)) {
      const rec = raw[tab];
      if (!oneOf(LABEL_TABS, tab) || !isRecord(rec)) {
        problems.push(`labels.${tab.slice(0, 16)}`);
        continue;
      }
      const kept: Record<string, LabelOffset> = {};
      let n = 0;
      let bad = 0;
      for (const id of Object.keys(rec)) {
        const v = rec[id];
        if (n < LABELS_MAX && isLabelId(id) && isLabelOffset(v)) {
          kept[id] = [v[0], v[1]];
          n++;
        } else if (bad++ < 16) problems.push(`labels.${tab}.${id.slice(0, 16)}`);
        else if (bad === 17) problems.push(`labels.${tab}.…`);
      }
      if (n) out[tab] = kept;
    }
  return Object.keys(out).length ? out : undefined;
}

/** A series id the view may hide: a figure's own trace id (letters, digits, `-`, `_`, `.`, `:`), at most 64 characters. */
export function isSeriesId(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= 64 && /^[A-Za-z0-9:._-]+$/.test(v);
}

export function sanitizeUi(raw: unknown, problems: string[] = []): FftUi {
  const ui = defaultUi();
  if (raw === undefined) return ui;
  if (!isRecord(raw)) {
    problems.push('ui');
    return ui;
  }
  if (raw.workspace !== undefined) {
    if (oneOf(WORKSPACES, raw.workspace)) ui.workspace = raw.workspace;
    else if (typeof raw.workspace !== 'string' || !LEGACY_WORKSPACES.includes(raw.workspace)) problems.push('ui.workspace');
  }
  if (raw.panels !== undefined) {
    if (!isRecord(raw.panels)) problems.push('ui.panels');
    else {
      let n = 0;
      for (const k of Object.keys(raw.panels)) {
        if (n >= DOC_LIMITS.panels) {
          problems.push('ui.panels');
          break;
        }
        if (isId(k) && typeof raw.panels[k] === 'boolean') {
          ui.panels[k] = raw.panels[k] as boolean;
          n++;
        } else problems.push('ui.panels');
      }
    }
  }
  return ui;
}

/**
 * A whole document read back (session, or anything else untrusted). The setup goes through the link's own
 * `sanitizeSetup` (via the `checkSetup` passed in, so settings.ts stays the one place for it); every field that was
 * dropped, reset or limited is named in `problems`, and the rest of the document is kept.
 */
export function sanitizeDoc(raw: unknown, checkSetup: (raw: unknown, problems: string[]) => Setup, problems: string[] = []): FftDoc {
  const doc = defaultDoc();
  if (!isRecord(raw)) {
    problems.push('doc');
    return doc;
  }
  const datasets = sanitizeDatasets(raw.datasets, problems);
  const binGrid = raw.binGrid === undefined || raw.binGrid === null ? null : checkBinGrid(raw.binGrid);
  if (binGrid === null && raw.binGrid !== undefined && raw.binGrid !== null) problems.push('binGrid');
  const markers = sanitizeMarkers(raw.markers, binGrid, problems);
  // U8c: a pinned marker's callout is kept only with its marker (a later pin may take its id).
  const labels = dropPinLabels(sanitizeLabels(raw.labels, problems), new Set(markers.map((m) => m.id)));
  return {
    setup: checkSetup(raw.setup, problems),
    owned: sanitizeOwned(raw.owned, problems),
    followed: sanitizeFollowed(raw.followed, problems),
    signal: sanitizeSignal(raw.signal, doc.signal, problems),
    plot: sanitizePlot(raw.plot, doc.plot, problems),
    markers,
    cursors: sanitizeCursors(raw.cursors, binGrid, problems),
    binGrid,
    datasets,
    strip: sanitizeStrip(raw.strip, problems),
    ...(labels ? { labels } : {}),
  };
}
