/**
 * Good defaults for opened data (X4, D24, ux.md §5): what a file looks like without a click. Pure, so the page
 * (`usePlotterData.ts` through `usePlotterStudioHelpers.ts`) and the harness's table (`check-defaults.mjs`) run the
 * same rules.
 *
 * - **Axes and lanes by unit:** one unit → one axis; two → left and right axis (when `autoDualY`); three or four → a
 *   lane each; five to eight → lanes with a left and a right axis each (lane 3 takes the rest).
 * - **AC data as Bode lanes:** a magnitude in dB and a phase in degrees → magnitude lane over phase lane (log X from
 *   the reader); other units below them.
 * - **Digital channels:** digital mode (digital lanes over the analog lane), unless added to a plot the visitor took
 *   out of it (O4b). Log X for frequency data on opening, not when added to a plot that shows data.
 * - **The X label** is the first file's X name and unit on opening; a plot that shows data keeps its own label when
 *   data is added (BL232: also one the visitor typed).
 * - **Line width by point density:** ≤ 2 000 points 2 px, ≤ 100 000 points 1.5 px, more 1 px.
 * - **Names by file when they clash (F49):** a channel name opened from two or more files is labelled
 *   `name (file)` on every trace still carrying its automatic label.
 * - **Clock time (F44, O4a):** the earliest origin of the dated datasets becomes the figure's `xTimeOrigin` (also when
 *   they are added to a figure without one); they are placed by their clock time (their origin − the figure's as
 *   their traces' X offset) on a clock axis, unless a shown dataset is in seconds only: then the axis stays in
 *   seconds, nothing is shifted and the page offers "Show clock time" (`clock.ts` `clockAfterOpen`).
 */

import { makeWaveformId } from '../waveforms/types';
import { alignedTraces, clockAfterOpen, clockOffsetOf } from './clock';
import type { DatasetShell } from './data/shell';
import type { FigureConfig, SubplotConfig, TraceConfig } from './types';

export type LineClass = 'bold' | 'normal' | 'fine';
export const LINE_WIDTHS: Readonly<Record<LineClass, number>> = { bold: 2, normal: 1.5, fine: 1 };

/** The line width class for a trace of `points` samples. */
export function lineClass(points: number): LineClass {
  return points <= 2000 ? 'bold' : points <= 100_000 ? 'normal' : 'fine';
}

export function lineClassOf(width: number): LineClass | 'custom' {
  for (const k of Object.keys(LINE_WIDTHS) as LineClass[]) if (LINE_WIDTHS[k] === width) return k;
  return 'custom';
}

export type LayoutKind = 'single' | 'dual' | 'lanes' | 'bode' | 'digital';

/** At most this many traces of a dataset are shown at first (the rest are in the Data panel, hidden). */
export const VISIBLE_PER_DATASET = 8;
const MAX_LANE = 3;

const isPhase = (u: string) => u === 'deg' || u === '°' || u === 'rad';

/** The words for an axis of `unit` holding `names` (the channel's own name when it is alone). */
export function axisLabel(unit: string, names: string[]): string {
  if (names.length === 1) {
    const n = names[0];
    return !unit || n.endsWith(`[${unit}]`) || n.endsWith(`(${unit})`) ? n : `${n} [${unit}]`;
  }
  const q = QUANTITY[unit];
  return q ? `${q} [${unit}]` : unit ? `[${unit}]` : '';
}

const QUANTITY: Record<string, string> = {
  V: 'Voltage', mV: 'Voltage', A: 'Current', mA: 'Current', W: 'Power', dB: 'Magnitude', deg: 'Phase', '°': 'Phase',
  rad: 'Phase', Hz: 'Frequency', s: 'Time', 'Ω': 'Resistance', '°C': 'Temperature', K: 'Temperature',
};

interface Slot {
  subplot: number;
  yAxis: 'left' | 'right';
}

