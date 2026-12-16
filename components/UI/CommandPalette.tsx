import '../../lib/ui/i18nRegister/siteSettings';
import { useRouter } from 'next/router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useCommandPalette } from '../../lib/ui/commandPalette';
import { useI18n } from '../../lib/ui/i18n';
import { useWideView } from '../../lib/ui/layout';
import { useSettingsModal } from '../../lib/ui/settingsModal';
import { useShareModal } from '../../lib/ui/shareModal';
import { mainSiteHref } from '../../lib/ui/standalone';
import { useTheme } from '../../lib/ui/theme';
import { CatalogSearchHit, searchCatalog } from '../../lib/ui/toolCatalog';
import styles from '../../styles/CommandPalette.module.css';
import ToolIcon from '../Home/ToolIcon';
import PdfToolIcon from '../PdfTools/ToolIcon';

interface PaletteActionItem {
  kind: 'action';
  id: string;
  title: string;
  subtitle: string;
  keywords: readonly string[];
  /** A page command's keys, shown at the right. */
  keys?: string;
  run: () => void;
}

type PaletteEntry = CatalogSearchHit | PaletteActionItem;

interface PaletteSection {
  id: 'page' | 'tools' | 'pdf' | 'actions';
  label: string;
  items: PaletteEntry[];
}

function SearchIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function ActionBoltIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z" />
    </svg>
  );
}

