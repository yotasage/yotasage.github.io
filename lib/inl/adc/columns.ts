/**
 * Step K21 (BL401): the ADC's input and its codes as two columns of one file. A part measures one channel; when the
 * file also holds a code column, `keepColumns` keeps its other value columns (at most `KEPT_COLUMNS`, the reader's own
 * arrays, not copied) so a stepped test can take both from it. A file without a code column keeps nothing, so a DAC
 * log costs no more memory than before. A delimited file's first column is the reader's X: it counts as a value column
 * when it is neither time nor a row number (`Vin,Code` has its input there).
 *
 * `pickColumns` names the pair of a log: the typed names, else (automatic) the code and input columns as detect.ts
 * classifies them, the measured channel first. The kept columns never change the detected mode: a DAC log with a code
 * column stays a DAC staircase until the stepped test is chosen (D26).
 */

import { secondsPerXUnit } from '../../waveforms/handoffBase';
import type { FileColumn, Log, Part, PartColumn } from '../types';
import { classifyColumn } from './detect';
import { AdcError } from './error';

/** Most other columns kept per file. */
export const KEPT_COLUMNS = 4;

const INDEX_NAME = /^(sample|samples|row|index|idx|no\.?|nr\.?|n|#|time|t|timestamp|date|clock)$/i;

/** Whole numbers going up by one each row: a row number, not a code. */
function isIndex(v: ArrayLike<number>): boolean {
  const n = v.length;
  const stride = Math.max(1, Math.floor(n / 10_000));
  for (let i = 0; i < n; i += stride) if (v[i] - v[0] !== i) return false;
  return n > 1;
}

const goesUp = (v: ArrayLike<number>): boolean => {
  for (let i = 1; i < v.length; i++) if (!(v[i] > v[i - 1])) return false;
  return true;
};

/** Whether the reader's X column holds values rather than time or a row number. */
export function xIsValues(x: FileColumn): boolean {
  if (secondsPerXUnit(x.unit) !== null || INDEX_NAME.test(x.name.trim()) || isIndex(x.values)) return false;
  // A column without a name or unit that only goes up is most likely time.
  return !(x.unit === '' && /^x?$/i.test(x.name.trim()) && goesUp(x.values));
}

/** The columns of a file to keep beside the measured one (`x`: the reader's X column); [] without a code column. */
export function keepColumns(own: FileColumn, others: readonly FileColumn[], x: FileColumn | null): PartColumn[] {
  const rest = [...(x && xIsValues(x) ? [x] : []), ...others];
  if (!rest.length) return [];
  const kindOf = (c: FileColumn): PartColumn['kind'] | 'empty' => {
    const k = classifyColumn(c).kind;
    return k === 'code' && isIndex(c.values) ? 'empty' : k;
  };
  const ownKind = kindOf(own);
  const kept = rest.flatMap((c): PartColumn[] => {
    const kind = kindOf(c);
    return kind === 'empty' ? [] : [{ ...c, kind }];
  });
  if (ownKind !== 'code' && !kept.some((c) => c.kind === 'code')) return [];
  // The code columns first when over the limit, so the pair is never lost.
  const first = kept.filter((c) => (ownKind === 'code' ? c.kind === 'input' : c.kind === 'code'));
  const rank = new Set([...first, ...kept.filter((c) => !first.includes(c))].slice(0, KEPT_COLUMNS));
  return kept.filter((c) => rank.has(c));
}

export interface ColumnPair {
  input: string;
  codes: string;
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** The input and code columns of a log: `typed`, else the first of each kind in every part; null when it has no pair. */
export function pickColumns(parts: readonly Part[], typed: ColumnPair | null): ColumnPair | null {
  const p = parts[0];
  if (!p) return null;
  const has = (q: Part, name: string) => same(q.channel, name) || !!q.columns?.some((c) => same(c.name, name));
  if (typed) {
    if (same(typed.input, typed.codes)) throw new AdcError('The input and the codes must be two columns.');
    for (const name of [typed.input, typed.codes]) for (const q of parts) if (!has(q, name)) throw new AdcError(`${q.fileName} has no column "${name}" to use.`);
    return typed;
  }
  if (!p.columns?.length || parts.some((q) => !q.columns?.length)) return null;
  const own = classifyColumn({ name: p.channel, unit: p.unit, values: p.values }).kind;
  const all = [{ name: p.channel, kind: own }, ...p.columns].filter((c) => parts.every((q) => has(q, c.name)));
  const input = all.find((c) => c.kind === 'input');
  const codes = all.find((c) => c.kind === 'code');
  return input && codes ? { input: input.name, codes: codes.name } : null;
}

/** A log's column joined over its parts in order, as `joinLog` joins the measured one, with its unit. */
export function joinColumn(log: Log, partOf: (id: string) => Part | undefined, name: string): { name: string; unit: string; values: Float64Array } {
  const got = log.parts.map((id) => {
    const p = partOf(id);
    const c = p && same(p.channel, name) ? { name: p.channel, unit: p.unit, values: p.values } : p?.columns?.find((q) => same(q.name, name));
    if (!c) throw new AdcError(`${p?.fileName ?? id} has no column "${name}" to use.`);
    return c;
  });
  if (got.length === 1) return got[0];
  const values = new Float64Array(got.reduce((s, c) => s + c.values.length, 0));
  let at = 0;
  for (const c of got) {
    if (c.unit !== got[0].unit) throw new AdcError(`The column "${name}" is in ${got[0].unit || 'no unit'} in one file and ${c.unit || 'no unit'} in another.`);
    values.set(c.values, at);
    at += c.values.length;
  }
  return { name: got[0].name, unit: got[0].unit, values };
}
