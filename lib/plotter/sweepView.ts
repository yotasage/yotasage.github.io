/**
 * N2b: how a family of runs (a stepped trace, `SweepInfo`) is shown: which runs, their colours by a stepped parameter
 * on a sequential ramp, the colour scale's rows and the envelope band switch. Framework-free; the scene
 * (scene/displaySweep.ts), the Inspector's Runs part and the data worker's jobs read it. docs/plotter/notes-N2b.md.
 *
 * Rules. A trace's `sweepView` is a default when absent: every run shown, coloured by the first stepped parameter
 * (by run number when the runs carry no values), no envelope. `colorBy` names a parameter, `#run` (the run number) or
 * `''` (every run in the trace's own colour, the way back). The ramp position of a value is linear in the value, or in
 * its logarithm when every value of the parameter is positive and they span a decade or more. The ramp is viridis
 * (as specImage.ts), cut to the part that reads on the theme's canvas: [0, 0.82] on light canvases, [0.2, 1] on dark.
 */

import type { SweepInfo } from '../waveforms/spiceSweep';
import { engText } from '../waveforms/spiceSweep';

/** matplotlib's viridis (specImage.ts has the same stops; kept here so the first load does not take the spectrogram's code). */
const VIRIDIS = ['440154', '472c7a', '3b518b', '2c718e', '21908d', '27ad81', '5cc863', 'aadc32', 'fde725'].map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)));

function viridis(u: number): string {
  const f = Math.max(0, Math.min(1, u)) * (VIRIDIS.length - 1);
  const a = Math.min(VIRIDIS.length - 2, Math.floor(f));
  const w = f - a;
  return `#${[0, 1, 2].map((ch) => Math.round(VIRIDIS[a][ch] + (VIRIDIS[a + 1][ch] - VIRIDIS[a][ch]) * w).toString(16).padStart(2, '0')).join('')}`;
}

export interface SweepView {
  /** Run indices hidden (absent or empty: every run shown). */
  hidden?: number[];
  /** A parameter name, `#run` or `''` (the trace's colour); absent: the default (`defaultColorBy`). */
  colorBy?: string;
  /** The envelope band (min and max across the shown runs) is drawn. */
  envelope?: boolean;
  /** BL765: the run the measurements, cursors, spectra and eye read; absent (or hidden): the first shown (`measuredRun`). */
  run?: number;
}

export const RUN_KEY = '#run';
/** Runs listed one by one in the colour scale; more show as a ramp with its ends and middle. */
export const SCALE_ROWS = 8;
const MAX_HIDDEN = 100_000;

/** A family worth showing as one: two runs or more. */
export const isFamily = (sw: SweepInfo | undefined): sw is SweepInfo => !!sw && sw.runs.length > 1;

/** True when two families have the same runs in the same order (labels and parameter values), so run k reads run k. */
export function runsMatch(a: SweepInfo | undefined, b: SweepInfo | undefined): boolean {
  if (!isFamily(a) || !isFamily(b)) return false;
  if (a === b) return true;
  if (a.runs.length !== b.runs.length || a.params.length !== b.params.length || a.params.some((p, i) => p !== b.params[i])) return false;
  return a.runs.every((r, k) => {
    const q = b.runs[k];
    return r.label === q.label && r.values.length === q.values.length && r.values.every((v, i) => Object.is(v, q.values[i]));
  });
}

/** The default colouring: the first parameter, else the run number. */
export function defaultColorBy(sw: SweepInfo): string {
  return sw.params.length > 0 ? sw.params[0] : RUN_KEY;
}

/** What the runs are coloured by: a parameter name, `#run`, or `''`; an unknown parameter falls back to the default. */
export function colorByOf(sw: SweepInfo, view: SweepView | undefined): string {
  const c = view?.colorBy;
  if (c === undefined) return defaultColorBy(sw);
  if (c === '' || c === RUN_KEY || sw.params.includes(c)) return c;
  return defaultColorBy(sw);
}

