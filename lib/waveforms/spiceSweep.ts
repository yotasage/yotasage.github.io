/**
 * Stepped runs (N2a, docs/plotter/notes-N2a.md): a family of runs of one circuit stored one after another in a
 * dataset. The dataset's X and channels hold every run end to end (as LTspice writes a `.step` file); `SweepInfo` says
 * where each run starts, how many samples it has and the stepped parameters' values. Made by the SPICE reader for
 * LTspice `Flags: … stepped` files (runs found where the sweep variable goes back), ngspice files with several plots
 * appended (one run per plot) and by `joinRuns` for several files of one circuit. Framework-free: shared by the plotter
 * and any later tool.
 */

import type { WaveformChannel, WaveformDataset } from './types';
import { makeWaveformId } from './types';

/** One run: samples `start … start + count − 1` of the dataset; `values[k]` is `SweepInfo.params[k]` (NaN: unknown). */
export interface SweepRun {
  start: number;
  count: number;
  label: string;
  values: number[];
}

/** Where the parameter values came from: the paired `.log`, the files' headers, or none (runs counted 1…n). */
export type SweepSource = 'log' | 'header' | 'index';
export const SWEEP_SOURCES: readonly SweepSource[] = ['log', 'header', 'index'];

export interface SweepInfo {
  /** The stepped parameters' names as the simulator wrote them (LTspice lower-cases them). */
  params: string[];
  runs: SweepRun[];
  from: SweepSource;
}

/** Caps on what a sweep record may hold (a hostile file or workspace stops at them). */
export const SWEEP_LIMITS = { maxRuns: 100_000, maxParams: 16, maxName: 64, maxLabel: 160, maxLogBytes: 8 * 1024 * 1024 } as const;

const SUFFIX: Record<string, number> = { t: 12, g: 9, meg: 6, k: 3, m: -3, u: -6, µ: -6, n: -9, p: -12, f: -15 };

/** A SPICE number: `1000`, `1e-07`, `4.7k`, `2.2Meg`, `100n` (units after the suffix ignored); NaN when it is none. */
export function spiceNumber(text: string): number {
  const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(meg|mil|[tgkmuµnpf])?[a-zµ]*\s*$/i.exec(text);
  if (!m) return Number.NaN;
  if (!m[2]) return Number(m[1]);
  const s = m[2].toLowerCase();
  if (s === 'mil') return Number(m[1]) * 25.4e-6;
  // Shifting the decimal exponent keeps `100n` exactly 1e-7.
  const [mant, exp = '0'] = m[1].toLowerCase().split('e');
  return Number(`${mant}e${Number(exp) + SUFFIX[s]}`);
}

const SI = [
  [1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f'],
] as const;

/** A short engineering form for a label: 4700 → `4.7k`, 1e-7 → `100n`. */
export function engText(v: number): string {
  if (!Number.isFinite(v)) return String(v);
  if (v === 0) return '0';
  const a = Math.abs(v);
  for (const [s, p] of SI) if (a >= s * 0.9999999) return `${Number((v / s).toPrecision(4))}${p}`;
  return Number(v.toPrecision(4)).toString();
}

export function runLabelOf(params: readonly string[], values: readonly number[], index: number): string {
  if (params.length === 0) return `run ${index + 1}`;
  return params.map((p, k) => `${p}=${engText(values[k])}`).join(', ').slice(0, SWEEP_LIMITS.maxLabel);
}

/**
 * The `.step` lines of an LTspice `.log` (UTF-8, or UTF-16LE as older versions wrote it): `.step r=1000 c=1e-07`, one
 * per run in run order. The names are those of the first line; a later line with other names ends the list. Only the
 * first `SWEEP_LIMITS.maxRuns` lines and `maxParams` names are kept.
 */
export function parseStepLog(bytes: Uint8Array): { params: string[]; rows: number[][] } {
  const b = bytes.subarray(0, SWEEP_LIMITS.maxLogBytes);
  let zeros = 0;
  for (let i = 1; i < Math.min(b.length, 200); i += 2) if (b[i] === 0) zeros++;
  const utf16 = zeros > 20 || (b[0] === 0xff && b[1] === 0xfe);
  const text = new TextDecoder(utf16 ? 'utf-16le' : 'utf-8').decode(b);
  let params: string[] | null = null;
  const rows: number[][] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*\.step\s+(.*)$/i.exec(line);
    if (!m) continue;
    const pairs = m[1].trim().split(/\s+/).map((t) => /^([^=\s]+)=(\S+)$/.exec(t));
    if (pairs.length === 0 || pairs.some((p) => !p)) continue;
    const names = pairs.map((p) => (p as RegExpExecArray)[1].slice(0, SWEEP_LIMITS.maxName)).slice(0, SWEEP_LIMITS.maxParams);
    if (!params) params = names;
    else if (names.length !== params.length || names.some((n, k) => n !== (params as string[])[k])) break;
    rows.push(pairs.slice(0, names.length).map((p) => spiceNumber((p as RegExpExecArray)[2])));
    if (rows.length >= SWEEP_LIMITS.maxRuns) break;
  }
  return { params: params ?? [], rows };
}

