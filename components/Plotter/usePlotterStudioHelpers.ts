/**
 * Pure Studio helper routines for PlotterTool so the main orchestrator stays modular and unit-testable. They read no
 * samples (P3c3a): what needs the arrays (formulas, the digital slice, the extremum jump, peaks, the rise-time
 * measurements) is done by the data core (lib/plotter/worker/studioJobs.ts, analysis.ts) and handed in here.
 */

import { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import {
  type SiteShade,
  FigureConfig,
  PLOT_THEMES,
  PlotAnnotation,
  PlotMarker,
  PlotThemeChoice,
  ShadedSpanItem,
  TraceConfig,
} from '../../lib/plotter/types';
import { makeWaveformId } from '../../lib/waveforms/types';
import { measuredLabel } from '../../lib/plotter/sweepView';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { DatasetShell } from '../../lib/plotter/data/shell';

const DEFAULT_PALETTE = PLOT_THEMES['mpl-grid'].palette;

/** Duplicate a selected marker, annotation, or shaded span with a gentle visual offset. */
export function duplicateCanvasItem(
  figure: FigureConfig,
  item: SelectedCanvasItem
): { patch: Partial<FigureConfig>; nextItem: SelectedCanvasItem } | null {
  const uid = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;

  if (item.kind === 'marker') {
    const src = figure.markers.find((m) => m.id === item.id);
    if (!src) return null;
    const copy: PlotMarker = {
      ...src,
      id: `mk_${uid}`,
      label: src.label ? `${src.label} copy` : '',
      labelDx: (src.labelDx ?? 14) + 12,
      labelDy: (src.labelDy ?? -24) - 10,
    };
    return {
      patch: { markers: [...figure.markers, copy] },
      nextItem: { kind: 'marker', id: copy.id },
    };
  }

  if (item.kind === 'annotation') {
    const src = figure.annotations.find((a) => a.id === item.id);
    if (!src) return null;
    const spanX = figure.xLim ? Math.abs(figure.xLim[1] - figure.xLim[0]) * 0.04 : 0;
    const copy: PlotAnnotation = {
      ...src,
      id: `ann_${uid}`,
      x: src.x + spanX,
      x2: src.x2 !== undefined ? src.x2 + spanX : undefined,
    };
    return {
      patch: { annotations: [...figure.annotations, copy] },
      nextItem: { kind: 'annotation', id: copy.id },
    };
  }

  if (item.kind === 'span') {
    const src = figure.spans.find((s) => s.id === item.id);
    if (!src) return null;
    const width = Math.abs(src.max - src.min);
    const copy: ShadedSpanItem = {
      ...src,
      id: `sp_${uid}`,
      min: src.min + width * 0.15,
      max: src.max + width * 0.15,
      followCursors: false,
      label: src.label ? `${src.label} copy` : 'Span',
    };
    return {
      patch: { spans: [...figure.spans, copy] },
      nextItem: { kind: 'span', id: copy.id },
    };
  }

  return null;
}

/** The trace of a 1-bit digital channel the core sliced from `source` (`sliceDigital`; the page chose the ids). */
export function buildSlicedDigitalTrace(source: PageTrace, channelId: string, datasetId: string, paletteIdx: number): TraceConfig {
  return {
    id: makeWaveformId('tr', `dig:${channelId}`),
    datasetId,
    channelId,
    label: `${source.config.label}_DIG`,
    unit: '',
    visible: true,
    color: DEFAULT_PALETTE[paletteIdx % DEFAULT_PALETTE.length],
    lineWidth: 1.8,
    lineStyle: 'solid',
    marker: 'none',
    markerSize: 4,
    opacity: 1,
    yAxis: 'left',
    subplot: 0,
    radix: 'bin',
  };
}


/** The X range Pin peaks and the rise-time note measure over: the zoom, else the home range (open ends: null). */
export function studioRange(figure: FigureConfig): [number | null, number | null] {
  const lim = figure.xLim ?? figure.homeXLim;
  const l0 = lim && lim[0] !== null ? lim[0] : null;
  const l1 = lim && lim[1] !== null ? lim[1] : null;
  return l0 !== null && l1 !== null ? [Math.min(l0, l1), Math.max(l0, l1)] : [l0, l1];
}

/** The core's `peaks` answer as Max and Min markers. */
export function buildPeakMarkers(
  activeTrace: PageTrace | null,
  peaks: { minX: number; minVal: number; maxX: number; maxVal: number } | null
): PlotMarker[] {
  if (!activeTrace || activeTrace.kind !== 'analog' || !peaks) return [];
  const ts = Date.now();
  return [
    {
      id: `mk_max_${ts}`,
      x: peaks.maxX,
      y: peaks.maxVal,
      traceId: activeTrace.config.id,
      label: 'Max',
      color: activeTrace.config.color,
      subplot: activeTrace.config.subplot,
      yAxis: activeTrace.config.yAxis,
    },
    {
      id: `mk_min_${ts + 1}`,
      x: peaks.minX,
      y: peaks.minVal,
      traceId: activeTrace.config.id,
      label: 'Min',
      color: activeTrace.config.color,
      subplot: activeTrace.config.subplot,
      yAxis: activeTrace.config.yAxis,
    },
  ];
}

/** The core's `riseNote` answer: the measurements, the record's first and last X and its middle sample. */
export interface RiseNoteData {
  riseTime1090: number | null;
  overshootPct: number | null;
  settlingTime: number | null;
  highLevel: number;
  x0: number | null;
  x1: number | null;
  yMid: number | null;
}

export function buildRiseTimeNote(
  activeTrace: PageTrace | null,
  figure: FigureConfig,
  isSiteDark: SiteShade,
  primaryXUnit: string,
  m: RiseNoteData | null,
  formatEngFn: (v: number, u?: string) => string,
  resolveThemeFn: (choice: PlotThemeChoice | undefined, dark: SiteShade) => { fg: string; axesBg: string }
): PlotAnnotation | null {
  if (!activeTrace || activeTrace.kind !== 'analog' || !m) return null;
  const [l0, l1] = studioRange(figure);
  const xMin = l0 ?? undefined;
  const xMax = l1 ?? undefined;
  const lines: string[] = [measuredLabel(activeTrace)];
  if (m.riseTime1090 !== null) lines.push(`t_r (10–90%): ${formatEngFn(m.riseTime1090, primaryXUnit)}`);
  if (m.overshootPct !== null) lines.push(`Overshoot: ${m.overshootPct.toFixed(1)}%`);
  if (m.settlingTime !== null) lines.push(`Settling (2%): ${formatEngFn(m.settlingTime, primaryXUnit)}`);
  if (lines.length === 1) return null;

  const x0 = xMin ?? m.x0 ?? 0;
  const x1 = xMax ?? m.x1 ?? 1;
  const theme = resolveThemeFn(figure.theme, isSiteDark);
  return {
    id: `ann_rise_${Date.now()}`,
    kind: 'textbox',
    x: x0 + 0.55 * (x1 - x0),
    y: Number.isFinite(m.highLevel) ? m.highLevel : m.yMid ?? 0,
    text: lines.join('\n'),
    color: theme.fg,
    bgColor: theme.axesBg,
    bgOpacity: 0.94,
    fontSize: 11,
    fontWeight: 'bold',
    textAlign: 'left',
    borderWidth: 1.2,
    padding: 8,
    subplot: activeTrace.config.subplot,
    yAxis: activeTrace.config.yAxis,
  };
}

export function buildCursorSpan(
  a: number,
  b: number,
  followCursors: boolean,
  color: string,
  subplot: number,
  label: string
): ShadedSpanItem {
  return {
    id: `${followCursors ? 'sp_ab_' : 'sp_'}${Date.now()}`,
    orientation: 'v',
    min: Math.min(a, b),
    max: Math.max(a, b),
    label,
    color,
    opacity: 0.16,
    followCursors,
    subplot,
  };
}

export function buildChannelTraceConfig(opts: {
  dataset: DatasetShell;
  channel: { id: string; name: string; unit: string; kind: 'analog' | 'digital'; digital?: { radix?: TraceConfig['radix'] } };
  color: string;
  yAxis?: 'left' | 'right';
  lineWidth?: number;
  expression?: string;
  idSeed?: string;
  /** O4a: the dataset's clock offset (`clock.ts` `clockOffsetOf`); 0 or absent for none. */
  xOffset?: number;
}): TraceConfig {
  const { dataset, channel, color, yAxis = 'left', lineWidth = 2, expression, idSeed, xOffset } = opts;
  return {
    id: makeWaveformId('tr', idSeed ?? `${dataset.id}:${channel.id}`),
    datasetId: dataset.id,
    channelId: channel.id,
    // Named by file only when the name clashes (F49): `relabelClashes` (lib/plotter/defaults.ts) after adding.
    label: channel.name,
    unit: channel.unit,
    visible: true,
    color,
    lineWidth,
    lineStyle: 'solid',
    marker: 'none',
    markerSize: 4,
    opacity: 1,
    yAxis,
    subplot: 0,
    radix: channel.digital?.radix,
    ...(expression ? { expression } : {}),
    ...(xOffset ? { xOffset } : {}),
  };
}

export function buildMissingDatasetTraces(
  ds: DatasetShell,
  existingTraces: TraceConfig[],
  nextColor: (idx: number) => string,
  xOffset = 0
): TraceConfig[] {
  const added: TraceConfig[] = [];
  for (const ch of ds.channels) {
    if (existingTraces.some((tr) => tr.datasetId === ds.id && tr.channelId === ch.id)) continue;
    added.push(
      buildChannelTraceConfig({
        dataset: ds,
        channel: ch,
        color: nextColor(existingTraces.length + added.length),
        xOffset,
      })
    );
  }
  return added;
}

export function removeSelectedItemsPatch(
  figure: FigureConfig,
  selectedItems: SelectedCanvasItem[]
): Partial<FigureConfig> {
  const mkIds = new Set(selectedItems.filter((x) => x.kind === 'marker').map((x) => x.id));
  const annIds = new Set(selectedItems.filter((x) => x.kind === 'annotation').map((x) => x.id));
  const spIds = new Set(selectedItems.filter((x) => x.kind === 'span').map((x) => x.id));
  return {
    markers: figure.markers.filter((m) => !mkIds.has(m.id)),
    annotations: figure.annotations.filter((a) => !annIds.has(a.id)),
    spans: figure.spans.filter((s) => !spIds.has(s.id)),
  };
}

/** The new channel a formula is kept in (the core adds it with the values) and its trace. */
export function buildDerivedTrace(opts: {
  baseDs: DatasetShell;
  expression: string;
  label: string;
  unit: string;
  traces: TraceConfig[];
  color: string;
}): { channelId: string; trace: TraceConfig } {
  const { baseDs, expression, label, unit, traces, color } = opts;
  const channel = { id: makeWaveformId('calc', `${expression}:${Date.now()}`), name: label, unit, kind: 'analog' as const };
  const leftUnit = traces.find((tr) => tr.yAxis === 'left' && tr.unit)?.unit ?? '';
  const trace = buildChannelTraceConfig({
    dataset: baseDs,
    channel,
    color,
    yAxis: unit && leftUnit && unit !== leftUnit ? 'right' : 'left',
    lineWidth: 2.2,
    expression,
    idSeed: channel.id,
  });
  return { channelId: channel.id, trace };
}
