/**
 * L6b: what the overview draws for each log, from the page state: the lane's log, colour, unit and clock (N of the
 * shown pair on P's clock, typed or fitted, D19), its visits as a band coloured by code or run, its runs, the chosen
 * range and excluded ranges on the reference clock, the chart's colours from the plotter's CSS variables.
 */
import { MONO_FONT } from '../../lib/plotter/render/ctx';
import { codeColour, runColour, type ChartTheme } from '../../lib/inl/chart/theme';
import type { BandSet, LaneInput, OverviewInput, RunMark } from '../../lib/inl/chart/overview';
import { refTime, type OverviewLane } from '../../lib/inl/overview';
import type { LevelsResult } from '../../lib/inl/levelTypes';
import type { LogClock, StepsResult } from '../../lib/inl/types';
import { pairLaneId, pairTraceId, parsePairLaneId } from '../../lib/inl/pairLane';
import type { PairedVisit } from '../../lib/inl/pairTypes';
import type { ChartStyle, ChartTrace, ChartView } from '../../lib/inl/plot/frame';
import { chartKey } from '../../lib/inl/plot/view';
import type { OverviewLaneSpec } from '../../lib/inl/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';
import { countText } from './format';
import { acceptedPairs, logColour, logName, pairsOf } from './logLook';
import { PAIR_COLOURS } from './resultSources';
import { EMPTY_SELECTION, type InlSession, type LogSelectionEdit } from './useInlSession';

/** V4b-1: the Sweep's chart key; its time domain is the view's `time` x, each lane's y its own panel's (K16: here, so the
 *  page names it without loading the Sweep's part). */
export const SWEEP_KEY = chartKey('sweep', 'lanes');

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
  /** V2b: the log whose visits, selection, mask and picks the lane shows (its own id; P for the pair's sweep). */
  src: string;
  /** The logs a stretch left out on the lane goes to (P and N for the pair's sweep). */
  logs: string[];
  /** V2b: the pair's trace the lane is, and what the core made its sweep with (a new one reads it again). */
  trace?: string;
  sweep?: string;
  /** K24c (BL255): on the pair's A − B and common mode, N's lane: their range is where both sides' meet. */
  other?: LaneMeta;
  /** K24c (BL251): on N's lane with a clock, P's log id: the clock it is shown on. */
  onto?: string;
}

/** V2b (D34): the traces of an accepted pair on the Sweep tab: A − B (the main lane), P, N and the common mode. */
export type PairTrace = 'diff' | 'p' | 'n' | 'cm';
export const PAIR_TRACES: readonly PairTrace[] = ['diff', 'p', 'n', 'cm'];
export const DIFF_COLOUR = (k: number) => (k ? PAIR_COLOURS[k % PAIR_COLOURS.length] : '#0b7285');
export const CM_COLOURS = ['#7048e8', '#ae3ec9', '#f76707', '#74b816', '#1098ad', '#d6336c', '#4263eb', '#a0785a'] as const;
const CM_COLOUR = (k: number) => CM_COLOURS[k % CM_COLOURS.length];

/** The lanes in the Logs panel's order; N of each pair carries its clock onto P's (a suggested pair beside an accepted
 *  one only when the logs look like a pair). */
export function laneMetas(x: InlSession): LaneMeta[] {
  const logs = x.logs?.logs ?? [];
  const parts = new Map((x.logs?.parts ?? []).map((p) => [p.id, p]));
  const clocks = new Map<string, { clock: LogClock; onto: string }>();
  pairsOf(x).forEach((q, k) => {
    const [p, n] = q.key.split('|');
    const pr = x.result?.pairs.find((a) => a.p === p && a.n === n)?.pair.value;
    const clock = x.edit.clocks[q.key] ?? pr?.clock;
    if (clock && (!k || !q.candidate || pr?.suggestion.suggested)) clocks.set(n, { clock, onto: p });
  });
  return logs.map((l, i) => ({
    id: l.id, name: logName(x.edit, l), colour: logColour(x.edit, l, i), unit: parts.get(l.parts[0])?.unit ?? '',
    clock: clocks.get(l.id)?.clock ?? null, onto: clocks.get(l.id)?.onto, first: l.startMs ?? 0, timed: l.startMs !== null, startMs: l.startMs, endMs: l.endMs, n: l.n,
    src: l.id, logs: [l.id],
  }));
}

/** V2b: each accepted pair's P and N lanes when the pair has a result (its sweep exists in the core); `k` its place. */
export function sweepPairs(x: InlSession, metas: readonly LaneMeta[]): Array<{ p: LaneMeta; n: LaneMeta; sweep: string; k: number }> {
  return acceptedPairs(x).flatMap((q, k) => {
    const [pid, nid] = q.key.split('|');
    const r = x.result?.pairs.find((a) => a.p === pid && a.n === nid)?.pair.value;
    const p = metas.find((m) => m.id === pid);
    const n = metas.find((m) => m.id === nid);
    if (!r || !p || !n) return [];
    return [{ p, n, k, sweep: JSON.stringify([r.clock.offsetMs, r.clock.ratePpm, r.clock.refMs, r.settings.pairWithin]) }];
  });
}

