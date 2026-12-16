import Link from 'next/link';
import React, { useRef } from 'react';
import { useCommandPalette } from '../../../lib/ui/commandPalette';
import { useI18n } from '../../../lib/ui/i18n';
import { useSettingsModal } from '../../../lib/ui/settingsModal';
import { useShareModal } from '../../../lib/ui/shareModal';
import { mainSiteHref } from '../../../lib/ui/standalone';
import { type ResolvedTheme, useTheme } from '../../../lib/ui/theme';
import styles from '../../../styles/BenchFrame.module.css';
import Icon, { type IconName } from './icons';

/** The tool's views, in the order of their tabs. */
export type BenchTab = 'instruments' | 'files' | 'clocks' | 'diagnostics' | 'settings';
export const BENCH_TABS: readonly BenchTab[] = ['instruments', 'files', 'clocks', 'diagnostics', 'settings'];
const TAB_ICON: Readonly<Record<BenchTab, IconName>> = { instruments: 'instruments', files: 'files', clocks: 'clock', diagnostics: 'pulse', settings: 'sliders' };
/** `data-act` of the tabs that took over a button of the old Instruments bar, so what pressed that still finds it. */
const TAB_ACT: Readonly<Partial<Record<BenchTab, string>>> = { diagnostics: 'diagnostics', settings: 'settings' };
const THEMES: readonly { id: ResolvedTheme; icon: IconName }[] = [{ id: 'light', icon: 'sun' }, { id: 'dark', icon: 'moon' }, { id: 'hc', icon: 'contrast' }];

export const tabId = (tab: BenchTab): string => `bench-tab-${tab}`;
export const viewId = (tab: BenchTab): string => `bench-view-${tab}`;

interface Props {
  tab: BenchTab;
  onTab: (tab: BenchTab) => void;
  /** New warnings of every instrument: the count on the Diagnostics tab. */
  unseen: number;
  /** Files are being written now: a dot on the Files tab. */
  writing: boolean;
  /** The honest note, folded (a chip that opens it). */
  note: React.ReactNode;
}

/**
 * The page's own top bar (the site's ToolHeader is not used here, and not changed): the way home, the tool's name
 * with the honest note folded beside it, the five views as tabs (arrow keys, Home and End move among them), and the
 * site's theme, language, search (Ctrl K), share and settings, on the site's own hooks.
 */
