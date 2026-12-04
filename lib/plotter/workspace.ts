/**
 * Workspace serialization (.ysplot.json), localStorage autosave/restore,
 * and reusable custom figure style presets for the Plotter & Waveform Viewer.
 */

import { WaveformChannel, WaveformDataset } from '../waveforms/types';
import { CursorState, FigureConfig, TraceConfig } from './types';
import { normalizeFigureLegend } from './legend';
import { FigureView, documentFigure, viewOfFigure, withView } from './figureView';
import { FigureState, PlotterSession, createFigureState, createSession } from './session';

export interface PlotterWorkspaceState {
  datasets: WaveformDataset[];
  traces: TraceConfig[];
  figure: FigureConfig;
  cursors: CursorState;
  selectedTraceId?: string | null;
}

interface SerializedChannel {
  id: string;
  name: string;
  unit: string;
  kind: 'analog' | 'digital';
  values: number[];
  digital?: {
    times: number[];
    values: string[];
    width: number;
    scope?: string;
    radix: 'hex' | 'dec' | 'bin';
  };
  group?: string;
}

interface SerializedDataset {
  id: string;
  name: string;
  runLabel: string;
  format: WaveformDataset['format'];
  x: number[];
  xName: string;
  xUnit: string;
  xLogDefault?: boolean;
  sampleRateHz?: number;
  channels: SerializedChannel[];
  warnings: string[];
}

export interface SerializedWorkspace {
  schema: 'ysplot-v1';
  savedAt: string;
  datasets: SerializedDataset[];
  traces: TraceConfig[];
  figure: FigureConfig;
  cursors: CursorState;
  selectedTraceId?: string | null;
}

export interface CustomStylePreset {
  id: string;
  name: string;
  createdAt: string;
  style: Pick<
    FigureConfig,
    | 'theme'
    | 'showGrid'
    | 'showMinorGrid'
    | 'showLegend'
    | 'legendPos'
    | 'aspectRatio'
    | 'fontSize'
    | 'tickDirection'
    | 'despine'
    | 'xTickFormat'
    | 'yTickFormat'
  >;
}

const AUTOSAVE_KEY = 'ys.plotter.autosave.v1';
const STYLE_PRESETS_KEY = 'ys.plotter.stylePresets.v1';
const MAX_AUTOSAVE_BYTES = 3_500_000;

/** A saved figure of a session (B2): its document (no view limits), view, cursors and selected trace. */
export interface SerializedFigure {
  id: string;
  traces: TraceConfig[];
  figure: FigureConfig;
  view: FigureView;
  cursors: CursorState;
  selectedTraceId?: string | null;
}

/** The workspace file from B2 on: datasets shared, figures keyed by id (D41), view limits apart (architecture §3). */
export interface SerializedSessionV2 {
  schema: 'ysplot-v2';
  savedAt: string;
  datasets: SerializedDataset[];
  figures: SerializedFigure[];
  activeFigureId: string;
}

function serializeDatasets(datasets: WaveformDataset[]): SerializedDataset[] {
  return datasets.map((ds) => ({
      id: ds.id,
      name: ds.name,
      runLabel: ds.runLabel,
      format: ds.format,
      x: Array.from(ds.x),
      xName: ds.xName,
      xUnit: ds.xUnit,
      xLogDefault: ds.xLogDefault,
      sampleRateHz: ds.sampleRateHz,
      warnings: ds.warnings,
      channels: ds.channels.map((ch) => ({
        id: ch.id,
        name: ch.name,
        unit: ch.unit,
        kind: ch.kind,
        values: Array.from(ch.values),
        group: ch.group,
        digital: ch.digital
          ? {
              times: Array.from(ch.digital.times),
              values: ch.digital.values,
              width: ch.digital.width,
              scope: ch.digital.scope,
              radix: ch.digital.radix,
            }
          : undefined,
      })),
    }));
}

export function serializeWorkspace(state: PlotterWorkspaceState): string {
  const payload: SerializedWorkspace = {
    schema: 'ysplot-v1',
    savedAt: new Date().toISOString(),
    datasets: serializeDatasets(state.datasets),
    traces: state.traces,
    figure: state.figure,
    cursors: state.cursors,
    selectedTraceId: state.selectedTraceId ?? null,
  };
  return JSON.stringify(payload);
}

