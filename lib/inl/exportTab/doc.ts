/**
 * E1 (D82): the Export tab's own state, `ExportDoc`, and its pure edits. Part of the tab's shell (D95):
 * framework-free, importing nothing of the rest of `lib/inl/` (a unit test reads its imports), only the plotter's
 * page setup (`ExportSetup`, unchanged) and types.
 *
 * A doc holds the figures (each with its own source, kind, options, code, view, trace looks, notes, title, axis
 * labels, legend, size override and in-batch flag), one look for the batch (the page setup and the look fields), the
 * files' choices, the saved presets and the selection. It never reads the Analyser: a figure copies what it needs once.
 *
 * Every edit is `applyEdit(doc, edit)`: a new doc, or the same object when the edit changes nothing or is refused
 * (bad name, unknown figure, a limit reached), so the page pushes history only on a real change. `editLabel` gives the
 * edit's undo label in the page's words (keys `inl.exp.undo.*`, as plotState.ts' `plotUndoLabel`). The checks here
 * (`readTraceLook`, `readView`, `readLegend`, …) are the ones forms.ts reads stored docs with.
 */
import { readParts, type FigurePart } from './parts';
import { editSetup, normalizeSetup, presetSetup, SETUP_LIMITS, type ExportPresetId, type ExportSetup } from '../../plotter/exportPresets';
import type { LineStyle, MarkerShape } from '../../plotter/types';
import { isPaletteId, type PaletteId } from './palettes';
import { chosenLook, lookPresetLook, LOOK_PRESET_IDS, type LookPresetId } from './presets';

// ── Limits and small checks ────────────────────────────────────────────────────────────────────────────────────

export const EXPORT_LIMITS = Object.freeze({
  figures: 64,
  presets: 32,
  /** Figure and preset names. */
  name: 160,
  /** A source's id and name (a log id or file name, as the worker's protocol allows). */
  source: 512,
  /** A figure's title and an axis label. */
  text: 300,
  labels: 32,
  options: 32,
  optionText: 160,
  traces: 64,
  panels: 16,
  /** A trace or panel id. */
  id: 160,
  notes: 64,
  noteChars: 4096,
  /** The file name pattern. */
  pattern: 200,
});

/** As frame.ts' `LOOK_RANGE` (the trace looks the charts accept). */
export const TRACE_RANGE = Object.freeze({ width: [0.5, 6], markerSize: [2, 12], opacity: [0.1, 1], label: 80 } as const);
export const LINE_STYLES: readonly LineStyle[] = ['solid', 'dashed', 'dotted', 'dashdot'];
export const MARKER_SHAPES: readonly MarkerShape[] = ['none', 'circle', 'square', 'triangle', 'diamond', 'cross'];

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
// C0 and C1 controls, and the line and paragraph separators (U+2028, U+2029, built from their codes).
const CONTROL = new RegExp(`[\\u0000-\\u001f\\u007f-\\u009f${String.fromCharCode(0x2028, 0x2029)}]`);
/** Text of 1 to `max` characters with no control characters. */
export const goodText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max && !CONTROL.test(v);
/** A name: as `goodText` and not only spaces. */
export const goodName = (v: unknown, max: number = EXPORT_LIMITS.name): v is string => goodText(v, max) && v.trim().length > 0;
const KIND = /^[a-z][a-z0-9-]{0,31}$/;
export const goodKind = (v: unknown): v is string => typeof v === 'string' && KIND.test(v);
const OPTION_KEY = /^[a-z][A-Za-z0-9]{0,31}$/;
const AXIS_KEY = /^[a-z][a-z0-9-]{0,15}\.[xy]$/;
const SHA = /^[0-9a-f]{64}$/;
const HEXC = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNC = /^(?:rgba?|hsla?)\([0-9.,%\s]{1,40}\)$/i;
/** A colour the charts and their SVG export may use: hex, or rgb()/hsl() with numbers only (as plotState.ts). */
export const goodColour = (v: unknown): v is string => typeof v === 'string' && (HEXC.test(v) || FUNC.test(v));
const inRange = (v: unknown, r: readonly [number, number]): v is number => typeof v === 'number' && Number.isFinite(v) && v >= r[0] && v <= r[1];
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

// ── Types ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** K19c (BL478): `theory`, the theory's figures, one fixed source (`THEORY_ID`) always there, no file needed. */
export type SourceKind = 'dac' | 'adc' | 'sweep' | 'settling' | 'theory';
export const SOURCE_KINDS: readonly SourceKind[] = ['dac', 'adc', 'sweep', 'settling', 'theory'];
/** K19c: the theory's source id and name (the same in every language, so links and sessions match it). */
export const THEORY_ID = 'theory';
/** The id of the differential pair's source. */
export const PAIR_ID = 'pair';

/** What a figure is drawn from: by id, with the log's name and SHA-256 kept so a session opened on other files can
 *  match it by name (forms.ts `matchFigures`). */