/** Lanes and axes for distinct units in order (the rule in the header). */
function unitSlots(units: string[], dualY: boolean): { kind: LayoutKind; slots: Map<string, Slot> } {
  const slots = new Map<string, Slot>();
  const k = units.length;
  if (k <= 1) {
    units.forEach((u) => slots.set(u, { subplot: 0, yAxis: 'left' }));
    return { kind: 'single', slots };
  }
  if (k === 2 && dualY) {
    slots.set(units[0], { subplot: 0, yAxis: 'left' });
    slots.set(units[1], { subplot: 0, yAxis: 'right' });
    return { kind: 'dual', slots };
  }
  units.forEach((u, i) => {
    if (k <= 4) slots.set(u, { subplot: i, yAxis: 'left' });
    else slots.set(u, i < 8 ? { subplot: i >> 1, yAxis: i % 2 === 0 ? 'left' : 'right' } : { subplot: MAX_LANE, yAxis: 'right' });
  });
  return { kind: 'lanes', slots };
}

interface ChannelRef {
  ds: DatasetShell;
  ch: DatasetShell['channels'][number];
}

/** Names by file when they clash (F49): the new labels of traces whose label is still automatic. */
export function relabelClashes(traces: TraceConfig[], datasets: DatasetShell[]): TraceConfig[] {
  const byId = new Map(datasets.map((d) => [d.id, d]));
  const ref = (tr: TraceConfig): ChannelRef | null => {
    const ds = byId.get(tr.datasetId);
    const ch = ds?.channels.find((c) => c.id === tr.channelId);
    return ds && ch ? { ds, ch } : null;
  };
  const groups = new Map<string, Set<string>>();
  for (const tr of traces) {
    const r = ref(tr);
    if (!r || tr.expression) continue;
    const set = groups.get(r.ch.name) ?? new Set<string>();
    set.add(r.ds.id);
    groups.set(r.ch.name, set);
  }
  const fileName = (ds: DatasetShell, clashIds: Set<string>): string => {
    const others = [...clashIds].map((id) => byId.get(id)).filter((d): d is DatasetShell => !!d && d.id !== ds.id);
    if (!others.some((d) => d.runLabel === ds.runLabel)) return ds.runLabel;
    if (!others.some((d) => d.name === ds.name)) return ds.name;
    return `${ds.runLabel} #${[...clashIds].indexOf(ds.id) + 1}`;
  };
  let changed = false;
  const out = traces.map((tr) => {
    const r = ref(tr);
    if (!r || tr.expression) return tr;
    const { ds, ch } = r;
    const auto = tr.label === ch.name || (tr.label.startsWith(`${ch.name} (`) && tr.label.endsWith(')'));
    if (!auto) return tr;
    const ids = groups.get(ch.name) as Set<string>;
    const label = ids.size > 1 ? `${ch.name} (${fileName(ds, ids)})` : ch.name;
    if (label === tr.label) return tr;
    changed = true;
    return { ...tr, label };
  });
  return changed ? out : traces;
}

export interface IngestInput {
  existingDatasets: DatasetShell[];
  existingTraces: TraceConfig[];
  incoming: DatasetShell[];
  figure: FigureConfig;
  /** True when the incoming data starts a new workspace (opened over the start screen or the examples). */
  replace: boolean;
  palette: readonly string[];
}

export interface IngestResult {
  datasets: DatasetShell[];
  traces: TraceConfig[];
  figure: FigureConfig;
  firstNewTraceId: string | null;
  layout: LayoutKind;
}

