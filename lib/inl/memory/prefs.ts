/**
 * L10: what the INL & DNL analyser keeps per browser in `localStorage` (D17, security.md S6), under the tool's `inl.`
 * group of the storage manager (lib/ui/storageManager.ts). `inl.layout.v1` (panel sizes, open panels) is L6a's
 * (components/Inl/useInlLayout.ts); this module holds the other two:
 *
 * - `inl.settings.v1`: the last stage settings and Inspector choices (`{ v: 1, stages, flagsIn }`, the settings link's
 *   shape), never per-file edits other than the typed ADC tests by log id (L11c). Read back by `parseStoredSettings`
 *   of lib/inl/export/session.ts, so every field goes through the core's own `checkSettings` and a bad value drops the
 *   whole record (it is removed), never crashes.
 * - `inl.view.v1`: the chosen chart tab, the chart's guides, the dock's tab, the Inspector's open sections and (V1c)
 *   whether the Results rail's "More figures" is open, and (K11b, BL263) whether the chart's readout box shows. Each
 *   field is read by its owner against its own list of allowed values (`pickPref`, `boolPref`, `listPref`); a value
 *   that is not allowed is ignored, a record that is not JSON is removed.
 * - `inl.plots.v1` (V4a, D37): the charts' looks per chart kind (hidden traces, colours, the legend's place), written
 *   by `setKeptLooks` as lib/inl/plot/plotState.ts's `looksText` and read back by `keptLooks` (bad entries dropped, a
 *   damaged record removed).
 * - `inl.headline.v1` (H1, D43): the headline strip's tiles (order, units, limits), whether it is collapsed and the
 *   meter view (`{ v: 1, tiles, collapsed?, meter? }`, ≤ 8 kB; never the reference), written by `setKeptHeadline` and
 *   read back by `keptHeadline` through lib/inl/headline/config.ts's `sanitize` (bad parts dropped and named, a record
 *   that is not JSON or not v 1 removed). Plain DAC static, not collapsed, removes the record.
 *
 * Writes never throw: a full storage is reported to `quotaListeners` (the page shows it) and returned as `quota`.
 */

import type { TimeCorrections } from '../timeCorrection';
import { looksText, LOOKS_MAX_CHARS, parseLooksText, type KindLook } from '../plot/plotState';
import { HEAD_LIMITS, headKeptText, INL_HEADLINE_KEY, parseHeadKept, plainHead, type HeadDoc } from '../headline/config';

export const INL_SETTINGS_KEY = 'inl.settings.v1';
export const INL_VIEW_KEY = 'inl.view.v1';
export const INL_PLOTS_KEY = 'inl.plots.v1';
/** The view fields kept (others in a stored record are dropped on the next write). */
export const VIEW_FIELDS = ['chart', 'half', 'one', 'dock', 'sections', 'more', 'readout'] as const;
export type ViewField = (typeof VIEW_FIELDS)[number];
const VIEW_MAX_CHARS = 2048;

export type StoreResult = 'ok' | 'quota' | 'blocked';
/** Called when a write finds the storage full. */
export const quotaListeners = new Set<(key: string) => void>();

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function isQuotaError(e: unknown): boolean {
  if (!(e instanceof Error) && !(typeof DOMException !== 'undefined' && e instanceof DOMException)) return false;
  const err = e as { name?: string; code?: number };
  return err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22 || err.code === 1014;
}

/** Writes `value` under `key`; `quota` (listeners told) or `blocked` instead of throwing. */
export function storeItem(key: string, value: string): StoreResult {
  const s = storage();
  if (!s) return 'blocked';
  try {
    s.setItem(key, value);
    return 'ok';
  } catch (e) {
    if (isQuotaError(e)) {
      for (const f of quotaListeners) f(key);
      return 'quota';
    }
    return 'blocked';
  }
}

/**
 * The kept stage settings' text (`{ v: 1, stages, flagsIn, adc? }`, the settings link's shape). L11c: `adc` holds the
 * typed ADC tests by log id (entries with nothing typed left out), so logs of the same name opened later
 * start with them. K27a (BL581): `times`, the typed time corrections, likewise;
 * K24c (BL256): `own`, the logs' own Steps and Levels settings, likewise.
 */