export interface SourceRef {
  kind: SourceKind;
  /** A log's id, `PAIR_ID`, or (K24c) a further pair's own id (lib/inl/pairId.ts). */
  id: string;
  name: string;
  /** Lower-case hex, or null when not known. */
  sha256: string | null;
}

/** One panel's ranges (absent or null: fitted to the data); structurally frame.ts' `PanelView`. */
export interface FigurePanelView {
  x?: readonly [number, number] | null;
  y?: readonly [number, number] | null;
}
/** Structurally frame.ts' `ChartView`. */
export interface FigureView {
  panels: Readonly<Record<string, FigurePanelView>>;
}
export const FIT_VIEW: FigureView = Object.freeze({ panels: Object.freeze({}) });

/** A trace's look; structurally frame.ts' `TraceStyle`. */
export interface TraceLook {
  hidden?: boolean;
  shown?: boolean;
  colour?: string;
  width?: number;
  dash?: LineStyle;
  marker?: MarkerShape;
  markerSize?: number;
  opacity?: number;
  label?: string;
}

export type Corner = 'tr' | 'tl' | 'br' | 'bl';
export type LegendSpot = 'auto' | Corner | 'outside-right' | 'below' | 'none';
export const LEGEND_SPOTS: readonly LegendSpot[] = ['auto', 'tr', 'tl', 'br', 'bl', 'outside-right', 'below', 'none'];
/** Where the legend sits: a named spot, or a free place as shares of the plot (legend.ts' `{ fx, fy }`). */
export type LegendPlace = LegendSpot | { fx: number; fy: number };
export interface LegendLook {
  place: LegendPlace;
  /** 1–6. */
  columns: number;
  /** A box around the legend. */
  frame: boolean;
}
export const DEFAULT_LEGEND: LegendLook = Object.freeze({ place: 'auto', columns: 1, frame: true });

/** An annotation, opaque to the shell: a plain JSON object with a `kind` (the provider checks it). */
export type FigureNote = Readonly<Record<string, unknown>> & { kind: string };

/** A figure's own size, over the page setup's. */
export interface FigureSize {
  widthPt: number;
  /** null: from the figure's aspect ratio. */
  heightPt: number | null;
}

/** A one-code chart's code: a code, or the code of the largest spread. */
export type FigureCode = number | 'spread';

export type OptionValue = string | number | boolean;

export interface ExportFigure {
  /** `f1`, `f2`, … unique in the doc. */
  id: string;
  name: string;
  /** A chart kind (catalog.ts). */
  kind: string;
  source: SourceRef;
  /** K27b (BL893): the two charts of a figure combined from the list (parts.ts; kind `combined`), `source` the first's. */
  parts?: readonly FigurePart[];
  /** The kind's own options (catalog.ts `OptionSpec`), read by the provider. */
  options: Readonly<Record<string, OptionValue>>;
  /** One-code kinds: the figure's own code; null elsewhere. */
  code: FigureCode | null;
  view: FigureView;
  /** Per trace id. */
  looks: Readonly<Record<string, TraceLook>>;
  notes: readonly FigureNote[];
  /** '' for none. */
  title: string;
  /** Axis labels by `<panel>.<x|y>`, over the chart's own. */
  labels: Readonly<Record<string, string>>;
  /** null: the look's legend. */
  legend: LegendLook | null;
  /** null: the page setup's size. */
  size: FigureSize | null;
  inBatch: boolean;
}

export type GridMode = 'auto' | 'none' | 'major' | 'both';
export type FrameMode = 'auto' | 'box' | 'axes' | 'none';
export type TickMode = 'auto' | 'in' | 'out';
export type Background = 'white' | 'none';
export const GRID_MODES: readonly GridMode[] = ['auto', 'none', 'major', 'both'];
export const FRAME_MODES: readonly FrameMode[] = ['auto', 'box', 'axes', 'none'];
export const TICK_MODES: readonly TickMode[] = ['auto', 'in', 'out'];
export const BACKGROUNDS: readonly Background[] = ['white', 'none'];
export const MARKER_SCALE: readonly [number, number] = [0.25, 4];

/** The look's own fields (not the page setup). `auto` everywhere gives today's drawing (D86). */
export interface LookFields {
  palette: PaletteId;
  grid: GridMode;
  frame: FrameMode;
  ticks: TickMode;
  /** Multiplies the markers' size. */
  markerScale: number;
  legend: LegendLook;
  background: Background;
}
export const LOOK_FIELDS: readonly (keyof LookFields)[] = ['palette', 'grid', 'frame', 'ticks', 'markerScale', 'legend', 'background'];

/** The look's choice: a look preset, a saved preset (`saved:<id>`) or `custom`. */
export type LookChoice = LookPresetId | 'custom' | `saved:${string}`;

export interface ExportLook extends LookFields {
  choice: LookChoice;
  /** The plotter's page setup (lib/plotter/exportPresets.ts), shared through `ys.plotter.exportSetup.v1` by the page. */
  setup: ExportSetup;
}

