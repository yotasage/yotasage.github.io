import Link from 'next/link';
import React, { useRef } from 'react';
import { useCommandPalette } from '../../../lib/ui/commandPalette';
import { useI18n } from '../../../lib/ui/i18n';
import { useSettingsModal } from '../../../lib/ui/settingsModal';
import { useShareModal } from '../../../lib/ui/shareModal';
import { mainSiteHref } from '../../../lib/ui/standalone';
import styles from '../../../styles/BenchFrame.module.css';
import { GearIcon, LanguageButton, ThemeSwitch } from '../../UI/ToolHeader';
import Icon from './icons';

/** The tool's views, in the order of their tabs. */
export type BenchTab = 'instruments' | 'files' | 'clocks' | 'diagnostics' | 'settings';
export const BENCH_TABS: readonly BenchTab[] = ['instruments', 'files', 'clocks', 'diagnostics', 'settings'];

export const tabId = (tab: BenchTab): string => `bench-tab-${tab}`;
export const viewId = (tab: BenchTab): string => `bench-view-${tab}`;

interface Props {
  /** The view shown: where the skip link goes. */
  tab: BenchTab;
  /** The honest note, folded (a chip that opens it). */
  note: React.ReactNode;
}

/**
 * The page's own top bar (the site's ToolHeader is not used here): the way home, the tool's name with the honest note
 * folded beside it, then as in every other tool the site's theme switch and language button (ToolHeader's own,
 * hidden on a phone as there), the site's search (Ctrl K, outlined as in the Opus redesign), share and settings with
 * the site's gear, on the site's own hooks. The views are in the left rail (Rail.tsx).
 */
export default function AppBar({ tab, note }: Props) {
  const { t } = useI18n();
  const { open: paletteOpen, openPalette } = useCommandPalette();
  const { open: shareOpen, openShareModal } = useShareModal();
  const { open: settingsOpen, openSettingsModal } = useSettingsModal();
  const search = useRef<HTMLButtonElement | null>(null);
  const share = useRef<HTMLButtonElement | null>(null);
  const gear = useRef<HTMLButtonElement | null>(null);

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

      <div className={`${styles.barGroup} ${styles.barEnd}`}>
        <ThemeSwitch />
        <LanguageButton />
        <button type="button" ref={search} className={`${styles.iconBtn} ${styles.search}`} onClick={() => openPalette(search.current)} aria-label={t('header.commandPaletteAria')} title={`${t('header.commandPalette')} (Ctrl+K)`} aria-haspopup="dialog" aria-expanded={paletteOpen} data-cmdk-trigger="">
          <Icon name="search" />
          <kbd className={styles.kbd} aria-hidden="true">Ctrl K</kbd>
        </button>
        <button type="button" ref={share} className={`${styles.iconBtn} ${styles.roomyBtn}`} onClick={() => openShareModal(share.current)} aria-label={t('header.shareAria')} title={t('header.share')} aria-haspopup="dialog" aria-expanded={shareOpen} data-share-trigger="">
          <Icon name="share" />
        </button>
        <button type="button" ref={gear} className={styles.iconBtn} onClick={() => openSettingsModal(gear.current, 'general')} aria-label={t('header.settingsAria')} title={t('bench.frame.siteSettings')} aria-haspopup="dialog" aria-expanded={settingsOpen} data-settings-trigger="">
          <GearIcon />
        </button>
      </div>
    </header>
  );
}
