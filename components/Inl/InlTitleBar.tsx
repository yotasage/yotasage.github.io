/**
 * L6a: the analyser's slim title bar, copied as a pattern from components/Plotter/PlotterTitleBar.tsx (U1b): skip
 * link, home link, "INL & DNL analyser" and the session name, and the site's theme, language, command palette and
 * settings controls in the studio's style. V1d (D33): the Theory button (`inl-theory-open`) opens and closes the
 * Theory panel.
 */
import Link from 'next/link';
import { useRef } from 'react';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { useCommandPalette } from '../../lib/ui/commandPalette';
import { useI18n } from '../../lib/ui/i18n';
import { useSettingsModal } from '../../lib/ui/settingsModal';
import { useTheme, type ResolvedTheme } from '../../lib/ui/theme';
import HomeIcon from '../icons/home';
import { IconGear, IconMoon, IconSearch, IconSun } from '../Plotter/PlotterIcons';
import s from '../../styles/InlShell.module.css';

export default function InlTitleBar({ sessionName, theoryOpen, onTheory }: { sessionName: string | null; theoryOpen: boolean; onTheory(from: HTMLElement): void }) {
  const { t, locale, toggleLocale } = useI18n();
  const { theme, setTheme, mounted } = useTheme();
  const { open: paletteOpen, openPalette } = useCommandPalette();
  const { open: settingsOpen, openSettingsModal } = useSettingsModal();
  const cmdkRef = useRef<HTMLButtonElement | null>(null);
  const settingsRef = useRef<HTMLButtonElement | null>(null);
  const active: ResolvedTheme | null = mounted ? theme : null;

  const skip = (e: ReactMouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById('main-content');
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

  return (
    <header className={`${s.titleBar} ds-no-print`} data-testid="inl-title-bar">
      <a href="#main-content" className={s.skipLink} onClick={skip}>{t('common.skipToContent')}</a>
      <Link href="/" className={s.homeLink} aria-label={t('header.homeAria')} title={t('header.homeAria')} data-testid="inl-home">
        <HomeIcon width={14} height={15} color="currentColor" />
      </Link>
      <h1 className={s.appTitle}>{t('inl.title')}</h1>
      {sessionName ? <span className={s.sessionName} title={sessionName}>{sessionName}</span> : null}
      <div className={s.titleRight}>
        <button type="button" className={`${s.titleBtn} ${s.hideOnPhone}`} onClick={(e) => onTheory(e.currentTarget)} aria-pressed={theoryOpen} aria-haspopup="dialog" title={t('inl.th.title')} data-testid="inl-theory-open">
          {t('inl.theory.open')}
        </button>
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
