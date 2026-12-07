import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { CsvMappingConfig } from '../../lib/plotter/csvMapper';
import { triggerDownload } from '../../lib/plotter/exportBasics';
import { clearSubplotYLimits } from '../../lib/plotter/history';
import { PLOTTER_PRESETS } from '../../lib/plotter/presets';
import { type SiteShade, resolvePlotTheme } from '../../lib/plotter/types';
import { signalNames } from '../../lib/plotter/signalNames';
import { makeWaveformId } from '../../lib/waveforms/types';
import { getPrecisionSetting } from '../../lib/plotter/data/precision';
import type { ChannelShell, DatasetShell } from '../../lib/plotter/data/shell';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { FileLoader } from './fileLoad';
import { waits } from '../../lib/plotter/waits';
import { loadErrorText } from './loadErrors';
import { useRecentFiles } from './recentFiles';
import type { PlotHostLink } from './usePlotHost';
import type { usePlotterSession } from './usePlotterSession';
import type { PlotterUi } from './usePlotterUi';
import {
  buildChannelTraceConfig,
  buildDerivedTrace,
  buildMissingDatasetTraces,
  buildSlicedDigitalTrace,
} from './usePlotterStudioHelpers';
import { ingestWithDefaults, relabelClashes } from '../../lib/plotter/defaults';
import { clockOffsetOf, withoutClockIfUndated } from '../../lib/plotter/clock';

export type PlotterSession = ReturnType<typeof usePlotterSession>;

interface DataDeps {
  plotHost: PlotHostLink;
  sess: PlotterSession;
  ui: PlotterUi;
  isSiteDark: SiteShade;
  resolvedTraces: PageTrace[];
  onWorkspaceChange: (ws: 'workbench') => void;
}

/**
 * What changes the datasets (U1a, out of PlotterTool.tsx): examples, files (streamed through `FileLoader`, P4b), pasted
 * text, mapped CSV, workspaces, signals added and removed, Calculator formulas and analog-to-digital slices.
 */