/** The datasets, traces and figure after opening `incoming` (the rules in the header). */
export function ingestWithDefaults(input: IngestInput): IngestResult {
  const { existingDatasets, existingTraces, incoming, figure: prev, replace, palette } = input;
  const keepDs = replace ? [] : existingDatasets;
  const clock = clockAfterOpen(prev, replace, existingDatasets, existingTraces, incoming);
  const clockFig = { ...prev, ...clock.fields };
  const keepTr = replace ? [] : clock.alignExisting && clock.fields.xTimeOrigin != null ? alignedTraces(existingTraces, existingDatasets, clock.fields.xTimeOrigin) : existingTraces;
  const datasets = [...keepDs, ...incoming];
  const first = incoming[0];

  // New traces: colour, visibility, line width by density, X offset by clock time.
  const fresh: TraceConfig[] = [];
  let colorIdx = keepTr.length;
  for (const ds of incoming) {
    const width = LINE_WIDTHS[lineClass(ds.time.n)];
    const xOffset = clockOffsetOf(ds, clockFig);
    ds.channels.forEach((ch, i) => {
      fresh.push({
        id: makeWaveformId('tr', `${ds.id}:${ch.id}:${keepTr.length + fresh.length}`),
        datasetId: ds.id,
        channelId: ch.id,
        label: ch.name,
        unit: ch.unit,
        visible: i < VISIBLE_PER_DATASET,
        color: palette[colorIdx++ % palette.length],
        lineWidth: width,
        lineStyle: 'solid',
        marker: 'none',
        markerSize: 4,
        opacity: 1,
        yAxis: 'left',
        subplot: 0,
        radix: ch.digital?.radix ?? 'hex',
        ...(xOffset ? { xOffset } : {}),
      });
    });
  }
  const kindOf = new Map<string, 'analog' | 'digital'>();
  for (const ds of datasets) for (const ch of ds.channels) kindOf.set(`${ds.id}\u0000${ch.id}`, ch.kind);
  const isDigital = (tr: TraceConfig) => kindOf.get(`${tr.datasetId}\u0000${tr.channelId}`) === 'digital';
  // O4b (ux.md §1 "No forced modes"): a plot the visitor took out of the digital lanes (digital channels shown in
  // another plot type) stays out when more digital data is added.
  const leftDigital = !replace && prev.mode !== 'digital' && keepTr.some(isDigital);
  const anyDigital = !leftDigital && (fresh.some(isDigital) || (!replace && prev.mode === 'digital'));

  let layout: LayoutKind;
  let subplotMode: FigureConfig['subplotMode'] = replace ? 'single' : prev.subplotMode;
  let subplotConfigs: Record<number, SubplotConfig> | undefined = replace ? undefined : prev.subplotConfigs;
  let yLeftLabel = replace ? '' : prev.yLeftLabel;
  let yRightLabel = replace ? '' : prev.yRightLabel;
  const analogFresh = fresh.filter((t) => !isDigital(t));

  if (replace) {
    const shown = analogFresh.filter((t) => t.visible);
    const units: string[] = [];
    for (const t of shown) if (!units.includes(t.unit)) units.push(t.unit);
    const namesOf = (pick: (t: TraceConfig) => boolean) => [...new Set(shown.filter(pick).map((t) => t.label))];
    const dB = units.includes('dB');
    const phase = units.find(isPhase);
    if (anyDigital) {
      layout = 'digital';
      subplotMode = 'stacked';
      const { slots } = unitSlots(units.slice(0, 2), true);
      for (const t of analogFresh) t.yAxis = slots.get(t.unit)?.yAxis ?? 'left';
      yLeftLabel = units[0] !== undefined ? axisLabel(units[0], namesOf((t) => t.unit === units[0])) : '';
      yRightLabel = units[1] !== undefined ? axisLabel(units[1], namesOf((t) => t.unit === units[1])) : '';
    } else if (dB && phase) {
      layout = 'bode';
      subplotMode = 'stacked';
      const rest = units.filter((u) => u !== 'dB' && u !== phase);
      const lane = (u: string) => (u === 'dB' ? 0 : u === phase ? 1 : rest.includes(u) ? Math.min(MAX_LANE, 2 + rest.indexOf(u)) : 0);
      for (const t of analogFresh) t.subplot = lane(t.unit);
      subplotConfigs = {};
      for (const u of units) {
        const l = lane(u);
        if (!subplotConfigs[l]) subplotConfigs[l] = { yLeftLabel: axisLabel(u, namesOf((t) => t.unit === u)) };
      }
    } else {
      const { kind, slots } = unitSlots(units, prev.autoDualY !== false);
      layout = kind;
      for (const t of analogFresh) {
        const s = slots.get(t.unit);
        if (s) {
          t.subplot = s.subplot;
          t.yAxis = s.yAxis;
        }
      }
      if (kind === 'lanes') {
        subplotMode = 'stacked';
        subplotConfigs = {};
        for (const u of units) {
          const s = slots.get(u) as Slot;
          if (s.yAxis === 'left' && !subplotConfigs[s.subplot]) subplotConfigs[s.subplot] = { yLeftLabel: axisLabel(u, namesOf((t) => t.unit === u)) };
        }
      } else {
        yLeftLabel = units[0] !== undefined ? axisLabel(units[0], namesOf((t) => t.unit === units[0])) : '';
        yRightLabel = kind === 'dual' ? axisLabel(units[1], namesOf((t) => t.unit === units[1])) : '';
      }
    }
  } else {
    // Added to an open plot: a unit already shown goes where it is; a new one takes the free right axis of a single
    // plot or the next lane of stacked ones; the plot's layout is not rearranged.
    const where = new Map<string, Slot>();
    for (const t of keepTr) if (t.visible && !where.has(t.unit)) where.set(t.unit, { subplot: t.subplot, yAxis: t.yAxis });
    let rightFree = !keepTr.some((t) => t.visible && t.yAxis === 'right');
    let nextLane = Math.min(MAX_LANE, keepTr.reduce((m, t) => Math.max(m, t.subplot), -1) + 1);
    for (const t of analogFresh) {
      let s = where.get(t.unit);
      if (!s) {
        if (subplotMode === 'stacked' && prev.mode !== 'digital') s = { subplot: nextLane, yAxis: 'left' };
        else if (rightFree && prev.autoDualY !== false && where.size > 0) {
          s = { subplot: 0, yAxis: 'right' };
          rightFree = false;
          if (!yRightLabel) yRightLabel = axisLabel(t.unit, [t.label]);
        } else s = { subplot: 0, yAxis: 'left' };
        if (s.subplot === nextLane) nextLane = Math.min(MAX_LANE, nextLane + 1);
        where.set(t.unit, s);
      }
      t.subplot = s.subplot;
      t.yAxis = s.yAxis;
    }
    layout = anyDigital ? 'digital' : subplotMode === 'stacked' ? 'lanes' : keepTr.concat(fresh).some((t) => t.visible && t.yAxis === 'right') ? 'dual' : 'single';
    if (anyDigital) subplotMode = 'stacked';
  }

  const traces = relabelClashes([...keepTr, ...fresh], datasets);
  // O4b, BL232: the file's X (its name as the label, log X for frequency data) on opening, or when added to a plot
  // that shows nothing; else the plot's own X, so a label the visitor typed stays.
  const fileX = replace || !keepTr.some((t) => t.visible);
  const figure: FigureConfig = {
    ...prev,
    title: replace ? first.name : prev.title,
    xLabel: !fileX ? prev.xLabel : first.timeOrigin !== undefined ? first.xName : first.xUnit ? `${first.xName} [${first.xUnit}]` : first.xName,
    yLeftLabel,
    yRightLabel,
    xScale: fileX ? (first.xLogDefault ? 'log' : 'linear') : prev.xScale,
    mode: anyDigital ? 'digital' : replace ? 'line' : prev.mode,
    subplotMode,
    subplotConfigs,
    ...clock.fields,
    xLim: null,
    yLeftLim: null,
    yRightLim: null,
    homeXLim: null,
    homeYLeftLim: null,
  };
  if (!subplotConfigs) delete figure.subplotConfigs;
  if (figure.xTimeAxis === undefined) delete figure.xTimeAxis;
  if (figure.xClockAlign === undefined) delete figure.xClockAlign;
  return { datasets, traces, figure, firstNewTraceId: fresh[0]?.id ?? null, layout };
}

