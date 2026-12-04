/**
 * Workspace serialization (.ysplot.json), localStorage autosave/restore,
 * and reusable custom figure style presets for the Plotter & Waveform Viewer.
 */

import { WaveformChannel, WaveformDataset } from '../waveforms/types';
import { CursorState, FigureConfig, TraceConfig } from './types';
import { normalizeFigureLegend } from './legend';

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

export function serializeWorkspace(state: PlotterWorkspaceState): string {
  const payload: SerializedWorkspace = {
    schema: 'ysplot-v1',
    savedAt: new Date().toISOString(),
    datasets: state.datasets.map((ds) => ({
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
    })),
    traces: state.traces,
    figure: state.figure,
    cursors: state.cursors,
    selectedTraceId: state.selectedTraceId ?? null,
  };
  return JSON.stringify(payload);
}

export function deserializeWorkspace(jsonText: string): PlotterWorkspaceState {
  const raw = JSON.parse(jsonText) as Partial<SerializedWorkspace>;
  if (!raw || raw.schema !== 'ysplot-v1' || !Array.isArray(raw.datasets) || !Array.isArray(raw.traces) || !raw.figure) {
    throw new Error('Invalid .ysplot.json workspace file.');
  }
  const datasets: WaveformDataset[] = raw.datasets.map((ds) => ({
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

  return {
    datasets,
    traces: raw.traces,
    // Legend positions saved by older versions (`top-right`, …, `hidden`) read as today's names (F1).
    figure: normalizeFigureLegend(raw.figure),
    cursors: raw.cursors ?? { enabled: true, a: 0, b: 1 },
    selectedTraceId: raw.selectedTraceId ?? raw.traces[0]?.id ?? null,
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