export function usePlotterData({ plotHost, sess, ui, isSiteDark, resolvedTraces, onWorkspaceChange }: DataDeps) {
  const { t } = useI18n();
  const { datasets, setDatasets, traces, figure, cursors, editDoc } = sess;
  const { updateCursors: handleUpdateCursors, selectTrace: setSelectedTraceId } = sess;
  const { setSelectedItems, setParseError, setCalcError, setIsBusy, pushToast, setCsvModal, setSidebarTab } = ui;

  // The start screen (X1, ux.md §6): shown when there is no data once the autosave is read, or when the visitor asks
  // for it; anything opened from it starts a new workspace, and any open closes it.
  const recent = useRecentFiles(plotHost);
  const [startAsked, setStartAsked] = useState(false);
  const startShown = startAsked || (sess.startReady && datasets.length === 0);
  const startRef = useRef(startShown);
  startRef.current = startShown;
  const start = useMemo(
    () => ({ shown: startShown, asked: startAsked, open: () => setStartAsked(true), close: () => setStartAsked(false) }),
    [startShown, startAsked]
  );

  const loadPresetById = useCallback(
    (presetId: string) => {
      setStartAsked(false);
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

  const nextColor = useCallback(
    (index: number) => resolvePlotTheme(figure.theme, isSiteDark).palette[index % resolvePlotTheme(figure.theme, isSiteDark).palette.length],
    [figure.theme, isSiteDark]
  );

  const ingestDatasetsBatch = useCallback(
    (incoming: DatasetShell[], replaceIfOnlyPreset: boolean) => {
      if (incoming.length === 0) return;
      const shouldReplace = replaceIfOnlyPreset && (startRef.current || datasets.every((d) => d.source.format === 'preset'));
      setStartAsked(false);
      // Good defaults (X4, D24): lanes and axes by unit, Bode lanes, digital lanes, line width by density, names by
      // file when they clash (F49), clock time for timestamp columns (F44).
      const merged = ingestWithDefaults({
        existingDatasets: datasets,
        existingTraces: traces,
        incoming,
        figure: { ...figure, subplotConfigs: clearSubplotYLimits(figure.subplotConfigs) },
        replace: shouldReplace,
        palette: resolvePlotTheme(figure.theme, isSiteDark).palette,
      });
      setSelectedItems([]);
      const ds = incoming[0];
      // The first and last time from the core's description (P3c3a).
      const time = plotHost.metas.get(ds.id)?.time;
      // O4a: on the figure's X, which carries the dataset's clock offset when the files are aligned by clock time.
      const off = clockOffsetOf(ds, merged.figure);
      const x0 = (time && time.n > 0 ? time.first : 0) + off;
      const x1 = (time && time.n > 0 ? time.last : 1) + off;
      const nextCursors = { ...cursors, enabled: true, a: x0 + 0.2 * (x1 - x0), b: x0 + 0.7 * (x1 - x0) };
      const nextFigure = merged.figure;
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
      // O3b: a wait without a share (the file's text, then one parse on the page).
      const wait = waits.begin({ kind: 'workspaceOpen', name: file.name, bytes: file.size });
      try {
        const { repairs } = await sess.loadWorkspaceText(await file.text());
        setStartAsked(false);
        setSelectedItems([]);
        pushToast(`Restored session: ${file.name}${repairs.count ? ` · ${t('plotter.ws.repaired', { count: repairs.count })}` : ''}`);
      } catch (err) {
        setParseError(loadErrorText(err, t, 'Invalid workspace file.'));
      } finally {
        wait.end();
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
    remember: (shell, name, size) => void recent.add(shell, name, size),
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
        // Pasted text is opened as a file (one way in, X1), so it shows progress and errors and joins recent files.
        await loader.open([new File([text], 'pasted_data.csv', { type: 'text/csv' })]);
      } finally {
        setIsBusy(false);
      }
    },
    [loader]
  );

  /** Opens a recent file from the database (no file needed), as a file just read. */
  const openRecent = useCallback(
    async (id: string) => {
      setParseError(null);
      setIsBusy(true);
      try {
        ingestDatasetsBatch([await recent.open(id)], true);
      } catch (err) {
        pushToast(loadErrorText(err, t, 'This recent file could not be opened.'));
      } finally {
        setIsBusy(false);
      }
    },
    [ingestDatasetsBatch, recent.open, pushToast, t]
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
      // O3b: the mapped file is read whole in one call of the core: a wait without a share.
      const wait = waits.begin({ kind: 'parse', name: filename, bytes: text.length });
      try {
        const shell = await plotHost.load(filename, text, { precision: getPrecisionSetting(), csvMapping: mapping });
        void recent.add(shell, filename, text.length);
        ingestDatasetsBatch([shell], true);
        setCsvModal({ open: false, rawText: '', filename: 'data.csv' });
        setSidebarTab('traces');
      } catch (err) {
        setParseError(loadErrorText(err, t, 'CSV mapping failed.'));
      } finally {
        wait.end();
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
        color: nextColor(traces.length),
        yAxis,
        xOffset: clockOffsetOf(ds, figure),
      });
      editDoc('plotter.edit.addTraces', undefined, (prev) => ({ ...prev, traces: relabelClashes([...prev.traces, newTrace], datasets) }));
      setSelectedTraceId(newTrace.id);
      setSelectedItems([]);
    },
    [traces, datasets, figure, nextColor, editDoc, setSelectedTraceId]
  );

  const handleAddAllFromDataset = useCallback(
    (ds: DatasetShell) => {
      editDoc('plotter.edit.addTraces', undefined, (prev) => ({
        ...prev,
        traces: relabelClashes([...prev.traces, ...buildMissingDatasetTraces(ds, prev.traces, nextColor, clockOffsetOf(ds, prev.figure))], datasets),
      }));
    },
    [datasets, nextColor, editDoc]
  );

  const handleRemoveDataset = useCallback(
    (datasetId: string) => {
      // The last dataset can go too (F43): the start screen shows then.
      setDatasets((prev) => prev.filter((d) => d.id !== datasetId));
      const name = datasets.find((d) => d.id === datasetId)?.name ?? '';
      // O4a: with the last dataset that has a clock time the figure's origin goes (X in seconds again).
      const rest = datasets.filter((d) => d.id !== datasetId);
      editDoc('plotter.edit.removeDataset', { name }, (prev) => ({ ...prev, traces: prev.traces.filter((tr) => tr.datasetId !== datasetId), figure: withoutClockIfUndated(prev.figure, rest) }));
    },
    [datasets, setDatasets, editDoc]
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

  return {
    loader, recent, start, openRecent, loadPresetById, handleUploadFiles, handlePasteData, handleImportMappedCsv, handleLoadWorkspaceFile, handleSaveWorkspace,
    handleToggleSignal, handleAddAllFromDataset, handleRemoveDataset, handleSliceAnalogToDigital,
    signalNameList, handleAddDerivedTrace, handleReevaluateDerivedTrace,
  };
}

export type PlotterData = ReturnType<typeof usePlotterData>;
