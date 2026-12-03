/**
 * Pure Studio helper routines for PlotterTool so the main orchestrator stays modular and unit-testable.
 */

import { sliceAnalogToDigital } from '../../lib/plotter/decoders';
import { ExtremumDirection, ExtremumKind, findDirectionalExtremum } from '../../lib/plotter/extrema';
import { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import {
  FigureConfig,
  PLOT_THEMES,
  PlotAnnotation,
  PlotMarker,
  PlotMode,
  PlotThemeChoice,
  ResolvedTrace,
  ShadedSpanItem,
  TraceConfig,
} from '../../lib/plotter/types';
import { WaveformDataset, makeWaveformId } from '../../lib/waveforms/types';
export interface StudioCommandItem {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  keywords?: string;
  run: () => void;
}

const DEFAULT_PALETTE = PLOT_THEMES['mpl-grid'].palette;

/** Atomically merge one or more newly parsed datasets into existing datasets & trace configs. */
export function mergeParsedDatasetsBatch(
  existingDatasets: WaveformDataset[],
  existingTraces: TraceConfig[],
  incoming: WaveformDataset[],
  palette: readonly string[] = DEFAULT_PALETTE
): { datasets: WaveformDataset[]; traces: TraceConfig[]; firstNewTraceId: string | null } {
  const datasets = [...existingDatasets, ...incoming];
  const traces = [...existingTraces];
  let colorIdx = traces.length;
  let firstNewTraceId: string | null = null;

  for (const ds of incoming) {
    for (let i = 0; i < ds.channels.length; i++) {
      const ch = ds.channels[i];
      const id = makeWaveformId('tr', `${ds.id}:${ch.id}:${traces.length}`);
      if (!firstNewTraceId) firstNewTraceId = id;
      traces.push({
        id,
        datasetId: ds.id,
        channelId: ch.id,
        label: ch.name,
        unit: ch.unit,
        visible: i < 8,
        color: palette[colorIdx % palette.length],
        lineWidth: 2,
        lineStyle: 'solid',
        marker: 'none',
        markerSize: 4,
        opacity: 1,
        yAxis: 'left',
        subplot: 0,
        radix: ch.digital?.radix ?? 'hex',
      });
      colorIdx++;
    }
  }

  return { datasets, traces, firstNewTraceId };
}

/**
 * Move an existing snapped marker to the nearest local peak or pit
 * in the chosen direction ('left' | 'right') along its snapped trace.
 */
export function computeJumpedMarker(
  marker: PlotMarker,
  trace: ResolvedTrace | undefined,
  direction: ExtremumDirection,
  kind: ExtremumKind
): PlotMarker | null {
  if (!trace || trace.kind !== 'analog' || trace.x.length < 3) return null;
  const hit = findDirectionalExtremum(trace.x, trace.y, marker.x, kind, direction);
  if (!hit) return null;
  return {
    ...marker,
    x: hit.x,
    y: hit.y,
  };
}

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

/** Convert an analog trace into a 1-bit sliced digital channel & trace appended to a new dataset. */
export function buildSlicedDigitalDatasetAndTrace(
  source: ResolvedTrace,
  paletteIdx: number
): { dataset: WaveformDataset; trace: TraceConfig } {
  const digital = sliceAnalogToDigital(source.x, source.y);
  const dsId = makeWaveformId('ds', `dig:${source.config.id}:${Date.now()}`);
  const chId = makeWaveformId('ch', `dig:${source.config.label}`);
  const dataset: WaveformDataset = {
    id: dsId,
    name: `${source.config.label} (Digital)`,
    runLabel: 'Sliced',
    format: 'vcd',
    x: new Float64Array(source.x),
    xName: 'Time',
    xUnit: 's',
    channels: [
      {
        id: chId,
        name: `${source.config.label}_DIG`,
        unit: '',
        kind: 'digital',
        values: new Float64Array(source.x.length),
        digital,
        group: 'Sliced',
      },
    ],
    warnings: [],
  };
  const trace: TraceConfig = {
    id: makeWaveformId('tr', `dig:${chId}`),
    datasetId: dsId,
    channelId: chId,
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
  return { dataset, trace };
}

/** Build the command list for the Cmd+K / Ctrl+K Studio Command Palette. */
export function buildStudioCommands(opts: {
  onResetZoom: () => void;
  onToggleCursors: () => void;
  onToggleYCursors: () => void;
  onToggleGrid: () => void;
  onToggleMiniFft: () => void;
  onToggleFullscreen: () => void;
  onOpenExport: () => void;
  onOpenDataTable: () => void;
  onOpenShortcuts: () => void;
  onCopyPng: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSetMode: (mode: PlotMode) => void;
  onSetTheme: (theme: PlotThemeChoice) => void;
  onLoadPreset: (presetId: string) => void;
  presetItems: Array<{ id: string; label: string }>;
}): StudioCommandItem[] {
  const cmds: StudioCommandItem[] = [
    { id: 'reset-zoom', label: 'Reset Zoom / Fit All Data', category: 'View', shortcut: 'R', run: opts.onResetZoom },
    { id: 'toggle-cursors', label: 'Toggle A/B Vertical Cursors', category: 'Measure', shortcut: 'C', run: opts.onToggleCursors },
    { id: 'toggle-y-cursors', label: 'Toggle Y1/Y2 Horizontal Cursors', category: 'Measure', run: opts.onToggleYCursors },
    { id: 'toggle-grid', label: 'Toggle Major Grid', category: 'View', shortcut: 'G', run: opts.onToggleGrid },
    { id: 'toggle-mini-fft', label: 'Toggle Live Mini-FFT Spectrum Dock', category: 'Analysis', run: opts.onToggleMiniFft },
    { id: 'fullscreen', label: 'Toggle Fullscreen Canvas', category: 'View', shortcut: 'F', run: opts.onToggleFullscreen },
    { id: 'export', label: 'Open Export Studio (PNG / SVG / PDF / Python / ZIP)', category: 'Export', run: opts.onOpenExport },
    { id: 'copy-png', label: 'Copy High-DPI PNG to Clipboard', category: 'Export', shortcut: 'Ctrl+Shift+C', run: opts.onCopyPng },
    { id: 'data-table', label: 'Inspect Raw Waveform Data Table', category: 'Data', run: opts.onOpenDataTable },
    { id: 'shortcuts', label: 'Show Keyboard Shortcuts', category: 'Help', shortcut: '?', run: opts.onOpenShortcuts },
    { id: 'undo', label: 'Undo', category: 'Edit', shortcut: 'Ctrl+Z', run: opts.onUndo },
    { id: 'redo', label: 'Redo', category: 'Edit', shortcut: 'Ctrl+Y', run: opts.onRedo },
  ];

  const modes: Array<[PlotMode, string]> = [
    ['line', 'Line Plot'],
    ['scatter', 'Scatter Plot'],
    ['step', 'Step Plot'],
    ['stem', 'Stem Plot'],
    ['bar', 'Bar Chart'],
    ['area', 'Area Plot'],
    ['histogram', 'Histogram + Gaussian'],
    ['xy', 'X-Y / Lissajous'],
    ['eye', 'Eye Diagram (Persistence / Uniform)'],
  ];
  for (const [m, name] of modes) {
    cmds.push({
      id: `mode-${m}`,
      label: `Plot Mode: ${name}`,
      category: 'Plot Mode',
      keywords: `mode ${m}`,
      run: () => opts.onSetMode(m),
    });
  }

  const themes: Array<[PlotThemeChoice, string]> = [
    ['auto', 'Auto (Follow Site)'],
    ['mpl-grid', 'Matplotlib Grid'],
    ['mpl-default', 'Matplotlib Classic'],
    ['ieee-paper', 'Paper / IEEE'],
    ['dark-scope', 'Dark Scope'],
    ['seaborn-clean', 'Seaborn Clean'],
  ];
  for (const [th, name] of themes) {
    cmds.push({
      id: `theme-${th}`,
      label: `Theme: ${name}`,
      category: 'Theme',
      keywords: `theme style ${th}`,
      run: () => opts.onSetTheme(th),
    });
  }

  for (const p of opts.presetItems) {
    cmds.push({
      id: `preset-${p.id}`,
      label: `Load Preset: ${p.label}`,
      category: 'Preset',
      keywords: `demo example ${p.label}`,
      run: () => opts.onLoadPreset(p.id),
    });
  }

  return cmds;
}

export function buildSignalCatalog(
  datasets: WaveformDataset[],
  resolvedTraces: ResolvedTrace[]
): { names: string[]; map: Map<string, { x: Float64Array; y: Float64Array }> } {
  const names: string[] = [];
  const map = new Map<string, { x: Float64Array; y: Float64Array }>();
  let colIdx = 1;
  for (const ds of datasets) {
    for (const ch of ds.channels) {
      map.set(`c${colIdx++}`, { x: ds.x, y: ch.values });
      const uniqueKey =
        datasets.length > 1 ? `${ch.name}_${ds.runLabel.replace(/[^a-zA-Z0-9]/g, '')}` : ch.name;
      const key = map.has(ch.name) ? uniqueKey : ch.name;
      map.set(key, { x: ds.x, y: ch.values });
      map.set(key.toLowerCase(), { x: ds.x, y: ch.values });
      names.push(key);
    }
  }
  for (const tr of resolvedTraces) {
    map.set(tr.config.label, { x: tr.x, y: tr.y });
    map.set(tr.config.label.toLowerCase(), { x: tr.x, y: tr.y });
  }
  return { names, map };
}

export function buildPeakMarkers(activeTrace: ResolvedTrace | null, figure: FigureConfig): PlotMarker[] {
  if (!activeTrace || activeTrace.kind !== 'analog') return [];
  const lim = figure.xLim ?? figure.homeXLim;
  const l0 = lim && lim[0] !== null ? lim[0] : null;
  const l1 = lim && lim[1] !== null ? lim[1] : null;
  const xLo = l0 !== null && l1 !== null ? Math.min(l0, l1) : l0 ?? -Infinity;
  const xHi = l0 !== null && l1 !== null ? Math.max(l0, l1) : l1 ?? Infinity;
  let minVal = Infinity;
  let maxVal = -Infinity;
  let minX = 0;
  let maxX = 0;
  for (let i = 0; i < activeTrace.x.length; i++) {
    const xv = activeTrace.x[i];
    const yv = activeTrace.y[i];
    if (!Number.isFinite(xv) || !Number.isFinite(yv) || xv < xLo || xv > xHi) continue;
    if (yv < minVal) { minVal = yv; minX = xv; }
    if (yv > maxVal) { maxVal = yv; maxX = xv; }
  }
  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) return [];
  const ts = Date.now();
  return [
    {
      id: `mk_max_${ts}`,
      x: maxX,
      y: maxVal,
      traceId: activeTrace.config.id,
      label: 'Max',
      color: activeTrace.config.color,
      subplot: activeTrace.config.subplot,
      yAxis: activeTrace.config.yAxis,
    },
    {
      id: `mk_min_${ts + 1}`,
      x: minX,
      y: minVal,
      traceId: activeTrace.config.id,
      label: 'Min',
      color: activeTrace.config.color,
      subplot: activeTrace.config.subplot,
      yAxis: activeTrace.config.yAxis,
    },
  ];
}

export function buildRiseTimeNote(
  activeTrace: ResolvedTrace | null,
  figure: FigureConfig,
  isSiteDark: boolean,
  primaryXUnit: string,
  computeMeas: (x: Float64Array, y: Float64Array, xMin?: number, xMax?: number) => {
    riseTime1090: number | null;
    overshootPct: number | null;
    settlingTime: number | null;
    highLevel: number;
  } | null,
  formatEngFn: (v: number, u?: string) => string,
  resolveThemeFn: (choice: PlotThemeChoice | undefined, dark: boolean) => { fg: string; axesBg: string }
): PlotAnnotation | null {
  if (!activeTrace || activeTrace.kind !== 'analog') return null;
  const lim = figure.xLim ?? figure.homeXLim;
  const l0 = lim && lim[0] !== null ? lim[0] : null;
  const l1 = lim && lim[1] !== null ? lim[1] : null;
  const xMin = l0 !== null && l1 !== null ? Math.min(l0, l1) : l0 ?? undefined;
  const xMax = l0 !== null && l1 !== null ? Math.max(l0, l1) : l1 ?? undefined;
  const m = computeMeas(activeTrace.x, activeTrace.y, xMin, xMax);
  if (!m) return null;
  const lines: string[] = [activeTrace.config.label];
  if (m.riseTime1090 !== null) lines.push(`t_r (10–90%): ${formatEngFn(m.riseTime1090, primaryXUnit)}`);
  if (m.overshootPct !== null) lines.push(`Overshoot: ${m.overshootPct.toFixed(1)}%`);
  if (m.settlingTime !== null) lines.push(`Settling (2%): ${formatEngFn(m.settlingTime, primaryXUnit)}`);
  if (lines.length === 1) return null;

  const x0 = xMin ?? activeTrace.x[0] ?? 0;
  const x1 = xMax ?? activeTrace.x[activeTrace.x.length - 1] ?? 1;
  const theme = resolveThemeFn(figure.theme, isSiteDark);
  return {
    id: `ann_rise_${Date.now()}`,
    kind: 'textbox',
    x: x0 + 0.55 * (x1 - x0),
    y: Number.isFinite(m.highLevel) ? m.highLevel : activeTrace.y[Math.floor(activeTrace.y.length / 2)] ?? 0,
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
  dataset: WaveformDataset;
  channel: { id: string; name: string; unit: string; kind: 'analog' | 'digital'; digital?: { radix?: TraceConfig['radix'] } };
  multiDataset: boolean;
  color: string;
  yAxis?: 'left' | 'right';
  lineWidth?: number;
  expression?: string;
  idSeed?: string;
}): TraceConfig {
  const { dataset, channel, multiDataset, color, yAxis = 'left', lineWidth = 2, expression, idSeed } = opts;
  return {
    id: makeWaveformId('tr', idSeed ?? `${dataset.id}:${channel.id}`),
    datasetId: dataset.id,
    channelId: channel.id,
    label: multiDataset ? `${channel.name} (${dataset.runLabel})` : channel.name,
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
  };
}

export function buildMissingDatasetTraces(
  ds: WaveformDataset,
  existingTraces: TraceConfig[],
  multiDataset: boolean,
  nextColor: (idx: number) => string
): TraceConfig[] {
  const added: TraceConfig[] = [];
  for (const ch of ds.channels) {
    if (existingTraces.some((tr) => tr.datasetId === ds.id && tr.channelId === ch.id)) continue;
    added.push(
      buildChannelTraceConfig({
        dataset: ds,
        channel: ch,
        multiDataset,
        color: nextColor(existingTraces.length + added.length),
      })
    );
  }
  return added;
}

export function buildIngestedFigurePatch(
  prev: FigureConfig,
  ds: WaveformDataset,
  shouldReplace: boolean,
  clearedSubplots: FigureConfig['subplotConfigs']
): FigureConfig {
  return {
    ...prev,
    title: shouldReplace ? ds.name : prev.title,
    xLabel: ds.xUnit ? `${ds.xName} [${ds.xUnit}]` : ds.xName,
    xScale: ds.xLogDefault ? 'log' : shouldReplace ? 'linear' : prev.xScale,
    mode: ds.format === 'vcd' ? 'digital' : shouldReplace ? 'line' : prev.mode,
    xLim: null,
    yLeftLim: null,
    yRightLim: null,
    homeXLim: null,
    homeYLeftLim: null,
    subplotConfigs: clearedSubplots,
  };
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

export function alignCatalogToX(
  catalog: Map<string, { x: Float64Array; y: Float64Array }>,
  targetX: Float64Array,
  alignFn: (x: Float64Array, y: Float64Array, tx: Float64Array) => Float64Array
): Map<string, Float64Array> {
  const aligned = new Map<string, Float64Array>();
  for (const [k, v] of catalog.entries()) aligned.set(k, alignFn(v.x, v.y, targetX));
  return aligned;
}

export function resolveTracesFromDatasets(
  datasets: WaveformDataset[],
  traces: TraceConfig[],
  figure: FigureConfig,
  applyTransforms: (raw: ResolvedTrace[], fig: FigureConfig) => ResolvedTrace[]
): ResolvedTrace[] {
  const dsMap = new Map(datasets.map((d) => [d.id, d]));
  const raw: ResolvedTrace[] = [];
  for (const cfg of traces) {
    const ds = dsMap.get(cfg.datasetId);
    const ch = ds?.channels.find((c) => c.id === cfg.channelId);
    if (!ds || !ch) continue;
    raw.push({ config: cfg, x: ds.x, y: ch.values, kind: ch.kind, digital: ch.digital, runLabel: ds.runLabel });
  }
  return applyTransforms(raw, figure);
}

export function resolveStudioGridClass(
  studio: Record<string, string>,
  leftCollapsed: boolean,
  rightCollapsed: boolean
): string {
  const mod =
    leftCollapsed && rightCollapsed
      ? studio.studioGridBothCollapsed
      : leftCollapsed
        ? studio.studioGridLeftCollapsed
        : rightCollapsed
          ? studio.studioGridRightCollapsed
          : '';
  return mod ? `${studio.studioGrid} ${mod}` : studio.studioGrid;
}

export function buildDerivedChannelAndTrace(opts: {
  baseDs: WaveformDataset;
  expression: string;
  label: string;
  unit: string;
  computed: Float64Array;
  traces: TraceConfig[];
  color: string;
}): { channel: WaveformDataset['channels'][number]; trace: TraceConfig } {
  const { baseDs, expression, label, unit, computed, traces, color } = opts;
  const channel: WaveformDataset['channels'][number] = {
    id: makeWaveformId('calc', `${expression}:${Date.now()}`),
    name: label,
    unit,
    kind: 'analog',
    values: computed,
    group: 'Calculator',
  };
  const leftUnit = traces.find((tr) => tr.yAxis === 'left' && tr.unit)?.unit ?? '';
  const trace = buildChannelTraceConfig({
    dataset: baseDs,
    channel,
    multiDataset: false,
    color,
    yAxis: unit && leftUnit && unit !== leftUnit ? 'right' : 'left',
    lineWidth: 2.2,
    expression,
    idSeed: channel.id,
  });
  return { channel, trace };
}