function deserializeDatasets(list: SerializedDataset[]): WaveformDataset[] {
  return list.map((ds) => ({
    id: ds.id,
    name: ds.name,
    runLabel: ds.runLabel,
    format: ds.format,
    x: Float64Array.from(ds.x ?? []),
    xName: ds.xName ?? 'X',
    xUnit: ds.xUnit ?? '',
    xLogDefault: ds.xLogDefault,
    sampleRateHz: ds.sampleRateHz,
    warnings: Array.isArray(ds.warnings) ? ds.warnings : [],
    channels: (ds.channels ?? []).map(
      (ch): WaveformChannel => ({
        id: ch.id,
        name: ch.name,
        unit: ch.unit ?? '',
        kind: ch.kind === 'digital' ? 'digital' : 'analog',
        values: Float64Array.from(ch.values ?? []),
        group: ch.group,
        digital: ch.digital
          ? {
              times: Float64Array.from(ch.digital.times ?? []),
              values: Array.isArray(ch.digital.values) ? ch.digital.values : [],
              width: ch.digital.width ?? 1,
              scope: ch.digital.scope ?? '',
              radix: ch.digital.radix ?? 'hex',
            }
          : undefined,
      })
    ),
  }));
}

const DEFAULT_CURSORS: CursorState = { enabled: true, a: 0, b: 1 };

/** Reads a figure saved by any version: old legend names (F1) and view limits inside the figure (before B2). */
function readFigure(
  id: string,
  traces: TraceConfig[],
  figure: FigureConfig,
  view: FigureView | null | undefined,
  cursors: CursorState | undefined,
  selectedTraceId: string | null | undefined
): FigureState {
  const fig = normalizeFigureLegend(figure);
  // A v1 figure carries its pan and zoom limits; a v2 figure saves them in `view`.
  return createFigureState(
    {
      traces,
      figure: documentFigure(fig),
      cursors: cursors ?? DEFAULT_CURSORS,
      selectedTraceId: selectedTraceId ?? traces[0]?.id ?? null,
      view: view ?? viewOfFigure(fig),
    },
    id
  );
}

/** The figure id a workspace saved before B2 gets (it had one figure and no id). */
export const LEGACY_FIGURE_ID = 'fig1';

/** Saves a session and its datasets as a `ysplot-v2` workspace. */
export function serializeSession(datasets: WaveformDataset[], session: PlotterSession): string {
  const payload: SerializedSessionV2 = {
    schema: 'ysplot-v2',
    savedAt: new Date().toISOString(),
    datasets: serializeDatasets(datasets),
    figures: session.order
      .map((id) => session.figures[id])
      .filter((f): f is FigureState => !!f)
      .map((f) => ({
        id: f.id,
        traces: f.history.present.traces,
        figure: f.history.present.figure,
        view: f.view,
        cursors: f.cursors,
        selectedTraceId: f.selectedTraceId,
      })),
    activeFigureId: session.activeFigureId,
  };
  return JSON.stringify(payload);
}

/**
 * Reads a workspace of any version into a session: `ysplot-v2` as saved, `ysplot-v1` (before B2: one figure, no id,
 * view limits inside the figure) upgraded to one figure `fig1` with its limits moved to the view.
 */
export function deserializeSession(jsonText: string): { datasets: WaveformDataset[]; session: PlotterSession } {
  const raw = JSON.parse(jsonText) as Partial<SerializedWorkspace> | Partial<SerializedSessionV2> | null;
  if (raw && raw.schema === 'ysplot-v2') {
    const v2 = raw as Partial<SerializedSessionV2>;
    if (!Array.isArray(v2.datasets) || !Array.isArray(v2.figures) || v2.figures.length === 0) {
      throw new Error('Invalid .ysplot.json workspace file.');
    }
    const figures: FigureState[] = v2.figures.map((f, i) => {
      if (!f || !Array.isArray(f.traces) || !f.figure) throw new Error('Invalid .ysplot.json workspace file.');
      return readFigure(typeof f.id === 'string' && f.id ? f.id : `fig${i + 1}`, f.traces, f.figure, f.view, f.cursors, f.selectedTraceId);
    });
    const session = createSession(figures[0]);
    for (const f of figures.slice(1)) {
      if (session.figures[f.id]) continue;
      session.figures[f.id] = f;
      session.order.push(f.id);
    }
    if (typeof v2.activeFigureId === 'string' && session.figures[v2.activeFigureId]) session.activeFigureId = v2.activeFigureId;
    return { datasets: deserializeDatasets(v2.datasets), session };
  }
  const ws = deserializeWorkspace(jsonText);
  const fig = readFigure(LEGACY_FIGURE_ID, ws.traces, ws.figure, null, ws.cursors, ws.selectedTraceId);
  return { datasets: ws.datasets, session: createSession(fig) };
}

