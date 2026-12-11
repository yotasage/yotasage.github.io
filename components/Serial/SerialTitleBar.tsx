import Link from 'next/link';
import { useRef } from 'react';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { useCommandPalette } from '../../lib/ui/commandPalette';
import { useI18n } from '../../lib/ui/i18n';
import { useSettingsModal } from '../../lib/ui/settingsModal';
import { useTheme } from '../../lib/ui/theme';
import type { ResolvedTheme } from '../../lib/ui/theme';
import shell from '../../styles/PlotterShell.module.css';
import ph from '../../styles/SerialPhone.module.css';
import HomeIcon from '../icons/home';
import PillTabs from '../UI/PillTabs';
import type { PillTabItem } from '../UI/PillTabs';
import type { SerialView } from '../../lib/serial/page/layoutExtras';
import sv from '../../styles/Serial.module.css';
import { IconGear, IconKeys, IconMoon, IconSearch, IconSun } from './icons';

const tabTestId = (id: SerialView) => ({ 'data-testid': `serial-ws-${id}` });

/**
 * The studio's slim title bar (design.md "The shell", after PlotterTitleBar): skip link, home link, "Serial monitor"
 * and the session's name (the port in view), and the site's theme, language, command palette and settings controls in
 * the studio's style, and Keys (S6d2, D320: the key map, also on `?`). U1a: the tabs Monitor · Logs · Guide (R17, D346; V3b, R31: Captures after the Monitor;
 * the site's PillTabs, as the INL & DNL analyser's "Analyser · Theory"; `serial-ws-<id>`) and Start (R13, D354: the
 * start screen with Connect, the examples and Open a saved log; always there, pressed while the start screen shows).
 */
export default function SerialTitleBar({ name, start, view, onView, keys }: {
  name?: string;
  start: { shown: boolean; onStart: () => void };
  view: SerialView;
  onView: (v: SerialView) => void;
  keys?: { open: boolean; onOpen: () => void };
}) {
  const { t, locale, toggleLocale } = useI18n();
  const { theme, setTheme, mounted } = useTheme();
  const { open: paletteOpen, openPalette } = useCommandPalette();
  const { open: settingsOpen, openSettingsModal } = useSettingsModal();
  const cmdkRef = useRef<HTMLButtonElement | null>(null);
  const settingsRef = useRef<HTMLButtonElement | null>(null);
  const active: ResolvedTheme | null = mounted ? theme : null;

  const skip = (e: ReactMouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById(view === 'monitor' ? 'main-content' : `serial-ws-panel-${view}`);
    if (!target) return;
    e.preventDefault();
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus();
  };

  const themes: { id: ResolvedTheme; label: string; icon: ReactNode }[] = [
    { id: 'light', label: t('theme.light'), icon: <IconSun /> },
    { id: 'dark', label: t('theme.dark'), icon: <IconMoon /> },
    { id: 'hc', label: t('theme.hc'), icon: <span className={`${shell.hcLabel} ${shell.glyphText}`} data-text="HC" /> },
  ];
  const langLabel = locale === 'en' ? t('header.switchToNb') : t('header.switchToEn');
  const tabs: PillTabItem<SerialView>[] = [
    { id: 'monitor', label: t('serial.ws.monitor') },
    { id: 'captures', label: t('serial.ws.captures') },
    { id: 'logs', label: t('serial.ws.logs') },
    { id: 'guide', label: t('serial.ws.guide') },
  ];

  return (
    <header className={`${shell.titleBar} ${ph.titleBar} ds-no-print`} data-testid="serial-title-bar">
      <a href="#main-content" className={shell.skipLink} onClick={skip}>{t('common.skipToContent')}</a>
      <Link href="/" className={shell.homeLink} aria-label={t('header.homeAria')} title={t('header.homeAria')}>
        <HomeIcon width={14} height={15} color="currentColor" />
      </Link>
      <h1 className={shell.appTitle}>{t('serial.title')}</h1>
      {name ? <span className={shell.workspaceName} title={name}>{name}</span> : null}
      <div className={shell.titleTabs} data-testid="serial-ws-tabs">
        <PillTabs items={tabs} value={view} onChange={onView} ariaLabel={t('serial.ws.nav')} size="sm" idPrefix="serial-ws" tabProps={tabTestId} />
      </div>
      <button type="button" className={`${shell.titleBtn} ${sv.startBtn}`} onClick={start.onStart} title={t('serial.shell.startTitle')} aria-pressed={start.shown} data-testid="serial-start-button">
        {t('serial.shell.start')}
      </button>
      <div className={shell.titleRight}>
        <div className={shell.segmented} role="group" aria-label={t('header.themeSelector')}>
          {themes.map((th) => (
            <button
              key={th.id}
              type="button"
              className={shell.segBtn}
              aria-label={th.label}
              title={th.label}
              aria-pressed={active === th.id}
              onClick={() => setTheme(th.id)}
              data-testid={`serial-theme-${th.id}`}
            >
              {th.icon}
            </button>
          ))}
        </div>
        <button type="button" className={shell.titleBtn} onClick={toggleLocale} aria-label={langLabel} title={langLabel} data-testid="serial-lang">
          <span className={`${shell.glyphText} ${locale === 'en' ? shell.langActive : ''}`} data-text="EN" />
          <span className={shell.glyphText} data-text="/" />
          <span className={`${shell.glyphText} ${locale === 'nb' ? shell.langActive : ''}`} data-text="NB" />
        </button>
        <button
          ref={cmdkRef}
          type="button"
          className={shell.titleBtn}
          onClick={() => openPalette(cmdkRef.current)}
          aria-label={t('header.commandPaletteAria')}
          title={`${t('header.commandPalette')} (Ctrl+K)`}
          aria-haspopup="dialog"
          aria-expanded={paletteOpen}
          data-cmdk-trigger=""
        >
          <IconSearch size={16} />
          <kbd className={`${shell.kbd} ${shell.glyphText}`} aria-hidden="true" data-text="Ctrl K" />
        </button>
        {keys && (
          <button type="button" className={shell.titleBtn} onClick={keys.onOpen} aria-label={t('serial.shell.keys')} title={t('serial.shell.keys')} aria-haspopup="dialog" aria-expanded={keys.open} aria-keyshortcuts="?" data-testid="serial-keys-button">
            <IconKeys />
          </button>
        )}
        <button
          ref={settingsRef}
          type="button"
          className={shell.titleBtn}
          onClick={() => openSettingsModal(settingsRef.current, 'general')}
          aria-label={t('header.settingsAria')}
          title={t('header.settings')}
          aria-haspopup="dialog"
          aria-expanded={settingsOpen}
          data-settings-trigger=""
        >
          <IconGear />
        </button>
      </div>
    </header>
  );
}