/**
 * Where each run of a stepped record starts: index 0 and every index whose X steps against the record's direction
 * (the direction of its first two different X values; a DC sweep may run downwards). Equal X values never start a run.
 * Non-finite X values are passed over. At most `SWEEP_LIMITS.maxRuns` starts.
 */
export function findRunStarts(x: ArrayLike<number>, n = x.length): number[] {
  const starts = [0];
  let dir = 0;
  let prev = Number.NaN;
  for (let i = 0; i < n; i++) {
    const v = x[i];
    if (!Number.isFinite(v)) continue;
    if (Number.isFinite(prev)) {
      if (dir === 0) {
        if (v !== prev) dir = v > prev ? 1 : -1;
      } else if ((dir > 0 && v < prev) || (dir < 0 && v > prev)) {
        if (starts.length >= SWEEP_LIMITS.maxRuns) break;
        starts.push(i);
      }
    }
    prev = v;
  }
  return starts;
}

/**
 * The sweep record of runs starting at `starts` in `n` samples, with the parameter values of `log` when it has one row
 * per run (else a warning and runs counted), else the `headerLabels` (one per run) as labels, else `run 1…n`.
 */
export function buildSweep(starts: readonly number[], n: number, log: { params: string[]; rows: number[][] } | null, warnings: string[], headerLabels?: readonly string[]): SweepInfo {
  const runs: SweepRun[] = starts.map((s, i) => ({ start: s, count: (i + 1 < starts.length ? starts[i + 1] : n) - s, label: `run ${i + 1}`, values: [] }));
  if (log && log.rows.length > 0) {
    if (log.rows.length === runs.length) {
      runs.forEach((r, i) => {
        r.values = log.rows[i].slice();
        r.label = runLabelOf(log.params, r.values, i);
      });
      return { params: log.params.slice(), runs, from: 'log' };
    }
    warnings.push(`The .log lists ${log.rows.length} steps but the .raw holds ${runs.length} runs: runs are counted instead.`);
  }
  if (headerLabels && headerLabels.length === runs.length && new Set(headerLabels).size === runs.length) {
    runs.forEach((r, i) => (r.label = headerLabels[i].slice(0, SWEEP_LIMITS.maxLabel)));
    return { params: [], runs, from: 'header' };
  }
  return { params: [], runs, from: 'index' };
}

/** Whether `s` describes runs that tile `n` samples in order (what every reader writes and `checkSweep` keeps). */
export function sweepTiles(s: SweepInfo, n: number): boolean {
  let at = 0;
  for (const r of s.runs) {
    if (r.start !== at || !(r.count >= 1) || r.values.length !== s.params.length) return false;
    at += r.count;
  }
  return at === n && s.runs.length >= 1;
}

/**
 * Several datasets of one circuit (several `.raw` files, or any files with the same channels) joined as one family:
 * X and every channel end to end, one run per dataset labelled by its run label. Channels are matched by name and unit
 * in the first dataset's order; a dataset without one of them is refused (null and a reason). Analog channels only.
 */
export function joinRuns(list: readonly WaveformDataset[], name = 'family'): { ds: WaveformDataset | null; problem?: string } {
  if (list.length < 2) return { ds: null, problem: 'two or more datasets are needed' };
  if (list.length > SWEEP_LIMITS.maxRuns) return { ds: null, problem: 'too many datasets' };
  const first = list[0];
  const chans = first.channels.filter((c) => c.kind === 'analog');
  const key = (c: WaveformChannel) => `${c.name}\u0000${c.unit}`;
  for (const d of list) {
    if (d.xUnit !== first.xUnit) return { ds: null, problem: `${d.name}: X is in ${d.xUnit || 'no unit'}, not ${first.xUnit || 'no unit'}` };
    const have = new Set(d.channels.filter((c) => c.kind === 'analog').map(key));
    const miss = chans.find((c) => !have.has(key(c)));
    if (miss) return { ds: null, problem: `${d.name}: no channel ${miss.name}` };
  }
  const n = list.reduce((a, d) => a + d.x.length, 0);
  const x = new Float64Array(n);
  const cols = chans.map(() => new Float64Array(n));
  const runs: SweepRun[] = [];
  let at = 0;
  list.forEach((d, i) => {
    x.set(d.x, at);
    chans.forEach((c, k) => {
      const src = d.channels.find((o) => o.kind === 'analog' && key(o) === key(c)) as WaveformChannel;
      cols[k].set(src.values.subarray(0, d.x.length), at);
    });
    runs.push({ start: at, count: d.x.length, label: (d.runLabel || `run ${i + 1}`).slice(0, SWEEP_LIMITS.maxLabel), values: [] });
    at += d.x.length;
  });
  const runLabel = name;
  return {
    ds: {
      id: makeWaveformId('ds', `${name}:${n}`),
      name,
      runLabel,
      format: first.format,
      x,
      xName: first.xName,
      xUnit: first.xUnit,
      xLogDefault: first.xLogDefault,
      channels: chans.map((c, k) => ({ id: makeWaveformId('ch', `${runLabel}:${c.name}`), name: c.name, unit: c.unit, kind: 'analog', values: cols[k], group: runLabel })),
      warnings: [],
      sweep: { params: [], runs, from: 'header' },
    },
  };
}