export interface LaneSummary {
  lane: number;
  left: string[];
  right: string[];
  digital: number;
}

/** What a figure shows (the harness's table): the lanes with their axes' units, the line width classes. */
export function describeDefaults(traces: TraceConfig[], figure: FigureConfig, digitalIds: Set<string> = new Set()): { lanes: LaneSummary[]; widths: string[]; timeAxis: boolean; xLog: boolean; mode: string } {
  const shown = traces.filter((t) => t.visible);
  const lanes = new Map<number, LaneSummary>();
  const add = (lane: number) => lanes.get(lane) ?? (lanes.set(lane, { lane, left: [], right: [], digital: 0 }).get(lane) as LaneSummary);
  for (const t of shown) {
    if (digitalIds.has(t.id)) {
      if (figure.mode === 'digital') add(-1).digital++;
      continue;
    }
    const lane = figure.mode === 'digital' ? 0 : figure.subplotMode === 'stacked' ? t.subplot : 0;
    const l = add(lane);
    const list = t.yAxis === 'right' ? l.right : l.left;
    if (!list.includes(t.unit)) list.push(t.unit);
  }
  return {
    lanes: [...lanes.values()].sort((a, b) => a.lane - b.lane),
    widths: [...new Set(shown.map((t) => lineClassOf(t.lineWidth)))],
    timeAxis: typeof figure.xTimeOrigin === 'number',
    xLog: figure.xScale === 'log',
    mode: figure.mode,
  };
}
