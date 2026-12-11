import type { ReactNode } from 'react';
import type { DeviceId } from '../../lib/serial/devices';
import { FONT_SIZES, SCROLLBACK, stepFont, type SettingsHub, type ViewSettings } from '../../lib/serial/settings';
import type { TimeForm } from '../../lib/serial/view/time';
import type { TFunc } from '../../lib/ui/i18n';
import tb from '../../styles/PlotterToolbar.module.css';
import ss from '../../styles/Serial.module.css';
import ToolbarMenu, { MenuItem, MenuLabel, MenuSeparator } from '../Plotter/ToolbarMenu';
import { IconClear, IconClock, IconCopy, IconFreeze, IconPanel, IconPlug, IconText, IconWrap } from './icons';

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
        <button
          type="button"
          className={`${tb.btn} ${p.leftOpen ? ss.tbOn : ''}`}
          aria-pressed={p.leftOpen}
          aria-controls="serial-left-pane"
          title={t(p.leftOpen ? 'serial.shell.hideLeft' : 'serial.shell.showLeft')}
          aria-label={t(p.leftOpen ? 'serial.shell.hideLeft' : 'serial.shell.showLeft')}
          onClick={p.onToggleLeft}
          data-testid="serial-toggle-left"
        >
          <IconPanel />
        </button>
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
          <button
            type="button"
            className={`${tb.btn} ${p.wrap ? ss.tbOn : ''}`}
            aria-pressed={p.wrap}
            aria-label={t('serial.tb.wrap')}
            title={t('serial.tb.wrapTitle')}
            onClick={() => set({ wrap: p.wrap ? 'off' : 'on' })}
            data-testid="serial-wrap"
          >
            <IconWrap />
            <span className={ss.tbText}>{t('serial.tb.wrap')}</span>
          </button>
        </div>
        <div className={tb.group}>
          <button
            type="button"
            className={`${tb.btn} ${p.frozen ? ss.tbOn : ''}`}
            aria-pressed={p.frozen}
            aria-label={t('serial.tb.freeze')}
            disabled={!p.hasSource}
            title={t('serial.tb.freezeTitle')}
            onClick={p.onFreeze}
            data-testid="serial-freeze"
          >
            <IconFreeze />
            <span className={ss.tbText}>{t('serial.tb.freeze')}</span>
          </button>
          <button type="button" className={tb.btn} disabled={!p.hasSource} title={t('serial.tb.copyTitle')} aria-label={t('serial.tb.copy')} onClick={p.onCopy} data-testid="serial-copy">
            <IconCopy />
            <span className={ss.tbText}>{t('serial.tb.copy')}</span>
          </button>
          <button type="button" className={tb.btn} disabled={!p.hasSource} title={t('serial.tb.clearTitle')} aria-label={t('serial.tb.clear')} onClick={p.onClear} data-testid="serial-clear">
            <IconClear />
            <span className={ss.tbText}>{t('serial.tb.clear')}</span>
          </button>
        </div>
        {p.reading}
      </div>
    </div>
  );
}
