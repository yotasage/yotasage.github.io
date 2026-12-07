/**
 * L6b: what the overview draws for each log, from the page state: the lane's log, colour, unit and clock (N of the
 * shown pair on P's clock, typed or fitted, D19), its visits as a band coloured by code or run, its runs, the chosen
 * range and excluded ranges on the reference clock, the chart's colours from the plotter's CSS variables.
 */
import { MONO_FONT } from '../../lib/plotter/render/ctx';
import { codeColour, runColour, type ChartTheme } from '../../lib/inl/chart/theme';
import type { BandSet, RunMark } from '../../lib/inl/chart/overview';
import { refTime } from '../../lib/inl/overview';
import type { LevelsResult } from '../../lib/inl/levelTypes';
import type { LogClock, StepsResult } from '../../lib/inl/types';
import { logColour, logName } from './LogsPanel';
import { EMPTY_SELECTION, type InlSession, type LogSelectionEdit } from './useInlSession';

export interface LaneMeta {
  id: string;
  name: string;
  colour: string;
  unit: string;
  clock: LogClock | null;
  /** The log's first reading on its own clock (the clock's reference when it has none), and whether times are clock times. */
  first: number;
  timed: boolean;
  startMs: number | null;
  endMs: number | null;
  n: number;
}

/** The lanes in the Logs panel's order; N of the shown pair carries its clock onto P's. */
export function laneMetas(x: InlSession): LaneMeta[] {
  const logs = x.logs?.logs ?? [];
  const parts = new Map((x.logs?.parts ?? []).map((p) => [p.id, p]));
  let nId: string | null = null;
  let clock: LogClock | null = null;
  if (x.pairKey) {
    const [p, n] = x.pairKey.split('|');
    const pa = x.result?.pairs.find((q) => q.p === p && q.n === n);
    clock = x.edit.clocks[x.pairKey] ?? pa?.pair.value?.clock ?? null;
    nId = clock ? n : null;
  }
  return logs.map((l, i) => ({
    id: l.id, name: logName(x.edit, l), colour: logColour(x.edit, l, i), unit: parts.get(l.parts[0])?.unit ?? '',
    clock: l.id === nId ? clock : null, first: l.startMs ?? 0, timed: l.startMs !== null, startMs: l.startMs, endMs: l.endMs, n: l.n,
  }));
}

/** A key that changes when a lane's data must be read again (its parts, readings or clock). */
export function lanesKey(x: InlSession, metas: readonly LaneMeta[]): string {
  const logs = new Map((x.logs?.logs ?? []).map((l) => [l.id, l]));
  return JSON.stringify(metas.map((m) => [m.id, m.n, logs.get(m.id)?.parts.join('/'), m.clock && [m.clock.offsetMs, m.clock.ratePpm, m.clock.refMs]]));
}

export interface LaneSteps {
  bands: BandSet;
  runs: RunMark[];
  steps: StepsResult;
  levels: LevelsResult;
}

/** The lane's visits as a band (by code: a ramp over the levels; by run) and its runs, on the reference clock. */
export function laneSteps(x: InlSession, m: LaneMeta, colourBy: 'code' | 'run', runWord: (n: number) => string): LaneSteps | null {
  const la = x.result?.logs.find((l) => l.log === m.id);
  const steps = la?.steps.value;
  const levels = la?.levels.value;
  if (!steps || !levels) return null;
  const vs = steps.visits;
  const startMs = new Float64Array(vs.length);
  const endMs = new Float64Array(vs.length);
  const colours: string[] = new Array(vs.length);
  const count = levels.levels.length;
  for (let i = 0; i < vs.length; i++) {
    startMs[i] = refTime(vs[i].startMs, m.clock, m.first);
    endMs[i] = refTime(vs[i].endMs, m.clock, m.first);
    const a = levels.visits[i];
    colours[i] = !a || a.level < 0 ? '#9aa3b2' : colourBy === 'code' ? codeColour(a.level, count) : a.run < 0 ? '#9aa3b2' : runColour(a.run);
  }
  const runs: RunMark[] = levels.runs.map((r, k) => ({
    startMs: refTime(vs[r.members[0]].startMs, m.clock, m.first),
    endMs: refTime(vs[r.members[r.members.length - 1]].endMs, m.clock, m.first),
    label: runWord(k + 1),
    colour: runColour(k),
  }));
  return { bands: { startMs, endMs, colours }, runs, steps, levels };
}

/** The lane's selection on the reference clock. */
export function laneSelection(x: InlSession, m: LaneMeta): { range: { fromMs: number; toMs: number }; exclusions: Array<[number, number]>; edit: LogSelectionEdit } {
  const sel = x.edit.selections[m.id] ?? EMPTY_SELECTION;
  const r = (t: number | null, open: number) => (t === null ? open : refTime(t, m.clock, m.first));
  return {
    range: { fromMs: r(sel.fromMs, -Infinity), toMs: r(sel.toMs, Infinity) },
    exclusions: sel.exclusions.map(([a, b]): [number, number] => [r(a, -Infinity), r(b, Infinity)]),
    edit: sel,
  };
}

/** The chart's colours from the plotter's tokens on `el` (a node inside the tool's root). */
export function chartTheme(el: Element): ChartTheme {
  const cs = getComputedStyle(el);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    bg: v('--pl-canvas', '#ffffff'), plot: v('--pl-canvas', '#ffffff'), grid: v('--pl-canvas-grid', '#dfe3ea'), gridMinor: v('--pl-well', '#f2f4f7'),
    axis: v('--pl-line-strong', '#8a93a3'), ink: v('--pl-ink', '#1b2330'), ink2: v('--pl-ink-2', '#526075'),
    sans: v('--pl-font', 'Inter, system-ui, sans-serif'), mono: MONO_FONT,
    accent: v('--pl-accent', '#a21caf'), flag: '#D55E00', excluded: v('--pl-bad', '#b42318'), outside: v('--pl-ink-3', '#7f7f7f'),
  };
}