export default function CommandPalette() {
  const router = useRouter();
  const { open, closePalette, triggerRef, getPageCommands } = useCommandPalette();
  const { locale, toggleLocale, t } = useI18n();
  const { setTheme } = useTheme();
  const { toggleWide } = useWideView();
  const { openShareModal } = useShareModal();
  const { openSettingsModal } = useSettingsModal();

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const wasOpenRef = useRef(false);

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const navigateTo = useCallback(
    (href: string, hardNav?: boolean) => {
      closePalette();
      const hardExit = router.pathname.startsWith('/python');
      // In the playground's standalone build a page it does not serve is on the main site (lib/ui/standalone.ts).
      const target = mainSiteHref(href);
      if (hardNav || hardExit || target !== href) {
        if (typeof window !== 'undefined') {
          window.location.assign(target);
        }
        return;
      }
      void router.push(href);
    },
    [closePalette, router],
  );

  const quickActions = useMemo<PaletteActionItem[]>(() => {
    const nextLang = locale === 'en' ? 'NB' : 'EN';
    return [
      {
        kind: 'action',
        id: 'action:home',
        title: t('cmdk.action.home'),
        subtitle: '/',
        keywords: ['home', 'index', 'all', 'tools', 'forside', 'hjem'],
        run: () => navigateTo('/'),
      },
      {
        kind: 'action',
        id: 'action:settings',
        title: t('cmdk.action.settings'),
        subtitle: t('settings.subtitle'),
        keywords: ['settings', 'preferences', 'math', 'backup', 'storage', 'innstillinger'],
        run: () => {
          closePalette();
          openSettingsModal(null, 'general');
        },
      },
      {
        kind: 'action',
        id: 'action:share',
        title: t('cmdk.action.share'),
        subtitle: t('header.shareAria'),
        keywords: ['share', 'qr', 'link', 'del'],
        run: () => {
          closePalette();
          openShareModal(null);
        },
      },
      {
        kind: 'action',
        id: 'action:lang',
        title: t('cmdk.action.toggleLang', { next: nextLang }),
        subtitle: locale === 'en' ? 'English → Norsk bokmål' : 'Norsk bokmål → English',
        keywords: ['language', 'english', 'norsk', 'norwegian', 'locale', 'språk', 'en', 'nb'],
        run: () => {
          toggleLocale();
          closePalette();
        },
      },
      {
        kind: 'action',
        id: 'action:wide',
        title: t('cmdk.action.toggleWide'),
        subtitle: t('header.wideViewEnable'),
        keywords: ['wide', 'width', 'layout', 'bred', 'visning'],
        run: () => {
          toggleWide();
          closePalette();
        },
      },
      {
        kind: 'action',
        id: 'action:theme-light',
        title: t('cmdk.action.themeLight'),
        subtitle: t('theme.light'),
        keywords: ['theme', 'light', 'day', 'tema', 'lys'],
        run: () => {
          setTheme('light');
          closePalette();
        },
      },
      {
        kind: 'action',
        id: 'action:theme-dark',
        title: t('cmdk.action.themeDark'),
        subtitle: t('theme.dark'),
        keywords: ['theme', 'dark', 'night', 'tema', 'mørk'],
        run: () => {
          setTheme('dark');
          closePalette();
        },
      },
      {
        kind: 'action',
        id: 'action:theme-hc',
        title: t('cmdk.action.themeHc'),
        subtitle: t('theme.hc'),
        keywords: ['theme', 'high contrast', 'hc', 'accessibility', 'kontrast'],
        run: () => {
          setTheme('hc');
          closePalette();
        },
      },
      {
        kind: 'action',
        id: 'action:theme-system',
        title: t('cmdk.action.themeSystem'),
        subtitle: t('theme.system'),
        keywords: ['theme', 'system', 'auto', 'os'],
        run: () => {
          setTheme('system');
          closePalette();
        },
      },
    ];
  }, [closePalette, locale, navigateTo, openSettingsModal, openShareModal, setTheme, t, toggleLocale, toggleWide]);

  const sections = useMemo<PaletteSection[]>(() => {
    const q = query.trim().toLowerCase();
    const catalogHits = searchCatalog(q, t);
    const toolHits = catalogHits.filter((h) => h.kind === 'tool').slice(0, q ? 12 : 10);
    const pdfHits = catalogHits.filter((h) => h.kind === 'pdf').slice(0, 10);

    const matchedActions = q
      ? quickActions.filter(
          (a) =>
            a.title.toLowerCase().includes(q) ||
            a.subtitle.toLowerCase().includes(q) ||
            a.keywords.some((kw) => kw.includes(q)),
        )
      : quickActions.slice(0, 5);

    const out: PaletteSection[] = [];
    // The open page's own commands first (the plotter's key table), every one when nothing is typed.
    const page = open ? getPageCommands() : null;
    if (page) {
      const words = q.split(/\s+/).filter(Boolean);
      const items: PaletteActionItem[] = page.items
        .filter((c) => words.every((w) => `${c.title} ${c.keys ?? ''} ${c.keywords ?? ''}`.toLowerCase().includes(w)))
        .map((c) => ({ kind: 'action', id: `page:${c.id}`, title: c.title, subtitle: '', keywords: [], keys: c.keys, run: () => { closePalette(); c.run(); } }));
      if (items.length > 0) out.push({ id: 'page', label: page.label, items });
    }
    if (toolHits.length > 0) {
      out.push({ id: 'tools', label: t('cmdk.section.tools'), items: toolHits });
    }
    if (pdfHits.length > 0) {
      out.push({ id: 'pdf', label: t('cmdk.section.pdf'), items: pdfHits });
    }
    if (matchedActions.length > 0) {
      out.push({ id: 'actions', label: t('cmdk.section.actions'), items: matchedActions });
    }
    return out;
  }, [query, quickActions, t, open, getPageCommands, closePalette]);

  const flatItems = useMemo<PaletteEntry[]>(
    () => sections.flatMap((section) => section.items),
    [sections],
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setQuery('');
      setActiveIndex(0);
      if (!dialog.open) {
        dialog.showModal();
      }
      wasOpenRef.current = true;
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    } else {
      if (dialog.open) {
        dialog.close();
      }
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        const trigger = triggerRef.current;
        if (trigger && trigger.isConnected) {
          trigger.focus();
        }
      }
    }
  }, [open, triggerRef]);

  useEffect(() => {
    const el = itemRefs.current[activeIndex];
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  const executeEntry = useCallback(
    (entry: PaletteEntry) => {
      if (entry.kind === 'action') {
        entry.run();
      } else {
        navigateTo(entry.href, entry.hardNavigation);
      }
    },
    [navigateTo],
  );

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatItems.length);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
      }
    } else if (event.key === 'Enter') {
      const target = flatItems[activeIndex];
      if (target) {
        event.preventDefault();
        executeEntry(target);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closePalette();
    }
  };

  let runningIndex = 0;

  return (
    <dialog
      ref={dialogRef}
      data-ds="v2"
      data-testid="site-command-palette"
      className={styles.dialog}
      aria-label={t('cmdk.title')}
      onClose={() => {
        if (open) closePalette();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          closePalette();
        }
      }}
      onKeyDown={handleKeyDown}
    >
      {open && (
        <div className={styles.surface}>
          <div className={styles.inputRow}>
            <span className={styles.searchIcon} aria-hidden="true">
              <SearchIcon />
            </span>
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('cmdk.placeholder')}
              aria-label={t('cmdk.inputAria')}
              className={styles.input}
              autoComplete="off"
              spellCheck={false}
            />
            <kbd className={styles.escBadge} aria-hidden="true">
              ESC
            </kbd>
          </div>

          <div className={styles.results} role="listbox" aria-label={t('cmdk.title')}>
            {flatItems.length === 0 ? (
              <p className={styles.empty}>{t('cmdk.empty', { query: query.trim() })}</p>
            ) : (
              sections.map((section) => (
                <div key={section.id} className={styles.group} data-section={section.id}>
                  <div className={styles.groupLabel}>{section.label}</div>
                  {section.items.map((item) => {
                    const idx = runningIndex;
                    runningIndex += 1;
                    const active = idx === activeIndex;
                    return (
                      <button
                        key={item.id}
                        ref={(el) => {
                          itemRefs.current[idx] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={[styles.item, active ? styles.itemActive : ''].filter(Boolean).join(' ')}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => executeEntry(item)}
                      >
                        <span
                          className={styles.itemIcon}
                          style={
                            item.kind !== 'action'
                              ? ({
                                  '--item-accent-light': item.accentLight,
                                  '--item-accent-dark': item.accentDark,
                                } as React.CSSProperties)
                              : undefined
                          }
                          aria-hidden="true"
                        >
                          {item.kind === 'tool' && item.toolIcon ? (
                            <ToolIcon name={item.toolIcon} color="currentColor" size={16} />
                          ) : item.kind === 'pdf' && item.pdfIcon ? (
                            <PdfToolIcon name={item.pdfIcon} color="currentColor" size={15} />
                          ) : (
                            <ActionBoltIcon />
                          )}
                        </span>
                        <span className={styles.itemBody}>
                          <span className={styles.itemTitle}>{item.title}</span>
                          {item.subtitle && <span className={styles.itemSubtitle}>{item.subtitle}</span>}
                        </span>
                        {item.kind === 'action' && item.keys && <kbd className={styles.itemMeta}>{item.keys}</kbd>}
                        {item.kind !== 'action' && (
                          <span className={styles.itemMeta}>{item.category}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          <footer className={styles.footer}>
            <span className={styles.hint}>
              <kbd>↑</kbd>
              <kbd>↓</kbd> {t('cmdk.hint.navigate')}
            </span>
            <span className={styles.hint}>
              <kbd>↵</kbd> {t('cmdk.hint.open')}
            </span>
            <span className={styles.hint}>
              <kbd>Esc</kbd> {t('cmdk.hint.close')}
            </span>
          </footer>
        </div>
      )}
    </dialog>
  );
}
