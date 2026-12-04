/**
 * Workspace serialization (.ysplot.json), localStorage autosave/restore,
 * and reusable custom figure style presets for the Plotter & Waveform Viewer.
 */

import { WaveformDataset } from '../waveforms/types';
import { CursorState, FigureConfig, TraceConfig } from './types';
import { FigureView, documentFigure, viewOfFigure, withView } from './figureView';
import { Checker, Repairs } from './validate';
import { CheckedFigure, checkStyle, checkWorkspace } from './validateFigure';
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

/** A checked figure of any version as session state: view limits inside a v1 figure move to the view (B2). */
function readFigure(f: CheckedFigure): FigureState {
  return createFigureState(
    {
      traces: f.traces,
      figure: documentFigure(f.figure),
      cursors: f.cursors,
      selectedTraceId: f.selectedTraceId,
      view: f.view ?? viewOfFigure(f.figure),
    },
    f.id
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
 * view limits inside the figure) upgraded to one figure `fig1` with its limits moved to the view. Every value is
 * checked first (security.md I1, L2): a newer schema or a file that is no workspace throws a `WorkspaceError`;
 * values that are not valid are reset to their defaults and counted in `repairs`.
 */
export function deserializeSession(jsonText: string): { datasets: WaveformDataset[]; session: PlotterSession; repairs: Repairs } {
  const ws = checkWorkspace(jsonText);
  const figures = ws.figures.map(readFigure);
  const session = createSession(figures[0]);
  for (const f of figures.slice(1)) {
    session.figures[f.id] = f;
    session.order.push(f.id);
  }
  if (ws.activeFigureId && session.figures[ws.activeFigureId]) session.activeFigureId = ws.activeFigureId;
  return { datasets: ws.datasets, session, repairs: ws.repairs };
}

/** Reads a workspace into the page's single-figure state (the active figure, merged with its view), checked as above. */
export function deserializeWorkspace(jsonText: string): PlotterWorkspaceState {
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
    // Read back like a workspace (L2): fresh objects, checked values; old legend names read as new ones (F1).
    const out: CustomStylePreset[] = [];
    for (const p of parsed.slice(0, 12)) {
      if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
      const c = new Checker();
      const id = c.id('id', Object.prototype.hasOwnProperty.call(p, 'id') ? p.id : undefined);
      if (!id) continue;
      out.push({
        id,
        name: c.str('name', Object.prototype.hasOwnProperty.call(p, 'name') ? p.name : undefined, 'Custom Style', 200),
        createdAt: c.str('createdAt', Object.prototype.hasOwnProperty.call(p, 'createdAt') ? p.createdAt : undefined, '', 64),
        style: extractStyleFromFigure(checkStyle(c, Object.prototype.hasOwnProperty.call(p, 'style') ? p.style : undefined)),
      });
    }
    return out;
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