/**
 * V2b: the lanes the Sweep tab draws. With an accepted, analysed pair: A − B first (`pair:diff` on P's times, P's
 * visits and runs), then P, N and the common mode where `shown`, then (K24c) the next pair's, then the other logs; else
 * every log, as before. `shown` is by trace id, or by the kind of trace for every pair (a figure's lanes).
 */
export function sweepLanes(x: InlSession, metas: readonly LaneMeta[], shown: Readonly<Record<PairTrace, boolean>> | ((trace: string) => boolean), cmName: (p: string, n: string) => string): LaneMeta[] {
  const prs = sweepPairs(x, metas);
  if (!prs.length) return metas.slice();
  const out: LaneMeta[] = [];
  for (const { p, n, sweep, k } of prs) {
    const on = (tr: PairTrace) => (typeof shown === 'function' ? shown(pairTraceId(tr, k)) : shown[tr]);
    const pair = (trace: 'diff' | 'cm'): LaneMeta => ({
      ...p, id: pairLaneId(trace, p.id, n.id), name: trace === 'diff' ? `${p.name} − ${n.name}` : cmName(p.name, n.name), colour: trace === 'diff' ? DIFF_COLOUR(k) : CM_COLOUR(k),
      src: p.id, logs: [p.id, n.id], trace: pairTraceId(trace, k), sweep, other: n,
    });
    if (on('diff') || !(on('p') || on('n') || on('cm'))) out.push(pair('diff'));
    if (on('p')) out.push({ ...p, trace: pairTraceId('p', k) });
    if (on('n')) out.push({ ...n, trace: pairTraceId('n', k) });
    if (on('cm')) out.push(pair('cm'));
  }
  for (const m of metas) if (!prs.some((q) => m === q.p || m === q.n)) out.push(m);
  return out;
}

/**
 * V6a: the pair's traces without a lane (hidden ones the Sweep leaves out), as legend and Traces ▾ entries on the first
 * lane's panel, so a click there shows them (plotLooks.ts' default-hidden P, N and common mode).
 */
export function absentPairTraces(x: InlSession, logMetas: readonly LaneMeta[], lanes: readonly LaneMeta[], cmName: (p: string, n: string) => string): ChartTrace[] {
  if (!lanes.length) return [];
  const panel = lanes[0].trace ?? `log:${lanes[0].id}`;
  const all = sweepPairs(x, logMetas).flatMap(({ p, n, k }): ChartTrace[] => [
    { id: pairTraceId('diff', k), label: `${p.name} − ${n.name}`, kind: 'line', colour: DIFF_COLOUR(k), panel },
    { id: pairTraceId('p', k), label: p.name, kind: 'line', colour: p.colour, panel },
    { id: pairTraceId('n', k), label: n.name, kind: 'line', colour: n.colour, panel },
    { id: pairTraceId('cm', k), label: cmName(p.name, n.name), kind: 'line', colour: CM_COLOUR(k), panel },
  ]);
  return all.filter((tr) => !lanes.some((m) => m.trace === tr.id));
}

/** V6a: what the Sweep's bands are coloured by, chosen in its Show ▾ (ChartStrip.tsx) and kept while the page is open. */
export type BandColour = 'code' | 'run';
let bandColour: BandColour = 'code';
const bandSubs = new Set<() => void>();
export const getBandColour = (): BandColour => bandColour;
export function setBandColour(c: BandColour): void {
  if (c === bandColour) return;
  bandColour = c;
  bandSubs.forEach((f) => f());
}
export const subscribeBandColour = (f: () => void): (() => void) => {
  bandSubs.add(f);
  return () => {
    bandSubs.delete(f);
  };
};

/** K16 (BL254): whether a zoomed Sweep fits each lane's value axis to the readings shown (on) or keeps the whole log's
 *  range (off), chosen in its Show ▾ (ChartStrip.tsx) and kept while the page is open. */
let fitValues = true;
const fitSubs = new Set<() => void>();
export const getFitValues = (): boolean => fitValues;
export function setFitValues(on: boolean): void {
  if (on === fitValues) return;
  fitValues = on;
  fitSubs.forEach((f) => f());
}
export const subscribeFitValues = (f: () => void): (() => void) => {
  fitSubs.add(f);
  return () => {
    fitSubs.delete(f);
  };
};

/** A key that changes when a lane's data must be read again (its parts, readings or clock). */
export function lanesKey(x: InlSession, metas: readonly LaneMeta[]): string {
  const logs = new Map((x.logs?.logs ?? []).map((l) => [l.id, l]));
  return JSON.stringify(metas.map((m) => [m.id, m.n, logs.get(m.src)?.parts.join('/'), logs.get(m.src)?.time, m.clock && [m.clock.offsetMs, m.clock.ratePpm, m.clock.refMs], m.sweep ?? null]));
}

export interface LaneSteps {
  bands: BandSet;
  runs: RunMark[];
  steps: StepsResult;
  levels: LevelsResult;
}

