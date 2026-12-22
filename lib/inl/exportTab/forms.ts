/**
 * E1 (D82): the Export doc's two stored forms.
 * - The session file's optional `export` (`exportJson` / `readExport`): the whole doc (figures, look, files, saved
 *   presets, selection). The page puts it into session.ts' file (E5b); session.ts' 256 kB cap holds it.
 * - The kept settings `inl.export.v1` in `localStorage` (`keptText` / `parseKept`, `loadKept` / `saveKept`): the look,
 *   the files' choices, the saved presets and the figure list, which a later visit matches to its sources by kind and
 *   name (`matchFigures`; figures left unmatched keep their old source and are named, for the page to mark).
 * Reading is lenient and checks every field: a figure without a good id, name, known kind or source, or past the 64th,
 * is dropped; a bad optional field is reset; a bad preset is dropped; each drop is named in `dropped` (a path), and
 * nothing is ever thrown. Writing goes through the same reading, so what is written reads back the same.
 * Part of the tab's shell (D95).
 */
import { normalizeSetup } from '../../plotter/exportPresets';
import { isCatalogKind } from './catalog';
import {
  emptyDoc, EXPORT_LIMITS, goodKind, goodName, goodText, isObj, plainNote, readCode, readFiles, readLabels, readLegend, readLookFields,
  readLooks, readNotes, readOptions, readSize, readSource, readView,
  type ExportDoc, type ExportFigure, type ExportFiles, type ExportLook, type FigureNote, type LookChoice, type SavedPreset, type SourceRef,
} from './doc';
import { readParts } from './parts';
import { chosenLook, isLookPresetId } from './presets';

export const EXPORT_FORM_V = 1;
export const KEPT_KEY = 'inl.export.v1';
/** The kept text's cap (localStorage is small and shared). */
export const KEPT_MAX_CHARS = 200_000;

export interface ReadOptions {
  /** The provider's note reader (default: any plain object with a kind). */
  readNote?: (n: unknown) => FigureNote | null;
  /** The kinds a figure may have (default: the catalogue's). */
  isKind?: (k: string) => boolean;
}

const FIG_ID = /^f[1-9][0-9]{0,5}$/;
const PRESET_ID = /^p[1-9][0-9]{0,5}$/;

function readFigure(v: unknown, path: string, opt: ReadOptions, dropped: string[]): ExportFigure | null {
  if (!isObj(v)) {
    dropped.push(path);
    return null;
  }
  const isKind = opt.isKind ?? isCatalogKind;
  if (typeof v.id !== 'string' || !FIG_ID.test(v.id)) {
    dropped.push(`${path}.id`);
    return null;
  }
  if (!goodName(v.name)) {
    dropped.push(`${path}.name`);
    return null;
  }
  if (!goodKind(v.kind) || !isKind(v.kind)) {
    dropped.push(`${path}.kind`);
    return null;
  }
  const source = readSource(v.source);
  if (!source) {
    dropped.push(`${path}.source`);
    return null;
  }
  // K27b (BL593): a combined figure needs its two charts.
  const parts = v.kind === 'combined' ? readParts(v.parts) : null;
  if (v.kind === 'combined' && !parts?.every((p) => isKind(p.kind) && p.kind !== 'combined')) {
    dropped.push(`${path}.parts`);
    return null;
  }
  const fig: ExportFigure = {
    id: v.id,
    name: v.name.trim(),
    kind: v.kind,
    source,
    ...(parts ? { parts } : {}),
    options: readOptions(v.options),
    code: readCode(v.code),
    view: readView(v.view),
    looks: readLooks(v.looks),
    notes: readNotes(v.notes, opt.readNote ?? plainNote),
    title: goodText(v.title, EXPORT_LIMITS.text) ? v.title : '',
    labels: readLabels(v.labels),
    legend: v.legend === null || v.legend === undefined ? null : readLegend(v.legend),
    size: v.size === null || v.size === undefined ? null : readSize(v.size),
    inBatch: v.inBatch !== false,
  };
  if (v.title !== undefined && v.title !== '' && !fig.title) dropped.push(`${path}.title`);
  if (v.legend !== undefined && v.legend !== null && !fig.legend) dropped.push(`${path}.legend`);
  if (v.code !== undefined && v.code !== null && fig.code === null) dropped.push(`${path}.code`);
  return fig;
}