/** The indices of the runs shown, ascending. */
export function shownRuns(sw: SweepInfo, view: SweepView | undefined): number[] {
  const hidden = new Set(view?.hidden ?? []);
  const out: number[] = [];
  for (let k = 0; k < sw.runs.length; k++) if (!hidden.has(k)) out.push(k);
  return out;
}

/** BL765: the run that is read where a trace is read as one record: `sweepView.run` when shown, else the first shown one (the first of all when every run is hidden). */
export function measuredRun(sw: SweepInfo, view: SweepView | undefined): number {
  return readRun(sw, view, view?.run);
}

/** BL769: run `pick` when it is there and shown, else the measured run: what a cursor that snapped to run `pick` reads. */
export function readRun(sw: SweepInfo, view: SweepView | undefined, pick: number | undefined): number {
  const hidden = view?.hidden;
  if (pick !== undefined && sw.runs[pick] && !hidden?.includes(pick)) return pick;
  if (pick !== view?.run) return measuredRun(sw, view);
  if (!hidden?.length) return 0;
  const off = new Set(hidden);
  for (let k = 0; k < sw.runs.length; k++) if (!off.has(k)) return k;
  return 0;
}

/** BL765: a trace's label where one run of it is read (the measured one, or `run`): a family's with the run's name, "V(out) (r=1k)". */
export const measuredLabel = (tr: { config: { label: string; sweepView?: SweepView }; sweep?: SweepInfo }, run?: number): string =>
  isFamily(tr.sweep) ? `${tr.config.label} (${runName(tr.sweep, run ?? measuredRun(tr.sweep, tr.config.sweepView))})` : tr.config.label;

/** BL765: the label of a pair's other trace (a delay's or an alignment's reference): with the same runs it is read in `tr`'s run (measuredRun.ts `measuredBeside`). */
export const besideLabel = (tr: Parameters<typeof measuredLabel>[0] | null, ref: Parameters<typeof measuredLabel>[0]): string =>
  tr && runsMatch(tr.sweep, ref.sweep) ? `${ref.config.label} (${runName(ref.sweep!, measuredRun(tr.sweep!, tr.config.sweepView))})` : measuredLabel(ref);

/** At most `most` of `list`, evenly spaced from the first to the last. */
export function evenly<T>(list: T[], most: number): T[] {
  return list.length > most ? Array.from({ length: most }, (_, i) => list[Math.round((i * (list.length - 1)) / Math.max(1, most - 1))]) : list;
}

/** The jobs' `params.sweep`: the shown runs, or nothing when every run is shown (the jobs then take every run). */
export function sweepJobParams(sw: SweepInfo, view: SweepView | undefined): { sweep?: { runs: number[] } } {
  if (!view?.hidden?.length) return {};
  return { sweep: { runs: shownRuns(sw, view) } };
}

/** The value of run `k` for the colouring (`#run`: k + 1; a missing value: NaN). */
export function runValue(sw: SweepInfo, colorBy: string, k: number): number {
  if (colorBy === RUN_KEY) return k + 1;
  const i = sw.params.indexOf(colorBy);
  const v = i >= 0 ? sw.runs[k]?.values[i] : undefined;
  return typeof v === 'number' && Number.isFinite(v) ? v : NaN;
}

/** Every run's ramp position in [0, 1] (0.5 when all values are equal; NaN values at 0). */
export function rampPositions(values: readonly number[]): { u: number[]; log: boolean } {
  const fin = values.filter((v) => Number.isFinite(v));
  if (fin.length === 0) return { u: values.map(() => 0), log: false };
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of fin) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const log = lo > 0 && hi / lo >= 10;
  const f = (v: number) => (log ? Math.log(v) : v);
  const a = f(lo);
  const span = f(hi) - a;
  return { u: values.map((v) => (!Number.isFinite(v) ? 0 : span > 0 ? (f(v) - a) / span : 0.5)), log };
}

/** The ramp's colour at `u` in [0, 1] on a dark or light canvas. */
export function rampColour(u: number, dark: boolean): string {
  const c = Math.max(0, Math.min(1, u));
  return viridis(dark ? 0.2 + 0.8 * c : 0.82 * c);
}

