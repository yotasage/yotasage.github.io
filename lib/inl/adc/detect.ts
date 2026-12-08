/**
 * Step L11a: guesses which test a log holds from its columns (L11b shows the guess with its reason and an easy way
 * back). A code column holds whole numbers only (at least 99.9 % of its finite values, three codes or more) and has
 * no physical unit unless its name says it is a code; an input column is any other column with values.
 *
 * - a code column and an input column → `adc-stepped` (`code-and-input`);
 * - a code column alone → `adc-histogram` (`codes-only`);
 * - an input column alone → `dac-staircase` (`levels-only`, with the share of readings that hold their level: a
 *   staircase holds, a sampled waveform does not);
 * - nothing with values → `dac-staircase` (`no-values`).
 *
 * Long columns are sampled (at most `DETECT_SAMPLES` evenly spaced values) so a 10 M-reading log is guessed at once.
 */

import { CODE_TOL } from './histogram';
import type { AdcReason, InlMode } from './types';

export const DETECT_SAMPLES = 200_000;
/** Share of whole numbers that makes a code column. */
export const CODE_SHARE = 0.999;
/** A reading holds its level when it moves less than this share of the column's span from the one before. */
export const HOLD_SHARE = 0.01;

export interface DetectColumn {
  name: string;
  unit: string;
  values: ArrayLike<number>;
}

export interface ColumnKind {
  name: string;
  unit: string;
  kind: 'code' | 'input' | 'empty';
  /** Finite values looked at, the share that are whole numbers, distinct whole values (counted up to 65 536), range. */
  n: number;
  wholeShare: number;
  distinct: number;
  min: number;
  max: number;
  /** Share of neighbouring readings that hold their level (within `HOLD_SHARE` of the span). */
  holdShare: number;
}

export type DetectReasonKey = 'code-and-input' | 'codes-only' | 'levels-only' | 'no-values';

export interface Detected {
  mode: InlMode;
  reason: AdcReason<DetectReasonKey>;
  codeColumn: string | null;
  inputColumn: string | null;
  columns: ColumnKind[];
}

const PHYSICAL = /^(m|µ|u|n|k|M)?(V|A|W|Ω|ohm|Hz|S|F|H)$|^(°C|°F|K|degC|s|ms|%|dB.*)$/;
const CODE_NAME = /code|adc|count|lsb|dout|data|word|bin/i;

const r3 = (x: number): number => (Number.isFinite(x) ? Number(x.toPrecision(3)) : x);

/** What one column looks like. */
export function classifyColumn(c: DetectColumn): ColumnKind {
  const len = c.values.length;
  const stride = Math.max(1, Math.floor(len / DETECT_SAMPLES));
  let n = 0;
  let whole = 0;
  let min = Infinity;
  let max = -Infinity;
  const seen = new Set<number>();
  const kept: number[] = [];
  for (let i = 0; i < len; i += stride) {
    const v = c.values[i];
    if (!Number.isFinite(v)) continue;
    n++;
    kept.push(v);
    if (v < min) min = v;
    if (v > max) max = v;
    const r = Math.round(v);
    if (Math.abs(v - r) <= CODE_TOL) {
      whole++;
      if (seen.size < 65536) seen.add(r);
    }
  }
  const span = max - min;
  let hold = 0;
  for (let i = 1; i < kept.length; i++) if (Math.abs(kept[i] - kept[i - 1]) <= HOLD_SHARE * span) hold++;
  const wholeShare = n ? whole / n : 0;
  const physical = PHYSICAL.test(c.unit.trim()) && !CODE_NAME.test(c.name);
  const kind: ColumnKind['kind'] = !n ? 'empty' : wholeShare >= CODE_SHARE && seen.size >= 3 && !physical ? 'code' : 'input';
  return { name: c.name, unit: c.unit, kind, n, wholeShare, distinct: seen.size, min: n ? min : NaN, max: n ? max : NaN, holdShare: kept.length > 1 ? hold / (kept.length - 1) : 0 };
}

/** The mode of a log from its own column and any linked ones (a code log by time). */
export function detectMode(columns: readonly DetectColumn[]): Detected {
  const kinds = columns.map(classifyColumn);
  const code = kinds.find((k) => k.kind === 'code') ?? null;
  const input = kinds.find((k) => k.kind === 'input') ?? null;
  const base = { codeColumn: code?.name ?? null, inputColumn: input?.name ?? null, columns: kinds };
  if (code && input) {
    return { mode: 'adc-stepped', reason: { key: 'code-and-input', params: { code: code.name, input: input.name, codes: code.distinct, wholePct: r3(100 * code.wholeShare), inputHoldPct: r3(100 * input.holdShare) } }, ...base };
  }
  if (code) return { mode: 'adc-histogram', reason: { key: 'codes-only', params: { code: code.name, codes: code.distinct, min: code.min, max: code.max, n: code.n } }, ...base };
  if (input) return { mode: 'dac-staircase', reason: { key: 'levels-only', params: { input: input.name, unit: input.unit, wholePct: r3(100 * input.wholeShare), holdPct: r3(100 * input.holdShare), n: input.n } }, ...base };
  return { mode: 'dac-staircase', reason: { key: 'no-values', params: {} }, ...base };
}