export interface SavedPreset extends LookFields {
  /** `p1`, `p2`, … */
  id: string;
  name: string;
  setup: ExportSetup;
}

export type FormatId = 'pdf' | 'svg' | 'png' | 'jpg' | 'python' | 'tikz' | 'csv';
export const FORMAT_IDS: readonly FormatId[] = ['pdf', 'svg', 'png', 'jpg', 'python', 'tikz', 'csv'];
export type ZipLayout = 'folders' | 'flat';
export type CsvShape = 'wide' | 'long';

export interface ExportFiles {
  /** Checked formats, in `FORMAT_IDS` order, at least one. */
  formats: readonly FormatId[];
  /** PNG and JPG DPI over the page setup's; null: the setup's. */
  dpi: number | null;
  /** 0.5–1. */
  jpgQuality: number;
  /** Points written inline in a TikZ or Python file before they go to a data file beside it. */
  embedPoints: number;
  /** names.ts tokens. */
  namePattern: string;
  zip: ZipLayout;
  csv: CsvShape;
}
export const FILES_RANGE = Object.freeze({ dpi: SETUP_LIMITS.dpi, jpgQuality: [0.5, 1] as const, embedPoints: [0, 1_000_000] as const });
export const DEFAULT_PATTERN = '{session}_{source}_{chart}';
export const DEFAULT_FILES: ExportFiles = Object.freeze({
  formats: Object.freeze(['pdf', 'png']) as readonly FormatId[],
  dpi: null,
  jpgQuality: 0.92,
  embedPoints: 20000,
  namePattern: DEFAULT_PATTERN,
  zip: 'folders',
  csv: 'wide',
});

export interface ExportDoc {
  figures: readonly ExportFigure[];
  look: ExportLook;
  files: ExportFiles;
  presets: readonly SavedPreset[];
  /** The selected figure's id, or null. */
  selected: string | null;
}

/** An empty doc with the look preset `screen` (As on screen) over `setup` (the shared page setup, when given). */
export function emptyDoc(setup?: ExportSetup): ExportDoc {
  const look: ExportLook = { ...lookPresetLook('screen'), choice: 'screen' };
  const withSetup = setup ? { ...look, setup: normalizeSetup(setup) } : look;
  return { figures: [], look: { ...withSetup, choice: chosenLook(withSetup, []) }, files: DEFAULT_FILES, presets: [], selected: null };
}

// ── Reading parts (shared with forms.ts) ───────────────────────────────────────────────────────────────────────

export function readSource(v: unknown): SourceRef | null {
  if (!isObj(v) || !(SOURCE_KINDS as readonly unknown[]).includes(v.kind) || !goodText(v.id, EXPORT_LIMITS.source) || !goodName(v.name, EXPORT_LIMITS.source)) return null;
  return { kind: v.kind as SourceKind, id: v.id, name: v.name, sha256: typeof v.sha256 === 'string' && SHA.test(v.sha256) ? v.sha256 : null };
}

/** A trace's look read back field by field: a bad field dropped, the good ones kept; null when none is left. */
export function readTraceLook(v: unknown): TraceLook | null {
  if (!isObj(v)) return null;
  const out: TraceLook = {};
  if (v.hidden === true) out.hidden = true;
  if (v.shown === true && !out.hidden) out.shown = true;
  if (goodColour(v.colour)) out.colour = v.colour;
  if (inRange(v.width, TRACE_RANGE.width)) out.width = v.width;
  if ((LINE_STYLES as readonly unknown[]).includes(v.dash)) out.dash = v.dash as LineStyle;
  if ((MARKER_SHAPES as readonly unknown[]).includes(v.marker)) out.marker = v.marker as MarkerShape;
  if (inRange(v.markerSize, TRACE_RANGE.markerSize)) out.markerSize = v.markerSize;
  if (inRange(v.opacity, TRACE_RANGE.opacity) && v.opacity !== 1) out.opacity = v.opacity;
  if (goodName(v.label, TRACE_RANGE.label)) out.label = v.label;
  return Object.keys(out).length ? out : null;
}

function readDomain(v: unknown): readonly [number, number] | null {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const [lo, hi] = v;
  return fin(lo) && fin(hi) && hi > lo ? [lo, hi] : null;
}

/** A view read back: panels with a good id and at least one good range (at most `EXPORT_LIMITS.panels`). */
export function readView(v: unknown): FigureView {
  if (!isObj(v) || !isObj(v.panels)) return FIT_VIEW;
  const panels: Record<string, FigurePanelView> = {};
  let n = 0;
  for (const [id, pv] of Object.entries(v.panels)) {
    if (n >= EXPORT_LIMITS.panels) break;
    if (!goodText(id, EXPORT_LIMITS.id) || !isObj(pv)) continue;
    const x = readDomain(pv.x);
    const y = readDomain(pv.y);
    if (!x && !y) continue;
    panels[id] = { ...(x ? { x } : {}), ...(y ? { y } : {}) };
    n++;
  }
  return n ? { panels } : FIT_VIEW;
}

