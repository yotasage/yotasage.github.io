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
import PillTabs from '../UI/PillTabs';
import type { PillTabItem } from '../UI/PillTabs';

export type PlotterWorkspaceId = 'workbench' | 'examples' | 'guide';

interface PlotterTitleBarProps {
  workspace: PlotterWorkspaceId;
  onWorkspaceChange: (ws: PlotterWorkspaceId) => void;
  /** The open workspace's name (the figure title), shown after "Plotter" when there is one. */
  workspaceName?: string;
}

/* Icons on the 16 px grid with a 1.5 px stroke (design.md §2, `--pl-icon`). */
const Icon = ({ children }: { children: React.ReactNode }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const SunIcon = () => <Icon><circle cx="8" cy="8" r="2.75" /><path d="M8 1.5v1.25M8 13.25v1.25M1.5 8h1.25M13.25 8h1.25M3.4 3.4l.9.9M11.7 11.7l.9.9M3.4 12.6l.9-.9M11.7 4.3l.9-.9" /></Icon>;
const MoonIcon = () => <Icon><path d="M8.5 2a4.75 4.75 0 0 0 5.5 5.5A6 6 0 1 1 8.5 2Z" /></Icon>;
const SearchIcon = () => <Icon><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3.5 3.5" /></Icon>;
const GearIcon = () => <Icon><circle cx="8" cy="8" r="2" /><path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5M3.6 3.6l1.05 1.05M11.35 11.35l1.05 1.05M3.6 12.4l1.05-1.05M11.35 4.65l1.05-1.05" /></Icon>;

/**
 * The studio's slim title bar (U1b, design.md §3), in place of the site's ToolHeader on this page only: skip link,
 * home link, "Plotter" and the workspace name, the workspace tabs, and the site's theme, language, command palette and
 * settings controls in the plotter's style. The share button is in the site footer.
 */
export default function PlotterTitleBar({ workspace, onWorkspaceChange, workspaceName }: PlotterTitleBarProps) {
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
    { id: 'hc', label: t('theme.hc'), icon: <span className={shell.hcLabel}>HC</span> },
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
          <span className={locale === 'en' ? shell.langActive : undefined}>EN</span>
          <span aria-hidden="true">/</span>
          <span className={locale === 'nb' ? shell.langActive : undefined}>NB</span>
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
          <SearchIcon />
          <kbd className={shell.kbd} aria-hidden="true">Ctrl K</kbd>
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