function readFigures(v: unknown, path: string, opt: ReadOptions, dropped: string[]): ExportFigure[] {
  const out: ExportFigure[] = [];
  if (v === undefined) return out;
  if (!Array.isArray(v)) { dropped.push(path); return out; }
  const ids = new Set<string>();
  for (let i = 0; i < v.length; i++) {
    if (out.length >= EXPORT_LIMITS.figures) {
      dropped.push(`${path}[${i}…]`);
      break;
    }
    const f = readFigure(v[i], `${path}[${i}]`, opt, dropped);
    if (!f) continue;
    if (ids.has(f.id)) {
      dropped.push(`${path}[${i}].id`);
      continue;
    }
    ids.add(f.id);
    out.push(f);
  }
  return out;
}

function readPresets(v: unknown, path: string, dropped: string[]): SavedPreset[] {
  const out: SavedPreset[] = [];
  if (v === undefined) return out;
  if (!Array.isArray(v)) { dropped.push(path); return out; }
  const base = emptyDoc().look;
  for (let i = 0; i < v.length; i++) {
    if (out.length >= EXPORT_LIMITS.presets) {
      dropped.push(`${path}[${i}…]`);
      break;
    }
    const p = v[i];
    if (!isObj(p) || typeof p.id !== 'string' || !PRESET_ID.test(p.id) || out.some((q) => q.id === p.id) || !goodName(p.name) || !isObj(p.setup)) {
      dropped.push(`${path}[${i}]`);
      continue;
    }
    out.push({ id: p.id, name: p.name.trim(), setup: normalizeSetup(p.setup), ...readLookFields(p, base) });
  }
  return out;
}

function readLook(v: unknown, presets: readonly SavedPreset[]): ExportLook {
  const base = emptyDoc().look;
  if (!isObj(v)) return base;
  const fields = readLookFields(v, base);
  const setup = isObj(v.setup) ? normalizeSetup(v.setup) : base.setup;
  const prev = typeof v.choice === 'string' && (isLookPresetId(v.choice) || v.choice === 'custom' || /^saved:p[1-9][0-9]{0,5}$/.test(v.choice)) ? (v.choice as LookChoice) : undefined;
  const look = { ...fields, setup };
  return { ...look, choice: chosenLook(look, presets, prev) };
}

/** A session's `export` field read back, or null when there is none or it is not an object of version 1. */
export function readExport(v: unknown, opt: ReadOptions = {}): { doc: ExportDoc; dropped: string[] } | null {
  if (!isObj(v) || v.v !== EXPORT_FORM_V) return null;
  const dropped: string[] = [];
  const presets = readPresets(v.presets, 'export.presets', dropped);
  const figures = readFigures(v.figures, 'export.figures', opt, dropped);
  const selected = typeof v.selected === 'string' && figures.some((f) => f.id === v.selected) ? v.selected : (figures[0]?.id ?? null);
  return { doc: { figures, look: readLook(v.look, presets), files: readFiles(v.files), presets, selected }, dropped };
}

export interface ExportJson {
  v: typeof EXPORT_FORM_V;
  figures: ExportFigure[];
  look: ExportLook;
  files: ExportFiles;
  presets: SavedPreset[];
  selected: string | null;
}

/** The session's `export` field of `doc` (checked as it is read back, so it always reads back the same). */
export function exportJson(doc: ExportDoc, opt: ReadOptions = {}): ExportJson {
  const raw = JSON.parse(JSON.stringify({ v: EXPORT_FORM_V, figures: doc.figures, look: doc.look, files: doc.files, presets: doc.presets, selected: doc.selected }));
  const r = readExport(raw, opt)!;
  return { v: EXPORT_FORM_V, figures: r.doc.figures.slice(), look: r.doc.look, files: r.doc.files, presets: r.doc.presets.slice(), selected: r.doc.selected };
}

// ── Kept settings ──────────────────────────────────────────────────────────────────────────────────────────────

export interface Kept {
  look: ExportLook;
  files: ExportFiles;
  presets: SavedPreset[];
  /** The figure list as last left, with the sources it was drawn from (matched again by `matchFigures`). */
  figures: ExportFigure[];
}