export function readLooks(v: unknown): Record<string, TraceLook> {
  const out: Record<string, TraceLook> = {};
  if (!isObj(v)) return out;
  let n = 0;
  for (const [id, s] of Object.entries(v)) {
    if (n >= EXPORT_LIMITS.traces) break;
    const t = goodText(id, EXPORT_LIMITS.id) ? readTraceLook(s) : null;
    if (t) {
      out[id] = t;
      n++;
    }
  }
  return out;
}

export function readPlace(v: unknown): LegendPlace | null {
  if (typeof v === 'string') return (LEGEND_SPOTS as readonly string[]).includes(v) ? (v as LegendSpot) : null;
  if (!isObj(v)) return null;
  const share = (q: unknown): q is number => fin(q) && q >= 0 && q <= 1;
  return share(v.fx) && share(v.fy) ? { fx: v.fx, fy: v.fy } : null;
}

export function readLegend(v: unknown): LegendLook | null {
  if (!isObj(v)) return null;
  const place = readPlace(v.place);
  if (!place) return null;
  return { place, columns: Number.isInteger(v.columns) && (v.columns as number) >= 1 && (v.columns as number) <= 6 ? (v.columns as number) : 1, frame: v.frame !== false };
}

export function readOptions(v: unknown): Record<string, OptionValue> {
  const out: Record<string, OptionValue> = {};
  if (!isObj(v)) return out;
  let n = 0;
  for (const [k, x] of Object.entries(v)) {
    if (n >= EXPORT_LIMITS.options) break;
    if (!OPTION_KEY.test(k)) continue;
    if (typeof x === 'boolean' || fin(x) || (typeof x === 'string' && x.length <= EXPORT_LIMITS.optionText && !CONTROL.test(x))) {
      out[k] = x as OptionValue;
      n++;
    }
  }
  return out;
}

export function readLabels(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!isObj(v)) return out;
  let n = 0;
  for (const [k, x] of Object.entries(v)) {
    if (n >= EXPORT_LIMITS.labels) break;
    if (AXIS_KEY.test(k) && goodText(x, EXPORT_LIMITS.text)) {
      out[k] = x;
      n++;
    }
  }
  return out;
}

export function readSize(v: unknown): FigureSize | null {
  if (!isObj(v) || !fin(v.widthPt)) return null;
  const w = Math.min(SETUP_LIMITS.widthPt[1], Math.max(SETUP_LIMITS.widthPt[0], v.widthPt));
  const h = v.heightPt === null || v.heightPt === undefined ? null : fin(v.heightPt) ? Math.min(SETUP_LIMITS.heightPt[1], Math.max(SETUP_LIMITS.heightPt[0], v.heightPt)) : null;
  return { widthPt: w, heightPt: h };
}

export function readCode(v: unknown): FigureCode | null {
  return v === 'spread' ? 'spread' : Number.isInteger(v) && Math.abs(v as number) <= 2 ** 31 ? (v as number) : null;
}

/** An opaque note: a plain object with a good kind, at most `noteChars` as JSON. */
export function plainNote(v: unknown): FigureNote | null {
  if (!isObj(v) || !goodKind(v.kind)) return null;
  try {
    const text = JSON.stringify(v);
    return text.length <= EXPORT_LIMITS.noteChars ? (JSON.parse(text) as FigureNote) : null;
  } catch {
    return null;
  }
}

export function readNotes(v: unknown, readNote: (n: unknown) => FigureNote | null = plainNote): FigureNote[] {
  if (!Array.isArray(v)) return [];
  const out: FigureNote[] = [];
  for (const n of v) {
    if (out.length >= EXPORT_LIMITS.notes) break;
    const r = readNote(n);
    if (r) out.push(r);
  }
  return out;
}

export function readLookFields(v: unknown, base: LookFields): LookFields {
  const o = isObj(v) ? v : {};
  return {
    palette: isPaletteId(o.palette) ? o.palette : base.palette,
    grid: (GRID_MODES as readonly unknown[]).includes(o.grid) ? (o.grid as GridMode) : base.grid,
    frame: (FRAME_MODES as readonly unknown[]).includes(o.frame) ? (o.frame as FrameMode) : base.frame,
    ticks: (TICK_MODES as readonly unknown[]).includes(o.ticks) ? (o.ticks as TickMode) : base.ticks,
    markerScale: inRange(o.markerScale, MARKER_SCALE) ? o.markerScale : base.markerScale,
    legend: readLegend(o.legend) ?? base.legend,
    background: (BACKGROUNDS as readonly unknown[]).includes(o.background) ? (o.background as Background) : base.background,
  };
}

