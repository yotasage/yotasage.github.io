/**
 * The sample precision setting (docs/plotter/plan.md D9, architecture.md §5): `auto` (64-bit up to 20M samples per
 * channel, 32-bit above), `f64` (always 64-bit) or `f32` (always 32-bit). Kept in `localStorage` under
 * `ys.plotter.precision.v1`; the getter and setter do nothing harmful where there is no `localStorage` (Node, a
 * worker, a private window that refuses it), so the worker gets the setting from the page with each read (P2c).
 * The readers' memory cap in `lib/waveforms/limits.ts` follows the same rule, so it lives there and is re-exported.
 */

import { AUTO_F32_ROWS, storedValueBytes, type StoragePrecision } from '../../waveforms/limits';
import type { Values } from './timeAxis';

export type PrecisionSetting = StoragePrecision;
/** The precision a channel is stored at. */
export type Precision = 'f64' | 'f32';

export const PRECISION_SETTINGS: readonly PrecisionSetting[] = ['auto', 'f64', 'f32'];
export const DEFAULT_PRECISION: PrecisionSetting = 'auto';
export const PRECISION_STORAGE_KEY = 'ys.plotter.precision.v1';
/** Above this many samples per channel, `auto` stores 32-bit values. */
export const AUTO_F32_SAMPLES = AUTO_F32_ROWS;

export function isPrecisionSetting(v: unknown): v is PrecisionSetting {
  return v === 'auto' || v === 'f64' || v === 'f32';
}

function storage(): Storage | null {
  try {
    const s = (globalThis as { localStorage?: Storage }).localStorage;
    return s && typeof s.getItem === 'function' ? s : null;
  } catch {
    return null; // a sandboxed frame throws on access
  }
}

/** The stored setting, or `auto` when none is stored, it is not valid, or there is no `localStorage`. */
export function getPrecisionSetting(): PrecisionSetting {
  const s = storage();
  if (!s) return DEFAULT_PRECISION;
  try {
    const v = s.getItem(PRECISION_STORAGE_KEY);
    return isPrecisionSetting(v) ? v : DEFAULT_PRECISION;
  } catch {
    return DEFAULT_PRECISION;
  }
}

/** Stores the setting; false when it could not be stored (no `localStorage`, quota, refused) or is not valid. */
export function setPrecisionSetting(setting: PrecisionSetting): boolean {
  if (!isPrecisionSetting(setting)) return false;
  const s = storage();
  if (!s) return false;
  try {
    s.setItem(PRECISION_STORAGE_KEY, setting);
    return true;
  } catch {
    return false;
  }
}

/** The precision a channel of `samples` samples is stored at under `setting`. */
export function resolvePrecision(setting: PrecisionSetting, samples: number): Precision {
  return storedValueBytes(setting, samples) === 4 ? 'f32' : 'f64';
}

export function bytesPerValue(p: Precision): 8 | 4 {
  return p === 'f32' ? 4 : 8;
}

export function precisionOf(v: Values): Precision {
  return v instanceof Float32Array ? 'f32' : 'f64';
}

/**
 * `values` at precision `p`: the same array when it already is (no copy), else a new array (float64 → float32 rounds
 * to nearest; float32 → float64 is exact).
 */
export function toPrecision(values: Values, p: Precision): Values {
  if (p === 'f32') return values instanceof Float32Array ? values : new Float32Array(values);
  return values instanceof Float64Array ? values : new Float64Array(values);
}
