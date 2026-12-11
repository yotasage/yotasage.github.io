import type { ReactNode } from 'react';
import type { DeviceId } from '../../lib/serial/devices';
import { FONT_SIZES, SCROLLBACK, stepFont, type SettingsHub, type ViewSettings } from '../../lib/serial/settings';
import type { TimeForm } from '../../lib/serial/view/time';
import type { TFunc } from '../../lib/ui/i18n';
import tb from '../../styles/PlotterToolbar.module.css';
import ss from '../../styles/Serial.module.css';
import ToolbarMenu, { MenuItem, MenuLabel, MenuSeparator } from '../Plotter/ToolbarMenu';
import { IconClear, IconClock, IconCopy, IconFreeze, IconPanelSide, IconPlug, IconText, IconWrap } from './icons';

export const DEVICE_IDS: readonly DeviceId[] = ['lab-board', 'weather-station', 'gps-receiver', 'booting-gadget', 'command-console', 'flaky-sensor', 'fire-hose'];
const FORMS: readonly TimeForm[] = ['off', 'absolute', 'relative', 'delta', 'device'];

/** Words of a view setting's change (the undo history's label, D20). */
export function viewLabel(t: TFunc, patch: Partial<ViewSettings>): string {
  const on = (b: boolean) => t(b ? 'serial.on' : 'serial.off');
  if (patch.fontSize !== undefined) return t('serial.set.font', { size: patch.fontSize });
  if (patch.time !== undefined) return t('serial.set.time', { form: t(`serial.time.${patch.time}`) });
  if (patch.decimals !== undefined) return t('serial.set.decimals', { n: patch.decimals });
  if (patch.date !== undefined) return t('serial.set.date', { on: on(patch.date) });
  if (patch.clearSeparator !== undefined) return t('serial.set.clearSep', { on: on(patch.clearSeparator) });
  if (patch.scrollback !== undefined) return t('serial.set.scrollback', { n: patch.scrollback.toLocaleString() });
  if (patch.wrap !== undefined) return patch.wrap === 'auto' ? t('serial.set.wrapAuto') : t('serial.set.wrap', { on: on(patch.wrap === 'on') });
  return '';
}

/** Changes a view setting through the hub with its words. */
export function setView(hub: SettingsHub, t: TFunc, patch: Partial<ViewSettings>): void {
  hub.set('view', patch, viewLabel(t, patch));
}

interface ToolbarProps {
  t: TFunc;
  hub: SettingsHub;
  view: ViewSettings;
  /** S6d1 (D310): whether lines wrap now (the setting, or its default by the width). */
  wrap: boolean;
  hasSerial: boolean;
  hasSource: boolean;
  leftOpen: boolean;
  frozen: boolean;
  onToggleLeft: () => void;
  onConnect: () => void;
  onExample: (d: DeviceId) => void;
  onFreeze: () => void;
  onCopy: () => void;
  onClear: () => void;
  /** S5b's group: Find, Filter, Colours, Marks, Undo, Redo (ReadingTools.tsx). */
  reading?: ReactNode;
  /** S5e2's Save ▾ (SessionUi.tsx), kept in sight at the row's end when it scrolls sideways (D297). */
  save?: ReactNode;
  /** V0 (R23): the right sidebar's toggle at the row's end, as in the plotter and the INL & DNL analyser; left out on
   * a phone, whose bottom bar opens the Inspector's sheet. `has`: the sidebar has a tab to show. */
  right?: { shown: boolean; has: boolean; onToggle: () => void };
}

/**
 * The toolbar row (design.md "The shell", S5a1's part): Ports panel, + Port ▾ (a real port or a simulated device),
 * Time ▾ (the time column, D74), View ▾ (text size D30, clear codes D32, lines kept D31), Freeze, Copy and Clear.
 * Every setting goes through the settings hub (D20, D80). S5b–S5c add Record, Find, Filter, Colours, Undo and Save.
 */
