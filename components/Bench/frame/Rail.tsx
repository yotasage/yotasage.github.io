import React, { useEffect, useRef, useState } from 'react';
import type { InstrumentView } from '../../../lib/bench/worker/protocol';
import { useI18n } from '../../../lib/ui/i18n';
import { type ResolvedTheme, useTheme } from '../../../lib/ui/theme';
import frame from '../../../styles/BenchFrame.module.css';
import styles from '../../../styles/BenchRail.module.css';
import rm from '../../../styles/BenchRemove.module.css';
import { instName } from '../Nickname';
import { RosterMenu } from '../Remove';
import { BENCH_TABS, type BenchTab, tabId, viewId } from './AppBar';
import Icon, { type IconName } from './icons';

const TAB_ICON: Readonly<Record<BenchTab, IconName>> = { instruments: 'instruments', files: 'files', clocks: 'clock', diagnostics: 'pulse', settings: 'sliders' };
/** `data-act` of the tabs that took over a button of the old Instruments bar, so what pressed that still finds it. */
const TAB_ACT: Readonly<Partial<Record<BenchTab, string>>> = { diagnostics: 'diagnostics', settings: 'settings' };
const THEMES: readonly { id: ResolvedTheme; icon: IconName }[] = [{ id: 'light', icon: 'sun' }, { id: 'dark', icon: 'moon' }, { id: 'hc', icon: 'contrast' }];
/** The visitor's own choice of the rail's width: `auto` folds it at 1366 px and below (the window decides). */
type RailChoice = 'auto' | 'open' | 'folded';
const RAIL_KEY = 'bench.rail';
/** Where `auto` folds the rail: four cards in a row at 1366 px need the 60 px rail. Matches BenchRail.module.css. */
const NARROW = '(max-width: 1366px)';

interface Props {
  tab: BenchTab;
  onTab: (tab: BenchTab) => void;
  /** New warnings of every instrument: the count on the Diagnostics tab. */
  unseen: number;
  /** Files are being written now: a dot on the Files tab. */
  writing: boolean;
  /** The instruments in the cards' order. */
  instruments: readonly InstrumentView[];
  /** The instrument whose inspector is open, if any. */
  inspected: string | null;
  /** A press on the roster: that instrument's inspector in the Instruments view. */
  onInstrument: (key: string) => void;
}

/**
 * The page's left rail (from the Gemini redesign's variant B, in this page's tokens): the five views as tabs (arrow
 * keys, Home and End move among them), under them the instruments with their state (a press opens that one's
 * details in the Instruments view), and the site's theme and language at its foot. It folds to 60 px of icons at
 * 1366 px and below unless the visitor chose otherwise (the button at its foot; the choice is kept, and choosing what
 * the window would choose goes back to the window deciding). On a phone only the tabs are left, as the views' bar at
 * the bottom of the screen.
 */