/** The kept text of `doc`; figures from the end are left out while it would pass `KEPT_MAX_CHARS`. */
export function keptText(doc: ExportDoc, opt: ReadOptions = {}): string {
  const j = exportJson(doc, opt);
  const out = { v: EXPORT_FORM_V, look: j.look, files: j.files, presets: j.presets, figures: j.figures };
  let text = JSON.stringify(out);
  while (text.length > KEPT_MAX_CHARS && out.figures.length) {
    out.figures = out.figures.slice(0, Math.max(0, Math.floor(out.figures.length * Math.min(0.9, KEPT_MAX_CHARS / text.length))));
    text = JSON.stringify(out);
  }
  return text.length > KEPT_MAX_CHARS ? JSON.stringify({ v: EXPORT_FORM_V, look: j.look, files: j.files, presets: [], figures: [] }) : text;
}

/** The kept text read back (null when absent, too long, not JSON or not version 1), with what was dropped. */
export function parseKept(text: string | null, opt: ReadOptions = {}): (Kept & { dropped: string[] }) | null {
  if (typeof text !== 'string' || text.length > KEPT_MAX_CHARS) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const r = readExport(raw, opt);
  return r ? { look: r.doc.look, files: r.doc.files, presets: r.doc.presets.slice(), figures: r.doc.figures.slice(), dropped: r.dropped } : null;
}

/** `figures` matched to the sources now open by source kind and name (the SHA-256 first where two share a name); a
 *  matched figure takes the source's id and hash, an unmatched one keeps its own and is named in `unmatched` (ids). */
export function matchFigures(figures: readonly ExportFigure[], sources: readonly SourceRef[]): { figures: ExportFigure[]; unmatched: string[] } {
  const unmatched: string[] = [];
  const find = (r: SourceRef): SourceRef | undefined => {
    const same = sources.filter((s) => s.kind === r.kind && s.name === r.name);
    return (r.sha256 && same.find((s) => s.sha256 === r.sha256)) || same.find((s) => s.id === r.id) || same[0];
  };
  const out = figures.map((f) => {
    if (f.parts) {
      // K27b (BL593): each chart of a combined figure on its own source.
      const hits = f.parts.map((p) => find(p.source));
      if (hits.some((h) => !h)) unmatched.push(f.id);
      if (hits.every((h, i) => !h || (h.id === f.parts![i].source.id && h.sha256 === f.parts![i].source.sha256))) return f;
      const parts = f.parts.map((p, i) => (hits[i] ? { ...p, source: { ...p.source, id: hits[i]!.id, sha256: hits[i]!.sha256 } } : p));
      return { ...f, source: parts[0].source, parts };
    }
    const hit = find(f.source);
    if (!hit) {
      unmatched.push(f.id);
      return f;
    }
    return hit.id === f.source.id && hit.sha256 === f.source.sha256 ? f : { ...f, source: { ...f.source, id: hit.id, sha256: hit.sha256 } };
  });
  return { figures: out, unmatched };
}

/** The doc a visit starts with from its kept settings, matched to `sources`. */
export function keptDoc(kept: Kept, sources: readonly SourceRef[]): { doc: ExportDoc; unmatched: string[] } {
  const m = matchFigures(kept.figures, sources);
  return { doc: { figures: m.figures, look: kept.look, files: kept.files, presets: kept.presets, selected: m.figures[0]?.id ?? null }, unmatched: m.unmatched };
}

function storage(): Storage | null {
  try {
    const st = (globalThis as { localStorage?: Storage }).localStorage;
    return st && typeof st.getItem === 'function' ? st : null;
  } catch {
    return null;
  }
}

/** The kept settings, or null (no storage, nothing kept, or not valid). */
export function loadKept(opt: ReadOptions = {}): (Kept & { dropped: string[] }) | null {
  const st = storage();
  if (!st) return null;
  try {
    return parseKept(st.getItem(KEPT_KEY), opt);
  } catch {
    return null;
  }
}

/** Keeps `doc`'s look, files, presets and figures; false when the storage refused it (the doc lasts this visit). */
export function saveKept(doc: ExportDoc, opt: ReadOptions = {}): boolean {
  const st = storage();
  if (!st) return false;
  try {
    st.setItem(KEPT_KEY, keptText(doc, opt));
    return true;
  } catch {
    return false;
  }
}

