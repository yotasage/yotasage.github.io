import { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { useI18n } from '../../lib/ui/i18n';
import { saveFftHandoff } from '../../lib/waveforms/handoff';
import { parseWaveformFile, parseWaveformText } from '../../lib/waveforms/loaders';
import { WaveformChannel, WaveformDataset, makeWaveformId } from '../../lib/waveforms/types';
import { alignChannelToX, evaluateWaveformExpression } from '../../lib/plotter/math';
import { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import { PLOTTER_PRESETS } from '../../lib/plotter/presets';
import {
  CursorState,
  FigureConfig,
  PLOT_THEMES,
  ResolvedTrace,
  TraceConfig,
} from '../../lib/plotter/types';
import ExamplesGallery, { ExampleCardItem } from '../UI/ExamplesGallery';
import AnalysisPanel from './AnalysisPanel';
import PlotCanvasStage from './PlotCanvasStage';
import PlotterGuide from './PlotterGuide';
import TopDataBar from './TopDataBar';
import TracesAndInspectorPanel from './TracesAndInspectorPanel';
import styles from '../../styles/Plotter.module.css';

export type PlotterWorkspaceId = 'workbench' | 'examples' | 'guide';

interface PlotterToolProps {
  workspace: PlotterWorkspaceId;
  onWorkspaceChange: (ws: PlotterWorkspaceId) => void;
  wideView: boolean;
}

export default function PlotterTool({ workspace, onWorkspaceChange, wideView }: PlotterToolProps) {
  const { t } = useI18n();
  const router = useRouter();

  const initial = useMemo(() => PLOTTER_PRESETS[0].build(), []);
  const [datasets, setDatasets] = useState<WaveformDataset[]>(initial.datasets);
  const [traces, setTraces] = useState<TraceConfig[]>(initial.traces);
  const [figure, setFigure] = useState<FigureConfig>(initial.figure);
  const [cursors, setCursors] = useState<CursorState>(initial.cursors);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(
    initial.traces[1]?.id ?? initial.traces[0]?.id ?? null
  );
  const [selectedItem, setSelectedItem] = useState<SelectedCanvasItem | null>(null);
  const [tracesCollapsed, setTracesCollapsed] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [fftStatus, setFftStatus] = useState<string | null>(null);

  const loadPresetById = useCallback(
    (presetId: string) => {
      const preset = PLOTTER_PRESETS.find((p) => p.id === presetId) ?? PLOTTER_PRESETS[0];
      const built = preset.build();
      setDatasets(built.datasets);
      setTraces(built.traces);
      setFigure(built.figure);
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
      const pal = PLOT_THEMES[figure.theme]?.palette ?? PLOT_THEMES['mpl-grid'].palette;
      return pal[index % pal.length];
    },
    [figure.theme]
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
      setTraces(mergedTraces);
      if (newTraces[0]) setSelectedTraceId(newTraces[0].id);
      setSelectedItem(null);

      const x0 = ds.x[0] ?? 0;
      const x1 = ds.x[ds.x.length - 1] ?? 1;
      setCursors({
        enabled: true,
        a: x0 + 0.2 * (x1 - x0),
        b: x0 + 0.7 * (x1 - x0),
      });

      setFigure((prev) => ({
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
      }));
    },
    [datasets, traces, figure.autoDualY, nextColor]
  );

  const handleUploadFiles = useCallback(
    async (files: FileList | File[]) => {
      setParseError(null);
      const list = Array.from(files);
      let first = true;
      for (const file of list) {
        try {
          const ds = await parseWaveformFile(file);
          addDatasetAndPlot(ds, first);
          first = false;
        } catch (err) {
          setParseError(err instanceof Error ? err.message : `Failed to parse ${file.name}`);
        }
      }
    },
    [addDatasetAndPlot]
  );

  const handlePasteData = useCallback(
    (text: string) => {
      setParseError(null);
      try {
        const ds = parseWaveformText(text, 'pasted_data.csv');
        addDatasetAndPlot(ds, true);
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'Could not parse pasted text.');
      }
    },
    [addDatasetAndPlot]
  );

  const handleToggleSignal = useCallback(
    (ds: WaveformDataset, ch: WaveformChannel) => {
      const existing = traces.find((tr) => tr.datasetId === ds.id && tr.channelId === ch.id);
      if (existing) {
        setTraces((prev) => prev.filter((tr) => tr.id !== existing.id));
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
      setTraces((prev) => [...prev, newTrace]);
      setSelectedTraceId(newTrace.id);
      setSelectedItem(null);
    },
    [traces, datasets.length, figure.autoDualY, nextColor]
  );

  const handleAddAllFromDataset = useCallback(
    (ds: WaveformDataset) => {
      setTraces((prev) => {
        const added: TraceConfig[] = [];
        for (const ch of ds.channels) {
          if (prev.some((tr) => tr.datasetId === ds.id && tr.channelId === ch.id)) continue;
          added.push({
            id: makeWaveformId('tr', `${ds.id}:${ch.id}`),
            datasetId: ds.id,
            channelId: ch.id,
            label: datasets.length > 1 ? `${ch.name} (${ds.runLabel})` : ch.name,
            unit: ch.unit,
            visible: true,
            color: nextColor(prev.length + added.length),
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
        return [...prev, ...added];
      });
    },
    [datasets.length, nextColor]
  );

  const handleRemoveDataset = useCallback((datasetId: string) => {
    setDatasets((prev) => (prev.length > 1 ? prev.filter((d) => d.id !== datasetId) : prev));
    setTraces((prev) => prev.filter((tr) => tr.datasetId !== datasetId));
  }, []);

  const handleUpdateTrace = useCallback((id: string, patch: Partial<TraceConfig>) => {
    setTraces((prev) => prev.map((tr) => (tr.id === id ? { ...tr, ...patch } : tr)));
  }, []);

  const handleRemoveTrace = useCallback((id: string) => {
    setTraces((prev) => prev.filter((tr) => tr.id !== id));
  }, []);

  const handleUpdateFigure = useCallback((patch: Partial<FigureConfig>) => {
    setFigure((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateCursors = useCallback((patch: Partial<CursorState>) => {
    setCursors((prev) => ({ ...prev, ...patch }));
  }, []);

  // Reset active mouse zoom back to user-configured homeXLim / homeYLeftLim (or full auto-fit if unset)
  const handleResetZoom = useCallback(() => {
    setFigure((prev) => ({ ...prev, xLim: null, yLeftLim: null, yRightLim: null }));
  }, []);

  const handleClearHomeLimits = useCallback(() => {
    setFigure((prev) => ({
      ...prev,
      xLim: null,
      yLeftLim: null,
      yRightLim: null,
      homeXLim: null,
      homeYLeftLim: null,
    }));
  }, []);

  const handleMoveTraceToSubplot = useCallback((traceId: string, targetSubplot: number) => {
    const clamped = Math.max(0, Math.min(3, targetSubplot));
    setTraces((prev) => {
      const next = prev.map((tr) => (tr.id === traceId ? { ...tr, subplot: clamped } : tr));
      const distinctLanes = new Set(next.filter((tr) => tr.visible).map((tr) => tr.subplot));
      setFigure((f) => ({
        ...f,
        subplotMode: distinctLanes.size > 1 ? 'stacked' : f.subplotMode,
      }));
      return next;
    });
    setSelectedTraceId(traceId);
    setSelectedItem(null);
  }, []);

  // Build available signal reference names for the waveform calculator
  const signalCatalog = useMemo(() => {
    const names: string[] = [];
    const map = new Map<string, { x: Float64Array; y: Float64Array }>();
    let colIdx = 1;
    for (const ds of datasets) {
      for (const ch of ds.channels) {
        const alias = `c${colIdx++}`;
        map.set(alias, { x: ds.x, y: ch.values });
        const uniqueKey = datasets.length > 1 ? `${ch.name}_${ds.runLabel.replace(/[^a-zA-Z0-9]/g, '')}` : ch.name;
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
    (expression: string, label: string, unit: string) => {
      setCalcError(null);
      const baseDs = datasets[0];
      if (!baseDs) {
        setCalcError('Load a dataset first.');
        return;
      }
      try {
        const aligned = new Map<string, Float64Array>();
        for (const [k, v] of signalCatalog.map.entries()) {
          aligned.set(k, alignChannelToX(v.x, v.y, baseDs.x));
        }
        const computed = evaluateWaveformExpression(expression, {
          x: baseDs.x,
          channels: aligned,
        });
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
        setTraces((prev) => [...prev, newTrace]);
        setSelectedTraceId(newTrace.id);
        setSelectedItem(null);
      } catch (err) {
        setCalcError(err instanceof Error ? err.message : 'Expression evaluation failed.');
      }
    },
    [datasets, signalCatalog, traces, nextColor]
  );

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
        {/* Top Collapsible Horizontal Bar: Data & signals + Loaded runs */}
        <TopDataBar
          datasets={datasets}
          traces={traces}
          parseError={parseError}
          onUploadFiles={handleUploadFiles}
          onPasteData={handlePasteData}
          onToggleSignal={handleToggleSignal}
          onAddAllFromDataset={handleAddAllFromDataset}
          onRemoveDataset={handleRemoveDataset}
          onResetPreset={() => loadPresetById('rlc-corners')}
        />

        {/* Middle Stage Row: Horizontally Collapsible Full-Height Traces & Properties Sidebar + Plot Box */}
        <div
          className={`${styles.stageRow} ${tracesCollapsed ? styles.stageRowCollapsed : ''}`}
          data-testid="plotter-stage-row"
        >
          <TracesAndInspectorPanel
            datasets={datasets}
            traces={traces}
            figure={figure}
            xUnit={primaryXUnit}
            selectedTraceId={selectedTraceId}
            selectedItem={selectedItem}
            collapsed={tracesCollapsed}
            onToggleCollapse={() => setTracesCollapsed((v) => !v)}
            onSelectTrace={(id) => {
              setSelectedTraceId(id);
              setSelectedItem(null);
            }}
            onSelectItem={setSelectedItem}
            onUpdateTrace={handleUpdateTrace}
            onRemoveTrace={handleRemoveTrace}
            onUpdateFigure={handleUpdateFigure}
          />

          <PlotCanvasStage
            traces={resolvedTraces}
            activeTrace={activeTrace}
            selectedTraceId={selectedTraceId}
            selectedItem={selectedItem}
            figure={figure}
            cursors={cursors}
            xUnit={primaryXUnit}
            onSelectTrace={(id) => {
              setSelectedTraceId(id);
              setSelectedItem(null);
            }}
            onSelectItem={setSelectedItem}
            onMoveTraceToSubplot={handleMoveTraceToSubplot}
            onUpdateFigure={handleUpdateFigure}
            onUpdateCursors={handleUpdateCursors}
            onResetZoom={handleResetZoom}
            onClearHomeLimits={handleClearHomeLimits}
            onSendToFft={handleSendToFft}
            fftStatus={fftStatus}
          />
        </div>

        {/* Bottom Analysis & Axes/Style Tray */}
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
          onUpdateFigure={handleUpdateFigure}
          onResetZoom={handleResetZoom}
          onClearHomeLimits={handleClearHomeLimits}
          onAddDerivedTrace={handleAddDerivedTrace}
        />
      </div>
    </main>
  );
}