export default function Rail({ tab, onTab, unseen, writing, instruments, inspected, onInstrument }: Props) {
  const { t, locale, toggleLocale } = useI18n();
  const { theme, setTheme, mounted } = useTheme();
  const list = useRef<HTMLDivElement | null>(null);
  const [choice, setChoice] = useState<RailChoice>('auto');
  const [narrow, setNarrow] = useState(false);
  // C6b: the roster's menu (Details, Remove…), for one instrument at a time, beside its item.
  const [menu, setMenu] = useState<{ key: string; anchor: HTMLElement } | null>(null);
  const menuInst = menu !== null ? instruments.find((i) => i.key === menu.key) : undefined;
  const openMenu = (key: string, from: HTMLElement): void => {
    const li = from.closest('li');
    const item = li !== null ? li.querySelector<HTMLElement>('[data-roster]') : null;
    setMenu({ key, anchor: item ?? from });
  };
  useEffect(() => {
    try {
      const kept = window.localStorage.getItem(RAIL_KEY);
      if (kept === 'open' || kept === 'folded') setChoice(kept);
    } catch {
      // The window decides, then.
    }
    if (typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(NARROW);
    const set = (): void => setNarrow(mq.matches);
    set();
    mq.addEventListener('change', set);
    return () => mq.removeEventListener('change', set);
  }, []);
  const folded = choice === 'folded' || (choice === 'auto' && narrow);
  const toggle = (): void => {
    const next = !folded;
    const pick: RailChoice = next === narrow ? 'auto' : next ? 'folded' : 'open';
    setChoice(pick);
    try {
      if (pick === 'auto') window.localStorage.removeItem(RAIL_KEY);
      else window.localStorage.setItem(RAIL_KEY, pick);
    } catch {
      // Kept for this visit only.
    }
  };

  const onKey = (e: React.KeyboardEvent): void => {
    const at = BENCH_TABS.indexOf(tab);
    let to = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') to = (at + 1) % BENCH_TABS.length;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') to = (at + BENCH_TABS.length - 1) % BENCH_TABS.length;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = BENCH_TABS.length - 1;
    if (to < 0) return;
    e.preventDefault();
    onTab(BENCH_TABS[to]);
    const b = list.current !== null ? list.current.querySelector<HTMLElement>(`#${tabId(BENCH_TABS[to])}`) : null;
    if (b !== null) b.focus();
  };

  const state = (inst: InstrumentView): string => (inst.status === 'connected' ? t(inst.logging ? 'bench.log.on' : 'bench.log.off') : t(`bench.status.${inst.status}`));
  const foldWord = folded ? t('bench.rail.unfold') : t('bench.rail.fold');

  return (
    <nav className={`${styles.rail} ds-no-print`} data-rail={choice} aria-label={t('bench.rail.label')}>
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
            title={t(`bench.tab.${id}`)}
            data-act={TAB_ACT[id]}
            data-tab={id}
            data-unseen={id === 'diagnostics' && unseen > 0 ? unseen : undefined}
            aria-label={id === 'diagnostics' && unseen > 0 ? `${t('bench.tab.diagnostics')}, ${unseen === 1 ? t('bench.diag.openNewOne') : t('bench.diag.openNewMany', { n: unseen })}` : id === 'files' && writing ? `${t('bench.tab.files')}, ${t('bench.tab.writing')}` : undefined}
            onClick={() => onTab(id)}
          >
            <Icon name={TAB_ICON[id]} />
            <span className={styles.tabName}>{t(`bench.tab.${id}`)}</span>
            {id === 'diagnostics' && unseen > 0 && <span className={styles.tabCount} aria-hidden="true">{unseen > 99 ? '99+' : unseen}</span>}
            {id === 'files' && writing && <span className={styles.tabDot} aria-hidden="true" />}
          </button>
        ))}
      </div>

      <div className={styles.roster}>
        <h2 className={styles.rosterTitle}>{t('bench.rail.roster')}</h2>
        {instruments.length === 0 ? (
          <p className={styles.rosterNone}>{t('bench.rail.none')}</p>
        ) : (
          <ul className={styles.rosterList}>
            {instruments.map((inst) => {
              const word = state(inst);
              const shown = tab === 'instruments' && inspected === inst.key;
              return (
                <li key={inst.key} className={rm.rosterRow}>
                  <button
                    type="button"
                    className={styles.item}
                    data-roster={inst.key}
                    data-status={inst.status}
                    data-logging={inst.logging ? '' : undefined}
                    aria-current={shown ? 'true' : undefined}
                    aria-label={t('bench.rail.details', { name: instName(inst), state: word })}
                    title={`${instName(inst)} · ${word}\n${t('bench.rm.rosterHint')}`}
                    aria-keyshortcuts="Shift+F10"
                    onClick={() => onInstrument(inst.key)}
                    onContextMenu={(e) => { e.preventDefault(); openMenu(inst.key, e.currentTarget); }}
                    onKeyDown={(e) => {
                      if (e.key !== 'ContextMenu' && !(e.key === 'F10' && e.shiftKey)) return;
                      e.preventDefault();
                      openMenu(inst.key, e.currentTarget);
                    }}
                  >
                    <span className={styles.mark} aria-hidden="true" />
                    <span className={styles.itemText} aria-hidden="true">
                      <span className={styles.itemName}>{inst.nickname !== '' ? inst.nickname : inst.model}</span>
                      <span className={styles.itemSub}>{inst.serial}<i> · </i><b>{word}</b></span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className={rm.rosterMore}
                    data-act="roster-more"
                    aria-label={t('bench.rm.more', { name: instName(inst) })}
                    title={t('bench.rm.more', { name: instName(inst) })}
                    aria-expanded={menu !== null && menu.key === inst.key}
                    onClick={(e) => (menu !== null && menu.key === inst.key ? setMenu(null) : openMenu(inst.key, e.currentTarget))}
                  >
                    <Icon name="more" size={14} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {menu !== null && menuInst !== undefined && (
        <RosterMenu
          key={menu.key}
          inst={menuInst}
          anchor={menu.anchor}
          onDetails={() => onInstrument(menu.key)}
          onClose={(back) => {
            setMenu(null);
            if (back && menu.anchor.isConnected) menu.anchor.focus();
          }}
        />
      )}

      <div className={styles.foot}>
        <div className={`${frame.seg} ${styles.themes}`} role="group" aria-label={t('header.themeSelector')} data-icons="">
          {THEMES.map((x) => (
            <button key={x.id} type="button" aria-label={t(`theme.${x.id}`)} title={t(`theme.${x.id}`)} aria-pressed={mounted && theme === x.id} onClick={() => setTheme(x.id)}>
              <Icon name={x.icon} size={15} />
            </button>
          ))}
        </div>
        <div className={styles.footRow}>
          <button type="button" className={`${frame.iconBtn} ${frame.lang} ${styles.lang}`} onClick={toggleLocale} aria-label={locale === 'en' ? t('header.switchToNb') : t('header.switchToEn')} title={locale === 'en' ? t('header.switchToNb') : t('header.switchToEn')}>
            <img src="/flags/gb.svg" alt="" width={16} height={12} aria-hidden="true" />
            {locale === 'en' ? <b>EN</b> : <i>EN</i>}
            <i aria-hidden="true">/</i>
            {locale === 'nb' ? <b>NB</b> : <i>NB</i>}
          </button>
          <button type="button" className={`${frame.iconBtn} ${styles.fold}`} onClick={toggle} aria-expanded={!folded} aria-label={foldWord} title={foldWord} data-act="rail-fold">
            <Icon name="rail" />
          </button>
        </div>
      </div>
    </nav>
  );
}