export function readFiles(v: unknown): ExportFiles {
  const o = isObj(v) ? v : {};
  const d = DEFAULT_FILES;
  const fm = Array.isArray(o.formats) ? FORMAT_IDS.filter((f) => (o.formats as unknown[]).includes(f)) : [];
  return {
    formats: fm.length ? fm : d.formats,
    dpi: o.dpi === null ? null : inRange(o.dpi, FILES_RANGE.dpi) ? Math.round(o.dpi) : d.dpi,
    jpgQuality: inRange(o.jpgQuality, FILES_RANGE.jpgQuality) ? o.jpgQuality : d.jpgQuality,
    embedPoints: inRange(o.embedPoints, FILES_RANGE.embedPoints) ? Math.round(o.embedPoints) : d.embedPoints,
    namePattern: goodText(o.namePattern, EXPORT_LIMITS.pattern) && o.namePattern.trim() ? o.namePattern : d.namePattern,
    zip: o.zip === 'flat' ? 'flat' : 'folders',
    csv: o.csv === 'long' ? 'long' : 'wide',
  };
}

// ── Helpers ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The next free id with `prefix` (`f`, `p`): one past the largest number used. */
export function nextId(prefix: string, used: readonly { id: string }[]): string {
  let max = 0;
  for (const u of used) {
    if (u.id.startsWith(prefix)) {
      const k = Number(u.id.slice(prefix.length));
      if (Number.isInteger(k) && k > max) max = k;
    }
  }
  return `${prefix}${max + 1}`;
}

/** A new figure from what the page knows (a kind, a source, a name; the rest from `init` or empty). */
export function newFigure(id: string, kind: string, source: SourceRef, name: string, init: Partial<Omit<ExportFigure, 'id' | 'kind' | 'source' | 'name'>> = {}): ExportFigure {
  const parts = init.parts ? readParts(init.parts) : null;
  return {
    id,
    name: name.trim().slice(0, EXPORT_LIMITS.name),
    kind,
    source,
    ...(parts ? { parts } : {}),
    options: readOptions(init.options),
    code: readCode(init.code),
    view: readView(init.view),
    looks: readLooks(init.looks),
    notes: readNotes(init.notes),
    title: goodText(init.title, EXPORT_LIMITS.text) ? init.title : '',
    labels: readLabels(init.labels),
    legend: init.legend ? readLegend(init.legend) : null,
    size: init.size ? readSize(init.size) : null,
    inBatch: init.inBatch !== false,
  };
}

const sameJson = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);
const lookFieldsOf = (l: LookFields): LookFields => ({ palette: l.palette, grid: l.grid, frame: l.frame, ticks: l.ticks, markerScale: l.markerScale, legend: l.legend, background: l.background });

// ── Edits ──────────────────────────────────────────────────────────────────────────────────────────────────────

export type ExportEdit =
  | { kind: 'add'; figure: Omit<ExportFigure, 'id'>; at?: number }
  | { kind: 'duplicate'; id: string }
  | { kind: 'remove'; id: string }
  | { kind: 'move'; id: string; to: number }
  | { kind: 'rename'; id: string; name: string }
  | { kind: 'options'; id: string; options: Readonly<Record<string, OptionValue>> }
  | { kind: 'code'; id: string; code: FigureCode | null }
  | { kind: 'view'; id: string; view: FigureView }
  | { kind: 'trace'; id: string; trace: string; look: TraceLook | null }
  | { kind: 'title'; id: string; title: string }
  | { kind: 'label'; id: string; axis: string; text: string | null }
  | { kind: 'legend'; id: string; legend: LegendLook | null }
  | { kind: 'size'; id: string; size: FigureSize | null }
  | { kind: 'inBatch'; id: string; on: boolean }
  | { kind: 'batchAll'; on: boolean }
  /** D84: a figure's kind-and-source copy replaced by a newer one (the Analyser's view), keeping its id and name. */
  | { kind: 'replace'; id: string; figure: Omit<ExportFigure, 'id' | 'name'> }
  | { kind: 'look'; patch: Partial<LookFields> }
  | { kind: 'setup'; patch: Partial<Omit<ExportSetup, 'preset'>> }
  | { kind: 'pagePreset'; preset: ExportPresetId }
  | { kind: 'lookPreset'; preset: LookPresetId | `saved:${string}` }
  | { kind: 'files'; patch: Partial<ExportFiles> }
  | { kind: 'savePreset'; name: string }
  | { kind: 'renamePreset'; id: string; name: string }
  | { kind: 'deletePreset'; id: string }
  | { kind: 'select'; id: string | null };

export type ExportEditKind = ExportEdit['kind'];

/** Edits the page does not put on the undo stack (the selection: undo restores it with the doc anyway). */
export const NOT_UNDONE: ReadonlySet<ExportEditKind> = new Set<ExportEditKind>(['select']);

function putFigure(doc: ExportDoc, id: string, f: (fig: ExportFigure) => ExportFigure | null): ExportDoc {
  const i = doc.figures.findIndex((x) => x.id === id);
  if (i < 0) return doc;
  const old = doc.figures[i];
  const next = f(old);
  if (!next || next === old || sameJson(next, old)) return doc;
  const figures = doc.figures.slice();
  figures[i] = next;
  return { ...doc, figures };
}

