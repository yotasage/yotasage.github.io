/**
 * K25a (BL298): the drift model's fitted offset o(t) and gain g(t) as a table, the curve the Drift model chart draws, at
 * full precision and in plain units: one row per curve point with its time on the log's own clock (ISO 8601 when the
 * log has clock times, else seconds), the hours from t_ref (the model's reference time, where o and g are zero), o in V,
 * g in V per code, and each one's standard uncertainty u from the coefficients' covariance (the chart's bars are k·u).
 */
import { unitHead } from '../unitWords';
import type { DriftResult } from '../drift';
import { joined, numCell, timeCell, type Delimiter } from './tables';

const HOUR = 3_600_000;

export const DRIFT_CSV_HEAD: readonly string[] = ['Time', 't - t_ref (h)', 'o (V)', 'u(o) (V)', 'g (V per code)', 'u(g) (V per code)'];

/** The drift model's curve as CSV (or TSV), with the number of rows after the header. */
export function driftCsvText(d: DriftResult, timed: boolean, delimiter: Delimiter = ','): { text: string; rows: number } {
  const c = d.curve;
  const head = [timed ? DRIFT_CSV_HEAD[0] : 'Time (s)', ...DRIFT_CSV_HEAD.slice(1)];
  const out: string[][] = [head];
  for (let i = 0; i < c.tMs.length; i++) {
    out.push([timeCell(c.tMs[i], timed), numCell((c.tMs[i] - d.tRefMs) / HOUR), numCell(c.o[i]), numCell(c.oU[i]), numCell(c.g[i]), numCell(c.gU[i])]);
  }
  return { text: unitHead(d.linearity?.unit, joined(out, delimiter)), rows: c.tMs.length };
}
