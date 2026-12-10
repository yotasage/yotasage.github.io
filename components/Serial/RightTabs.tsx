// U1b (the owner's R16, D380–D386): the right sidebar's tabs Port · Logger · Tile · Colours · Macro, each shown only
// while it has something to show (SerialTool.tsx says which). The tab list is the site's PillTabs, already in the first
// load for the title bar's Monitor · Logs · Guide (its arrows, Home, End and one Tab stop), drawn in the studio's panel
// tabs look (the plotter's `.sidebarTabs`, the INL & DNL analyser's `.rTabs`) by Serial.module.css's `.rt*` classes.
// From 768 px the list heads the right column above the shown part's own head; on a phone it takes the Inspector
// sheet's title place (SheetHead's `tabs`). Only the shown tab's part is mounted, so Escape and the focus stay each
// part's own (D384); when the shown tab's subject goes and the focus went with it, the focus moves to the tab shown
// in its place (D382).
import { useEffect, useRef, type ReactNode } from 'react';
import type { RightTab } from '../../lib/serial/page/layoutExtras';
import type { TFunc } from '../../lib/ui/i18n';
import s from '../../styles/Serial.module.css';
import PillTabs from '../UI/PillTabs';

interface BarProps {
  t: TFunc;
  /** The tabs with something to show, in their order. */
  tabs: readonly RightTab[];
  shown: RightTab;
  onChoose: (tab: RightTab) => void;
  /** In the phone's sheet head: the shown tab takes the focus when the sheet opens (`data-sheet-title`). */
  sheet?: boolean;
}

export function RightTabBar({ t, tabs, shown, onChoose, sheet = false }: BarProps) {
  return (
    <div className={sheet ? s.rtSheet : s.rtHead} data-testid={sheet ? 'serial-rt-sheet' : 'serial-rt-head'}>
      <PillTabs
        items={tabs.map((id) => ({ id, label: t(`serial.rt.${id}`) }))}
        value={shown}
        onChange={onChoose}
        ariaLabel={t('serial.rt.nav')}
        size="sm"
        className={s.rtList}
        idPrefix="serial-rt"
        tabProps={(id) => ({ className: s.rtTab, 'data-testid': `serial-rt-${id}`, 'data-sheet-title': sheet && id === shown ? '' : undefined })}
      />
    </div>
  );
}

interface PaneProps extends BarProps {
  /** The Inspector is open (not its rail). */
  open: boolean;
  /** Draw the tab list at the column's head (not on a phone, where the sheet's head holds it). */
  head: boolean;
  children: ReactNode;
}

export function RightPane({ t, tabs, shown, onChoose, open, head, children }: PaneProps) {
  const last = useRef(shown);
  const key = tabs.join();
  useEffect(() => {
    const was = last.current;
    last.current = shown;
    if (was === shown || key.split(',').includes(was)) return;
    const at = document.activeElement;
    if (at && at !== document.body && at.isConnected) return;
    document.getElementById(`serial-rt-tab-${shown}`)?.focus({ preventScroll: true });
  }, [shown, key]);
  return (
    <div className={s.rtPane} data-testid="serial-right-tabs" data-tab={shown}>
      {open && head && <RightTabBar t={t} tabs={tabs} shown={shown} onChoose={onChoose} />}
      <div className={s.rtBody} id={`serial-rt-panel-${shown}`} role={open ? 'tabpanel' : undefined} aria-labelledby={open ? `serial-rt-tab-${shown}` : undefined}>
        {children}
      </div>
    </div>
  );
}