/** `look` with `choice` worked out again after an edit (a preset whose values it no longer has becomes Custom). */
function withChoice(doc: ExportDoc, look: ExportLook): ExportDoc {
  const next = { ...look, choice: chosenLook(look, doc.presets, doc.look.choice) };
  return sameJson(next, doc.look) ? doc : { ...doc, look: next };
}

/** `doc` with `e` applied, or `doc` itself when `e` changes nothing or is refused. */
export function applyEdit(doc: ExportDoc, e: ExportEdit): ExportDoc {
  switch (e.kind) {
    case 'add': {
      if (doc.figures.length >= EXPORT_LIMITS.figures || !goodName(e.figure.name) || !goodKind(e.figure.kind) || !readSource(e.figure.source)) return doc;
      const id = nextId('f', doc.figures);
      const { name, kind, source, ...rest } = e.figure;
      const fig = newFigure(id, kind, readSource(source)!, name, rest);
      const figures = doc.figures.slice();
      const at = e.at === undefined ? figures.length : Math.max(0, Math.min(figures.length, Math.floor(e.at)));
      figures.splice(at, 0, fig);
      return { ...doc, figures, selected: id };
    }
    case 'duplicate': {
      const i = doc.figures.findIndex((x) => x.id === e.id);
      if (i < 0 || doc.figures.length >= EXPORT_LIMITS.figures) return doc;
      const id = nextId('f', doc.figures);
      const src = doc.figures[i];
      const figures = doc.figures.slice();
      figures.splice(i + 1, 0, { ...src, id, name: copyName(src.name, doc.figures) });
      return { ...doc, figures, selected: id };
    }
    case 'remove': {
      const i = doc.figures.findIndex((x) => x.id === e.id);
      if (i < 0) return doc;
      const figures = doc.figures.filter((x) => x.id !== e.id);
      const selected = doc.selected !== e.id ? doc.selected : (figures[Math.min(i, figures.length - 1)]?.id ?? null);
      return { ...doc, figures, selected };
    }
    case 'move': {
      const i = doc.figures.findIndex((x) => x.id === e.id);
      if (i < 0 || !Number.isFinite(e.to)) return doc;
      const to = Math.max(0, Math.min(doc.figures.length - 1, Math.floor(e.to)));
      if (to === i) return doc;
      const figures = doc.figures.slice();
      const [f] = figures.splice(i, 1);
      figures.splice(to, 0, f);
      return { ...doc, figures };
    }
    case 'rename':
      return goodName(e.name) ? putFigure(doc, e.id, (f) => ({ ...f, name: e.name.trim() })) : doc;
    case 'options':
      return putFigure(doc, e.id, (f) => ({ ...f, options: readOptions(e.options) }));
    case 'code': {
      const code = e.code === null ? null : readCode(e.code);
      return e.code !== null && code === null ? doc : putFigure(doc, e.id, (f) => ({ ...f, code }));
    }
    case 'view':
      return putFigure(doc, e.id, (f) => ({ ...f, view: readView(e.view) }));
    case 'trace': {
      if (!goodText(e.trace, EXPORT_LIMITS.id)) return doc;
      return putFigure(doc, e.id, (f) => {
        const look = e.look ? readTraceLook(e.look) : null;
        if (e.look && !look) return null;
        const looks = { ...f.looks };
        if (look) {
          if (!(e.trace in looks) && Object.keys(looks).length >= EXPORT_LIMITS.traces) return null;
          looks[e.trace] = look;
        } else delete looks[e.trace];
        return { ...f, looks };
      });
    }
    case 'title': {
      const title = typeof e.title === 'string' ? e.title.trim() : '';
      return title && !goodText(title, EXPORT_LIMITS.text) ? doc : putFigure(doc, e.id, (f) => ({ ...f, title }));
    }
    case 'label': {
      if (!AXIS_KEY.test(e.axis)) return doc;
      const text = e.text === null ? null : e.text.trim();
      if (text && !goodText(text, EXPORT_LIMITS.text)) return doc;
      return putFigure(doc, e.id, (f) => {
        const labels = { ...f.labels };
        if (text) {
          if (!(e.axis in labels) && Object.keys(labels).length >= EXPORT_LIMITS.labels) return null;
          labels[e.axis] = text;
        } else delete labels[e.axis];
        return { ...f, labels };
      });
    }
    case 'legend': {
      const legend = e.legend === null ? null : readLegend(e.legend);
      return e.legend !== null && !legend ? doc : putFigure(doc, e.id, (f) => ({ ...f, legend }));
    }
    case 'size': {
      const size = e.size === null ? null : readSize(e.size);
      return e.size !== null && !size ? doc : putFigure(doc, e.id, (f) => ({ ...f, size }));
    }
    case 'inBatch':
      return putFigure(doc, e.id, (f) => ({ ...f, inBatch: !!e.on }));
    case 'batchAll': {
      if (doc.figures.every((f) => f.inBatch === !!e.on)) return doc;
      return { ...doc, figures: doc.figures.map((f) => (f.inBatch === !!e.on ? f : { ...f, inBatch: !!e.on })) };
    }
    case 'replace': {
      const src = readSource(e.figure.source);
      if (!src || !goodKind(e.figure.kind)) return doc;
      return putFigure(doc, e.id, (f) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { kind, source: _source, ...rest } = e.figure;
        return newFigure(f.id, kind, src, f.name, { ...rest, inBatch: f.inBatch });
      });
    }
    case 'look': {
      const fields = readLookFields({ ...lookFieldsOf(doc.look), ...e.patch }, doc.look);
      return withChoice(doc, { ...doc.look, ...fields });
    }
    case 'setup':
      return withChoice(doc, { ...doc.look, setup: editSetup(doc.look.setup, e.patch) });
    case 'pagePreset': {
      const setup: ExportSetup = e.preset === 'custom' ? { ...doc.look.setup, preset: 'custom' } : presetSetup(e.preset);
      return withChoice(doc, { ...doc.look, setup });
    }
    case 'lookPreset': {
      if (e.preset.startsWith('saved:')) {
        const p = doc.presets.find((x) => `saved:${x.id}` === e.preset);
        if (!p) return doc;
        const look: ExportLook = { ...lookFieldsOf(p), setup: p.setup, choice: e.preset };
        return sameJson(look, doc.look) ? doc : { ...doc, look };
      }
      if (!(LOOK_PRESET_IDS as readonly string[]).includes(e.preset)) return doc;
      const id = e.preset as LookPresetId;
      const look: ExportLook = { ...lookPresetLook(id, doc.look.setup), choice: id };
      return sameJson(look, doc.look) ? doc : { ...doc, look };
    }
    case 'files': {
      const files = readFiles({ ...doc.files, ...e.patch });
      return sameJson(files, doc.files) ? doc : { ...doc, files };
    }
    case 'savePreset': {
      if (!goodName(e.name) || doc.presets.length >= EXPORT_LIMITS.presets) return doc;
      const id = nextId('p', doc.presets);
      const preset: SavedPreset = { id, name: e.name.trim(), setup: doc.look.setup, ...lookFieldsOf(doc.look) };
      return { ...doc, presets: [...doc.presets, preset], look: { ...doc.look, choice: `saved:${id}` } };
    }
    case 'renamePreset': {
      const i = doc.presets.findIndex((p) => p.id === e.id);
      if (i < 0 || !goodName(e.name) || doc.presets[i].name === e.name.trim()) return doc;
      const presets = doc.presets.slice();
      presets[i] = { ...presets[i], name: e.name.trim() };
      return { ...doc, presets };
    }
    case 'deletePreset': {
      if (!doc.presets.some((p) => p.id === e.id)) return doc;
      const presets = doc.presets.filter((p) => p.id !== e.id);
      const look = doc.look.choice === `saved:${e.id}` ? { ...doc.look, choice: chosenLook(doc.look, presets) } : doc.look;
      return { ...doc, presets, look };
    }
    case 'select':
      return e.id === doc.selected || (e.id !== null && !doc.figures.some((f) => f.id === e.id)) ? doc : { ...doc, selected: e.id };
  }
}