/** The lane's visits as a band (by code: a ramp over the levels; by run) and its runs, on the reference clock. */
export function laneSteps(x: InlSession, m: LaneMeta, colourBy: 'code' | 'run', runWord: (n: number) => string): LaneSteps | null {
  const la = x.result?.logs.find((l) => l.log === m.src);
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

/** K9 (BL424): on the pair's A − B lane, the paired visit of P's visit `i` (null on other lanes or when unpaired). */
export function pairedVisitOf(x: InlSession, laneId: string, i: number): PairedVisit | null {
  const id = parsePairLaneId(laneId);
  if (!id || id.kind !== 'diff') return null;
  return x.result?.pairs.find((q) => q.p === id.p && q.n === id.n)?.pair.value?.pairs.find((q) => q.p === i) ?? null;
}

/** The lane's selection on the reference clock. */
export function laneSelection(x: InlSession, m: LaneMeta): { range: { fromMs: number; toMs: number }; exclusions: Array<[number, number]>; edit: LogSelectionEdit } {
  const sel = x.edit.selections[m.src] ?? EMPTY_SELECTION;
  const r = (t: number | null, open: number) => (t === null ? open : refTime(t, m.clock, m.first));
  const n = m.other ? laneSelection(x, m.other).range : null;
  const range = { fromMs: r(sel.fromMs, -Infinity), toMs: r(sel.toMs, Infinity) };
  // P's and N's shared range differ by rounding only: N's side counts where one of them has its own.
  const both = n && (sel.own || x.edit.selections[m.other!.id]?.own) ? { fromMs: Math.max(range.fromMs, n.fromMs), toMs: Math.min(range.toMs, n.toMs) } : range;
  return {
    range: both,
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

/** E2b: the whole span's columns of the Sweep (Overview.tsx, and the Export tab's sweep.ts). */
export const SWEEP_COLUMNS = 2048;

/** E2b (D83): a Sweep figure's time span and lanes, as the worker sent them (Overview.tsx, components/Inl/export/inputs/sweep.ts). */
export interface SweepLanes {
  fromMs: number;
  toMs: number;
  timed: boolean;
  lanes: LaneInput[];
}

/** The whole span of the lanes on the reference clock, padded by 1 % (at least a second); the logs' own ends, or asked of the worker. */
export async function sweepSpan(x: InlSession, ms: readonly LaneMeta[], specs: OverviewLaneSpec[]): Promise<[number, number] | null> {
  let from = Infinity;
  let to = -Infinity;
  if (ms.every((m) => m.startMs !== null && m.endMs !== null)) {
    for (const m of ms) {
      const off = m.clock ? m.clock.offsetMs : 0;
      from = Math.min(from, m.startMs! + off);
      to = Math.max(to, m.endMs! + off);
    }
  } else {
    const probe = await x.overview(-8.64e15, 8.64e15, 1, specs);
    if (!probe) return null;
    for (const l of probe.lanes) {
      from = Math.min(from, l.startMs);
      to = Math.max(to, l.endMs);
    }
  }
  if (!(to >= from)) return null;
  const pad = Math.max(1000, (to - from) * 0.01);
  return [from - pad, to + pad];
}

/** The lanes' chart inputs: the view's columns before the whole span's, the bands and runs, the selection, the readings used. */
export function sweepLaneInputs(x: InlSession, ms: readonly LaneMeta[], st: readonly (LaneSteps | null)[], fulls: ReadonlyMap<string, OverviewLane>, views: ReadonlyMap<string, OverviewLane>, t: TFunc): LaneInput[] {
  return ms.map((m, k) => {
    const full = fulls.get(m.id);
    const view = views.get(m.id);
    const sel = laneSelection(x, m);
    const mask = x.result?.logs.find((l) => l.log === m.src)?.mask.value;
    return {
      id: m.trace ?? `log:${m.id}`, name: m.name, unit: m.unit, colour: m.colour, sources: [view, full].filter((q): q is OverviewLane => !!q),
      lo: full?.lo ?? NaN, hi: full?.hi ?? NaN, startMs: full?.startMs ?? NaN, endMs: full?.endMs ?? NaN,
      bands: st[k]?.bands ?? null, runs: st[k]?.runs ?? [], gaps: full?.gaps ?? new Float64Array(0), parts: full?.parts ?? new Float64Array(0),
      range: sel.range, exclusions: sel.exclusions, note: mask ? t('inl.ov.usedShort', { kept: countText(mask.kept), n: countText(mask.n) }) : undefined,
    };
  });
}

/** The Sweep chart's input at a theme and size, without hover and drag (the screen spreads its own over it). */
export function sweepInput(s: SweepLanes, theme: ChartTheme, width: number, height: number, view: ChartView | undefined, style: ChartStyle, names: Record<string, string>): OverviewInput {
  return { width, height, fromMs: s.fromMs, toMs: s.toMs, timed: s.timed, lanes: s.lanes, theme, hoverX: null, drag: null, view, style, names };
}