/** Reads a workspace into the page's single-figure state (the active figure of a v2 file, merged with its view). */
export function deserializeWorkspace(jsonText: string): PlotterWorkspaceState {
  const raw = JSON.parse(jsonText) as Partial<SerializedWorkspace> | Partial<SerializedSessionV2> | null;
  if (raw && raw.schema === 'ysplot-v2') {
    const { datasets, session } = deserializeSession(jsonText);
    const f = session.figures[session.activeFigureId];
    return {
      datasets,
      traces: f.history.present.traces,
      figure: withView(f.history.present.figure, f.view),
      cursors: f.cursors,
      selectedTraceId: f.selectedTraceId,
    };
  }
  const v1 = raw as Partial<SerializedWorkspace> | null;
  if (!v1 || v1.schema !== 'ysplot-v1' || !Array.isArray(v1.datasets) || !Array.isArray(v1.traces) || !v1.figure) {
    throw new Error('Invalid .ysplot.json workspace file.');
  }
  const datasets = deserializeDatasets(v1.datasets);
  const raw1 = v1 as SerializedWorkspace;

  return {
    datasets,
    traces: raw1.traces,
    // Legend positions saved by older versions (`top-right`, …, `hidden`) read as today's names (F1).
    figure: normalizeFigureLegend(raw1.figure),
    cursors: raw1.cursors ?? DEFAULT_CURSORS,
    selectedTraceId: raw1.selectedTraceId ?? raw1.traces[0]?.id ?? null,
  };
}

export function saveWorkspaceAutosave(state: PlotterWorkspaceState): boolean {
  if (typeof window === 'undefined') return false;
  try {
    // Only autosave reasonably sized sessions so localStorage stays snappy
    const totalPts = state.datasets.reduce((acc, ds) => acc + ds.x.length * (1 + ds.channels.length), 0);
    if (totalPts > 60_000) return false;
    const json = serializeWorkspace(state);
    if (json.length > MAX_AUTOSAVE_BYTES) return false;
    window.localStorage.setItem(AUTOSAVE_KEY, json);
    return true;
  } catch {
    return false;
  }
}

export function loadWorkspaceAutosave(): PlotterWorkspaceState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    return deserializeWorkspace(raw);
  } catch {
    return null;
  }
}

/** The page's autosave (B2b): the session as `ysplot-v2` under the same key, with the size limits above. */
export function saveSessionAutosave(datasets: WaveformDataset[], session: PlotterSession, json?: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const totalPts = datasets.reduce((acc, ds) => acc + ds.x.length * (1 + ds.channels.length), 0);
    if (totalPts > 60_000) return false;
    const text = json ?? serializeSession(datasets, session);
    if (text.length > MAX_AUTOSAVE_BYTES) return false;
    window.localStorage.setItem(AUTOSAVE_KEY, text);
    return true;
  } catch {
    return false;
  }
}

/** Reads the `localStorage` autosave of any version (v1 upgraded) into a session; `null` when there is none. */
export function loadSessionAutosave(): { datasets: WaveformDataset[]; session: PlotterSession } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(AUTOSAVE_KEY);
    return raw ? deserializeSession(raw) : null;
  } catch {
    return null;
  }
}

export function clearWorkspaceAutosave(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(AUTOSAVE_KEY);
  } catch {
    // Ignore
  }
}

export function extractStyleFromFigure(figure: FigureConfig): CustomStylePreset['style'] {
  return {
    theme: figure.theme,
    showGrid: figure.showGrid,
    showMinorGrid: figure.showMinorGrid,
    showLegend: figure.showLegend,
    legendPos: figure.legendPos,
    aspectRatio: figure.aspectRatio,
    fontSize: figure.fontSize,
    tickDirection: figure.tickDirection,
    despine: figure.despine,
    xTickFormat: figure.xTickFormat,
    yTickFormat: figure.yTickFormat,
  };
}

export function loadCustomStylePresets(): CustomStylePreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STYLE_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Style presets saved by older versions carry the old legend names (F1).
    return (parsed as CustomStylePreset[]).map((p) =>
      p && p.style && typeof p.style === 'object' ? { ...p, style: normalizeFigureLegend(p.style) } : p
    );
  } catch {
    return [];
  }
}

export function saveCustomStylePreset(name: string, figure: FigureConfig): CustomStylePreset[] {
  const existing = loadCustomStylePresets();
  const next: CustomStylePreset = {
    id: `style_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || 'Custom Style',
    createdAt: new Date().toISOString(),
    style: extractStyleFromFigure(figure),
  };
  const updated = [next, ...existing].slice(0, 12);
  try {
    window.localStorage.setItem(STYLE_PRESETS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage failures
  }
  return updated;
}

export function deleteCustomStylePreset(id: string): CustomStylePreset[] {
  const updated = loadCustomStylePresets().filter((p) => p.id !== id);
  try {
    window.localStorage.setItem(STYLE_PRESETS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage failures
  }
  return updated;
}