/** `name (copy)`, `name (copy 2)`, … the first not used, within the name limit. */
function copyName(name: string, figures: readonly ExportFigure[]): string {
  const used = new Set(figures.map((f) => f.name));
  for (let k = 1; ; k++) {
    const tail = k === 1 ? ' (copy)' : ` (copy ${k})`;
    const n = name.slice(0, EXPORT_LIMITS.name - tail.length) + tail;
    if (!used.has(n)) return n;
  }
}

// ── Undo labels ────────────────────────────────────────────────────────────────────────────────────────────────

/** The words, as the page's `t`. */
export type ExportWords = (key: string, vars?: Record<string, string | number>) => string;

/** Each edit's undo label key (`inl.exp.undo.<kind>`, E5b adds the words); `look` by field, `inBatch` by on/off. */
export const UNDO_KEYS: Readonly<Record<string, string>> = Object.freeze({
  add: 'inl.exp.undo.add',
  duplicate: 'inl.exp.undo.duplicate',
  remove: 'inl.exp.undo.remove',
  move: 'inl.exp.undo.move',
  rename: 'inl.exp.undo.rename',
  options: 'inl.exp.undo.options',
  code: 'inl.exp.undo.code',
  codeSpread: 'inl.exp.undo.codeSpread',
  view: 'inl.exp.undo.view',
  trace: 'inl.exp.undo.trace',
  title: 'inl.exp.undo.title',
  label: 'inl.exp.undo.label',
  legend: 'inl.exp.undo.legend',
  size: 'inl.exp.undo.size',
  batchOn: 'inl.exp.undo.batchOn',
  batchOff: 'inl.exp.undo.batchOff',
  batchAllOn: 'inl.exp.undo.batchAllOn',
  batchAllOff: 'inl.exp.undo.batchAllOff',
  replace: 'inl.exp.undo.replace',
  palette: 'inl.exp.undo.palette',
  look: 'inl.exp.undo.look',
  setup: 'inl.exp.undo.setup',
  pagePreset: 'inl.exp.undo.pagePreset',
  lookPreset: 'inl.exp.undo.lookPreset',
  files: 'inl.exp.undo.files',
  savePreset: 'inl.exp.undo.savePreset',
  renamePreset: 'inl.exp.undo.renamePreset',
  deletePreset: 'inl.exp.undo.deletePreset',
  select: 'inl.exp.undo.select',
});