export function settingsText(stages: unknown, flagsIn: boolean, adc?: Readonly<Record<string, { mode: string | null; input: string | null; more?: object }>>, times?: TimeCorrections, own?: Readonly<Record<string, object>>): string {
  const typed = Object.entries(adc ?? {}).filter(([, e]) => e && (e.mode !== null || e.input !== null || e.more));
  return JSON.stringify({ v: 1, stages, flagsIn, ...(typed.length ? { adc: Object.fromEntries(typed) } : {}), ...(times && Object.keys(times).length ? { times } : {}), ...(own && Object.keys(own).length ? { own } : {}) });
}

export function loadItem(key: string): string | null {
  try {
    return storage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function dropItem(key: string): void {
  try {
    storage()?.removeItem(key);
  } catch {
    /* blocked */
  }
}

/** The stored view record as plain fields (`{}` when absent; a damaged record is removed). */
export function parseViewText(text: string | null): Partial<Record<ViewField, unknown>> {
  if (text === null || text.length > VIEW_MAX_CHARS) return {};
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return {};
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const out: Partial<Record<ViewField, unknown>> = {};
  for (const k of VIEW_FIELDS) if (Object.prototype.hasOwnProperty.call(raw, k)) out[k] = (raw as Record<string, unknown>)[k];
  return out;
}

export function viewPrefs(): Partial<Record<ViewField, unknown>> {
  const text = loadItem(INL_VIEW_KEY);
  const v = parseViewText(text);
  if (text !== null && Object.keys(v).length === 0 && text.trim() !== '{}') dropItem(INL_VIEW_KEY);
  return v;
}

/** One view field written (the others kept as stored). */
export function setViewPref(field: ViewField, value: string | boolean | readonly string[]): StoreResult {
  const next = { ...viewPrefs(), [field]: value };
  return storeItem(INL_VIEW_KEY, JSON.stringify(next));
}

/** V4a: the kept chart looks per kind (`{}` when none; a damaged record is removed). */
export function keptLooks(): Record<string, KindLook> {
  const text = loadItem(INL_PLOTS_KEY);
  const looks = parseLooksText(text);
  if (looks === null) dropItem(INL_PLOTS_KEY);
  return looks ?? {};
}

/** V4a: the chart looks per kind kept (an empty set removes the record). */
export function setKeptLooks(looks: Readonly<Record<string, KindLook>>): StoreResult {
  const text = looksText(looks);
  if (text.length > LOOKS_MAX_CHARS) return 'blocked';
  if (Object.keys(looks).length === 0) {
    dropItem(INL_PLOTS_KEY);
    return 'ok';
  }
  return storeItem(INL_PLOTS_KEY, text);
}

export const pickPref = <T extends string>(v: unknown, allowed: readonly T[]): T | null => (typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : null);
export const boolPref = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);
export const listPref = <T extends string>(v: unknown, allowed: readonly T[]): T[] | null =>
  Array.isArray(v) && v.length <= allowed.length && v.every((q) => (allowed as readonly string[]).includes(q as string)) ? [...new Set(v as T[])] : null;

/** H1: the kept headline (DAC static when none; a damaged record is removed, bad parts dropped and named). */
export function keptHeadline(): { doc: HeadDoc; dropped: string[] } {
  const r = parseHeadKept(loadItem(INL_HEADLINE_KEY));
  if (r.remove) dropItem(INL_HEADLINE_KEY);
  return { doc: r.doc, dropped: r.dropped };
}

/** H1: the headline kept on each change (plain DAC static removes the record; the reference is never kept). */
export function setKeptHeadline(doc: HeadDoc): StoreResult {
  const text = headKeptText(doc);
  if (text.length > HEAD_LIMITS.keptChars) return 'blocked';
  if (plainHead({ ...doc, reference: undefined })) {
    dropItem(INL_HEADLINE_KEY);
    return 'ok';
  }
  return storeItem(INL_HEADLINE_KEY, text);
}
