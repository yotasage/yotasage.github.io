import Link from 'next/link';
import { useRef } from 'react';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { useCommandPalette } from '../../lib/ui/commandPalette';
import { useI18n } from '../../lib/ui/i18n';
import { useSettingsModal } from '../../lib/ui/settingsModal';
import { useTheme } from '../../lib/ui/theme';
import type { ResolvedTheme } from '../../lib/ui/theme';
import shell from '../../styles/FftShell.module.css';
import HomeIcon from '../icons/home';
import { IconGear, IconMoon, IconSearch, IconSun } from '../Plotter/PlotterIcons';

/**
 * The FFT studio's slim title bar (U1c-1, design.md §3), in place of the site's ToolHeader on this page, as the
 * plotter's: skip link, home link, the tool's name and the analysed dataset, the Theory button (U1c-3b, D22: the
 * workspace tabs went; it opens and closes the Theory panel), and the site's theme, language, command palette and
 * settings controls.
 */
export default function FftTitleBar({ dataset, theoryOpen, onTheory }: { dataset?: string; theoryOpen: boolean; onTheory: (opener: HTMLElement) => void }) {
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
    { id: 'hc', label: t('theme.hc'), icon: <span className={shell.glyphText} data-text="HC" /> },
  ];
  const langLabel = locale === 'en' ? t('header.switchToNb') : t('header.switchToEn');

  return (
    <header className={`${shell.titleBar} ds-no-print`} data-testid="fft-title-bar">
      <a href="#main-content" className={shell.skipLink} onClick={skip}>{t('common.skipToContent')}</a>
      <Link href="/" className={shell.homeLink} aria-label={t('header.homeAria')} title={t('header.homeAria')}>
        <HomeIcon width={14} height={15} color="currentColor" />
      </Link>
      <h1 className={shell.appTitle}>{t('fft.title')}</h1>
      {dataset ? <span className={shell.datasetName} title={dataset}>{dataset}</span> : null}
      <div className={shell.titleRight}>
        <button
          type="button"
          className={shell.titleBtn}
          data-testid="fft-theory-open"
          aria-expanded={theoryOpen}
          aria-controls={theoryOpen ? 'fft-theory' : undefined}
          title={t('fft.theory.title')}
          onClick={(e) => onTheory(e.currentTarget)}
        >
          {t('fft.ws.theory')}
        </button>
        <div className={shell.segmented} role="group" aria-label={t('header.themeSelector')}>
          {themes.map((th) => (
            <button key={th.id} type="button" className={shell.segBtn} aria-label={th.label} title={th.label} aria-pressed={active === th.id} onClick={() => setTheme(th.id)}>
              {th.icon}
            </button>
          ))}
        </div>
        <button type="button" className={shell.titleBtn} onClick={toggleLocale} aria-label={langLabel} title={langLabel}>
          {/* Drawn by CSS (data-text) so the accessible name is the label alone (axe label-content-name-mismatch). */}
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
        </button>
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
