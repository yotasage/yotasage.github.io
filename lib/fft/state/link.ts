// U1a (P27, groundwork for X2): the settings link `#s=` carries everything but the samples: which data (a built-in
// signal's id, or a file's name and length), the signal, the setup, the plot choices, the shown tab's limits and the
// markers and cursors (U3a: bins of their grid, `marks`). Version 2 of the link; version 1 links (setup, Y unit, scale,
// X scale, theme) still decode. The text stays within 4 KiB: markers go first, then the cursors, then the file name is
// shortened, then the zoom, and what was left out is said.
// X2a (research notes-X2-research.md §3.3): version 3 adds to a file's data its size (`bytes`), a fingerprint of its
// samples (`fp`, ../data/fingerprint.ts) and how it was read (`fix`, checked by ../data/readFix.ts against `bytes`),
// the setup fields the visitor chose (`owned`, so an automatic choice stays automatic) and, when there is room, the
// headline strip (`strip`); `linkMatches` says whether an opened dataset is the one the link was made with. Every new
// field is checked; a bad one is dropped and named in `problems`. Versions 1 and 2 still decode.

import type { BuiltinPresetId } from '../data/presets';
import type { ReadFix } from '../data/open';
import { checkReadFix } from '../data/readFix';
import { sanitizeStrip, type StripDoc } from '../strip';
import type { PlotTabId, Setup, SignalDef } from '../types';
import { MAX_HASH_BYTES, checkSetup, decodeSettingsHash, fromBase64Url, parseGuardedJson } from './settings';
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
  sanitizeOwned,
  isFp,
  type BinGrid,
  type DatasetMeta,
  type CursorsDoc,
  type FftDoc,
  type Marker,
  type PlotChoices,
  type ViewLimits,
} from './doc';

export const LINK_VERSION = 3;
export const LINK_LIMITS = Object.freeze({ markers: 16, name: 120 });
const PRESET_IDS: readonly string[] = ['adc-12bit', 'non-coherent', 'variable-step', 'delta-sigma', 'two-tone', 'interleaved-4ch'];

/** Which data: a built-in example, or a file by its name and length (v3: its size, fingerprint and read options). */
export type LinkData = { preset: BuiltinPresetId } | { name: string; rows?: number; bytes?: number; fp?: string; fix?: ReadFix; src?: LinkSource };
/** X2c-1 (v3): the link's data was not a file: pasted text or data another tool sent (the page cannot match it). */
export type LinkSource = 'pasted' | 'received';

/** A link read back: the parts it held, checked. `samples: false` always (the page says the data is not in it). */
export interface DecodedLink {
  version: 1 | 2 | 3;
  setup: Setup;
  plot: Partial<PlotChoices>;
  signal?: SignalDef;
  data?: LinkData;
  view?: { tab: PlotTabId; limits: ViewLimits };
  /** U3a: the markers (at most 16) and cursors, bins of `grid`. */
  marks?: { grid: BinGrid; markers: Marker[]; cursors: CursorsDoc };
  /** X2a (v3): the setup fields the visitor chose; absent in v1 and v2 links (the page takes the non-default ones). */
  owned?: (keyof Setup)[];
  /** X2a (v3): the headline strip, when it fitted. */
  strip?: StripDoc;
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
  /** What did not fit in 4 KiB ("strip", "markers", "cursors", "name", "view"). */
  dropped: string[];
}

