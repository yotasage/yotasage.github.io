import Link from 'next/link';
import { useRef } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { useCommandPalette } from '../../lib/ui/commandPalette';
import { useI18n } from '../../lib/ui/i18n';
import { useSettingsModal } from '../../lib/ui/settingsModal';
import { useTheme } from '../../lib/ui/theme';
import type { ResolvedTheme } from '../../lib/ui/theme';
import shell from '../../styles/PlotterShell.module.css';
import HomeIcon from '../icons/home';
import { IconGear as GearIcon, IconMoon as MoonIcon, IconSearch, IconSun as SunIcon } from './PlotterIcons';
import PillTabs from '../UI/PillTabs';
import type { PillTabItem } from '../UI/PillTabs';

export type PlotterWorkspaceId = 'workbench' | 'examples' | 'guide';

interface PlotterTitleBarProps {
  workspace: PlotterWorkspaceId;
  onWorkspaceChange: (ws: PlotterWorkspaceId) => void;
  /** The open workspace's name (the figure title), shown after "Plotter" when there is one. */
  workspaceName?: string;
  /** Shows the start screen (X1). */
  onStart?: () => void;
}

/**
 * The studio's slim title bar (U1b, design.md §3), in place of the site's ToolHeader on this page only: skip link,
 * home link, "Plotter" and the workspace name, the workspace tabs, and the site's theme, language, command palette and
 * settings controls in the plotter's style. The share button is in the site footer.
 */
export default function PlotterTitleBar({ workspace, onWorkspaceChange, workspaceName, onStart }: PlotterTitleBarProps) {
  const { t, locale, toggleLocale } = useI18n();
  const { theme, setTheme, mounted } = useTheme();
  const { open: paletteOpen, openPalette } = useCommandPalette();
  const { open: settingsOpen, openSettingsModal } = useSettingsModal();
  const cmdkRef = useRef<HTMLButtonElement | null>(null);
  const settingsRef = useRef<HTMLButtonElement | null>(null);
  const active: ResolvedTheme | null = mounted ? theme : null;

  const workspaces: readonly PillTabItem<PlotterWorkspaceId>[] = [
    { id: 'workbench', label: t('plotter.ws.workbench') },
    { id: 'examples', label: t('plotter.ws.examples') },
    { id: 'guide', label: t('plotter.ws.guide') },
  ];

  const skip = (e: ReactMouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById('main-content');
    if (!target) return;
    e.preventDefault();
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus();
  };

  const themes: { id: ResolvedTheme; label: string; icon: React.ReactNode }[] = [
    { id: 'light', label: t('theme.light'), icon: <SunIcon /> },
    { id: 'dark', label: t('theme.dark'), icon: <MoonIcon /> },
    { id: 'hc', label: t('theme.hc'), icon: <span className={`${shell.hcLabel} ${shell.glyphText}`} data-text="HC" /> },
  ];
  const langLabel = locale === 'en' ? t('header.switchToNb') : t('header.switchToEn');

  return (
    <header className={`${shell.titleBar} ds-no-print`} data-testid="plotter-title-bar">
      <a href="#main-content" className={shell.skipLink} onClick={skip}>{t('common.skipToContent')}</a>
      <Link href="/" className={shell.homeLink} aria-label={t('header.homeAria')} title={t('header.homeAria')}>
        <HomeIcon width={14} height={15} color="currentColor" />
      </Link>
      <h1 className={shell.appTitle}>{t('plotter.headerTitle')}</h1>
      {workspaceName ? <span className={shell.workspaceName} title={workspaceName}>{workspaceName}</span> : null}
      {onStart && (
        <button type="button" className={shell.titleBtn} onClick={onStart} title={t('plotter.start.buttonTitle')} data-testid="plotter-start-button">
          {t('plotter.start.button')}
        </button>
      )}
      <div className={shell.titleTabs}>
        <PillTabs items={workspaces} value={workspace} onChange={onWorkspaceChange} ariaLabel={t('header.workspaceNav')} />
      </div>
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
            >
              {th.icon}
            </button>
          ))}
        </div>
        <button type="button" className={shell.titleBtn} onClick={toggleLocale} aria-label={langLabel} title={langLabel}>
          {/* Drawn by CSS (data-text) so the accessible name is the label alone (axe label-content-name-mismatch, U6a). */}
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
          <GearIcon />
        </button>
      </div>
    </header>
  );
}