export default function AppBar({ tab, onTab, unseen, writing, note }: Props) {
  const { t, locale, toggleLocale } = useI18n();
  const { theme, setTheme, mounted } = useTheme();
  const { open: paletteOpen, openPalette } = useCommandPalette();
  const { open: shareOpen, openShareModal } = useShareModal();
  const { open: settingsOpen, openSettingsModal } = useSettingsModal();
  const search = useRef<HTMLButtonElement | null>(null);
  const share = useRef<HTMLButtonElement | null>(null);
  const gear = useRef<HTMLButtonElement | null>(null);
  const list = useRef<HTMLDivElement | null>(null);

  const onKey = (e: React.KeyboardEvent): void => {
    const at = BENCH_TABS.indexOf(tab);
    let to = -1;
    if (e.key === 'ArrowRight') to = (at + 1) % BENCH_TABS.length;
    else if (e.key === 'ArrowLeft') to = (at + BENCH_TABS.length - 1) % BENCH_TABS.length;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = BENCH_TABS.length - 1;
    if (to < 0) return;
    e.preventDefault();
    onTab(BENCH_TABS[to]);
    const b = list.current !== null ? list.current.querySelector<HTMLElement>(`#${tabId(BENCH_TABS[to])}`) : null;
    if (b !== null) b.focus();
  };

  return (
    <header className={`${styles.bar} ds-no-print`}>
      <a href={`#${viewId(tab)}`} className={styles.skip}>{t('common.skipToContent')}</a>
      <div className={styles.barGroup}>
        <Link href={mainSiteHref('/')} className={styles.iconBtn} aria-label={t('header.homeAria')} title={t('header.homeAria')}>
          <Icon name="home" />
          <span className={styles.wide}>{t('common.tools')}</span>
        </Link>
        <span className={styles.rule} aria-hidden="true" />
        <span className={styles.brand} aria-hidden="true"><Icon name="instruments" size={14} /></span>
        <h1 className={styles.title}>{t('bench.title')}</h1>
        {note}
      </div>

      <div className={styles.tabs} role="tablist" aria-label={t('bench.tab.label')} ref={list} onKeyDown={onKey}>
        {BENCH_TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={tabId(id)}
            className={styles.tab}
            aria-selected={tab === id}
            aria-controls={viewId(id)}
            tabIndex={tab === id ? 0 : -1}
            data-act={TAB_ACT[id]}
            data-tab={id}
            data-unseen={id === 'diagnostics' && unseen > 0 ? unseen : undefined}
            aria-label={id === 'diagnostics' && unseen > 0 ? `${t('bench.tab.diagnostics')}, ${unseen === 1 ? t('bench.diag.openNewOne') : t('bench.diag.openNewMany', { n: unseen })}` : id === 'files' && writing ? `${t('bench.tab.files')}, ${t('bench.tab.writing')}` : undefined}
            onClick={() => onTab(id)}
          >
            <Icon name={TAB_ICON[id]} />
            <span>{t(`bench.tab.${id}`)}</span>
            {id === 'diagnostics' && unseen > 0 && <span className={styles.tabCount} aria-hidden="true">{unseen > 99 ? '99+' : unseen}</span>}
            {id === 'files' && writing && <span className={styles.tabDot} aria-hidden="true" />}
          </button>
        ))}
      </div>

      <div className={`${styles.barGroup} ${styles.barEnd}`}>
        <div className={`${styles.seg} ${styles.themes}`} role="group" aria-label={t('header.themeSelector')} data-icons="">
          {THEMES.map((x) => (
            <button key={x.id} type="button" aria-label={t(`theme.${x.id}`)} title={t(`theme.${x.id}`)} aria-pressed={mounted && theme === x.id} onClick={() => setTheme(x.id)}>
              <Icon name={x.icon} size={15} />
            </button>
          ))}
        </div>
        <button type="button" className={`${styles.iconBtn} ${styles.lang} ${styles.desk}`} onClick={toggleLocale} aria-label={locale === 'en' ? t('header.switchToNb') : t('header.switchToEn')} title={locale === 'en' ? t('header.switchToNb') : t('header.switchToEn')}>
          <img src="/flags/gb.svg" alt="" width={16} height={12} aria-hidden="true" />
          {locale === 'en' ? <b>EN</b> : <i>EN</i>}
          <i aria-hidden="true">/</i>
          {locale === 'nb' ? <b>NB</b> : <i>NB</i>}
        </button>
        <button type="button" ref={search} className={styles.iconBtn} onClick={() => openPalette(search.current)} aria-label={t('header.commandPaletteAria')} title={`${t('header.commandPalette')} (Ctrl+K)`} aria-haspopup="dialog" aria-expanded={paletteOpen} data-cmdk-trigger="">
          <Icon name="search" />
          <kbd className={styles.kbd} aria-hidden="true">Ctrl K</kbd>
        </button>
        <button type="button" ref={share} className={`${styles.iconBtn} ${styles.roomyBtn}`} onClick={() => openShareModal(share.current)} aria-label={t('header.shareAria')} title={t('header.share')} aria-haspopup="dialog" aria-expanded={shareOpen} data-share-trigger="">
          <Icon name="share" />
        </button>
        <button type="button" ref={gear} className={styles.iconBtn} onClick={() => openSettingsModal(gear.current, 'general')} aria-label={t('header.settingsAria')} title={t('bench.frame.siteSettings')} aria-haspopup="dialog" aria-expanded={settingsOpen} data-settings-trigger="">
          <Icon name="gear" />
        </button>
      </div>
    </header>
  );
}
