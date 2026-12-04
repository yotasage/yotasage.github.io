/**
 * The autosave forms written before P1b (P3b3; notes-P3a.md §6): one `ysplot` JSON string with every sample as a
 * number, in IndexedDB (`sessions` / `autosave_latest`) or in `localStorage` (two keys, newest first). A worker
 * cannot read `localStorage`: the page reads those keys once at restore and posts their texts with `store.restore`,
 * and removes them when the worker reports the first save in the new form (`stored.clearedLegacy`).
 */

import { WORKSPACE_LIMITS, WorkspaceError, isPlainObject } from '../validate';

/** The single-string autosave in IndexedDB before P1b; deleted by the first save in the new form. */
export const LEGACY_IDB_KEY = 'autosave_latest';
/** The `localStorage` copies, oldest first (the page reads them newest first). */
export const LEGACY_LS_KEYS = ['ys_plotter_autosave_v1', 'ys.plotter.autosave.v1'];

/** A stored workspace split as the worker restores it. */
export interface StoredWorkspace {
  form: 'native' | 'legacy';
  /** The workspace without sample arrays (`datasets: []`); `datasetKeys` as stored (native form only). */
  value: Record<string, unknown>;
  /** Each dataset as stored, unchecked: arrays in place (native form) or lists of numbers (legacy). */
  datasets: unknown[];
  /** The storage key of each dataset (native form); `null` for a legacy dataset, written on the next save. */
  keys: Array<string | null>;
}

/** Splits a legacy autosave text into the workspace and its datasets (checked later as any stored dataset). */
export function legacyWorkspace(text: string): StoredWorkspace {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new WorkspaceError('invalid');
  }
  if (!isPlainObject(parsed)) throw new WorkspaceError('invalid');
  const datasets = Array.isArray(parsed.datasets) ? (parsed.datasets as unknown[]).slice(0, WORKSPACE_LIMITS.maxDatasets) : [];
  const value: Record<string, unknown> = { ...parsed, datasets: [] };
  delete value.datasetKeys;
  return { form: 'legacy', value, datasets, keys: datasets.map(() => null) };
}