/** The words keys names are looked up with: palettes `inl.exp.palette.<id>`, look fields `inl.exp.look.<field>`,
 *  look presets `inl.exp.preset.<id>`, page presets the plotter's `plotter.export.preset.<id>`. */
export const NAME_KEYS = Object.freeze({ palette: 'inl.exp.palette.', lookField: 'inl.exp.look.', lookPreset: 'inl.exp.preset.', pagePreset: 'plotter.export.preset.' });

/** `e`'s undo label in the page's words, with the names as they were in `before` (the doc the edit applied to). */
export function editLabel(e: ExportEdit, before: ExportDoc, t: ExportWords): string {
  const fig = 'id' in e && typeof e.id === 'string' ? before.figures.find((f) => f.id === e.id) : undefined;
  const name = fig?.name ?? '';
  switch (e.kind) {
    case 'add':
      return t(UNDO_KEYS.add, { name: e.figure.name });
    case 'duplicate':
    case 'remove':
    case 'options':
    case 'view':
    case 'title':
    case 'legend':
    case 'size':
    case 'replace':
      return t(UNDO_KEYS[e.kind], { name });
    case 'move':
      return t(UNDO_KEYS.move, { name, to: Math.max(0, Math.floor(e.to)) + 1 });
    case 'rename':
      return t(UNDO_KEYS.rename, { name, to: e.name.trim() });
    case 'code':
      return e.code === 'spread' ? t(UNDO_KEYS.codeSpread, { name }) : t(UNDO_KEYS.code, { name, code: e.code === null ? '–' : e.code });
    case 'trace':
      return t(UNDO_KEYS.trace, { name, trace: fig?.looks[e.trace]?.label ?? e.look?.label ?? e.trace });
    case 'label':
      return t(UNDO_KEYS.label, { name, axis: e.axis });
    case 'inBatch':
      return t(e.on ? UNDO_KEYS.batchOn : UNDO_KEYS.batchOff, { name });
    case 'batchAll':
      return t(e.on ? UNDO_KEYS.batchAllOn : UNDO_KEYS.batchAllOff);
    case 'look': {
      const keys = Object.keys(e.patch) as (keyof LookFields)[];
      if (keys.length === 1 && keys[0] === 'palette' && e.patch.palette) return t(UNDO_KEYS.palette, { palette: t(NAME_KEYS.palette + e.patch.palette) });
      return t(UNDO_KEYS.look, { field: keys.length === 1 ? t(NAME_KEYS.lookField + keys[0]) : keys.map((k) => t(NAME_KEYS.lookField + k)).join(', ') });
    }
    case 'setup':
      return t(UNDO_KEYS.setup);
    case 'pagePreset':
      return t(UNDO_KEYS.pagePreset, { preset: t(NAME_KEYS.pagePreset + e.preset) });
    case 'lookPreset': {
      const saved = e.preset.startsWith('saved:') ? before.presets.find((p) => `saved:${p.id}` === e.preset)?.name : undefined;
      return t(UNDO_KEYS.lookPreset, { preset: saved ?? t(NAME_KEYS.lookPreset + e.preset) });
    }
    case 'files':
      return t(UNDO_KEYS.files);
    case 'savePreset':
      return t(UNDO_KEYS.savePreset, { name: e.name.trim() });
    case 'renamePreset':
      return t(UNDO_KEYS.renamePreset, { name: before.presets.find((p) => p.id === e.id)?.name ?? '', to: e.name.trim() });
    case 'deletePreset':
      return t(UNDO_KEYS.deletePreset, { name: before.presets.find((p) => p.id === e.id)?.name ?? '' });
    case 'select':
      return t(UNDO_KEYS.select, { name });
  }
}

/** The figure of `id`, or undefined. */
export const figureOf = (doc: ExportDoc, id: string | null): ExportFigure | undefined => (id === null ? undefined : doc.figures.find((f) => f.id === id));

/** The figures checked for the batch, in list order. */
export const batchOf = (doc: ExportDoc): ExportFigure[] => doc.figures.filter((f) => f.inBatch);

/** A figure of `kind` drawn from `source` (by kind and id), for D84's "select the existing one instead". */
export const figureLike = (doc: ExportDoc, kind: string, source: Pick<SourceRef, 'kind' | 'id'>): ExportFigure | undefined =>
  doc.figures.find((f) => f.kind === kind && f.source.kind === source.kind && f.source.id === source.id);

/** The look fields of a look (without the choice and setup). */
export { lookFieldsOf };
