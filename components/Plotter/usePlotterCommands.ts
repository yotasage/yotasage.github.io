import { KEY_TABLE, PALETTE_GROUPS, keyHint } from '../../lib/plotter/keys';
import { LANE_LAYOUTS } from '../../lib/plotter/laneLayout';
import { PLOTTER_PRESETS } from '../../lib/plotter/presets';
import { PLOT_THEMES, type PlotMode, type PlotThemeChoice } from '../../lib/plotter/types';
import { usePageCommands, type PageCommand } from '../../lib/ui/commandPalette';
import type { PlotterController } from './usePlotterController';
import type { PlotAction } from './usePlotKeys';
import { sweepCommands } from './useSweep';

const MODES: readonly PlotMode[] = ['line', 'scatter', 'step', 'stem', 'bar', 'area', 'histogram', 'xy', 'eye', 'spectrogram'];

/** Keys the palette leaves out: Ctrl+K opens it, Space is held, the marker keys need a selected marker. */
const NOT_LISTED = new Set(['help.palette', 'tool.spacePan']);

/**
 * The plotter's commands in the site's command palette (X3a, F21, D27): every action of the key table's tools, view,
 * cursors, edit and file groups with its keys, run through the same registered action as the key, then the plot
 * types, the plot themes and the examples. Read when the palette opens, so the language and the state are current.
 */
export function usePlotterCommands(c: PlotterController): void {
  usePageCommands(() => {
    const { t, actions, sess, ui, data } = c;
    const tt = t as (key: string, params?: Record<string, string>) => string;
    const items: PageCommand[] = [];
    for (const e of KEY_TABLE) {
      if (!PALETTE_GROUPS.includes(e.group) || NOT_LISTED.has(e.id)) continue;
      const run = () => (actions.current[e.id] as PlotAction | undefined)?.();
      items.push({ id: e.id, title: tt(e.label), keys: keyHint(e.id), keywords: e.id.replace('.', ' '), run });
    }
    items.push(
      { id: 'yCursors', title: tt('plotter.studio.yCursors'), run: () => sess.updateCursors({ yEnabled: !sess.cursors.yEnabled }) },
      // N3: the linked lanes' value tags at A and B (on by default; a cursor setting, as Y cursors above: no undo entry).
      {
        id: 'laneValues',
        title: tt(sess.cursors.laneValues === false ? 'plotter.linked.cmdShow' : 'plotter.linked.cmdHide'),
        keywords: 'cursor lanes linked values',
        run: () => sess.updateCursors({ laneValues: sess.cursors.laneValues === false }),
      },
      { id: 'dataTable', title: tt('plotter.tb.dataTable'), run: () => ui.setDataTableOpen(true) },
      {
        id: 'miniFft',
        title: tt('plotter.studio.miniFft'),
        keywords: 'fft spectrum',
        run: () => {
          const m = sess.figure.miniFft;
          sess.updateFigure({ miniFft: { enabled: !(m?.enabled ?? false), window: m?.window ?? 'full', traceId: m?.traceId ?? null } });
        },
      }
    );
    // O4a: clock time on X, while some dataset has one: the axis switch and the alignment (one undo entry each).
    const clock = c.clock;
    if (clock.shown) {
      for (const a of ['clock', 'seconds'] as const) {
        items.push({ id: `xaxis-${a}`, title: tt('plotter.clock.cmdAxis', { name: tt(a === 'clock' ? 'plotter.clock.clock' : 'plotter.clock.seconds') }), keywords: 'x axis clock time date seconds timestamp', run: () => clock.setAxis(a) });
      }
      if (clock.dated > 1) {
        items.push({ id: 'xalign', title: tt(clock.aligned ? 'plotter.clock.cmdAlignOff' : 'plotter.clock.cmdAlignOn'), keywords: 'align clock time offset files', run: () => clock.setAlign(!clock.aligned) });
      }
      if (clock.axis === 'clock') {
        items.push({ id: 'daymarks', title: tt(clock.dayMarks ? 'plotter.clock.cmdDayMarksOff' : 'plotter.clock.cmdDayMarksOn'), keywords: 'day marks midnight date', run: () => clock.setDayMarks(!clock.dayMarks) });
      }
    }
    // N4b: Align to…, Reset alignment and the difference of the active trace; the way back from an own-X result.
    const al = c.align;
    if (al.canAlign) {
      const act = c.activeTrace && al.candidates.includes(c.activeTrace) ? c.activeTrace.config : null;
      items.push({ id: 'align', title: tt('plotter.align.cmdAlignAny'), keywords: 'align compare edge cross correlation offset deskew', run: () => al.openFor(act?.id ?? null) });
      if (act && al.isAligned(act.id)) items.push({ id: 'align-reset', title: tt('plotter.align.cmdReset', { name: act.label }), keywords: 'align reset offset deskew', run: () => al.reset(act.id) });
      const pair = al.differencePair(act?.id ?? null);
      if (pair) items.push({ id: 'align-diff', title: tt('plotter.align.addDiff', { a: pair[0].config.label, b: pair[1].config.label }), keywords: 'difference subtract compare', run: () => al.addDifference(pair[0].config.id, pair[1].config.id) });
    }
    if (c.data.ownView) items.push({ id: 'ownx-back', title: tt('plotter.align.showTime'), keywords: 'time traces back x axis', run: c.data.showTimeTraces });
    // O4b: ways out of the layout and the log X the plotter picks on opening (ux.md §1 "No forced modes").
    const lay = c.layoutChoice;
    if (lay.shown) {
      for (const l of LANE_LAYOUTS) {
        if (l === lay.layout || (l === 'digital' && !lay.hasDigital)) continue;
        items.push({ id: `layout-${l}`, title: tt('plotter.layout.cmd', { name: tt(`plotter.layout.${l}`) }), keywords: 'layout lanes', run: () => lay.setLayout(l) });
      }
      if (lay.hasDigital) {
        items.push({ id: 'digital-shown', title: tt(lay.digitalShown ? 'plotter.layout.cmdHide' : 'plotter.layout.cmdShow'), keywords: 'digital flags channels hide show', run: () => lay.setDigitalShown(!lay.digitalShown) });
      }
    }
    if (sess.traces.length > 0) {
      const log = sess.figure.xScale === 'log';
      items.push({ id: 'xscale', title: tt(log ? 'plotter.cmd.xLinear' : 'plotter.cmd.xLog'), keywords: 'x axis log linear scale frequency', run: () => sess.updateFigure({ xScale: log ? 'linear' : 'log' }) });
    }
    items.push(...sweepCommands(c.sweep, tt));
    for (const m of MODES) {
      items.push({ id: `mode-${m}`, title: tt('plotter.cmd.mode', { name: tt(`plotter.mode.${m}`) }), keywords: 'mode', run: () => sess.updateFigure({ mode: m }) });
    }
    const themes: PlotThemeChoice[] = ['auto', ...(Object.keys(PLOT_THEMES) as PlotThemeChoice[])];
    for (const th of themes) {
      const name = th === 'auto' ? tt('plotter.theme.auto') : PLOT_THEMES[th as keyof typeof PLOT_THEMES].name;
      items.push({ id: `theme-${th}`, title: tt('plotter.cmd.theme', { name }), keywords: 'theme style', run: () => sess.updateFigure({ theme: th }) });
    }
    for (const p of PLOTTER_PRESETS) {
      items.push({ id: `example-${p.id}`, title: tt('plotter.cmd.example', { name: tt(p.titleKey) }), keywords: 'example demo preset', run: () => data.loadPresetById(p.id) });
    }
    return { label: tt('plotter.cmd.group'), items };
  });
}
