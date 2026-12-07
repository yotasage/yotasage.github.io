import { KEY_TABLE, PALETTE_GROUPS, keyHint } from '../../lib/plotter/keys';
import { PLOTTER_PRESETS } from '../../lib/plotter/presets';
import { PLOT_THEMES, type PlotMode, type PlotThemeChoice } from '../../lib/plotter/types';
import { usePageCommands, type PageCommand } from '../../lib/ui/commandPalette';
import type { PlotterController } from './usePlotterController';
import type { PlotAction } from './usePlotKeys';

const MODES: readonly PlotMode[] = ['line', 'scatter', 'step', 'stem', 'bar', 'area', 'histogram', 'xy', 'eye'];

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
    }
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
