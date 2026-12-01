import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useI18n } from '../../lib/ui/i18n';
import { useTheme } from '../../lib/ui/theme';
import { saveFftHandoff } from '../../lib/waveforms/handoff';
import { WaveformChannel, WaveformDataset, makeWaveformId } from '../../lib/waveforms/types';
import { CsvMappingConfig } from '../../lib/plotter/csvMapper';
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
import { alignChannelToX } from '../../lib/plotter/math';
import { computeWaveformMeasurements } from '../../lib/plotter/measurements';
import { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import { PLOTTER_PRESETS } from '../../lib/plotter/presets';
import {
  CursorState,
  FigureConfig,
  PlotAnnotation,
  PlotMarker,
  ResolvedTrace,
  ShadedSpanItem,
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
import CsvImportModal from './CsvImportModal';
import ExportModal from './ExportModal';
import PlotCanvasStage from './PlotCanvasStage';
import PlotterGuide from './PlotterGuide';
import ShortcutsModal from './ShortcutsModal';
import TracesAndInspectorPanel, { SidebarTabId } from './TracesAndInspectorPanel';
import styles from '../../styles/Plotter.module.css';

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
  const [selectedItem, setSelectedItem] = useState<SelectedCanvasItem | null>(null);
  const [sidebarTab, setSidebarTab] = useState<SidebarTabId>('traces');
  const [tracesCollapsed, setTracesCollapsed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [fftStatus, setFftStatus] = useState<string | null>(null);
  const [copiedPng, setCopiedPng] = useState(false);

  // Modals
  const [exportOpen, setExportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [csvModal, setCsvModal] = useState<{ open: boolean; rawText: string; filename: string }>({
    open: false,
    rawText: '',
    filename: 'data.csv',
  });

  const { traces, figure } = history.present;
  const restoredRef = useRef(false);

  // Restore autosaved session once after hydration
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    const saved = loadWorkspaceAutosave();
    if (!saved || saved.datasets.length === 0) return;
    setDatasets(saved.datasets);
    setHistory(createHistory({ traces: saved.traces, figure: saved.figure }, 40));
    setZoomHist(createZoomHistory(zoomEntryFromFigure(saved.figure)));
    setCursors(saved.cursors);
    setSelectedTraceId(saved.selectedTraceId ?? saved.traces[0]?.id ?? null);
  }, []);

  // Debounced workspace autosave
  useEffect(() => {
    if (!restoredRef.current) return;
    const timer = window.setTimeout(() => {
      saveWorkspaceAutosave({ datasets, traces, figure, cursors, selectedTraceId });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [datasets, traces, figure, cursors, selectedTraceId]);

  const commitSnapshot = useCallback(
    (updater: (prev: PlotSnapshot) => PlotSnapshot, record = true) => {
      setHistory((h) => {
        const next = updater(h.present);
        if (record) return pushHistory(h, next);
        return { ...h, present: next };
      });
    },
    []
  );

  const handleUpdateFigure = useCallback(
    (patch: Partial<FigureConfig>, recordHistory = true) => {
      commitSnapshot(
        (prev) => ({
          ...prev,
          figure: { ...prev.figure, ...patch },
        }),
        recordHistory
      );
      if (
        recordHistory &&
        ('xLim' in patch || 'yLeftLim' in patch || 'yRightLim' in patch || 'subplotConfigs' in patch)
      ) {
        const nextSubplotConfigs =
          'subplotConfigs' in patch ? patch.subplotConfigs : figure.subplotConfigs;
        setZoomHist((zh) =>
          pushZoomView(zh, {
            xLim: 'xLim' in patch ? patch.xLim ?? null : figure.xLim,
            yLeftLim: 'yLeftLim' in patch ? patch.yLeftLim ?? null : figure.yLeftLim,
            yRightLim: 'yRightLim' in patch ? patch.yRightLim ?? null : figure.yRightLim,
            subplotYLimits: extractSubplotYLimits(nextSubplotConfigs),
          })
        );
      }
    },
    [commitSnapshot, figure.xLim, figure.yLeftLim, figure.yRightLim, figure.subplotConfigs]
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => undoHistory(h));
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((h) => redoHistory(h));
  }, []);

  const handleZoomBack = useCallback(() => {
    setZoomHist((zh) => {
      const res = zoomBack(zh);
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
  }, [commitSnapshot]);

  const handleZoomForward = useCallback(() => {
    setZoomHist((zh) => {
      const res = zoomForward(zh);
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
  }, [commitSnapshot]);

  // Global keyboard shortcuts for Undo/Redo and Zoom History
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
        } else if ((k === 'z' && e.shiftKey) || k === 'y') {
          e.preventDefault();
          handleRedo();
        }
      } else if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === '[') {
          e.preventDefault();
          handleZoomBack();
        } else if (e.key === ']') {
          e.preventDefault();
          handleZoomForward();
        }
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
      setSelectedItem(null);
      setParseError(null);
      setCalcError(null);
      onWorkspaceChange('workbench');
    },
    [onWorkspaceChange]
  );

  // Resolve traces against their datasets
  const resolvedTraces = useMemo<ResolvedTrace[]>(() => {
    const dsMap = new Map(datasets.map((d) => [d.id, d]));
    const out: ResolvedTrace[] = [];
    for (const cfg of traces) {
      const ds = dsMap.get(cfg.datasetId);
      const ch = ds?.channels.find((c) => c.id === cfg.channelId);
      if (!ds || !ch) continue;
      out.push({
        config: cfg,
        x: ds.x,
        y: ch.values,
        kind: ch.kind,
        digital: ch.digital,
        runLabel: ds.runLabel,
      });
    }
    return out;
  }, [datasets, traces]);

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
    (index: number) => {
      const pal = resolvePlotTheme(figure.theme, isSiteDark).palette;
      return pal[index % pal.length];
    },
    [figure.theme, isSiteDark]
  );

  const addDatasetAndPlot = useCallback(
    (ds: WaveformDataset, replaceIfOnlyPreset: boolean) => {
      const isOnlyPresets = datasets.every((d) => d.format === 'preset');
      const shouldReplace = replaceIfOnlyPreset && isOnlyPresets;
      const baseDatasets = shouldReplace ? [] : datasets;
      const baseTraces = shouldReplace ? [] : traces;

      const existingLeftUnit = baseTraces.find((tr) => tr.yAxis === 'left' && tr.unit)?.unit ?? '';
      const newTraces: TraceConfig[] = [];
      const maxAutoPlot = ds.format === 'vcd' ? 8 : 4;

      ds.channels.slice(0, maxAutoPlot).forEach((ch, idx) => {
        const yAxis: 'left' | 'right' =
          figure.autoDualY &&
          ch.kind === 'analog' &&
          existingLeftUnit &&
          ch.unit &&
          ch.unit !== existingLeftUnit
            ? 'right'
            : 'left';
        newTraces.push({
          id: makeWaveformId('tr', `${ds.id}:${ch.id}`),
          datasetId: ds.id,
          channelId: ch.id,
          label: baseDatasets.length > 0 ? `${ch.name} (${ds.runLabel})` : ch.name,
          unit: ch.unit,
          visible: true,
          color: nextColor(baseTraces.length + idx),
          lineWidth: 2,
          lineStyle: 'solid',
          marker: 'none',
          markerSize: 4,
          opacity: 1,
          yAxis,
          subplot: 0,
          radix: ch.digital?.radix,
        });
      });

      const mergedDatasets = [...baseDatasets, ds];
      const mergedTraces = [...baseTraces, ...newTraces];
      setDatasets(mergedDatasets);
      if (newTraces[0]) setSelectedTraceId(newTraces[0].id);
      setSelectedItem(null);

      const x0 = ds.x[0] ?? 0;
      const x1 = ds.x[ds.x.length - 1] ?? 1;
      setCursors((prev) => ({
        ...prev,
        enabled: true,
        a: x0 + 0.2 * (x1 - x0),
        b: x0 + 0.7 * (x1 - x0),
      }));

      commitSnapshot((prev) => ({
        traces: mergedTraces,
        figure: {
          ...prev.figure,
          title: shouldReplace ? ds.name : prev.figure.title,
          xLabel: ds.xUnit ? `${ds.xName} [${ds.xUnit}]` : ds.xName,
          xScale: ds.xLogDefault ? 'log' : shouldReplace ? 'linear' : prev.figure.xScale,
          mode: ds.format === 'vcd' ? 'digital' : shouldReplace ? 'line' : prev.figure.mode,
          xLim: null,
          yLeftLim: null,
          yRightLim: null,
          homeXLim: null,
          homeYLeftLim: null,
          subplotConfigs: clearSubplotYLimits(prev.figure.subplotConfigs),
        },
      }));
      setZoomHist(createZoomHistory());
    },
    [datasets, traces, figure.autoDualY, nextColor, commitSnapshot]
  );

  const handleLoadWorkspaceFile = useCallback(async (file: File) => {
    setParseError(null);
    setIsBusy(true);
    try {
      const text = await file.text();
      const ws = deserializeWorkspace(text);
      setDatasets(ws.datasets);
      setHistory(createHistory({ traces: ws.traces, figure: ws.figure }, 40));
      setZoomHist(createZoomHistory(zoomEntryFromFigure(ws.figure)));
      setCursors(ws.cursors);
      setSelectedTraceId(ws.selectedTraceId ?? ws.traces[0]?.id ?? null);
      setSelectedItem(null);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Invalid workspace file.');
    } finally {
      setIsBusy(false);
    }
  }, []);

  const handleSaveWorkspace = useCallback(() => {
    const json = serializeWorkspace({ datasets, traces, figure, cursors, selectedTraceId });
    const slug = (figure.title || 'plotter_session').toLowerCase().replace(/[^a-z0-9]+/g, '_');
    triggerDownload(json, `${slug}.ysplot.json`, 'application/json;charset=utf-8');
  }, [datasets, traces, figure, cursors, selectedTraceId]);

  const handleUploadFiles = useCallback(
    async (files: FileList | File[]) => {
      setParseError(null);
      setIsBusy(true);
      const list = Array.from(files);
      let first = true;
      try {
        for (const file of list) {
          if (file.name.toLowerCase().endsWith('.ysplot.json')) {
            await handleLoadWorkspaceFile(file);
            return;
          }
          const ds = await parseWaveformFileAsync(file);
          addDatasetAndPlot(ds, first);
          first = false;
        }
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'Failed to parse file.');
      } finally {
        setIsBusy(false);
      }
    },
    [addDatasetAndPlot, handleLoadWorkspaceFile]
  );

  const handlePasteData = useCallback(
    async (text: string) => {
      setParseError(null);
      setIsBusy(true);
      try {
        const ds = await parseWaveformTextAsync(text, 'pasted_data.csv');
        addDatasetAndPlot(ds, true);
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'Could not parse pasted text.');
      } finally {
        setIsBusy(false);
      }
    },
    [addDatasetAndPlot]
  );

  const handleImportMappedCsv = useCallback(
    async (text: string, filename: string, mapping: CsvMappingConfig) => {
      setParseError(null);
      setIsBusy(true);
      try {
        const ds = await parseWaveformTextAsync(text, filename, { csvMapping: mapping });
        addDatasetAndPlot(ds, true);
        setCsvModal({ open: false, rawText: '', filename: 'data.csv' });
        setSidebarTab('traces');
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'CSV mapping failed.');
      } finally {
        setIsBusy(false);
      }
    },
    [addDatasetAndPlot]
  );

  const handleToggleSignal = useCallback(
    (ds: WaveformDataset, ch: WaveformChannel) => {
      const existing = traces.find((tr) => tr.datasetId === ds.id && tr.channelId === ch.id);
      if (existing) {
        commitSnapshot((prev) => ({
          ...prev,
          traces: prev.traces.filter((tr) => tr.id !== existing.id),
        }));
        return;
      }
      const leftUnit = traces.find((tr) => tr.yAxis === 'left' && tr.unit)?.unit ?? '';
      const yAxis: 'left' | 'right' =
        figure.autoDualY && ch.kind === 'analog' && leftUnit && ch.unit && ch.unit !== leftUnit
          ? 'right'
          : 'left';
      const newTrace: TraceConfig = {
        id: makeWaveformId('tr', `${ds.id}:${ch.id}`),
        datasetId: ds.id,
        channelId: ch.id,
        label: datasets.length > 1 ? `${ch.name} (${ds.runLabel})` : ch.name,
        unit: ch.unit,
        visible: true,
        color: nextColor(traces.length),
        lineWidth: 2,
        lineStyle: 'solid',
        marker: 'none',
        markerSize: 4,
        opacity: 1,
        yAxis,
        subplot: 0,
        radix: ch.digital?.radix,
      };
      commitSnapshot((prev) => ({ ...prev, traces: [...prev.traces, newTrace] }));
      setSelectedTraceId(newTrace.id);
      setSelectedItem(null);
    },
    [traces, datasets.length, figure.autoDualY, nextColor, commitSnapshot]
  );

  const handleAddAllFromDataset = useCallback(
    (ds: WaveformDataset) => {
      commitSnapshot((prev) => {
        const added: TraceConfig[] = [];
        for (const ch of ds.channels) {
          if (prev.traces.some((tr) => tr.datasetId === ds.id && tr.channelId === ch.id)) continue;
          added.push({
            id: makeWaveformId('tr', `${ds.id}:${ch.id}`),
            datasetId: ds.id,
            channelId: ch.id,
            label: datasets.length > 1 ? `${ch.name} (${ds.runLabel})` : ch.name,
            unit: ch.unit,
            visible: true,
            color: nextColor(prev.traces.length + added.length),
            lineWidth: 2,
            lineStyle: 'solid',
            marker: 'none',
            markerSize: 4,
            opacity: 1,
            yAxis: 'left',
            subplot: 0,
            radix: ch.digital?.radix,
          });
        }
        return { ...prev, traces: [...prev.traces, ...added] };
      });
    },
    [datasets.length, nextColor, commitSnapshot]
  );

  const handleRemoveDataset = useCallback(
    (datasetId: string) => {
      setDatasets((prev) => (prev.length > 1 ? prev.filter((d) => d.id !== datasetId) : prev));
      commitSnapshot((prev) => ({
        ...prev,
        traces: prev.traces.filter((tr) => tr.datasetId !== datasetId),
      }));
    },
    [commitSnapshot]
  );

  const handleUpdateTrace = useCallback(
    (id: string, patch: Partial<TraceConfig>) => {
      commitSnapshot((prev) => ({
        ...prev,
        traces: prev.traces.map((tr) => (tr.id === id ? { ...tr, ...patch } : tr)),
      }));
    },
    [commitSnapshot]
  );

  const handleSoloTrace = useCallback(
    (id: string) => {
      commitSnapshot((prev) => {
        const othersVisible = prev.traces.some((tr) => tr.id !== id && tr.visible);
        return {
          ...prev,
          traces: prev.traces.map((tr) => ({
            ...tr,
            visible: othersVisible ? tr.id === id : true,
          })),
        };
      });
    },
    [commitSnapshot]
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
    (id: string) => {
      commitSnapshot((prev) => ({
        ...prev,
        traces: prev.traces.filter((tr) => tr.id !== id),
      }));
    },
    [commitSnapshot]
  );

  const handleUpdateCursors = useCallback((patch: Partial<CursorState>) => {
    setCursors((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleResetZoom = useCallback(() => {
    handleUpdateFigure({
      xLim: null,
      yLeftLim: null,
      yRightLim: null,
      subplotConfigs: clearSubplotYLimits(figure.subplotConfigs),
    });
  }, [handleUpdateFigure, figure.subplotConfigs]);

  const handleClearHomeLimits = useCallback(() => {
    handleUpdateFigure({
      xLim: null,
      yLeftLim: null,
      yRightLim: null,
      homeXLim: null,
      homeYLeftLim: null,
      subplotConfigs: clearSubplotYLimits(figure.subplotConfigs),
    });
  }, [handleUpdateFigure, figure.subplotConfigs]);

  const handleMoveTraceToSubplot = useCallback(
    (traceId: string, targetSubplot: number) => {
      const clamped = Math.max(0, Math.min(3, targetSubplot));
      commitSnapshot((prev) => {
        const nextTraces = prev.traces.map((tr) => (tr.id === traceId ? { ...tr, subplot: clamped } : tr));
        const distinctLanes = new Set(nextTraces.filter((tr) => tr.visible).map((tr) => tr.subplot));
        return {
          traces: nextTraces,
          figure: {
            ...prev.figure,
            subplotMode: distinctLanes.size > 1 ? 'stacked' : prev.figure.subplotMode,
          },
        };
      });
      setSelectedTraceId(traceId);
      setSelectedItem(null);
    },
    [commitSnapshot]
  );

  // Build available signal reference names for the waveform calculator
  const signalCatalog = useMemo(() => {
    const names: string[] = [];
    const map = new Map<string, { x: Float64Array; y: Float64Array }>();
    let colIdx = 1;
    for (const ds of datasets) {
      for (const ch of ds.channels) {
        const alias = `c${colIdx++}`;
        map.set(alias, { x: ds.x, y: ch.values });
        const uniqueKey =
          datasets.length > 1 ? `${ch.name}_${ds.runLabel.replace(/[^a-zA-Z0-9]/g, '')}` : ch.name;
        if (!map.has(ch.name)) {
          map.set(ch.name, { x: ds.x, y: ch.values });
          map.set(ch.name.toLowerCase(), { x: ds.x, y: ch.values });
          names.push(ch.name);
        } else {
          map.set(uniqueKey, { x: ds.x, y: ch.values });
          map.set(uniqueKey.toLowerCase(), { x: ds.x, y: ch.values });
          names.push(uniqueKey);
        }
      }
    }
    for (const tr of resolvedTraces) {
      map.set(tr.config.label, { x: tr.x, y: tr.y });
      map.set(tr.config.label.toLowerCase(), { x: tr.x, y: tr.y });
    }
    return { names, map };
  }, [datasets, resolvedTraces]);

  const handleAddDerivedTrace = useCallback(
    async (expression: string, label: string, unit: string) => {
      setCalcError(null);
      const baseDs = datasets[0];
      if (!baseDs) {
        setCalcError('Load a dataset first.');
        return;
      }
      setIsBusy(true);
      try {
        const aligned = new Map<string, Float64Array>();
        for (const [k, v] of signalCatalog.map.entries()) {
          aligned.set(k, alignChannelToX(v.x, v.y, baseDs.x));
        }
        const computed = await evaluateExpressionAsync(expression, baseDs.x, aligned);
        const newCh: WaveformChannel = {
          id: makeWaveformId('calc', `${expression}:${Date.now()}`),
          name: label,
          unit,
          kind: 'analog',
          values: computed,
          group: 'Calculator',
        };
        setDatasets((prev) =>
          prev.map((d, idx) => (idx === 0 ? { ...d, channels: [...d.channels, newCh] } : d))
        );
        const leftUnit = traces.find((tr) => tr.yAxis === 'left' && tr.unit)?.unit ?? '';
        const newTrace: TraceConfig = {
          id: makeWaveformId('tr', newCh.id),
          datasetId: baseDs.id,
          channelId: newCh.id,
          label,
          unit,
          visible: true,
          color: nextColor(traces.length),
          lineWidth: 2.2,
          lineStyle: 'solid',
          marker: 'none',
          markerSize: 4,
          opacity: 1,
          yAxis: unit && leftUnit && unit !== leftUnit ? 'right' : 'left',
          subplot: 0,
          expression,
        };
        commitSnapshot((prev) => ({ ...prev, traces: [...prev.traces, newTrace] }));
        setSelectedTraceId(newTrace.id);
        setSelectedItem(null);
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
        const aligned = new Map<string, Float64Array>();
        for (const [k, v] of signalCatalog.map.entries()) {
          aligned.set(k, alignChannelToX(v.x, v.y, ds.x));
        }
        const computed = await evaluateExpressionAsync(newExpr, ds.x, aligned);
        setDatasets((prev) =>
          prev.map((d) =>
            d.id === ds.id
              ? {
                  ...d,
                  channels: d.channels.map((c) =>
                    c.id === target.channelId ? { ...c, values: computed } : c
                  ),
                }
              : d
          )
        );
        commitSnapshot((prev) => ({
          ...prev,
          traces: prev.traces.map((tr) =>
            tr.id === traceId ? { ...tr, expression: newExpr } : tr
          ),
        }));
      } catch (err) {
        setCalcError(err instanceof Error ? err.message : 'Expression update failed.');
      } finally {
        setIsBusy(false);
      }
    },
    [traces, datasets, signalCatalog, commitSnapshot]
  );

  // One-click annotation helpers
  const handlePinPeaks = useCallback(() => {
    if (!activeTrace || activeTrace.kind !== 'analog') return;
    const lim = figure.xLim ?? figure.homeXLim;
    const lim0 = lim && lim[0] !== null ? lim[0] : null;
    const lim1 = lim && lim[1] !== null ? lim[1] : null;
    const xLo = lim0 !== null && lim1 !== null ? Math.min(lim0, lim1) : lim0 ?? -Infinity;
    const xHi = lim0 !== null && lim1 !== null ? Math.max(lim0, lim1) : lim1 ?? Infinity;
    let minVal = Infinity;
    let maxVal = -Infinity;
    let minX = 0;
    let maxX = 0;
    for (let i = 0; i < activeTrace.x.length; i++) {
      const xv = activeTrace.x[i];
      const yv = activeTrace.y[i];
      if (!Number.isFinite(xv) || !Number.isFinite(yv) || xv < xLo || xv > xHi) continue;
      if (yv < minVal) {
        minVal = yv;
        minX = xv;
      }
      if (yv > maxVal) {
        maxVal = yv;
        maxX = xv;
      }
    }
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) return;
    const ts = Date.now();
    const newMarkers: PlotMarker[] = [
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
    handleUpdateFigure({ markers: [...figure.markers, ...newMarkers] });
  }, [activeTrace, figure.xLim, figure.homeXLim, figure.markers, handleUpdateFigure]);

  const handleShadeAB = useCallback(() => {
    if (!cursors.enabled) return;
    const start = Math.min(cursors.a, cursors.b);
    const end = Math.max(cursors.a, cursors.b);
    if (Math.abs(end - start) <= 1e-18) return;
    const theme = resolvePlotTheme(figure.theme, isSiteDark);
    const span: ShadedSpanItem = {
      id: `sp_${Date.now()}`,
      orientation: 'v',
      min: start,
      max: end,
      label: `Δ=${formatEng(end - start, primaryXUnit)}`,
      color: theme.cursorB,
      opacity: 0.16,
      followCursors: false,
      subplot: activeTrace?.config.subplot ?? 0,
    };
    handleUpdateFigure({ spans: [...figure.spans, span] });
    setSelectedItem({ kind: 'span', id: span.id });
    setSidebarTab('inspector');
  }, [cursors, figure.theme, figure.spans, isSiteDark, primaryXUnit, activeTrace, handleUpdateFigure]);

  const hasFollowShade = useMemo(
    () => figure.spans.some((s) => Boolean(s.followCursors && s.orientation === 'v')),
    [figure.spans]
  );

  const handleToggleFollowShade = useCallback(() => {
    if (!cursors.enabled) return;
    const existing = figure.spans.find((s) => Boolean(s.followCursors && s.orientation === 'v'));
    if (existing) {
      handleUpdateFigure({ spans: figure.spans.filter((s) => s.id !== existing.id) });
      if (selectedItem?.kind === 'span' && selectedItem.id === existing.id) setSelectedItem(null);
      return;
    }
    const theme = resolvePlotTheme(figure.theme, isSiteDark);
    const span: ShadedSpanItem = {
      id: `sp_ab_${Date.now()}`,
      orientation: 'v',
      min: Math.min(cursors.a, cursors.b),
      max: Math.max(cursors.a, cursors.b),
      label: '',
      color: theme.cursorB,
      opacity: 0.16,
      followCursors: true,
      subplot: activeTrace?.config.subplot ?? 0,
    };
    handleUpdateFigure({ spans: [...figure.spans, span] });
    setSelectedItem({ kind: 'span', id: span.id });
    setSidebarTab('inspector');
  }, [cursors, figure.spans, figure.theme, isSiteDark, activeTrace, selectedItem, handleUpdateFigure]);

  const handleAnnotateRiseTime = useCallback(() => {
    if (!activeTrace || activeTrace.kind !== 'analog') return;
    const lim = figure.xLim ?? figure.homeXLim;
    const lim0 = lim && lim[0] !== null ? lim[0] : null;
    const lim1 = lim && lim[1] !== null ? lim[1] : null;
    const xMin = lim0 !== null && lim1 !== null ? Math.min(lim0, lim1) : lim0 ?? undefined;
    const xMax = lim0 !== null && lim1 !== null ? Math.max(lim0, lim1) : lim1 ?? undefined;
    const m = computeWaveformMeasurements(activeTrace.x, activeTrace.y, xMin, xMax);
    if (!m) return;
    const lines: string[] = [activeTrace.config.label];
    if (m.riseTime1090 !== null) lines.push(`t_r (10–90%): ${formatEng(m.riseTime1090, primaryXUnit)}`);
    if (m.overshootPct !== null) lines.push(`Overshoot: ${m.overshootPct.toFixed(1)}%`);
    if (m.settlingTime !== null) lines.push(`Settling (2%): ${formatEng(m.settlingTime, primaryXUnit)}`);
    if (lines.length === 1) return;

    const x0 = xMin ?? activeTrace.x[0] ?? 0;
    const x1 = xMax ?? activeTrace.x[activeTrace.x.length - 1] ?? 1;
    const anchorX = x0 + 0.55 * (x1 - x0);
    const anchorY = Number.isFinite(m.highLevel) ? m.highLevel : activeTrace.y[Math.floor(activeTrace.y.length / 2)] ?? 0;
    const theme = resolvePlotTheme(figure.theme, isSiteDark);
    const note: PlotAnnotation = {
      id: `ann_rise_${Date.now()}`,
      kind: 'textbox',
      x: anchorX,
      y: anchorY,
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
    handleUpdateFigure({ annotations: [...figure.annotations, note] });
    setSelectedItem({ kind: 'annotation', id: note.id });
    setSidebarTab('inspector');
  }, [activeTrace, figure.xLim, figure.homeXLim, figure.theme, figure.annotations, isSiteDark, primaryXUnit, handleUpdateFigure]);

  const handleCopyPng = useCallback(async () => {
    const ok = await copyPlotPngToClipboard(resolvedTraces, figure, cursors, 300, false, isSiteDark);
    if (ok) {
      setCopiedPng(true);
      window.setTimeout(() => setCopiedPng(false), 1600);
    }
  }, [resolvedTraces, figure, cursors, isSiteDark]);

  // Direct hand-off to /fft/main
  const handleSendToFft = useCallback(() => {
    if (!activeTrace) return;
    const rangeMin = figure.xLim ? Math.min(figure.xLim[0], figure.xLim[1]) : undefined;
    const rangeMax = figure.xLim ? Math.max(figure.xLim[0], figure.xLim[1]) : undefined;
    const res = saveFftHandoff({
      x: activeTrace.x,
      y: activeTrace.y,
      xUnit: primaryXUnit,
      sourceLabel: activeTrace.config.label,
      unit: activeTrace.config.unit || 'V',
      rangeMin,
      rangeMax,
    });
    if (!res.ok) {
      setParseError(res.error ?? 'Could not prepare waveform for FFT Analyzer.');
      return;
    }
    setFftStatus(t('plotter.action.fftSent'));
    void router.push('/fft/main?handoff=1');
  }, [activeTrace, figure.xLim, primaryXUnit, router, t]);

  const handleSelectCanvasItem = useCallback((item: SelectedCanvasItem | null) => {
    setSelectedItem(item);
    if (item) {
      setSidebarTab('inspector');
      setTracesCollapsed(false);
    }
  }, []);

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

  const mainClass = wideView ? styles.pageMainWide : styles.pageMain;

  if (workspace === 'examples') {
    return (
      <main id="main-content" className={mainClass}>
        <ExamplesGallery
          title={t('plotter.examples.title')}
          subtitle={t('plotter.examples.subtitle')}
          items={exampleItems}
          defaultActionLabel={t('plotter.ws.workbench')}
          onSelect={(id) => loadPresetById(id)}
        />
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

  return (
    <main id="main-content" className={mainClass}>
      <div className={styles.workbench}>
        <div
          className={`${styles.stageRow} ${tracesCollapsed ? styles.stageRowCollapsed : ''}`}
          data-testid="plotter-stage-row"
        >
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
            collapsed={tracesCollapsed}
            onTabChange={setSidebarTab}
            onToggleCollapse={() => setTracesCollapsed((v) => !v)}
            onSelectTrace={(id) => {
              setSelectedTraceId(id);
              setSelectedItem(null);
            }}
            onSelectItem={handleSelectCanvasItem}
            onUpdateTrace={handleUpdateTrace}
            onSoloTrace={handleSoloTrace}
            onReorderTraces={handleReorderTraces}
            onReevaluateDerivedTrace={handleReevaluateDerivedTrace}
            onRemoveTrace={handleRemoveTrace}
            onUpdateFigure={(patch) => handleUpdateFigure(patch)}
            onUploadFiles={handleUploadFiles}
            onOpenCsvMapper={(rawText, filename) =>
              setCsvModal({ open: true, rawText, filename })
            }
            onPasteData={handlePasteData}
            onToggleSignal={handleToggleSignal}
            onAddAllFromDataset={handleAddAllFromDataset}
            onRemoveDataset={handleRemoveDataset}
            onLoadPreset={loadPresetById}
            onSaveWorkspace={handleSaveWorkspace}
            onLoadWorkspaceFile={handleLoadWorkspaceFile}
          />

          <PlotCanvasStage
            traces={resolvedTraces}
            activeTrace={activeTrace}
            selectedTraceId={selectedTraceId}
            selectedItem={selectedItem}
            figure={figure}
            cursors={cursors}
            xUnit={primaryXUnit}
            isSiteDark={isSiteDark}
            canUndo={canUndo(history)}
            canRedo={canRedo(history)}
            canZoomBack={zoomHist.index > 0}
            canZoomForward={zoomHist.index < zoomHist.entries.length - 1}
            copiedPng={copiedPng}
            fftStatus={fftStatus}
            onSelectTrace={(id) => {
              setSelectedTraceId(id);
              setSelectedItem(null);
            }}
            onSelectItem={handleSelectCanvasItem}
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
            onPinPeaks={handlePinPeaks}
            onShadeAB={handleShadeAB}
            hasFollowShade={hasFollowShade}
            onToggleFollowShade={handleToggleFollowShade}
            onAnnotateRiseTime={handleAnnotateRiseTime}
            onSendToFft={handleSendToFft}
          />
        </div>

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

      <CsvImportModal
        open={csvModal.open}
        rawText={csvModal.rawText}
        filename={csvModal.filename}
        onImport={handleImportMappedCsv}
        onClose={() => setCsvModal((prev) => ({ ...prev, open: false }))}
      />
    </main>
  );
}
