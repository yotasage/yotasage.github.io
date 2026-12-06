import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { useI18n } from '../../lib/ui/i18n';
import { useTheme } from '../../lib/ui/theme';
import { writeFftHandoff, type FftHandoffBuild } from '../../lib/waveforms/handoff';
import type { CsvMappingConfig } from '../../lib/plotter/csvMapper';
import { duplicateCursorById, removeCursorById, removeCursorsByIds } from '../../lib/plotter/cursors';
import type { ExtremumDirection, ExtremumKind } from '../../lib/plotter/extrema';
import { triggerDownload } from '../../lib/plotter/exportBasics';
import { clearSubplotYLimits } from '../../lib/plotter/history';
import type { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import { PLOTTER_PRESETS } from '../../lib/plotter/presets';
import { TraceConfig, formatEng, resolvePlotTheme } from '../../lib/plotter/types';
import type { AnalysisKey, SearchAt } from '../../lib/plotter/worker/protocol';
import { signalNames } from '../../lib/plotter/signalNames';
import { makeWaveformId } from '../../lib/waveforms/types';
import { getPrecisionSetting } from '../../lib/plotter/data/precision';
import type { ExampleCardItem } from '../UI/ExamplesGallery';
import PlotCanvasStage from './PlotCanvasStage';
import RightInspectorPanel from './RightInspectorPanel';
import { AnalysisPanel, CommandPalette, CsvImportModal, DataTableDrawer, ExamplesGallery, ExportModal, LoadPanel, PlotterGuide, ShortcutsModal, StyleAndAxesPanel, useOpenedOnce } from './lazy';
import TracesAndInspectorPanel, { type SidebarTabId } from './TracesAndInspectorPanel';
import { usePlotHost } from './usePlotHost';
import { usePlotterSession } from './usePlotterSession';
import {
  buildChannelTraceConfig,
  buildCursorSpan,
  buildDerivedTrace,
  buildIngestedFigurePatch,
  buildMissingDatasetTraces,
  buildPeakMarkers,
  buildRiseTimeNote,
  buildSlicedDigitalTrace,
  buildStudioCommands,
  type RiseNoteData,
  studioRange,
  duplicateCanvasItem,
  mergeParsedDatasetsBatch,
  removeSelectedItemsPatch,
  resolveStudioGridClass,
} from './usePlotterStudioHelpers';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';
import { loadErrorText } from './loadErrors';
import { FileLoader } from './fileLoad';
import { useResolvedTraces } from './useResolvedTraces';
import { copyPngFromCore } from './useHostExport';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { ChannelShell, DatasetShell } from '../../lib/plotter/data/shell';

export type PlotterWorkspaceId = 'workbench' | 'examples' | 'guide';

interface PlotterToolProps {
  workspace: PlotterWorkspaceId;
  onWorkspaceChange: (ws: PlotterWorkspaceId) => void;
  wideView: boolean;
}

interface ToastMsg {
  id: number;
  text: string;
  warn?: boolean;
}

export default function PlotterTool({ workspace, onWorkspaceChange, wideView }: PlotterToolProps) {
  const { t } = useI18n();
  const { theme: siteTheme, mounted: themeMounted } = useTheme();
  const router = useRouter();
  const isSiteDark = themeMounted && (siteTheme === 'dark' || siteTheme === 'hc');

  const plotHost = usePlotHost();
  const sess = usePlotterSession(plotHost);
  const { datasets, setDatasets, traces, figure, cursors, selectedTraceId, editDoc, traceName } = sess;
  const { updateFigure: handleUpdateFigure, updateCursors: handleUpdateCursors, selectTrace: setSelectedTraceId } = sess;
  const [selectedItems, setSelectedItems] = useState<SelectedCanvasItem[]>([]);
  const [sidebarTab, setSidebarTab] = useState<SidebarTabId>('traces');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [rightTab, setRightTab] = useState<'properties' | 'style'>('properties');
  const [isBusy, setIsBusy] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [fftStatus, setFftStatus] = useState<string | null>(null);
  const [copiedPng, setCopiedPng] = useState(false);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  const [exportOpen, setExportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [dataTableOpen, setDataTableOpen] = useState(false);
  const [csvModal, setCsvModal] = useState({ open: false, rawText: '', filename: 'data.csv' });

  const selectedItem = selectedItems[selectedItems.length - 1] ?? null;

  const pushToast = useCallback((text: string, warn = false) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, text, warn }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((item) => item.id !== id)), 3000);
  }, []);

  const loadPresetById = useCallback(
    (presetId: string) => {
      const preset = PLOTTER_PRESETS.find((p) => p.id === presetId) ?? PLOTTER_PRESETS[0];
      const w = preset.build();
      sess.replaceWorkspace({ ...w, datasets: w.datasets.map((d) => plotHost.adopt(d)) });
      setSelectedItems([]);
      setParseError(null);
      setCalcError(null);
      onWorkspaceChange('workbench');
    },
    [onWorkspaceChange, sess.replaceWorkspace, plotHost]
  );

  const { resolvedTraces, activeTrace } = useResolvedTraces(datasets, traces, figure.waterfallOffset, selectedTraceId);
  plotHost.setInputs(datasets, traces, figure, isSiteDark);

  const primaryXUnit = datasets[0]?.xUnit ?? '';
  const nextColor = useCallback(
    (index: number) => resolvePlotTheme(figure.theme, isSiteDark).palette[index % resolvePlotTheme(figure.theme, isSiteDark).palette.length],
    [figure.theme, isSiteDark]
  );

  const ingestDatasetsBatch = useCallback(
    (incoming: DatasetShell[], replaceIfOnlyPreset: boolean) => {
      if (incoming.length === 0) return;
      const shouldReplace = replaceIfOnlyPreset && datasets.every((d) => d.source.format === 'preset');
      const merged = mergeParsedDatasetsBatch(
        shouldReplace ? [] : datasets,
        shouldReplace ? [] : traces,
        incoming,
        resolvePlotTheme(figure.theme, isSiteDark).palette
      );
      setSelectedItems([]);
      const ds = incoming[0];
      // The first and last time from the core's description (P3c3a).
      const time = plotHost.metas.get(ds.id)?.time;
      const x0 = time && time.n > 0 ? time.first : 0;
      const x1 = time && time.n > 0 ? time.last : 1;
      const nextCursors = { ...cursors, enabled: true, a: x0 + 0.2 * (x1 - x0), b: x0 + 0.7 * (x1 - x0) };
      const nextFigure = buildIngestedFigurePatch(figure, ds, shouldReplace, clearSubplotYLimits(figure.subplotConfigs));
      if (shouldReplace) {
        // Files opened over the examples start a new workspace: not undoable (ux.md §4).
        sess.replaceWorkspace({ datasets: merged.datasets, traces: merged.traces, figure: nextFigure, cursors: nextCursors, selectedTraceId: merged.firstNewTraceId });
      } else {
        setDatasets(merged.datasets);
        editDoc('plotter.edit.addTraces', undefined, () => ({ traces: merged.traces, figure: nextFigure }));
        sess.resetView();
        handleUpdateCursors(nextCursors);
        if (merged.firstNewTraceId) setSelectedTraceId(merged.firstNewTraceId);
      }
      pushToast(`Loaded ${incoming.length} file${incoming.length > 1 ? 's' : ''}`);
    },
    [datasets, traces, figure, cursors, isSiteDark, sess.replaceWorkspace, sess.resetView, editDoc, handleUpdateCursors, setSelectedTraceId, setDatasets, pushToast]
  );

  const handleLoadWorkspaceFile = useCallback(
    async (file: File) => {
      setParseError(null);
      setIsBusy(true);
      try {
        const { repairs } = await sess.loadWorkspaceText(await file.text());
        setSelectedItems([]);
        pushToast(`Restored session: ${file.name}${repairs.count ? ` · ${t('plotter.ws.repaired', { count: repairs.count })}` : ''}`);
      } catch (err) {
        setParseError(loadErrorText(err, t, 'Invalid workspace file.'));
      } finally {
        setIsBusy(false);
      }
    },
    [pushToast, sess.loadWorkspaceText, t]
  );

  const handleSaveWorkspace = useCallback(async () => {
    const json = await sess.workspaceJson();
    const slug = (figure.title || 'plotter_session').toLowerCase().replace(/[^a-z0-9]+/g, '_');
    triggerDownload(json, `${slug}.ysplot.json`, 'application/json;charset=utf-8');
    pushToast(`Saved ${slug}.ysplot.json`);
  }, [sess.workspaceJson, figure.title, pushToast]);

  // Files stream into the core with progress, Cancel and the error panel (P4b, fileLoad.ts, LoadPanel.tsx).
  const loader = useMemo(() => new FileLoader(), []);
  loader.deps = {
    host: plotHost,
    t,
    datasets: () => sess.datasets,
    ingest: (shells) => ingestDatasetsBatch(shells, true),
    replace: (shells) => setDatasets((prev) => prev.map((d) => shells.find((n) => n.id === d.id) ?? d)),
    setBusy: setIsBusy,
    toast: pushToast,
  };
  const handleUploadFiles = useCallback(
    async (files: FileList | File[]) => {
      setParseError(null);
      const list = Array.from(files);
      const ws = list.find((file) => file.name.toLowerCase().endsWith('.ysplot.json'));
      if (ws) await handleLoadWorkspaceFile(ws);
      else await loader.open(list);
    },
    [loader, handleLoadWorkspaceFile]
  );

  const handlePasteData = useCallback(
    async (text: string) => {
      setParseError(null);
      setIsBusy(true);
      try {
        ingestDatasetsBatch([await plotHost.load('pasted_data.csv', text, { precision: getPrecisionSetting() })], true);
      } catch (err) {
        setParseError(loadErrorText(err, t, 'Could not parse pasted text.'));
      } finally {
        setIsBusy(false);
      }
    },
    [ingestDatasetsBatch, t]
  );

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (text.trim().split(/\r?\n/).length >= 3 && /[\d]/.test(text)) {
        e.preventDefault();
        void handlePasteData(text);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handlePasteData]);

  const handleImportMappedCsv = useCallback(
    async (text: string, filename: string, mapping: CsvMappingConfig) => {
      setParseError(null);
      setIsBusy(true);
      try {
        ingestDatasetsBatch([await plotHost.load(filename, text, { precision: getPrecisionSetting(), csvMapping: mapping })], true);
        setCsvModal({ open: false, rawText: '', filename: 'data.csv' });
        setSidebarTab('traces');
      } catch (err) {
        setParseError(loadErrorText(err, t, 'CSV mapping failed.'));
      } finally {
        setIsBusy(false);
      }
    },
    [ingestDatasetsBatch, t]
  );

  const handleToggleSignal = useCallback(
    (ds: DatasetShell, ch: ChannelShell) => {
      const existing = traces.find((tr) => tr.datasetId === ds.id && tr.channelId === ch.id);
      if (existing) {
        editDoc('plotter.edit.removeTrace', { name: existing.label }, (prev) => ({ ...prev, traces: prev.traces.filter((tr) => tr.id !== existing.id) }));
        return;
      }
      const leftUnit = traces.find((tr) => tr.yAxis === 'left' && tr.unit)?.unit ?? '';
      const yAxis = figure.autoDualY && ch.kind === 'analog' && leftUnit && ch.unit && ch.unit !== leftUnit ? 'right' : 'left';
      const newTrace = buildChannelTraceConfig({
        dataset: ds,
        channel: ch,
        multiDataset: datasets.length > 1,
        color: nextColor(traces.length),
        yAxis,
      });
      editDoc('plotter.edit.addTraces', undefined, (prev) => ({ ...prev, traces: [...prev.traces, newTrace] }));
      setSelectedTraceId(newTrace.id);
      setSelectedItems([]);
    },
    [traces, datasets.length, figure.autoDualY, nextColor, editDoc, setSelectedTraceId]
  );

  const handleAddAllFromDataset = useCallback(
    (ds: DatasetShell) => {
      editDoc('plotter.edit.addTraces', undefined, (prev) => ({
        ...prev,
        traces: [...prev.traces, ...buildMissingDatasetTraces(ds, prev.traces, datasets.length > 1, nextColor)],
      }));
    },
    [datasets.length, nextColor, editDoc]
  );

  const handleRemoveDataset = useCallback(
    (datasetId: string) => {
      setDatasets((prev) => (prev.length > 1 ? prev.filter((d) => d.id !== datasetId) : prev));
      const name = datasets.find((d) => d.id === datasetId)?.name ?? '';
      editDoc('plotter.edit.removeDataset', { name }, (prev) => ({ ...prev, traces: prev.traces.filter((tr) => tr.datasetId !== datasetId) }));
    },
    [datasets, setDatasets, editDoc]
  );

  const handleUpdateTrace = useCallback(
    (id: string, patch: Partial<TraceConfig>) => {
      editDoc('plotter.edit.editTrace', { name: traceName(id) }, (prev) => ({ ...prev, traces: prev.traces.map((tr) => (tr.id === id ? { ...tr, ...patch } : tr)) }));
    },
    [editDoc, traceName]
  );

  const handleSoloTrace = useCallback(
    (id: string) => {
      editDoc('plotter.edit.editTrace', { name: traceName(id) }, (prev) => {
        const othersVisible = prev.traces.some((tr) => tr.id !== id && tr.visible);
        return { ...prev, traces: prev.traces.map((tr) => ({ ...tr, visible: othersVisible ? tr.id === id : true })) };
      });
    },
    [editDoc, traceName]
  );

  const handleToggleTraceVisibility = useCallback(
    (traceId: string, soloAlt?: boolean) => {
      if (soloAlt) { handleSoloTrace(traceId); return; }
      const cur = traces.find((tr) => tr.id === traceId);
      if (cur) handleUpdateTrace(traceId, { visible: !cur.visible });
    },
    [traces, handleSoloTrace, handleUpdateTrace]
  );

  const handleReorderTraces = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
      editDoc('plotter.edit.reorderTraces', undefined, (prev) => {
        if (fromIndex >= prev.traces.length || toIndex >= prev.traces.length) return prev;
        const copy = [...prev.traces];
        const [moved] = copy.splice(fromIndex, 1);
        copy.splice(toIndex, 0, moved);
        return { ...prev, traces: copy };
      });
    },
    [editDoc]
  );

  const handleRemoveTrace = useCallback(
    (id: string) => editDoc('plotter.edit.removeTrace', { name: traceName(id) }, (prev) => ({ ...prev, traces: prev.traces.filter((tr) => tr.id !== id) })),
    [editDoc, traceName]
  );

  const { resetView: handleResetZoom, clearHomeLimits: handleClearHomeLimits } = sess;

  const handleMoveTraceToSubplot = useCallback(
    (traceId: string, targetSubplot: number) => {
      const clamped = Math.max(0, Math.min(3, targetSubplot));
      editDoc('plotter.edit.moveTrace', { name: traceName(traceId), lane: clamped + 1 }, (prev) => {
        const nextTraces = prev.traces.map((tr) => (tr.id === traceId ? { ...tr, subplot: clamped } : tr));
        const lanes = new Set(nextTraces.filter((tr) => tr.visible).map((tr) => tr.subplot));
        return { traces: nextTraces, figure: { ...prev.figure, subplotMode: lanes.size > 1 ? 'stacked' : prev.figure.subplotMode } };
      });
      setSelectedTraceId(traceId);
      setSelectedItems([]);
    },
    [editDoc, traceName, setSelectedTraceId]
  );

  const handleSelectCanvasItem = useCallback((item: SelectedCanvasItem | null, additive = false) => {
    if (!item) { setSelectedItems([]); return; }
    setSelectedItems((prev) => {
      if (!additive) return [item];
      const exists = prev.some((x) => x.kind === item.kind && x.id === item.id);
      return exists ? prev.filter((x) => !(x.kind === item.kind && x.id === item.id)) : [...prev, item];
    });
    setRightTab('properties');
    setRightCollapsed(false);
  }, []);

  const handleRemoveCursor = useCallback(
    (id: string) => {
      handleUpdateCursors(removeCursorById(cursors, id));
      setSelectedItems((prev) => prev.filter((x) => !(x.kind === 'cursor' && x.id === id)));
    },
    [cursors, handleUpdateCursors]
  );

  const handleDeleteSelectedItems = useCallback(() => {
    if (selectedItems.length === 0) return;
    const curIds = selectedItems.filter((x) => x.kind === 'cursor').map((x) => x.id);
    if (curIds.length > 0) handleUpdateCursors(removeCursorsByIds(cursors, curIds));
    if (selectedItems.some((x) => x.kind !== 'cursor')) {
      handleUpdateFigure(removeSelectedItemsPatch(figure, selectedItems));
    }
    setSelectedItems([]);
  }, [selectedItems, figure, cursors, handleUpdateFigure, handleUpdateCursors]);

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedItem) return;
    if (selectedItem.kind === 'cursor') {
      const dup = duplicateCursorById(cursors, selectedItem.id, null);
      if (dup) {
        handleUpdateCursors(dup.patch);
        setSelectedItems([{ kind: 'cursor', id: dup.newCursor.id }]);
      }
      return;
    }
    const res = duplicateCanvasItem(figure, selectedItem);
    if (!res) return;
    handleUpdateFigure(res.patch);
    setSelectedItems([res.nextItem]);
  }, [selectedItem, figure, cursors, handleUpdateFigure, handleUpdateCursors]);

  /** Runs a search or measurement on a trace in the core (P3c3a); null when there is no answer. */
  const askTrace = useCallback(
    async <V,>(trace: PageTrace, kind: AnalysisKey['kind'], range: [number | null, number | null] | null, at?: SearchAt): Promise<V | null> => {
      try {
        const key = { kind, traceId: trace.config.id, range, ...(at ? { params: { at } } : {}) };
        return (await plotHost.analyse(key, trace.config.datasetId).result) as V | null;
      } catch {
        return null;
      }
    },
    [plotHost]
  );

  const handleJumpMarkerExtremum = useCallback(
    async (markerId: string, direction: ExtremumDirection, kind: ExtremumKind) => {
      const marker = figure.markers.find((m) => m.id === markerId);
      if (!marker) return;
      const trace = (marker.traceId ? resolvedTraces.find((tr) => tr.config.id === marker.traceId) : null) ?? activeTrace ?? undefined;
      const hit = trace ? await askTrace<{ x: number; y: number }>(trace, 'extremum', null, { x: marker.x, dir: direction, extremum: kind }) : null;
      if (!hit) { pushToast(t('plotter.studio.noExtremumFound'), true); return; }
      const jumped = { ...marker, x: hit.x, y: hit.y };
      handleUpdateFigure({ markers: figure.markers.map((m) => (m.id === markerId ? jumped : m)) });
    },
    [figure.markers, resolvedTraces, activeTrace, askTrace, handleUpdateFigure, pushToast, t]
  );

  const handleSliceAnalogToDigital = useCallback(
    async (traceId: string) => {
      const src = resolvedTraces.find((tr) => tr.config.id === traceId && tr.kind === 'analog');
      if (!src) return;
      const dsId = makeWaveformId('ds', `dig:${src.config.id}:${Date.now()}`);
      const chId = makeWaveformId('ch', `dig:${src.config.label}`);
      let dataset: DatasetShell;
      try {
        dataset = await plotHost.sliceDigital(src.config.id, dsId, chId);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'The trace could not be sliced.', true);
        return;
      }
      const trace = buildSlicedDigitalTrace(src, chId, dsId, traces.length);
      setDatasets((prev) => [...prev, dataset]);
      editDoc('plotter.edit.addTraces', undefined, (prev) => ({ traces: [...prev.traces, trace], figure: { ...prev.figure, subplotMode: 'stacked' } }));
      pushToast(`Sliced ${src.config.label} to digital lane`);
    },
    [plotHost, resolvedTraces, traces.length, setDatasets, editDoc, pushToast]
  );

  const signalNameList = useMemo(() => signalNames(datasets), [datasets]);

  const handleAddDerivedTrace = useCallback(
    async (expression: string, label: string, unit: string) => {
      setCalcError(null);
      const baseDs = datasets[0];
      if (!baseDs) { setCalcError('Load a dataset first.'); return; }
      setIsBusy(true);
      try {
        // The core aligns every signal to the base dataset's times and keeps the result as a new channel of it.
        const { channelId, trace: newTrace } = buildDerivedTrace({ baseDs, expression, label, unit, traces, color: nextColor(traces.length) });
        const next = await plotHost.formula(expression, baseDs.id, datasets.map((d) => d.id), { channelId, name: label, unit });
        setDatasets((prev) => prev.map((d) => (d.id === next.id ? next : d)));
        editDoc('plotter.edit.addTraces', undefined, (prev) => ({ ...prev, traces: [...prev.traces, newTrace] }));
        setSelectedTraceId(newTrace.id);
        setSelectedItems([]);
      } catch (err) {
        setCalcError(err instanceof Error ? err.message : 'Expression evaluation failed.');
      } finally {
        setIsBusy(false);
      }
    },
    [plotHost, datasets, setDatasets, traces, nextColor, editDoc, setSelectedTraceId]
  );

  const handleReevaluateDerivedTrace = useCallback(
    async (traceId: string, newExpr: string) => {
      setCalcError(null);
      const target = traces.find((tr) => tr.id === traceId);
      const ds = target ? datasets.find((d) => d.id === target.datasetId) : null;
      if (!target || !ds) return;
      setIsBusy(true);
      try {
        const next = await plotHost.formula(newExpr, ds.id, datasets.map((d) => d.id), { channelId: target.channelId, name: target.label, unit: target.unit });
        setDatasets((prev) => prev.map((d) => (d.id === next.id ? next : d)));
        editDoc('plotter.edit.editTrace', { name: target.label }, (prev) => ({ ...prev, traces: prev.traces.map((tr) => (tr.id === traceId ? { ...tr, expression: newExpr } : tr)) }));
      } catch (err) {
        setCalcError(err instanceof Error ? err.message : 'Expression update failed.');
      } finally {
        setIsBusy(false);
      }
    },
    [plotHost, traces, datasets, setDatasets, editDoc]
  );

  const handlePinPeaks = useCallback(async () => {
    if (!activeTrace || activeTrace.kind !== 'analog') return;
    const [lo, hi] = studioRange(figure);
    const peaks = await askTrace<{ minX: number; minVal: number; maxX: number; maxVal: number }>(activeTrace, 'peaks', lo === null && hi === null ? null : [lo, hi]);
    const mks = buildPeakMarkers(activeTrace, peaks);
    if (mks.length > 0) handleUpdateFigure({ markers: [...figure.markers, ...mks] });
  }, [activeTrace, figure, askTrace, handleUpdateFigure]);

  const handleShadeAB = useCallback(() => {
    if (!cursors.enabled || Math.abs(cursors.b - cursors.a) <= 1e-18) return;
    const span = buildCursorSpan(
      cursors.a,
      cursors.b,
      false,
      resolvePlotTheme(figure.theme, isSiteDark).cursorB,
      activeTrace?.config.subplot ?? 0,
      `Δ=${formatEng(Math.abs(cursors.b - cursors.a), primaryXUnit)}`
    );
    handleUpdateFigure({ spans: [...figure.spans, span] });
    handleSelectCanvasItem({ kind: 'span', id: span.id });
  }, [cursors, figure.theme, figure.spans, isSiteDark, primaryXUnit, activeTrace, handleUpdateFigure, handleSelectCanvasItem]);

  const hasFollowShade = useMemo(() => figure.spans.some((s) => Boolean(s.followCursors && s.orientation === 'v')), [figure.spans]);

  const handleToggleFollowShade = useCallback(() => {
    if (!cursors.enabled) return;
    const existing = figure.spans.find((s) => Boolean(s.followCursors && s.orientation === 'v'));
    if (existing) {
      handleUpdateFigure({ spans: figure.spans.filter((s) => s.id !== existing.id) });
      setSelectedItems((prev) => prev.filter((x) => !(x.kind === 'span' && x.id === existing.id)));
      return;
    }
    const span = buildCursorSpan(cursors.a, cursors.b, true, resolvePlotTheme(figure.theme, isSiteDark).cursorB, activeTrace?.config.subplot ?? 0, '');
    handleUpdateFigure({ spans: [...figure.spans, span] });
    handleSelectCanvasItem({ kind: 'span', id: span.id });
  }, [cursors, figure.spans, figure.theme, isSiteDark, activeTrace, handleUpdateFigure, handleSelectCanvasItem]);

  const handleAnnotateRiseTime = useCallback(async () => {
    if (!activeTrace || activeTrace.kind !== 'analog') return;
    const [lo, hi] = studioRange(figure);
    const m = await askTrace<RiseNoteData>(activeTrace, 'riseNote', lo === null && hi === null ? null : [lo, hi]);
    const note = buildRiseTimeNote(activeTrace, figure, isSiteDark, primaryXUnit, m, formatEng, resolvePlotTheme);
    if (!note) return;
    handleUpdateFigure({ annotations: [...figure.annotations, note] });
    handleSelectCanvasItem({ kind: 'annotation', id: note.id });
  }, [activeTrace, figure, isSiteDark, primaryXUnit, askTrace, handleUpdateFigure, handleSelectCanvasItem]);

  const handleCopyPng = useCallback(async () => {
    const ok = await copyPngFromCore(plotHost, figure, cursors, { dpi: 300, transparentBg: false, isSiteDark }).catch(() => false);
    if (ok) {
      setCopiedPng(true);
      pushToast('Copied high-DPI PNG to clipboard');
      window.setTimeout(() => setCopiedPng(false), 1600);
    }
  }, [plotHost, figure, cursors, isSiteDark, pushToast]);

  const handleSendToFft = useCallback(async () => {
    if (!activeTrace) return;
    const rangeMin = figure.xLim ? Math.min(figure.xLim[0], figure.xLim[1]) : null;
    const rangeMax = figure.xLim ? Math.max(figure.xLim[0], figure.xLim[1]) : null;
    // The core copies the trace's samples in the range in slices (P3b3); the page writes the payload.
    const build = await plotHost.fftHandoff(activeTrace.config.id, [rangeMin, rangeMax], primaryXUnit).catch((err: unknown): FftHandoffBuild => ({ ok: false, count: 0, sampleRateHz: 1, error: err instanceof Error ? err.message : String(err) }));
    const res = writeFftHandoff(build);
    if (!res.ok) { setParseError(res.error ?? 'Could not prepare waveform for FFT Analyzer.'); return; }
    setFftStatus(t('plotter.action.fftSent'));
    void router.push('/fft/main?handoff=1');
  }, [plotHost, activeTrace, figure.xLim, primaryXUnit, router, t]);

  const exampleItems: ExampleCardItem[] = useMemo(
    () =>
      PLOTTER_PRESETS.map((p, idx) => ({
        id: p.id,
        tag: p.badge,
        code: `EX-${String(idx + 1).padStart(2, '0')}`,
        title: t(p.titleKey as Parameters<typeof t>[0]),
        description: t(p.descKey as Parameters<typeof t>[0]),
      })),
    [t]
  );

  const studioCommands = useMemo(
    () =>
      buildStudioCommands({
        onResetZoom: handleResetZoom,
        onToggleCursors: () => handleUpdateCursors({ enabled: !cursors.enabled }),
        onToggleYCursors: () => handleUpdateCursors({ yEnabled: !cursors.yEnabled }),
        onToggleGrid: () => handleUpdateFigure({ showGrid: !figure.showGrid }),
        onToggleMiniFft: () =>
          handleUpdateFigure({
            miniFft: { enabled: !(figure.miniFft?.enabled ?? false), window: figure.miniFft?.window ?? 'full', traceId: figure.miniFft?.traceId ?? null },
          }),
        onToggleFullscreen: () => setRightCollapsed((v) => !v),
        onOpenExport: () => setExportOpen(true),
        onOpenDataTable: () => setDataTableOpen(true),
        onOpenShortcuts: () => setShortcutsOpen(true),
        onCopyPng: () => void handleCopyPng(),
        onUndo: sess.undo,
        onRedo: sess.redo,
        onSetMode: (mode) => handleUpdateFigure({ mode }),
        onSetTheme: (theme) => handleUpdateFigure({ theme }),
        onLoadPreset: loadPresetById,
        presetItems: PLOTTER_PRESETS.map((p) => ({ id: p.id, label: t(p.titleKey as Parameters<typeof t>[0]) })),
      }),
    [handleResetZoom, handleUpdateCursors, handleUpdateFigure, handleCopyPng, sess.undo, sess.redo, loadPresetById, cursors.enabled, cursors.yEnabled, figure.showGrid, figure.miniFft, t]
  );

  const mainClass = wideView ? styles.pageMainWide : styles.pageMain;
  // Dialogs are loaded and mounted from their first opening on (P5, lazy.tsx), then stay mounted.
  const exportMounted = useOpenedOnce(exportOpen);
  const shortcutsMounted = useOpenedOnce(shortcutsOpen);
  const paletteMounted = useOpenedOnce(paletteOpen);
  const dataTableMounted = useOpenedOnce(dataTableOpen);
  const csvMounted = useOpenedOnce(csvModal.open);

  if (workspace === 'examples') {
    return (
      <main id="main-content" className={mainClass}>
        <ExamplesGallery title={t('plotter.examples.title')} subtitle={t('plotter.examples.subtitle')} items={exampleItems} defaultActionLabel={t('plotter.ws.workbench')} onSelect={loadPresetById} />
      </main>
    );
  }

  if (workspace === 'guide') {
    return (
      <main id="main-content" className={mainClass}>
        <PlotterGuide />
      </main>
    );
  }

  const gridClass = resolveStudioGridClass(studio, leftCollapsed, rightCollapsed);

  return (
    <main id="main-content" className={mainClass}>
      <div className={styles.workbench}>
        <div className={gridClass} data-testid="plotter-stage-row">
          <TracesAndInspectorPanel
            datasets={datasets}
            traces={traces}
            figure={figure}
            cursors={cursors}
            xUnit={primaryXUnit}
            isSiteDark={isSiteDark}
            isBusy={isBusy}
            parseError={parseError}
            loader={loader}
            activeTab={sidebarTab}
            selectedTraceId={selectedTraceId}
            selectedItem={selectedItem}
            collapsed={leftCollapsed}
            onTabChange={setSidebarTab}
            onToggleCollapse={() => setLeftCollapsed((v) => !v)}
            onSelectTrace={(id) => { setSelectedTraceId(id); setSelectedItems([]); }}
            onSelectItem={(item) => handleSelectCanvasItem(item, false)}
            onUpdateTrace={handleUpdateTrace}
            onSoloTrace={handleSoloTrace}
            onReorderTraces={handleReorderTraces}
            onReevaluateDerivedTrace={handleReevaluateDerivedTrace}
            onRemoveTrace={handleRemoveTrace}
            onUpdateFigure={handleUpdateFigure}
            onUploadFiles={handleUploadFiles}
            onOpenCsvMapper={(rawText, filename) => setCsvModal({ open: true, rawText, filename })}
            onPasteData={handlePasteData}
            onToggleSignal={handleToggleSignal}
            onAddAllFromDataset={handleAddAllFromDataset}
            onRemoveDataset={handleRemoveDataset}
            onLoadPreset={loadPresetById}
            onSaveWorkspace={handleSaveWorkspace}
            onLoadWorkspaceFile={handleLoadWorkspaceFile}
            onOpenDataTable={() => setDataTableOpen(true)}
          />

          <div className={studio.studioCenter} style={{ position: 'relative' }}>
            <LoadPanel loader={loader} colors={resolvePlotTheme(figure.theme, isSiteDark).palette} />
            <PlotCanvasStage
              plotHost={plotHost}
              traces={resolvedTraces}
              activeTrace={activeTrace}
              selectedTraceId={selectedTraceId}
              selectedItem={selectedItem}
              selectedItems={selectedItems}
              figure={figure}
              cursors={cursors}
              xUnit={primaryXUnit}
              isSiteDark={isSiteDark}
              leftCollapsed={leftCollapsed}
              rightCollapsed={rightCollapsed}
              history={sess.stage}
              copiedPng={copiedPng}
              fftStatus={fftStatus}
              onSelectTrace={(id) => { setSelectedTraceId(id); setSelectedItems([]); }}
              onToggleTraceVisibility={handleToggleTraceVisibility}
              onSelectItem={handleSelectCanvasItem}
              onDeleteSelectedItems={handleDeleteSelectedItems}
              onDuplicateSelected={handleDuplicateSelected}
              onJumpMarkerExtremum={handleJumpMarkerExtremum}
              onMoveTraceToSubplot={handleMoveTraceToSubplot}
              onUpdateFigure={handleUpdateFigure}
              onUpdateCursors={handleUpdateCursors}
              onHideTrace={(id) => handleUpdateTrace(id, { visible: false })}
              onResetZoom={handleResetZoom}
              onClearHomeLimits={handleClearHomeLimits}
              onCopyPng={handleCopyPng}
              onOpenExport={() => setExportOpen(true)}
              onOpenShortcuts={() => setShortcutsOpen(true)}
              onOpenCommandPalette={() => setPaletteOpen(true)}
              onToggleLeftDrawer={() => setLeftCollapsed((v) => !v)}
              onToggleRightDrawer={() => setRightCollapsed((v) => !v)}
              onDropFiles={handleUploadFiles}
              onPinPeaks={handlePinPeaks}
              onShadeAB={handleShadeAB}
              hasFollowShade={hasFollowShade}
              onToggleFollowShade={handleToggleFollowShade}
              onAnnotateRiseTime={handleAnnotateRiseTime}
              onSendToFft={handleSendToFft}
            />

            <AnalysisPanel
              plotHost={plotHost}
              traces={resolvedTraces}
              activeTrace={activeTrace}
              figure={figure}
              cursors={cursors}
              xUnit={primaryXUnit}
              signalNames={signalNameList}
              calcError={calcError}
              onSelectActiveTrace={setSelectedTraceId}
              onUpdateCursors={handleUpdateCursors}
              onUpdateFigure={handleUpdateFigure}
              onResetZoom={handleResetZoom}
              onClearHomeLimits={handleClearHomeLimits}
              onAddDerivedTrace={handleAddDerivedTrace}
              onReevaluateDerivedTrace={handleReevaluateDerivedTrace}
              onPinPeaks={handlePinPeaks}
              onShadeAB={handleShadeAB}
              hasFollowShade={hasFollowShade}
              onToggleFollowShade={handleToggleFollowShade}
              onSelectSpan={(id) => handleSelectCanvasItem({ kind: 'span', id })}
              onAnnotateRiseTime={handleAnnotateRiseTime}
            />
          </div>

          <RightInspectorPanel
            collapsed={rightCollapsed}
            onToggleCollapse={() => setRightCollapsed((v) => !v)}
            activeTab={rightTab}
            onChangeTab={setRightTab}
            traces={resolvedTraces}
            selectedTraceId={selectedTraceId}
            selectedItem={selectedItem}
            figure={figure}
            cursors={cursors}
            isSiteDark={isSiteDark}
            xUnit={primaryXUnit}
            onUpdateTrace={handleUpdateTrace}
            onUpdateCursors={handleUpdateCursors}
            onRemoveCursor={handleRemoveCursor}
            onUpdateMarker={(id, p) => handleUpdateFigure({ markers: figure.markers.map((m) => (m.id === id ? { ...m, ...p } : m)) })}
            onRemoveMarker={(id) => { handleUpdateFigure({ markers: figure.markers.filter((m) => m.id !== id) }); setSelectedItems([]); }}
            onJumpMarkerExtremum={handleJumpMarkerExtremum}
            onUpdateAnnotation={(id, p) => handleUpdateFigure({ annotations: figure.annotations.map((a) => (a.id === id ? { ...a, ...p } : a)) })}
            onRemoveAnnotation={(id) => { handleUpdateFigure({ annotations: figure.annotations.filter((a) => a.id !== id) }); setSelectedItems([]); }}
            onUpdateSpan={(id, p) => handleUpdateFigure({ spans: figure.spans.map((s) => (s.id === id ? { ...s, ...p } : s)) })}
            onRemoveSpan={(id) => { handleUpdateFigure({ spans: figure.spans.filter((s) => s.id !== id) }); setSelectedItems([]); }}
            onSliceAnalogToDigital={handleSliceAnalogToDigital}
            stylePanelNode={
              <StyleAndAxesPanel
                traces={resolvedTraces}
                figure={figure}
                cursors={cursors}
                xUnit={primaryXUnit}
                onUpdateFigure={handleUpdateFigure}
                onSelectSpan={(id) => handleSelectCanvasItem({ kind: 'span', id })}
                onResetZoom={handleResetZoom}
                onClearHomeLimits={handleClearHomeLimits}
                hideCode
              />
            }
          />
        </div>
      </div>

      {exportMounted && <ExportModal
        open={exportOpen}
        traces={resolvedTraces}
        figure={figure}
        cursors={cursors}
        isSiteDark={isSiteDark}
        plotHost={plotHost}
        workspace={{ datasets, json: sess.workspaceJson }}
        onUpdateFigure={handleUpdateFigure}
        onClose={() => setExportOpen(false)}
      />}
      {shortcutsMounted && <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />}
      {paletteMounted && <CommandPalette open={paletteOpen} commands={studioCommands} onClose={() => setPaletteOpen(false)} />}
      {dataTableMounted && <DataTableDrawer
        open={dataTableOpen}
        traces={resolvedTraces}
        plotHost={plotHost}
        xUnit={primaryXUnit}
        onClose={() => setDataTableOpen(false)}
        onNotify={(msg) => pushToast(msg)}
      />}
      {csvMounted && <CsvImportModal
        open={csvModal.open}
        rawText={csvModal.rawText}
        filename={csvModal.filename}
        onImport={handleImportMappedCsv}
        onClose={() => setCsvModal((prev) => ({ ...prev, open: false }))}
      />}

      {toasts.length > 0 && (
        <div className={studio.toastStack} role="status" aria-live="polite">
          {toasts.map((tm) => (
            <div key={tm.id} className={`${studio.toastItem} ${tm.warn ? studio.toastItemWarn : ''}`}>
              {tm.text}
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
