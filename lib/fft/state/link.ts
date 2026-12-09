// U1a (P27, groundwork for X2): the settings link `#s=` carries everything but the samples: which data (a built-in
// signal's id, or a file's name and length), the signal, the setup, the plot choices, the shown tab's limits and the
// markers and cursors (U3a: bins of their grid, `marks`). Version 2 of the link; version 1 links (setup, Y unit, scale,
// X scale, theme) still decode. The text stays within 4 KiB: markers go first, then the cursors, then the file name is
// shortened, then the zoom, and what was left out is said.

import type { BuiltinPresetId } from '../data/presets';
import type { PlotTabId, Setup, SignalDef } from '../types';
import { createDefaultSetup } from '../metrics/setupDefaults';
import { MAX_HASH_BYTES, checkSetup, decodeSettingsHash, fromBase64Url, parseGuardedJson, toBase64Url } from './settings';
import {
  PLOT_TABS,
  checkLimits,
  cleanText,
  isRecord,
  legacyWorkspace,
  checkBinGrid,
  dropPinLabels,
  sanitizeCursors,
  sanitizeMarkers,
  sanitizePlot,
  sanitizeSignal,
  type BinGrid,
  type CursorsDoc,
  type FftDoc,
  type FftView,
  type Marker,
  type PlotChoices,
  type ViewLimits,
} from './doc';

export const LINK_VERSION = 2;
export const LINK_LIMITS = Object.freeze({ markers: 16, name: 120 });
const PRESET_IDS: readonly string[] = ['adc-12bit', 'non-coherent', 'variable-step', 'delta-sigma', 'two-tone', 'interleaved-4ch'];

export type LinkData = { preset: BuiltinPresetId } | { name: string; rows?: number };

/** A link read back: the parts it held, checked. `samples: false` always (the page says the data is not in it). */
export interface DecodedLink {
  version: 1 | 2;
  setup: Setup;
  plot: Partial<PlotChoices>;
  signal?: SignalDef;
  data?: LinkData;
  view?: { tab: PlotTabId; limits: ViewLimits };
  /** U3a: the markers (at most 16) and cursors, bins of `grid`. */
  marks?: { grid: BinGrid; markers: Marker[]; cursors: CursorsDoc };
  samples: false;
  /** Fields of the link that were dropped or reset. */
  problems: string[];
  /** U1c-3a: a link naming the old Compare workspace: the overlays on and the Compare dock tab opened. */
  openCompare?: true;
  /** U1c-3b: a link naming the old Theory workspace: the Theory tab opened (U7, D40). */
  openTheory?: true;
}

export interface EncodedLink {
  hash: string;
  /** What did not fit in 4 KiB ("markers", "cursors", "name", "view"). */
  dropped: string[];
}

function setupDiff(setup: Setup): Partial<Setup> {
  const base = createDefaultSetup() as unknown as Record<string, unknown>;
  const cur = setup as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(cur)) if (JSON.stringify(cur[k]) !== JSON.stringify(base[k])) out[k] = cur[k];
  return out as Partial<Setup>;
}

/** The link of a document and view: `#s=` and base64url JSON, at most 4 KiB. */
export function encodeLink(doc: FftDoc, view?: FftView): EncodedLink {
  const active = doc.datasets.list.find((m) => m.id === doc.datasets.activeId);
  let data: LinkData | undefined;
  if (active?.source === 'preset' && active.presetId) data = { preset: active.presetId };
  else if (active) data = { name: active.name.slice(0, LINK_LIMITS.name), rows: active.rows };
  const limits = view?.limits[doc.plot.tab];
  const payload: Record<string, unknown> = {
    v: LINK_VERSION,
    setup: setupDiff(doc.setup),
    signal: doc.signal,
    plot: doc.plot,
    ...(data ? { data } : {}),
    ...(limits ? { view: { tab: doc.plot.tab, x: limits.x, y: limits.y } } : {}),
  };
  const placed = doc.cursors.a !== undefined || doc.cursors.b !== undefined;
  if (doc.binGrid && (doc.markers.length || placed)) {
    payload.marks = {
      grid: doc.binGrid,
      ...(doc.markers.length ? { markers: doc.markers.slice(0, LINK_LIMITS.markers) } : {}),
      ...(placed ? { cursors: doc.cursors } : {}),
    };
  }
  const dropped: string[] = [];
  if (doc.markers.length > LINK_LIMITS.markers) dropped.push('markers');
  const enc = () => toBase64Url(JSON.stringify(payload));
  let text = enc();
  while (text.length + 3 > MAX_HASH_BYTES) {
    const marks = payload.marks as { markers?: Marker[]; cursors?: CursorsDoc } | undefined;
    const d = payload.data as { name?: string } | undefined;
    if (marks?.markers?.length) {
      marks.markers = marks.markers.slice(0, Math.floor(marks.markers.length / 2));
      if (!marks.markers.length) delete marks.markers;
      if (!dropped.includes('markers')) dropped.push('markers');
      if (!marks.markers && !marks.cursors) delete payload.marks;
    } else if (marks?.cursors) {
      delete payload.marks;
      dropped.push('cursors');
    } else if (d?.name && d.name.length > 8) {
      payload.data = { ...d, name: d.name.slice(0, Math.floor(d.name.length / 2)) };
      if (!dropped.includes('name')) dropped.push('name');
    } else if (payload.view) {
      delete payload.view;
      dropped.push('view');
    } else throw new Error('The settings do not fit in a 4 KiB link.');
    text = enc();
  }
  return { hash: `#s=${text}`, dropped };
}