export default function SerialToolbar(p: ToolbarProps) {
  const { t, hub, view } = p;
  const set = (patch: Partial<ViewSettings>) => setView(hub, t, patch);
  return (
    <div className={tb.wrap}>
      <div className={tb.bar} role="toolbar" aria-label={t('serial.a11y.toolbar')} data-testid="serial-toolbar">
        <PanelToggle t={t} side="Left" on={p.leftOpen} onToggle={p.onToggleLeft} />
        <div className={tb.group}>
          <ToolbarMenu label={t('serial.tb.portMenu')} testId="serial-port-menu" icon={<IconPlug />} text={t('serial.tb.port')}>
            <MenuItem onSelect={p.onConnect} disabled={!p.hasSerial} title={p.hasSerial ? undefined : t('serial.start.noSerial')} testId="serial-menu-connect">
              {t('serial.tb.connect')}
            </MenuItem>
            {!p.hasSerial && <MenuLabel><span data-testid="serial-menu-no-serial">{t('serialPhone.noSerialShort')}</span></MenuLabel>}
            <MenuSeparator />
            <MenuLabel>{t('serial.tb.simulated')}</MenuLabel>
            {DEVICE_IDS.map((d) => (
              <MenuItem key={d} onSelect={() => p.onExample(d)} testId={`serial-menu-dev-${d}`} value={d}>
                {t(`serial.dev.${d}`)}
              </MenuItem>
            ))}
          </ToolbarMenu>
        </div>
        <div className={tb.group}>
          <ToolbarMenu label={t('serial.tb.timeMenu')} testId="serial-time-menu" icon={<IconClock />} text={t('serial.tb.time')} textClass={ss.tbText} value={view.time}>
            {FORMS.map((f) => (
              <MenuItem key={f} role="menuitemradio" checked={view.time === f} onSelect={() => set({ time: f })} testId={`serial-time-${f}`}>
                {t(`serial.time.${f}`)}
              </MenuItem>
            ))}
            <MenuSeparator />
            <MenuItem role="menuitemcheckbox" checked={view.date} onSelect={() => set({ date: !view.date })} disabled={view.time !== 'absolute'}>
              {t('serial.time.date')}
            </MenuItem>
            <MenuSeparator />
            <MenuLabel>{t('serial.time.decimals')}</MenuLabel>
            {([[0, 'serial.time.s'], [3, 'serial.time.ms'], [6, 'serial.time.us']] as const).map(([n, k]) => (
              <MenuItem key={n} role="menuitemradio" checked={view.decimals === n} onSelect={() => set({ decimals: n })}>
                {t(k)}
              </MenuItem>
            ))}
          </ToolbarMenu>
          <ToolbarMenu label={t('serial.tb.viewMenu')} testId="serial-view-menu" icon={<IconText />} text={t('serial.tb.view')} textClass={ss.tbText} value={String(view.fontSize)}>
            <MenuItem onSelect={() => set({ fontSize: stepFont(view.fontSize, 1) })} keys="Ctrl+=" disabled={view.fontSize >= FONT_SIZES[FONT_SIZES.length - 1]} testId="serial-font-up">
              {t('serial.view.bigger')}
            </MenuItem>
            <MenuItem onSelect={() => set({ fontSize: stepFont(view.fontSize, -1) })} keys="Ctrl+−" disabled={view.fontSize <= FONT_SIZES[0]} testId="serial-font-down">
              {t('serial.view.smaller')}
            </MenuItem>
            <MenuItem onSelect={() => set({ fontSize: 13 })} keys="Ctrl+0" disabled={view.fontSize === 13}>
              {t('serial.view.resetFont', { size: 13 })}
            </MenuItem>
            <MenuSeparator />
            <MenuItem role="menuitemcheckbox" checked={view.wrap === 'auto'} onSelect={() => set({ wrap: view.wrap === 'auto' ? (p.wrap ? 'on' : 'off') : 'auto' })} testId="serial-wrap-auto">
              {t('serial.view.wrapAuto')}
            </MenuItem>
            <MenuSeparator />
            <MenuItem role="menuitemcheckbox" checked={view.clearSeparator} onSelect={() => set({ clearSeparator: !view.clearSeparator })} testId="serial-clear-sep">
              {t('serial.view.clearSep')}
            </MenuItem>
            <MenuSeparator />
            <MenuLabel>{t('serial.view.scrollback')}</MenuLabel>
            {SCROLLBACK.map((n) => (
              <MenuItem key={n} role="menuitemradio" checked={view.scrollback === n} onSelect={() => set({ scrollback: n })} testId={`serial-scrollback-${n}`}>
                {t('serial.view.lines', { n: n.toLocaleString() })}
              </MenuItem>
            ))}
          </ToolbarMenu>
          <TbBtn t={t} k="wrap" icon={<IconWrap />} on={p.wrap} onClick={() => set({ wrap: p.wrap ? 'off' : 'on' })} />
        </div>
        <div className={tb.group}>
          <TbBtn t={t} k="freeze" icon={<IconFreeze />} on={p.frozen} off={!p.hasSource} onClick={p.onFreeze} />
          <TbBtn t={t} k="copy" icon={<IconCopy />} off={!p.hasSource} onClick={p.onCopy} />
          <TbBtn t={t} k="clear" icon={<IconClear />} off={!p.hasSource} onClick={p.onClear} />
        </div>
        {p.reading}
        <div className={ss.tbEnd} data-testid="serial-tb-end">
          {p.save}
          {p.right && <PanelToggle t={t} side="Right" on={p.right.shown && p.right.has} has={p.right.has} onToggle={p.right.onToggle} />}
        </div>
      </div>
    </div>
  );
}

/** A toolbar button with its icon and a text that gives way when the row is narrow: words `serial.tb.<k>` (name) and
 * `serial.tb.<k>Title` (title), test id `serial-<k>`; `on` makes it a toggle (aria-pressed and the pressed look). */
function TbBtn({ t, k, icon, on, off, onClick }: { t: TFunc; k: string; icon: ReactNode; on?: boolean; off?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={on ? `${tb.btn} ${ss.tbOn}` : tb.btn}
      aria-pressed={on}
      aria-label={t(`serial.tb.${k}`)}
      title={t(`serial.tb.${k}Title`)}
      disabled={off}
      onClick={onClick}
      data-testid={`serial-${k}`}
    >
      {icon}
      <span className={ss.tbText}>{t(`serial.tb.${k}`)}</span>
    </button>
  );
}

/** The side panel toggles (V0, R23, D510–D512): pressed while the panel shows, as the plotter's. The right one is
 * disabled (and not pressed) while no tab has anything to show (no port, logger, tile, colours or macro yet). */
function PanelToggle({ t, side, on, has = true, onToggle }: { t: TFunc; side: 'Left' | 'Right'; on: boolean; has?: boolean; onToggle: () => void }) {
  const label = t(`serial.shell.${on ? 'hide' : 'show'}${side}`);
  return (
    <button
      type="button"
      className={`${tb.btn} ${on ? ss.tbOn : ''}`}
      aria-pressed={on}
      aria-controls={`serial-${side.toLowerCase()}-pane`}
      title={label}
      aria-label={label}
      disabled={!has}
      onClick={onToggle}
      data-testid={`serial-toggle-${side.toLowerCase()}`}
    >
      <IconPanelSide x={side === 'Left' ? 6 : 10} />
    </button>
  );
}
