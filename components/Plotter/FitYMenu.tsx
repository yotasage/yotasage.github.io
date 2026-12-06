import { fitYBlock, type FitYScope } from '../../lib/plotter/fitY';
import { keyHint, withKeys, type KeyActionId } from '../../lib/plotter/keys';
import s from '../../styles/PlotterToolbar.module.css';
import { IconFitY } from './PlotterIcons';
import ToolbarMenu, { MenuItem, MenuLabel, MenuSeparator } from './ToolbarMenu';
import type { PlotterController } from './usePlotterController';

type Key = Parameters<PlotterController['t']>[0];

/** Each item: its action, scope, text in the menu, full name (the tooltip, as the key table names it) and test id. */
const ITEMS: ReadonlyArray<{ id: KeyActionId; scope: FitYScope; label: Key; name: Key; testId: string }> = [
  { id: 'view.fitYSel', scope: 'selected', label: 'plotter.fitY.menuSel', name: 'plotter.fitY.sel', testId: 'plotter-fity-sel' },
  { id: 'view.fitYAll', scope: 'all', label: 'plotter.fitY.menuAll', name: 'plotter.fitY.all', testId: 'plotter-fity-all' },
  { id: 'view.fitYSelFull', scope: 'selected', label: 'plotter.fitY.menuSel', name: 'plotter.fitY.selFull', testId: 'plotter-fity-sel-full' },
  { id: 'view.fitYAllFull', scope: 'all', label: 'plotter.fitY.menuAll', name: 'plotter.fitY.allFull', testId: 'plotter-fity-all-full' },
];

/**
 * The View group's Fit Y menu (O1a): the selected trace or all traces, over the X range in view or the whole X axis,
 * run through the key table's actions (the stage registers them, useFitY.ts). A disabled item says why in its tooltip.
 */
export default function FitYMenu({ c }: { c: PlotterController }) {
  const { t } = c;
  const mode = c.sess.figure.mode;
  const item = (k: (typeof ITEMS)[number]) => {
    const why = fitYBlock(k.scope, mode, c.resolvedTraces, c.activeTrace);
    return (
      <MenuItem
        key={k.id}
        testId={k.testId}
        icon={<IconFitY />}
        keys={keyHint(k.id)}
        disabled={!!why}
        title={why ? t(why as Key) : withKeys(t(k.name), k.id)}
        onSelect={() => void c.actions.current[k.id]?.()}
      >
        {t(k.label)}
      </MenuItem>
    );
  };
  return (
    // A narrow caret beside Fit (a split button), so the one toolbar row still fits at 1024 px.
    <ToolbarMenu label={t('plotter.fitY.menu')} testId="plotter-fity-menu" className={s.splitCaret}>
      <MenuLabel>{t('plotter.fitY.inView')}</MenuLabel>
      {ITEMS.slice(0, 2).map(item)}
      <MenuSeparator />
      <MenuLabel>{t('plotter.fitY.wholeX')}</MenuLabel>
      {ITEMS.slice(2).map(item)}
    </ToolbarMenu>
  );
}