/** A `#s=` link of version 1, 2 or 3, checked; null when it is not one (never throws). */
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
  if (parsed.v !== 2 && parsed.v !== LINK_VERSION) return null;
  const v3 = parsed.v === 3;
  const problems: string[] = [];
  const out: DecodedLink = { version: v3 ? 3 : 2, setup: checkSetup(parsed.setup ?? {}, problems), plot: {}, samples: false, problems };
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
      const data: LinkData = Number.isInteger(d.rows) && (d.rows as number) >= 0 ? { name, rows: d.rows as number } : { name };
      if (v3) fileFields(d, data, problems);
      out.data = data;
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
  if (v3 && parsed.owned !== undefined) out.owned = sanitizeOwned(parsed.owned, problems);
  if (v3 && parsed.strip !== undefined) {
    const before = problems.length;
    const strip = sanitizeStrip(parsed.strip, problems);
    // A strip whose shape was wrong is left out (the page keeps its own), not swapped for the default.
    if (problems.length === before || problems[before] !== 'strip') out.strip = strip;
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

/** X2a: a v3 file's size, fingerprint and read options, each checked (the fix's raw settings against `bytes`). */
function fileFields(d: Record<string, unknown>, data: { bytes?: number; fp?: string; fix?: ReadFix; src?: LinkSource }, problems: string[]): void {
  if (d.src !== undefined) {
    if (d.src === 'pasted' || d.src === 'received') data.src = d.src;
    else problems.push('data.src');
  }
  if (d.bytes !== undefined) {
    if (Number.isInteger(d.bytes) && (d.bytes as number) >= 0 && (d.bytes as number) <= Number.MAX_SAFE_INTEGER) data.bytes = d.bytes as number;
    else problems.push('data.bytes');
  }
  if (d.fp !== undefined) {
    if (isFp(d.fp)) data.fp = d.fp;
    else problems.push('data.fp');
  }
  if (d.fix !== undefined) {
    const fix = checkReadFix(d.fix, data.bytes ?? 0);
    if (fix && Object.keys(fix).length) data.fix = fix;
    else if (!fix) problems.push('data.fix');
  }
}

/** How an opened dataset stands to the data a link names. */
export interface LinkMatch {
  /** 'same': the example, or the file's name with every size and fingerprint both have; 'name': the name only; 'other': not it. */
  kind: 'same' | 'name' | 'other';
  /** What differs when only the name matches ('rows', 'bytes', 'fp'), or 'name' when the link's name was shortened. */
  differs: ('name' | 'rows' | 'bytes' | 'fp')[];
}

/**
 * X2a: whether `meta` is the data `link` was made with. A file matches by name (a link that had to shorten it: by its
 * start, said in `differs`), then by rows, size and fingerprint where both the link and the dataset have them. A link
 * without data matches nothing.
 */
export function linkMatches(link: Pick<DecodedLink, 'data'>, meta: DatasetMeta): LinkMatch {
  const d = link.data;
  if (!d) return { kind: 'other', differs: [] };
  if ('preset' in d) return { kind: meta.source === 'preset' && meta.presetId === d.preset ? 'same' : 'other', differs: [] };
  const differs: LinkMatch['differs'] = [];
  if (meta.name !== d.name) {
    if (d.name.length < 8 || d.name.length >= meta.name.length || !meta.name.startsWith(d.name)) return { kind: 'other', differs: [] };
    differs.push('name');
  }
  if (d.rows !== undefined && d.rows !== meta.rows) differs.push('rows');
  if (d.bytes !== undefined && meta.bytes !== undefined && d.bytes !== meta.bytes) differs.push('bytes');
  if (d.fp !== undefined && meta.fp !== undefined && d.fp !== meta.fp) differs.push('fp');
  return { kind: differs.every((x) => x === 'name') ? 'same' : 'name', differs };
}

/**
 * The document a link gives (one undo entry, `fft.undo.link`): its setup, signal, plot choices and marks over the
 * current document; the datasets stay (which data the link meant is in `DecodedLink.data` for the page to say).
 */
export function docFromLink(doc: FftDoc, link: DecodedLink): Partial<FftDoc> {
  const out: Partial<FftDoc> = { setup: link.setup, plot: { ...doc.plot, ...link.plot } };
  if (link.signal) out.signal = link.signal;
  if (link.owned) out.owned = link.owned;
  if (link.strip) out.strip = link.strip;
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