/** A `#s=` link of version 1 or 2, checked; null when it is not one (never throws). */
export function decodeLink(hash: string): DecodedLink | null {
  if (!hash) return null;
  const trimmed = hash.startsWith('#') ? hash.slice(1) : hash;
  const match = trimmed.match(/(?:^|&)s=([A-Za-z0-9_-]+)/);
  if (!match || match[1].length > MAX_HASH_BYTES) return null;
  let parsed: unknown;
  try {
    const json = fromBase64Url(match[1]);
    if (json.length > MAX_HASH_BYTES * 2) return null;
    parsed = parseGuardedJson(json);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  if (parsed.v === 1) {
    const v1 = decodeSettingsHash(hash);
    if (!v1) return null;
    const plot: Partial<PlotChoices> = {};
    if (v1.yUnit) plot.yUnit = v1.yUnit;
    if (v1.scale) plot.scale = v1.scale;
    if (v1.xScale) plot.xScale = v1.xScale;
    if (v1.plotTheme) plot.theme = v1.plotTheme;
    return { version: 1, setup: v1.setup as Setup, plot, samples: false, problems: [] };
  }
  if (parsed.v !== LINK_VERSION) return null;
  const problems: string[] = [];
  const out: DecodedLink = { version: 2, setup: checkSetup(parsed.setup ?? {}, problems), plot: {}, samples: false, problems };
  if (parsed.plot !== undefined) {
    const full = sanitizePlot(parsed.plot, undefined, problems);
    const raw = isRecord(parsed.plot) ? parsed.plot : {};
    const plot = out.plot as Record<string, unknown>;
    for (const k of Object.keys(full) as (keyof PlotChoices)[]) if (raw[k] !== undefined && !problems.includes(`plot.${k}`)) plot[k] = full[k];
  }
  if (parsed.signal !== undefined) out.signal = sanitizeSignal(parsed.signal, undefined, problems);
  const d = parsed.data;
  if (d !== undefined) {
    if (isRecord(d) && typeof d.preset === 'string' && PRESET_IDS.includes(d.preset)) out.data = { preset: d.preset as BuiltinPresetId };
    else if (isRecord(d) && typeof d.name === 'string') {
      const name = cleanText(d.name, LINK_LIMITS.name) ?? '';
      out.data = Number.isInteger(d.rows) && (d.rows as number) >= 0 ? { name, rows: d.rows as number } : { name };
    } else problems.push('data');
  }
  if (parsed.view !== undefined) {
    const v = parsed.view;
    const lim = isRecord(v) ? checkLimits(v) : null;
    if (isRecord(v) && typeof v.tab === 'string' && (PLOT_TABS as readonly string[]).includes(v.tab) && lim) out.view = { tab: v.tab as PlotTabId, limits: lim };
    else problems.push('view');
  }
  if (parsed.marks !== undefined) {
    const m = parsed.marks;
    const grid = isRecord(m) ? checkBinGrid(m.grid) : null;
    if (isRecord(m) && grid) {
      const markers = sanitizeMarkers(m.markers, grid, problems, LINK_LIMITS.markers);
      const cursors = sanitizeCursors(m.cursors, grid, problems);
      out.marks = { grid, markers, cursors };
    } else problems.push('marks');
  }
  // U1c-3a, U1c-3b (D22): Compare, Examples and Theory were workspaces; a link that names one opens the Analyzer, with
  // the overlays on for Compare and the Theory panel for Theory (v2 never wrote the field: only hand-made links have it).
  const old = legacyWorkspace(parsed.workspace);
  if (old.openCompare) {
    out.plot.compare = true;
    out.openCompare = true;
  }
  if (old.openTheory) out.openTheory = true;
  return out;
}

/**
 * The document a link gives (one undo entry, `fft.undo.link`): its setup, signal, plot choices and marks over the
 * current document; the datasets stay (which data the link meant is in `DecodedLink.data` for the page to say).
 */
export function docFromLink(doc: FftDoc, link: DecodedLink): Partial<FftDoc> {
  const out: Partial<FftDoc> = { setup: link.setup, plot: { ...doc.plot, ...link.plot } };
  if (link.signal) out.signal = link.signal;
  if (link.marks) {
    out.markers = link.marks.markers;
    out.cursors = link.marks.cursors;
    out.binGrid = link.marks.grid;
    // U8c (D42): the link holds no callout places; the pinned markers' ones go with the markers it replaces.
    if (doc.labels) {
      const labels = dropPinLabels(doc.labels, new Set());
      if (labels !== doc.labels) out.labels = labels;
    }
  }
  return out;
}
