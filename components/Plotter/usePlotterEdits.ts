import { useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/router';
import { useI18n } from '../../lib/ui/i18n';
import { writeFftHandoff, type FftHandoffBuild } from '../../lib/waveforms/handoff';
import { duplicateCursorById, removeCursorById, removeCursorsByIds } from '../../lib/plotter/cursors';
import type { ExtremumDirection, ExtremumKind } from '../../lib/plotter/extrema';
import { PLOTTER_PRESETS } from '../../lib/plotter/presets';
import { type SiteShade, type PlotThemeChoice, TraceConfig, formatEng, resolvePlotTheme } from '../../lib/plotter/types';
import type { AnalysisKey, SearchAt } from '../../lib/plotter/worker/protocol';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { ExampleCardItem } from '../UI/ExamplesGallery';
import { copyPngFromCore } from './useHostExport';
import type { PlotHostLink } from './usePlotHost';
import type { PlotterSession } from './usePlotterData';
import type { PlotterUi } from './usePlotterUi';
import {
  buildCursorSpan,
  buildPeakMarkers,
  buildRiseTimeNote,
  buildStudioCommands,
  type RiseNoteData,
  studioRange,
  duplicateCanvasItem,
  removeSelectedItemsPatch,
} from './usePlotterStudioHelpers';

interface EditDeps {
  plotHost: PlotHostLink;
  sess: PlotterSession;
  ui: PlotterUi;
  isSiteDark: SiteShade;
  resolvedTraces: PageTrace[];
  activeTrace: PageTrace | null;
  primaryXUnit: string;
  loadPresetById: (presetId: string) => void;
}

/**
 * Edits of traces and canvas items, the quick analysis actions (peaks, shading, rise time, extremum jumps), the paper
 * preview, PNG copy, the FFT handoff and the command palette's commands (U1a, out of PlotterTool.tsx).
 */
export function usePlotterEdits({ plotHost, sess, ui, isSiteDark, resolvedTraces, activeTrace, primaryXUnit, loadPresetById }: EditDeps) {
  const { t } = useI18n();
  const router = useRouter();
  const { traces, figure, cursors, editDoc, traceName } = sess;
  const { updateFigure: handleUpdateFigure, updateCursors: handleUpdateCursors, selectTrace: setSelectedTraceId } = sess;
  const { resetView: handleResetZoom } = sess;
  const { selectedItems, setSelectedItems, selectedItem, handleSelectCanvasItem, pushToast, setCopiedPng, setParseError } = ui;
  const { setRightCollapsed, setExportOpen, setDataTableOpen, setShortcutsOpen } = ui;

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

  // The toolbar's paper preview switches to the IEEE paper theme and back to the theme before it.
  const prePaperThemeRef = useRef<PlotThemeChoice>('auto');
  const isPaperPreview = figure.theme === 'ieee-paper';
  const togglePaperPreview = () => {
    if (isPaperPreview) {
      handleUpdateFigure({ theme: prePaperThemeRef.current || 'auto' });
    } else {
      prePaperThemeRef.current = figure.theme;
      handleUpdateFigure({ theme: 'ieee-paper' });
    }
  };

  const handleCopyPng = useCallback(async () => {
    const ok = await copyPngFromCore(plotHost, figure, cursors, { dpi: 300, transparentBg: false, isSiteDark: !!isSiteDark }).catch(() => false);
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
    pushToast(t('plotter.action.fftSent'));
    void router.push('/fft/main?handoff=1');
  }, [plotHost, activeTrace, figure.xLim, primaryXUnit, router, t, pushToast]);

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

  return {
    handleUpdateTrace, handleSoloTrace, handleToggleTraceVisibility, handleReorderTraces, handleRemoveTrace, handleMoveTraceToSubplot,
    handleRemoveCursor, handleDeleteSelectedItems, handleDuplicateSelected, handleJumpMarkerExtremum,
    handlePinPeaks, handleShadeAB, hasFollowShade, handleToggleFollowShade, handleAnnotateRiseTime,
    isPaperPreview, togglePaperPreview, handleCopyPng, handleSendToFft, exampleItems, studioCommands,
  };
}

export type PlotterEdits = ReturnType<typeof usePlotterEdits>;