/** Each run's colour, or null when the runs take the trace's own colour. */
export function runColours(sw: SweepInfo, view: SweepView | undefined, dark: boolean): string[] | null {
  const by = colorByOf(sw, view);
  if (by === '') return null;
  const { u } = rampPositions(sw.runs.map((_, k) => runValue(sw, by, k)));
  return u.map((x) => rampColour(x, dark));
}

export interface ScaleRow {
  colour: string;
  label: string;
}

/** The colour scale of a coloured family: its title (the parameter) and rows, or null when uncoloured or one run shown. */
export function colourScale(sw: SweepInfo, view: SweepView | undefined, dark: boolean): { title: string; rows: ScaleRow[]; ramp: boolean } | null {
  const by = colorByOf(sw, view);
  if (by === '') return null;
  const shown = shownRuns(sw, view);
  if (shown.length < 2) return null;
  const vals = sw.runs.map((_, k) => runValue(sw, by, k));
  const { u } = rampPositions(vals);
  const text = (k: number) => (by === RUN_KEY ? sw.runs[k].label : Number.isFinite(vals[k]) ? engText(vals[k]) : '—');
  const title = by === RUN_KEY ? 'run' : by;
  if (shown.length <= SCALE_ROWS) {
    const rows = shown.map((k) => ({ colour: rampColour(u[k], dark), label: text(k), u: u[k] }));
    rows.sort((a, b) => a.u - b.u);
    return { title, rows: rows.map(({ colour, label }) => ({ colour, label })), ramp: false };
  }
  // A ramp: the shown runs' lowest, middle and highest positions.
  const order = shown.slice().sort((a, b) => u[a] - u[b]);
  const pick = [order[0], order[Math.floor(order.length / 2)], order[order.length - 1]];
  return { title, rows: pick.map((k) => ({ colour: rampColour(u[k], dark), label: text(k) })), ramp: true };
}

/** A stored `sweepView` read back (workspace, autosave): unknown fields dropped, run indices cut to integers. */
export function sweepViewOf(v: unknown): SweepView | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const out: SweepView = {};
  if (Array.isArray(o.hidden)) {
    const seen = new Set<number>();
    for (const k of o.hidden.slice(0, MAX_HIDDEN)) if (Number.isInteger(k) && (k as number) >= 0 && (k as number) < MAX_HIDDEN) seen.add(k as number);
    if (seen.size > 0) out.hidden = [...seen].sort((a, b) => a - b);
  }
  if (typeof o.colorBy === 'string') out.colorBy = o.colorBy.slice(0, 64);
  if (o.envelope === true) out.envelope = true;
  if (Number.isInteger(o.run) && (o.run as number) >= 0 && (o.run as number) < MAX_HIDDEN) out.run = o.run as number;
  return out;
}

/** The view with run `k` shown or hidden. */
export function withRunShown(view: SweepView | undefined, k: number, shown: boolean): SweepView {
  const hidden = new Set(view?.hidden ?? []);
  if (shown) hidden.delete(k);
  else hidden.add(k);
  const next: SweepView = { ...view, hidden: [...hidden].sort((a, b) => a - b) };
  if (next.hidden!.length === 0) delete next.hidden;
  return next;
}

/** The view with only `runs` shown (every run when `runs` is null). */
export function withShown(sw: SweepInfo, view: SweepView | undefined, runs: readonly number[] | null): SweepView {
  const next: SweepView = { ...view };
  if (runs === null) delete next.hidden;
  else {
    const keep = new Set(runs);
    next.hidden = sw.runs.map((_, k) => k).filter((k) => !keep.has(k));
    if (next.hidden.length === 0) delete next.hidden;
  }
  return next;
}

/** A run's name in lists: its label ("r=4.7k, c=100n" or "run 3"). */
export const runName = (sw: SweepInfo, k: number): string => sw.runs[k]?.label || `run ${k + 1}`;
