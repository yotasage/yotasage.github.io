import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useI18n } from '../../lib/ui/i18n';
import { useTheme } from '../../lib/ui/theme';
import { saveFftHandoff } from '../../lib/waveforms/handoff';
import { WaveformChannel, WaveformDataset } from '../../lib/waveforms/types';
import { CsvMappingConfig } from '../../lib/plotter/csvMapper';
import { duplicateCursorById, removeCursorById, removeCursorsByIds } from '../../lib/plotter/cursors';
import { ExtremumDirection, ExtremumKind } from '../../lib/plotter/extrema';
import { copyPlotPngToClipboard, triggerDownload } from '../../lib/plotter/exporters';
import {
  HistoryStack,
  ZoomHistory,
  applySubplotYLimits,
  canRedo,
  canUndo,
  clearSubplotYLimits,
  createHistory,
  createZoomHistory,
  extractSubplotYLimits,
  pushHistory,
  pushZoomView,
  redoHistory,
  undoHistory,
  zoomBack,
  zoomEntryFromFigure,
  zoomForward,
} from '../../lib/plotter/history';
import { loadAutosaveJson, saveAutosaveJson } from '../../lib/plotter/idbAutosave';
import { applyTraceTransforms } from '../../lib/plotter/layout';
import { alignChannelToX } from '../../lib/plotter/math';
import { computeWaveformMeasurements } from '../../lib/plotter/measurements';
import { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import { PLOTTER_PRESETS } from '../../lib/plotter/presets';
import {
  CursorState,
  FigureConfig,
  ResolvedTrace,
  TraceConfig,
  formatEng,
  resolvePlotTheme,
} from '../../lib/plotter/types';
import {
  evaluateExpressionAsync,
  parseWaveformFileAsync,
  parseWaveformTextAsync,
} from '../../lib/plotter/workerClient';
import {
  deserializeWorkspace,
  loadWorkspaceAutosave,
  saveWorkspaceAutosave,
  serializeWorkspace,
} from '../../lib/plotter/workspace';
import ExamplesGallery, { ExampleCardItem } from '../UI/ExamplesGallery';
import AnalysisPanel from './AnalysisPanel';
import CommandPalette from './CommandPalette';
import CsvImportModal from './CsvImportModal';
import DataTableDrawer from './DataTableDrawer';
import ExportModal from './ExportModal';
import PlotCanvasStage from './PlotCanvasStage';
import PlotterGuide from './PlotterGuide';
import RightInspectorPanel from './RightInspectorPanel';
import ShortcutsModal from './ShortcutsModal';
import StyleAndAxesPanel from './StyleAndAxesPanel';
import TracesAndInspectorPanel, { SidebarTabId } from './TracesAndInspectorPanel';
import {
  alignCatalogToX,
  buildChannelTraceConfig,
  buildCursorSpan,
  buildDerivedChannelAndTrace,
  buildIngestedFigurePatch,
  buildMissingDatasetTraces,
  buildPeakMarkers,
  buildRiseTimeNote,
  buildSignalCatalog,
  buildSlicedDigitalDatasetAndTrace,
  buildStudioCommands,
  computeJumpedMarker,
  duplicateCanvasItem,
  mergeParsedDatasetsBatch,
  removeSelectedItemsPatch,
  resolveStudioGridClass,
  resolveTracesFromDatasets,
} from './usePlotterStudioHelpers';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';

export type PlotterWorkspaceId = 'workbench' | 'examples' | 'guide';

interface PlotterToolProps {
  workspace: PlotterWorkspaceId;
  onWorkspaceChange: (ws: PlotterWorkspaceId) => void;
  wideView: boolean;
}

interface PlotSnapshot {
  traces: TraceConfig[];
  figure: FigureConfig;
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

  const initial = useMemo(() => PLOTTER_PRESETS[0].build(), []);
  const [datasets, setDatasets] = useState<WaveformDataset[]>(initial.datasets);
  const [history, setHistory] = useState<HistoryStack<PlotSnapshot>>(() =>
    createHistory<PlotSnapshot>({ traces: initial.traces, figure: initial.figure }, 40)
  );
  const [zoomHist, setZoomHist] = useState<ZoomHistory>(() =>
    createZoomHistory(zoomEntryFromFigure(initial.figure))
  );
  const [cursors, setCursors] = useState<CursorState>(initial.cursors);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(
    initial.traces[1]?.id ?? initial.traces[0]?.id ?? null
  );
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

  const { traces, figure } = history.present;
  const selectedItem = selectedItems[selectedItems.length - 1] ?? null;
  const restoredRef = useRef(false);

  const pushToast = useCallback((text: string, warn = false) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, text, warn }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((item) => item.id !== id)), 3000);
  }, []);

  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    let active = true;
    void (async () => {
      try {
        const idbRaw = await loadAutosaveJson();
        const saved = idbRaw ? deserializeWorkspace(idbRaw) : loadWorkspaceAutosave();
        if (!active || !saved || saved.datasets.length === 0) return;
        setDatasets(saved.datasets);
        setHistory(createHistory({ traces: saved.traces, figure: saved.figure }, 40));
        setZoomHist(createZoomHistory(zoomEntryFromFigure(saved.figure)));
        setCursors(saved.cursors);
        setSelectedTraceId(saved.selectedTraceId ?? saved.traces[0]?.id ?? null);
      } catch {
        // Ignore corrupt autosave
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!restoredRef.current) return;
    const timer = window.setTimeout(() => {
      const payload = { datasets, traces, figure, cursors, selectedTraceId };
      saveWorkspaceAutosave(payload);
      try { void saveAutosaveJson(serializeWorkspace(payload)); } catch { /* ignore */ }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [datasets, traces, figure, cursors, selectedTraceId]);

  const commitSnapshot = useCallback((updater: (prev: PlotSnapshot) => PlotSnapshot, record = true) => {
    setHistory((h) => {
      const next = updater(h.present);
      return record ? pushHistory(h, next) : { ...h, present: next };
    });
  }, []);

  const handleUpdateFigure = useCallback(
    (patch: Partial<FigureConfig>, recordHistory = true) => {
      commitSnapshot((prev) => ({ ...prev, figure: { ...prev.figure, ...patch } }), recordHistory);
      if (recordHistory && ('xLim' in patch || 'yLeftLim' in patch || 'yRightLim' in patch || 'subplotConfigs' in patch)) {
        const nextSub = 'subplotConfigs' in patch ? patch.subplotConfigs : figure.subplotConfigs;
        setZoomHist((zh) =>
          pushZoomView(zh, {
            xLim: 'xLim' in patch ? patch.xLim ?? null : figure.xLim,
            yLeftLim: 'yLeftLim' in patch ? patch.yLeftLim ?? null : figure.yLeftLim,
            yRightLim: 'yRightLim' in patch ? patch.yRightLim ?? null : figure.yRightLim,
            subplotYLimits: extractSubplotYLimits(nextSub),
          })
        );
      }
    },
    [commitSnapshot, figure.xLim, figure.yLeftLim, figure.yRightLim, figure.subplotConfigs]
  );

  const handleUndo = useCallback(() => setHistory((h) => undoHistory(h)), []);
  const handleRedo = useCallback(() => setHistory((h) => redoHistory(h)), []);

  const applyZoomEntry = useCallback(
    (dir: 'back' | 'forward') => {
      setZoomHist((zh) => {
        const res = dir === 'back' ? zoomBack(zh) : zoomForward(zh);
        if (res.entry) {
          commitSnapshot(
            (prev) => ({
              ...prev,
              figure: {
                ...prev.figure,
                xLim: res.entry!.xLim,
                yLeftLim: res.entry!.yLeftLim,
                yRightLim: res.entry!.yRightLim,
                subplotConfigs: applySubplotYLimits(prev.figure.subplotConfigs, res.entry!.subplotYLimits),
              },
            }),
            false
          );
        }
        return res.history;
      });
    },
    [commitSnapshot]
  );

  const handleZoomBack = useCallback(() => applyZoomEntry('back'), [applyZoomEntry]);
  const handleZoomForward = useCallback(() => applyZoomEntry('forward'), [applyZoomEntry]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'z' && !e.shiftKey) { e.preventDefault(); handleUndo(); }
        else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); handleRedo(); }
      } else if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === '[' || e.key === 'ArrowLeft') { e.preventDefault(); handleZoomBack(); }
        else if (e.key === ']' || e.key === 'ArrowRight') { e.preventDefault(); handleZoomForward(); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo, handleZoomBack, handleZoomForward]);

  const loadPresetById = useCallback(
    (presetId: string) => {
      const preset = PLOTTER_PRESETS.find((p) => p.id === presetId) ?? PLOTTER_PRESETS[0];
      const built = preset.build();
      setDatasets(built.datasets);
      setHistory(createHistory({ traces: built.traces, figure: built.figure }, 40));
      setZoomHist(createZoomHistory(zoomEntryFromFigure(built.figure)));
      setCursors(built.cursors);
      setSelectedTraceId(built.traces[0]?.id ?? null);
      setSelectedItems([]);
      setParseError(null);
      setCalcError(null);
      onWorkspaceChange('workbench');
    },
    [onWorkspaceChange]
  );

  const resolvedTraces = useMemo<ResolvedTrace[]>(
    () => resolveTracesFromDatasets(datasets, traces, figure, applyTraceTransforms),
    [datasets, traces, figure]
  );

  const activeTrace = useMemo(
    () =>
      resolvedTraces.find((tr) => tr.config.id === selectedTraceId) ??
      resolvedTraces.find((tr) => tr.config.visible) ??
      resolvedTraces[0] ??
      null,
    [resolvedTraces, selectedTraceId]
  );

  const primaryXUnit = datasets[0]?.xUnit ?? '';
  const nextColor = useCallback(
    (index: number) => resolvePlotTheme(figure.theme, isSiteDark).palette[index % resolvePlotTheme(figure.theme, isSiteDark).palette.length],
    [figure.theme, isSiteDark]
  );

  const ingestDatasetsBatch = useCallback(
    (incoming: WaveformDataset[], replaceIfOnlyPreset: boolean) => {
      if (incoming.length === 0) return;
      const shouldReplace = replaceIfOnlyPreset && datasets.every((d) => d.format === 'preset');
      const merged = mergeParsedDatasetsBatch(
        shouldReplace ? [] : datasets,
        shouldReplace ? [] : traces,
        incoming,
        resolvePlotTheme(figure.theme, isSiteDark).palette
      );
      setDatasets(merged.datasets);
      if (merged.firstNewTraceId) setSelectedTraceId(merged.firstNewTraceId);
      setSelectedItems([]);
      const ds = incoming[0];
      const x0 = ds.x[0] ?? 0;
      const x1 = ds.x[ds.x.length - 1] ?? 1;
      setCursors((prev) => ({ ...prev, enabled: true, a: x0 + 0.2 * (x1 - x0), b: x0 + 0.7 * (x1 - x0) }));
      commitSnapshot((prev) => ({
        traces: merged.traces,
        figure: buildIngestedFigurePatch(prev.figure, ds, shouldReplace, clearSubplotYLimits(prev.figure.subplotConfigs)),
      }));
      setZoomHist(createZoomHistory());
      pushToast(`Loaded ${incoming.length} file${incoming.length > 1 ? 's' : ''}`);
    },
    [datasets, traces, figure.theme, isSiteDark, commitSnapshot, pushToast]
  );

  const handleLoadWorkspaceFile = useCallback(
    async (file: File) => {
      setParseError(null);
      setIsBusy(true);
      try {
        const ws = deserializeWorkspace(await file.text());
        setDatasets(ws.datasets);
        setHistory(createHistory({ traces: ws.traces, figure: ws.figure }, 40));
        setZoomHist(createZoomHistory(zoomEntryFromFigure(ws.figure)));
        setCursors(ws.cursors);
        setSelectedTraceId(ws.selectedTraceId ?? ws.traces[0]?.id ?? null);
        setSelectedItems([]);
        pushToast(`Restored session: ${file.name}`);
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'Invalid workspace file.');
      } finally {
        setIsBusy(false);
      }
    },
    [pushToast]
  );

  const handleSaveWorkspace = useCallback(() => {
    const json = serializeWorkspace({ datasets, traces, figure, cursors, selectedTraceId });
    const slug = (figure.title || 'plotter_session').toLowerCase().replace(/[^a-z0-9]+/g, '_');
    triggerDownload(json, `${slug}.ysplot.json`, 'application/json;charset=utf-8');
    pushToast(`Saved ${slug}.ysplot.json`);
  }, [datasets, traces, figure, cursors, selectedTraceId, pushToast]);

  const handleUploadFiles = useCallback(
    async (files: FileList | File[]) => {
      setParseError(null);
      setIsBusy(true);
      try {
        const parsed: WaveformDataset[] = [];
        for (const file of Array.from(files)) {
          if (file.name.toLowerCase().endsWith('.ysplot.json')) {
            await handleLoadWorkspaceFile(file);
            return;
          }
          parsed.push(await parseWaveformFileAsync(file));
        }
        ingestDatasetsBatch(parsed, true);
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'Failed to parse file.');
      } finally {
        setIsBusy(false);
      }
    },
    [ingestDatasetsBatch, handleLoadWorkspaceFile]
  );

  const handlePasteData = useCallback(
    async (text: string) => {
      setParseError(null);
      setIsBusy(true);
      try {
        ingestDatasetsBatch([await parseWaveformTextAsync(text, 'pasted_data.csv')], true);
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'Could not parse pasted text.');
      } finally {
        setIsBusy(false);
      }
    },
    [ingestDatasetsBatch]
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
        ingestDatasetsBatch([await parseWaveformTextAsync(text, filename, { csvMapping: mapping })], true);
        setCsvModal({ open: false, rawText: '', filename: 'data.csv' });
        setSidebarTab('traces');
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'CSV mapping failed.');
      } finally {
        setIsBusy(false);
      }
    },
    [ingestDatasetsBatch]
  );

  const handleToggleSignal = useCallback(
    (ds: WaveformDataset, ch: WaveformChannel) => {
      const existing = traces.find((tr) => tr.datasetId === ds.id && tr.channelId === ch.id);
      if (existing) {
        commitSnapshot((prev) => ({ ...prev, traces: prev.traces.filter((tr) => tr.id !== existing.id) }));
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
      commitSnapshot((prev) => ({ ...prev, traces: [...prev.traces, newTrace] }));
      setSelectedTraceId(newTrace.id);
      setSelectedItems([]);
    },
    [traces, datasets.length, figure.autoDualY, nextColor, commitSnapshot]
  );

  const handleAddAllFromDataset = useCallback(
    (ds: WaveformDataset) => {
      commitSnapshot((prev) => ({
        ...prev,
        traces: [...prev.traces, ...buildMissingDatasetTraces(ds, prev.traces, datasets.length > 1, nextColor)],
      }));
    },
    [datasets.length, nextColor, commitSnapshot]
  );

  const handleRemoveDataset = useCallback(
    (datasetId: string) => {
      setDatasets((prev) => (prev.length > 1 ? prev.filter((d) => d.id !== datasetId) : prev));
      commitSnapshot((prev) => ({ ...prev, traces: prev.traces.filter((tr) => tr.datasetId !== datasetId) }));
    },
    [commitSnapshot]
  );

  const handleUpdateTrace = useCallback(
    (id: string, patch: Partial<TraceConfig>) => {
      commitSnapshot((prev) => ({ ...prev, traces: prev.traces.map((tr) => (tr.id === id ? { ...tr, ...patch } : tr)) }));
    },
    [commitSnapshot]
  );

  const handleSoloTrace = useCallback(
    (id: string) => {
      commitSnapshot((prev) => {
        const othersVisible = prev.traces.some((tr) => tr.id !== id && tr.visible);
        return { ...prev, traces: prev.traces.map((tr) => ({ ...tr, visible: othersVisible ? tr.id === id : true })) };
      });
    },
    [commitSnapshot]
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
      commitSnapshot((prev) => {
        if (fromIndex >= prev.traces.length || toIndex >= prev.traces.length) return prev;
        const copy = [...prev.traces];
        const [moved] = copy.splice(fromIndex, 1);
        copy.splice(toIndex, 0, moved);
        return { ...prev, traces: copy };
      });
    },
    [commitSnapshot]
  );

  const handleRemoveTrace = useCallback(
    (id: string) => commitSnapshot((prev) => ({ ...prev, traces: prev.traces.filter((tr) => tr.id !== id) })),
    [commitSnapshot]
  );

  const handleUpdateCursors = useCallback((patch: Partial<CursorState>) => setCursors((prev) => ({ ...prev, ...patch })), []);

  const handleResetZoom = useCallback(() => {
    handleUpdateFigure({ xLim: null, yLeftLim: null, yRightLim: null, subplotConfigs: clearSubplotYLimits(figure.subplotConfigs) });
  }, [handleUpdateFigure, figure.subplotConfigs]);

  const handleClearHomeLimits = useCallback(() => {
    handleUpdateFigure({ xLim: null, yLeftLim: null, yRightLim: null, homeXLim: null, homeYLeftLim: null, subplotConfigs: clearSubplotYLimits(figure.subplotConfigs) });
  }, [handleUpdateFigure, figure.subplotConfigs]);

  const handleMoveTraceToSubplot = useCallback(
    (traceId: string, targetSubplot: number) => {
      const clamped = Math.max(0, Math.min(3, targetSubplot));
      commitSnapshot((prev) => {
        const nextTraces = prev.traces.map((tr) => (tr.id === traceId ? { ...tr, subplot: clamped } : tr));
        const lanes = new Set(nextTraces.filter((tr) => tr.visible).map((tr) => tr.subplot));
        return { traces: nextTraces, figure: { ...prev.figure, subplotMode: lanes.size > 1 ? 'stacked' : prev.figure.subplotMode } };
      });
      setSelectedTraceId(traceId);
      setSelectedItems([]);
    },
    [commitSnapshot]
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
    if (curIds.length > 0) setCursors((prev) => removeCursorsByIds(prev, curIds));
    if (selectedItems.some((x) => x.kind !== 'cursor')) {
      handleUpdateFigure(removeSelectedItemsPatch(figure, selectedItems));
    }
    setSelectedItems([]);
  }, [selectedItems, figure, handleUpdateFigure]);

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

  const handleJumpMarkerExtremum = useCallback(
    (markerId: string, direction: ExtremumDirection, kind: ExtremumKind) => {
      const marker = figure.markers.find((m) => m.id === markerId);
      if (!marker) return;
      const trace = (marker.traceId ? resolvedTraces.find((tr) => tr.config.id === marker.traceId) : null) ?? activeTrace ?? undefined;
      const jumped = computeJumpedMarker(marker, trace, direction, kind);
      if (!jumped) { pushToast(t('plotter.studio.noExtremumFound'), true); return; }
      handleUpdateFigure({ markers: figure.markers.map((m) => (m.id === markerId ? jumped : m)) });
    },
    [figure.markers, resolvedTraces, activeTrace, handleUpdateFigure, pushToast, t]
  );

  const handleSliceAnalogToDigital = useCallback(
    (traceId: string) => {
      const src = resolvedTraces.find((tr) => tr.config.id === traceId && tr.kind === 'analog');
      if (!src) return;
      const { dataset, trace } = buildSlicedDigitalDatasetAndTrace(src, traces.length);
      setDatasets((prev) => [...prev, dataset]);
      commitSnapshot((prev) => ({ traces: [...prev.traces, trace], figure: { ...prev.figure, subplotMode: 'stacked' } }));
      pushToast(`Sliced ${src.config.label} to digital lane`);
    },
    [resolvedTraces, traces.length, commitSnapshot, pushToast]
  );

  const signalCatalog = useMemo(() => buildSignalCatalog(datasets, resolvedTraces), [datasets, resolvedTraces]);

  const handleAddDerivedTrace = useCallback(
    async (expression: string, label: string, unit: string) => {
      setCalcError(null);
      const baseDs = datasets[0];
      if (!baseDs) { setCalcError('Load a dataset first.'); return; }
      setIsBusy(true);
      try {
        const computed = await evaluateExpressionAsync(expression, baseDs.x, alignCatalogToX(signalCatalog.map, baseDs.x, alignChannelToX));
        const { channel: newCh, trace: newTrace } = buildDerivedChannelAndTrace({
          baseDs,
          expression,
          label,
          unit,
          computed,
          traces,
          color: nextColor(traces.length),
        });
        setDatasets((prev) => prev.map((d, idx) => (idx === 0 ? { ...d, channels: [...d.channels, newCh] } : d)));
        commitSnapshot((prev) => ({ ...prev, traces: [...prev.traces, newTrace] }));
        setSelectedTraceId(newTrace.id);
        setSelectedItems([]);
      } catch (err) {
        setCalcError(err instanceof Error ? err.message : 'Expression evaluation failed.');
      } finally {
        setIsBusy(false);
      }
    },
    [datasets, signalCatalog, traces, nextColor, commitSnapshot]
  );

  const handleReevaluateDerivedTrace = useCallback(
    async (traceId: string, newExpr: string) => {
      setCalcError(null);
      const target = traces.find((tr) => tr.id === traceId);
      const ds = target ? datasets.find((d) => d.id === target.datasetId) : null;
      if (!target || !ds) return;
      setIsBusy(true);
      try {
        const computed = await evaluateExpressionAsync(newExpr, ds.x, alignCatalogToX(signalCatalog.map, ds.x, alignChannelToX));
        setDatasets((prev) =>
          prev.map((d) =>
            d.id === ds.id
              ? { ...d, channels: d.channels.map((c) => (c.id === target.channelId ? { ...c, values: computed } : c)) }
              : d
          )
        );
        commitSnapshot((prev) => ({ ...prev, traces: prev.traces.map((tr) => (tr.id === traceId ? { ...tr, expression: newExpr } : tr)) }));
      } catch (err) {
        setCalcError(err instanceof Error ? err.message : 'Expression update failed.');
      } finally {
        setIsBusy(false);
      }
    },
    [traces, datasets, signalCatalog, commitSnapshot]
  );

  const handlePinPeaks = useCallback(() => {
    const mks = buildPeakMarkers(activeTrace, figure);
    if (mks.length > 0) handleUpdateFigure({ markers: [...figure.markers, ...mks] });
  }, [activeTrace, figure, handleUpdateFigure]);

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

  const handleAnnotateRiseTime = useCallback(() => {
    const note = buildRiseTimeNote(activeTrace, figure, isSiteDark, primaryXUnit, computeWaveformMeasurements, formatEng, resolvePlotTheme);
    if (!note) return;
    handleUpdateFigure({ annotations: [...figure.annotations, note] });
    handleSelectCanvasItem({ kind: 'annotation', id: note.id });
  }, [activeTrace, figure, isSiteDark, primaryXUnit, handleUpdateFigure, handleSelectCanvasItem]);

  const handleCopyPng = useCallback(async () => {
    const ok = await copyPlotPngToClipboard(resolvedTraces, figure, cursors, 300, false, isSiteDark);
    if (ok) {
      setCopiedPng(true);
      pushToast('Copied high-DPI PNG to clipboard');
      window.setTimeout(() => setCopiedPng(false), 1600);
    }
  }, [resolvedTraces, figure, cursors, isSiteDark, pushToast]);

  const handleSendToFft = useCallback(() => {
    if (!activeTrace) return;
    const rangeMin = figure.xLim ? Math.min(figure.xLim[0], figure.xLim[1]) : undefined;
    const rangeMax = figure.xLim ? Math.max(figure.xLim[0], figure.xLim[1]) : undefined;
    const res = saveFftHandoff({ x: activeTrace.x, y: activeTrace.y, xUnit: primaryXUnit, sourceLabel: activeTrace.config.label, unit: activeTrace.config.unit || 'V', rangeMin, rangeMax });
    if (!res.ok) { setParseError(res.error ?? 'Could not prepare waveform for FFT Analyzer.'); return; }
    setFftStatus(t('plotter.action.fftSent'));
    void router.push('/fft/main?handoff=1');
  }, [activeTrace, figure.xLim, primaryXUnit, router, t]);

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
        onUndo: handleUndo,
        onRedo: handleRedo,
        onSetMode: (mode) => handleUpdateFigure({ mode }),
        onSetTheme: (theme) => handleUpdateFigure({ theme }),
        onLoadPreset: loadPresetById,
        presetItems: PLOTTER_PRESETS.map((p) => ({ id: p.id, label: t(p.titleKey as Parameters<typeof t>[0]) })),
      }),
    [handleResetZoom, handleUpdateCursors, handleUpdateFigure, handleCopyPng, handleUndo, handleRedo, loadPresetById, cursors.enabled, cursors.yEnabled, figure.showGrid, figure.miniFft, t]
  );

  const mainClass = wideView ? styles.pageMainWide : styles.pageMain;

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
            onUpdateFigure={(patch) => handleUpdateFigure(patch)}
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

          <div className={studio.studioCenter}>
            <PlotCanvasStage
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
              canUndo={canUndo(history)}
              canRedo={canRedo(history)}
              canZoomBack={zoomHist.index > 0}
              canZoomForward={zoomHist.index < zoomHist.entries.length - 1}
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
              onUndo={handleUndo}
              onRedo={handleRedo}
              onZoomBack={handleZoomBack}
              onZoomForward={handleZoomForward}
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
              traces={resolvedTraces}
              activeTrace={activeTrace}
              figure={figure}
              cursors={cursors}
              xUnit={primaryXUnit}
              signalNames={signalCatalog.names}
              calcError={calcError}
              onSelectActiveTrace={setSelectedTraceId}
              onUpdateCursors={handleUpdateCursors}
              onUpdateFigure={(patch) => handleUpdateFigure(patch)}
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
                onUpdateFigure={(patch) => handleUpdateFigure(patch)}
                onSelectSpan={(id) => handleSelectCanvasItem({ kind: 'span', id })}
                onResetZoom={handleResetZoom}
                onClearHomeLimits={handleClearHomeLimits}
                hideCode
              />
            }
          />
        </div>
      </div>

      <ExportModal
        open={exportOpen}
        traces={resolvedTraces}
        figure={figure}
        cursors={cursors}
        isSiteDark={isSiteDark}
        workspaceState={{ datasets, traces, figure, cursors, selectedTraceId }}
        onUpdateFigure={(patch) => handleUpdateFigure(patch)}
        onClose={() => setExportOpen(false)}
      />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <CommandPalette open={paletteOpen} commands={studioCommands} onClose={() => setPaletteOpen(false)} />
      <DataTableDrawer
        open={dataTableOpen}
        traces={resolvedTraces}
        xUnit={primaryXUnit}
        onClose={() => setDataTableOpen(false)}
        onNotify={(msg) => pushToast(msg)}
      />
      <CsvImportModal
        open={csvModal.open}
        rawText={csvModal.rawText}
        filename={csvModal.filename}
        onImport={handleImportMappedCsv}
        onClose={() => setCsvModal((prev) => ({ ...prev, open: false }))}
      />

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
