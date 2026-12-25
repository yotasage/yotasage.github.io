import { useCallback, useMemo } from 'react';
import { useTheme } from '../../lib/ui/theme';
import { setDayMarkLang } from '../../lib/plotter/dayMarks';
import type { LaneLayout } from '../../lib/plotter/laneLayout';
import { useLayoutChoice } from './useLayoutChoice';
import { useI18n } from '../../lib/ui/i18n';
import { usePlotHost } from './usePlotHost';
import { usePlotterSession } from './usePlotterSession';
import { useResolvedTraces } from './useResolvedTraces';
import { usePlotterUi } from './usePlotterUi';
import { usePlotterData } from './usePlotterData';
import { usePlotterEdits } from './usePlotterEdits';
import { useSendFft } from './useSendFft';
import { useAlign } from './useAlign';
import { useOpenedOnce } from './lazy';
import { usePlotActionsRef, usePlotKeys, useRegisterActions } from './usePlotKeys';
import { usePlotterCommands } from './usePlotterCommands';
import { useClockTime } from './useClockTime';
import { useSweep } from './useSweep';
import { resolvePlotTheme } from '../../lib/plotter/types';
import type { XTimeAxis } from '../../lib/plotter/clock';
import type { SiteShade } from '../../lib/plotter/types';
import { eyeFoldHeld, eyeLanesHeld, eyeRunOf, eyeTraceOf, withLanesHeld } from '../../lib/plotter/eyeHold';

/**
 * Everything the plotter's regions wire to (U1a): the data host, the session (document, view, undo), the page's UI
 * state, the data and edit handlers, and the values derived from them. `PlotterTool.tsx` lays the regions out and each
 * region in `PlotterRegions.tsx` reads what it needs from this one object, so a region moves without touching logic.
 */
export function usePlotterController(onWorkspaceChange: (ws: 'workbench') => void) {
  const { t, locale } = useI18n();
  const { theme: siteTheme, mounted: themeMounted } = useTheme();
  // High Contrast has its own canvas theme (F40); for everything else it counts as dark.
  const isSiteDark: SiteShade = !themeMounted ? false : siteTheme === 'hc' ? 'hc' : siteTheme === 'dark';

  const plotHost = usePlotHost();
  const sess = usePlotterSession(plotHost);
  const ui = usePlotterUi();

  const { resolvedTraces, activeTrace } = useResolvedTraces(sess.datasets, sess.traces, sess.figure.waterfallOffset, sess.selectedTraceId);
  // O2d: while the eye's UI is measured the core draws the eye without folding the trace (eyeHold.ts); the same
  // object while nothing changes, so the document is not posted again.
  const eyeTrace = eyeTraceOf(resolvedTraces, sess.figure);
  const held = eyeFoldHeld(sess.figure, eyeTrace?.config.id ?? null, eyeRunOf(eyeTrace));
  // N5: each eye lane after the first is held the same way while its own UI is measured.
  const lanesHeld = eyeLanesHeld(resolvedTraces, sess.figure);
  const hostFigure = useMemo(() => {
    if (!held && !lanesHeld) return sess.figure;
    const eye = withLanesHeld(sess.figure.eye, lanesHeld);
    return { ...sess.figure, eye: held ? { ...eye, hold: true } : eye };
  }, [held, lanesHeld, sess.figure]);
  // O4b: the day marks' weekdays in the page's language (here for the page's own scenes, in the worker by the doc).
  const lang = locale === 'nb' ? 'nb' : 'en';
  setDayMarkLang(lang);
  const primaryXUnit = sess.datasets[0]?.xUnit ?? '';

  // O4a: clock time on X (the axis switch, the alignment, the note's action), one set for every place that shows them.
  const clockName = useCallback((axis: XTimeAxis) => t(axis === 'clock' ? 'plotter.clock.clock' : 'plotter.clock.seconds'), [t]);
  const clock = useClockTime(sess, clockName);
  // O4b: the lane layout the plotter picked on opening, and the way out of it (the chip on the plot, the palette).
  const layoutName = useCallback((l: LaneLayout) => t(`plotter.layout.${l}` as const), [t]);
  const layoutChoice = useLayoutChoice(sess, layoutName);
  const data = usePlotterData({ plotHost, sess, ui, isSiteDark, resolvedTraces, onWorkspaceChange });
  // W3b: the core keeps the datasets of the list and those removed while their removal can be undone.
  plotHost.setInputs(data.hostDatasets, sess.traces, hostFigure, isSiteDark, lang);
  const edits = usePlotterEdits({ plotHost, sess, ui, isSiteDark, resolvedTraces, activeTrace, primaryXUnit, loadPresetById: data.loadPresetById });
  // O1b, O1d-2: Send to FFT, Quick and Advanced (says what it sends; a tab already open gets it, else a new tab).
  const sendFft = useSendFft({ plotHost, figure: sess.figure, cursors: sess.cursors, resolvedTraces, activeTrace, xUnit: primaryXUnit, pushToast: ui.pushToast, setParseError: ui.setParseError });

  // N4b: Align to… (the dialog), Reset alignment and the difference A − B (ux.md §8).
  const align = useAlign({ sess, data, resolvedTraces, activeTrace, pushToast: ui.pushToast, t });

  // N2b: families of runs (the Inspector's Runs part, the run table, envelope jobs, Join as family, the palette).
  const sweepColor = useCallback((i: number) => { const p = resolvePlotTheme(sess.figure.theme, isSiteDark).palette; return p[i % p.length]; }, [sess.figure.theme, isSiteDark]);
  const sweep = useSweep({ plotHost, sess, resolvedTraces, activeTrace, pushToast: ui.pushToast, nextColor: sweepColor, t: t as (key: string, params?: Record<string, string | number>) => string });

  // Dialogs are loaded and mounted from their first opening on (P5, lazy.tsx), then stay mounted.
  const mounted = {
    export: useOpenedOnce(ui.exportOpen),
    shortcuts: useOpenedOnce(ui.shortcutsOpen),
    dataTable: useOpenedOnce(ui.dataTableOpen),
    csv: useOpenedOnce(ui.csvModal.open),
    info: useOpenedOnce(ui.infoDatasetId !== null),
    send: useOpenedOnce(sendFft.open),
    align: useOpenedOnce(align.open),
  };

  /** Selecting a trace from a list or the legend clears the canvas selection. */
  const selectTraceOnly = (id: string) => { sess.selectTrace(id); ui.setSelectedItems([]); ui.setTraceInspected(true); };

  // The key table's actions the page owns (X3a); the stage and the toolbar register theirs. One key handler runs them.
  const actions = usePlotActionsRef();
  useRegisterActions(actions, {
    'edit.undo': sess.undo,
    'edit.redo': sess.redo,
    'view.back': sess.stage.onZoomBack,
    'view.forward': sess.stage.onZoomForward,
    'file.save': () => void data.handleSaveWorkspace(),
    'file.export': () => ui.setExportOpen(true),
    'send.quick': () => sendFft.quick(),
    'send.advanced': () => sendFft.openAdvanced(),
  });
  usePlotKeys(actions);
  const c = { t, isSiteDark, plotHost, sess, ui, data, edits, sendFft, resolvedTraces, activeTrace, primaryXUnit, mounted, selectTraceOnly, actions, clock, layoutChoice, align, sweep };
  usePlotterCommands(c);
  return c;
}

export type PlotterController = ReturnType<typeof usePlotterController>;
