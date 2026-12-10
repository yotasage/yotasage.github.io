/**
 * L6a: the analyser's slim title bar, copied as a pattern from components/Plotter/PlotterTitleBar.tsx (U1b): skip
 * link, home link, "INL & DNL analyser" and the session name, and the site's theme, language, command palette and
 * settings controls in the studio's style. P3 (D49, as the FFT's U7): the centred workspace tabs "Analyser · Theory"
 * (the site's PillTabs, imported unchanged as ToolHeader does; `inl-ws-analyser`, `inl-ws-theory`) in place of V1d's
 * Theory button, also on a phone; below about 420 px the title shortens to "INL & DNL" (the full name kept for screen
 * readers). The skip link goes to the shown workspace. E5a (D80): the third tab, Export (`inl-ws-export`); below 420 px
 * the title is the home icon alone, so "Analysator · Teori · Eksport" fits at 390 px (the name kept for screen readers).
 */
import Link from 'next/link';
import { useRef } from 'react';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { useCommandPalette } from '../../lib/ui/commandPalette';
import { useI18n } from '../../lib/ui/i18n';
import { useSettingsModal } from '../../lib/ui/settingsModal';
import { useTheme, type ResolvedTheme } from '../../lib/ui/theme';
import HomeIcon from '../icons/home';
import PillTabs from '../UI/PillTabs';
import type { PillTabItem } from '../UI/PillTabs';
import type { InlWorkspace } from './useTheoryTab';
import { IconGear, IconMoon, IconSearch, IconSun } from './InlIcons';
import s from '../../styles/InlShell.module.css';

const tabTestId = (id: InlWorkspace) => ({ 'data-testid': `inl-ws-${id}` });

export default function InlTitleBar({ sessionName, ws, onWs }: { sessionName: string | null; ws: InlWorkspace; onWs(ws: InlWorkspace): void }) {
  const { t, locale, toggleLocale } = useI18n();
  const { theme, setTheme, mounted } = useTheme();
  const { open: paletteOpen, openPalette } = useCommandPalette();
  const { open: settingsOpen, openSettingsModal } = useSettingsModal();
  const cmdkRef = useRef<HTMLButtonElement | null>(null);
  const settingsRef = useRef<HTMLButtonElement | null>(null);
  const active: ResolvedTheme | null = mounted ? theme : null;

  const skip = (e: ReactMouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById(ws === 'analyser' ? 'main-content' : `inl-ws-panel-${ws}`);
    if (!target) return;
    e.preventDefault();
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus();
  };
  const themes: { id: ResolvedTheme; label: string; icon: ReactNode }[] = [
    { id: 'light', label: t('theme.light'), icon: <IconSun /> },
    { id: 'dark', label: t('theme.dark'), icon: <IconMoon /> },
    { id: 'hc', label: t('theme.hc'), icon: <span className={`${s.hcLabel} ${s.glyphText}`} data-text="HC" /> },
  ];
  const langLabel = locale === 'en' ? t('header.switchToNb') : t('header.switchToEn');
  const tabs: PillTabItem<InlWorkspace>[] = [
    { id: 'analyser', label: t('inl.ws.analyser') },
    { id: 'theory', label: t('inl.ws.theory') },
    { id: 'export', label: t('inl.ws.export') },
  ];

  return (
    <header className={`${s.titleBar} ds-no-print`} data-testid="inl-title-bar">
      <a href="#main-content" className={s.skipLink} onClick={skip}>{t('common.skipToContent')}</a>
      <div className={s.titleLeft}>
        <Link href="/" className={s.homeLink} aria-label={t('header.homeAria')} title={t('header.homeAria')} data-testid="inl-home">
          <HomeIcon width={14} height={15} color="currentColor" />
        </Link>
        <h1 className={s.appTitle}>
          <span className={s.titleLong}>{t('inl.title')}</span>
        </h1>
        {sessionName ? <span className={s.sessionName} title={sessionName}>{sessionName}</span> : null}
      </div>
      <div className={s.titleTabs} data-testid="inl-ws-tabs">
        <PillTabs items={tabs} value={ws} onChange={onWs} ariaLabel={t('inl.ws.nav')} size="sm" idPrefix="inl-ws" tabProps={tabTestId} />
      </div>
      <div className={s.titleRight}>
        <div className={`${s.segmented} ${s.hideOnPhone}`} role="group" aria-label={t('header.themeSelector')}>
          {themes.map((th) => (
            <button key={th.id} type="button" className={s.segBtn} aria-label={th.label} title={th.label} aria-pressed={active === th.id} onClick={() => setTheme(th.id)}>
              {th.icon}
            </button>
          ))}
        </div>
        <button type="button" className={s.titleBtn} onClick={toggleLocale} aria-label={langLabel} title={langLabel} data-testid="inl-lang">
          <span className={`${s.glyphText} ${locale === 'en' ? s.langActive : ''}`} data-text="EN" />
          <span className={s.glyphText} data-text="/" />
          <span className={`${s.glyphText} ${locale === 'nb' ? s.langActive : ''}`} data-text="NB" />
        </button>
        <button
          ref={cmdkRef}
          type="button"
          className={`${s.titleBtn} ${s.hideOnPhone}`}
          onClick={() => openPalette(cmdkRef.current)}
          aria-label={t('header.commandPaletteAria')}
          title={`${t('header.commandPalette')} (Ctrl+K)`}
          aria-haspopup="dialog"
          aria-expanded={paletteOpen}
          data-cmdk-trigger=""
        >
          <IconSearch size={16} />
        </button>
        <button
          ref={settingsRef}
          type="button"
          className={s.titleBtn}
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
