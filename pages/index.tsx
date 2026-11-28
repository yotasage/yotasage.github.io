import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import ToolIcon from '../components/Home/ToolIcon';
import HomeIcon from '../components/icons/home';
import PageHead from '../components/PageHead';
import PdfToolIcon from '../components/PdfTools/ToolIcon';
import PillTabs, { PillTabItem } from '../components/UI/PillTabs';
import ToolHeader from '../components/UI/ToolHeader';
import { PdfTool } from '../lib/pdf/tools';
import { TranslationKey, useI18n } from '../lib/ui/i18n';
import { useDesignSystemPage } from '../lib/ui/theme';
import {
  CATEGORY_GROUPS,
  CategoryFilterId,
  getPdfSubToolTitle,
  matchesPdfSubTool,
  POPULAR_PDF_TOOL_IDS,
  SITE_TOOL_BY_ID,
  SITE_TOOLS,
  SiteTool,
} from '../lib/ui/toolCatalog';
import {
  clearRecentToolIds,
  readPinnedToolIds,
  readRecentToolIds,
  togglePinnedToolId,
  TOOL_PREFS_EVENT,
  writePinnedToolIds,
} from '../lib/ui/toolPrefs';
import styles from '../styles/Home.module.css';

const PROMISE_KEYS: readonly TranslationKey[] = [
  'home.promise.browser',
  'home.promise.local',
  'home.promise.noAds',
  'home.promise.noSignup',
];

const POPULAR_PDF_SET = new Set<string>(POPULAR_PDF_TOOL_IDS);

function CheckIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 8.5l3 3 7-7" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function ClearIcon() {
  return (
    <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

interface ToolCardProps {
  tool: SiteTool;
  query: string;
  pinned: boolean;
  onTogglePin: (toolId: string) => void;
}

function ToolCard({ tool, query, pinned, onTogglePin }: ToolCardProps) {
  const { t } = useI18n();
  const [showAllSubTools, setShowAllSubTools] = useState(false);

  const title = t(tool.titleKey);
  const category = t(tool.categoryKey);
  const description = t(tool.descKey);
  const tags = useMemo(
    () => (tool.tagsKey ? t(tool.tagsKey).split('|').filter(Boolean) : null),
    [tool.tagsKey, t],
  );

  const subToolsState = useMemo(() => {
    if (!tool.subTools) return null;
    if (query) {
      const matched: PdfTool[] = [];
      const rest: PdfTool[] = [];
      for (const sub of tool.subTools) {
        if (matchesPdfSubTool(sub, query, t)) {
          matched.push(sub);
        } else {
          rest.push(sub);
        }
      }
      return {
        visible: matched.length > 0 ? [...matched, ...rest] : tool.subTools,
        total: tool.subTools.length,
        canToggle: false,
      };
    }

    const total = tool.subTools.length;
    if (showAllSubTools) {
      return { visible: tool.subTools, total, canToggle: true };
    }
    const popular = tool.subTools.filter((sub) => POPULAR_PDF_SET.has(sub.id));
    return {
      visible: popular.length > 0 ? popular : tool.subTools.slice(0, 10),
      total,
      canToggle: total > popular.length,
    };
  }, [tool.subTools, query, showAllSubTools, t]);

  const cardClass = [styles.card, tool.wide ? styles.cardWide : ''].filter(Boolean).join(' ');

  return (
    <li
      className={cardClass}
      style={
        {
          '--accent-light': tool.accentLight,
          '--accent-dark': tool.accentDark,
        } as React.CSSProperties
      }
    >
      <div className={styles.cardTop}>
        <span className={styles.iconChip}>
          <ToolIcon name={tool.icon} color="currentColor" size={28} />
        </span>
        <div className={styles.cardTopRight}>
          <span className={styles.category}>{category}</span>
          <button
            type="button"
            className={[styles.pinBtn, pinned ? styles.pinBtnActive : ''].filter(Boolean).join(' ')}
            onClick={() => onTogglePin(tool.id)}
            aria-pressed={pinned}
            aria-label={pinned ? t('home.unpinTool', { tool: title }) : t('home.pinTool', { tool: title })}
            title={pinned ? t('home.unpinTool', { tool: title }) : t('home.pinTool', { tool: title })}
            data-pin-tool={tool.id}
          >
            <StarIcon filled={pinned} />
          </button>
        </div>
      </div>

      <h3 className={styles.cardTitle}>
        {/* Its ::after covers the card, so the whole card is a link. Sub-tool links & pin sit above it. */}
        {tool.hardNavigation ? (
          <a href={tool.href} className={styles.cardLink}>
            <span>{title}</span>
            <span className={styles.arrow} aria-hidden="true">
              &rarr;
            </span>
          </a>
        ) : (
          <Link href={tool.href} className={styles.cardLink}>
            <span>{title}</span>
            <span className={styles.arrow} aria-hidden="true">
              &rarr;
            </span>
          </Link>
        )}
      </h3>

      <p className={styles.cardDesc}>{description}</p>

      {subToolsState ? (
        <div className={styles.subToolsWrap}>
          <div className={styles.subToolsHeader}>
            <span>{t('home.pdfSubToolsCount', { count: subToolsState.total })}</span>
            {subToolsState.canToggle && (
              <button
                type="button"
                className={styles.subToolsToggle}
                aria-expanded={showAllSubTools}
                onClick={() => setShowAllSubTools((prev) => !prev)}
                data-pdf-toggle=""
              >
                {showAllSubTools
                  ? t('home.pdfShowFewer')
                  : t('home.pdfShowAll', { count: subToolsState.total })}
              </button>
            )}
          </div>
          <ul className={styles.subTools} aria-label={title}>
            {subToolsState.visible.map((sub) => {
              const isMatch = query.length > 0 && matchesPdfSubTool(sub, query, t);
              const subTitle = getPdfSubToolTitle(sub, t);
              return (
                <li key={sub.id}>
                  <Link
                    href={sub.href}
                    className={[styles.tag, styles.subLink, isMatch ? styles.subLinkMatch : ''].filter(Boolean).join(' ')}
                    style={{ '--sub-accent': sub.color } as React.CSSProperties}
                  >
                    <PdfToolIcon name={sub.icon} color={sub.color} size={14} />
                    <span>{subTitle}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        tags && (
          <ul className={styles.tags}>
            {tags.map((tag) => (
              <li key={tag} className={styles.tag}>
                {tag}
              </li>
            ))}
          </ul>
        )
      )}
    </li>
  );
}

export default function Home() {
  useDesignSystemPage('#2563eb', '#60a5fa');
  const { t } = useI18n();

  const [activeCategory, setActiveCategory] = useState<CategoryFilterId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const syncPrefs = useCallback(() => {
    setPinnedIds(readPinnedToolIds());
    setRecentIds(readRecentToolIds());
  }, []);

  useEffect(() => {
    syncPrefs();
    window.addEventListener(TOOL_PREFS_EVENT, syncPrefs);
    window.addEventListener('storage', syncPrefs);
    return () => {
      window.removeEventListener(TOOL_PREFS_EVENT, syncPrefs);
      window.removeEventListener('storage', syncPrefs);
    };
  }, [syncPrefs]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleTogglePin = useCallback((toolId: string) => {
    setPinnedIds((prev) => {
      const next = togglePinnedToolId(prev, toolId);
      writePinnedToolIds(next);
      return next;
    });
  }, []);

  const handleClearRecent = useCallback(() => {
    clearRecentToolIds();
    setRecentIds([]);
  }, []);

  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  const pinnedTools = useMemo(
    () => pinnedIds.map((id) => SITE_TOOL_BY_ID.get(id)).filter((item): item is SiteTool => Boolean(item)),
    [pinnedIds],
  );

  const recentTools = useMemo(
    () =>
      recentIds
        .filter((id) => !pinnedSet.has(id))
        .map((id) => SITE_TOOL_BY_ID.get(id))
        .filter((item): item is SiteTool => Boolean(item)),
    [recentIds, pinnedSet],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilterId, number> = {
      all: SITE_TOOLS.length,
      electronics: 0,
      math: 0,
      media: 0,
      utilities: 0,
    };
    for (const tool of SITE_TOOLS) {
      counts[tool.group] += 1;
    }
    return counts;
  }, []);

  const categoryTabs = useMemo<readonly PillTabItem<CategoryFilterId>[]>(
    () => [
      { id: 'all', label: t('home.cat.all'), badge: categoryCounts.all },
      ...CATEGORY_GROUPS.map((group) => ({
        id: group.id as CategoryFilterId,
        label: t(group.labelKey),
        badge: categoryCounts[group.id],
      })),
    ],
    [t, categoryCounts],
  );

  const filteredTools = useMemo(() => {
    return SITE_TOOLS.filter((tool) => {
      if (activeCategory !== 'all' && tool.group !== activeCategory) return false;
      if (!normalizedQuery) return true;

      const haystack = [
        t(tool.titleKey),
        t(tool.categoryKey),
        t(tool.descKey),
        ...(tool.tagsKey ? t(tool.tagsKey).split('|') : []),
        ...(tool.searchKeywords ?? []),
      ]
        .join(' ')
        .toLowerCase();

      if (haystack.includes(normalizedQuery)) return true;
      if (tool.subTools?.some((sub) => matchesPdfSubTool(sub, normalizedQuery, t))) return true;
      return false;
    });
  }, [activeCategory, normalizedQuery, t]);

  const showGroupedSections = activeCategory === 'all' && normalizedQuery === '';

  const resetFilters = () => {
    setActiveCategory('all');
    setSearchQuery('');
    searchInputRef.current?.focus();
  };

  return (
    <div className={styles.page} data-ds="v2">
      <PageHead
        title={t('home.pageTitle')}
        description={t('home.metaDescription')}
        path="/"
        ogImage="/og/home.png"
        ogAlt="yotasage.github.io browser engineering and document tools overview"
      />

      <ToolHeader
        isHome
        title="yotasage"
        brandIcon={<HomeIcon width={16} height={18} color="currentColor" />}
        showExperienceMode={false}
      />

      <main id="main-content" className={styles.main}>
        <section className={styles.hero} aria-labelledby="home-hero-title">
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} aria-hidden="true" />
            <span>{t('home.eyebrow')}</span>
          </div>

          <h1 id="home-hero-title" className={styles.heroTitle}>
            {t('home.title')}
          </h1>

          <p className={styles.lead}>{t('home.heroLead')}</p>

          <ul className={styles.promises}>
            {PROMISE_KEYS.map((key) => (
              <li key={key} className={styles.promiseChip}>
                <span className={styles.promiseIcon}>
                  <CheckIcon />
                </span>
                <span>{t(key)}</span>
              </li>
            ))}
          </ul>
        </section>

        {(pinnedTools.length > 0 || recentTools.length > 0) && (
          <section className={styles.quickAccess} aria-label={t('home.quickAccess.title')} data-quick-access="">
            {pinnedTools.length > 0 && (
              <div className={styles.quickRow}>
                <span className={styles.quickLabel}>{t('home.quickAccess.pinned')}</span>
                <ul className={styles.quickChips}>
                  {pinnedTools.map((tool) => {
                    const toolTitle = t(tool.titleKey);
                    return (
                      <li
                        key={tool.id}
                        className={styles.quickChipWrap}
                        style={
                          {
                            '--accent-light': tool.accentLight,
                            '--accent-dark': tool.accentDark,
                          } as React.CSSProperties
                        }
                      >
                        {tool.hardNavigation ? (
                          <a href={tool.href} className={styles.quickChipLink}>
                            <span className={styles.quickChipIcon} aria-hidden="true">
                              <ToolIcon name={tool.icon} color="currentColor" size={15} />
                            </span>
                            <span>{toolTitle}</span>
                          </a>
                        ) : (
                          <Link href={tool.href} className={styles.quickChipLink}>
                            <span className={styles.quickChipIcon} aria-hidden="true">
                              <ToolIcon name={tool.icon} color="currentColor" size={15} />
                            </span>
                            <span>{toolTitle}</span>
                          </Link>
                        )}
                        <button
                          type="button"
                          className={styles.quickUnpinBtn}
                          onClick={() => handleTogglePin(tool.id)}
                          aria-label={t('home.unpinTool', { tool: toolTitle })}
                          title={t('home.unpinTool', { tool: toolTitle })}
                        >
                          <ClearIcon />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {recentTools.length > 0 && (
              <div className={styles.quickRow}>
                <span className={styles.quickLabel}>{t('home.quickAccess.recent')}</span>
                <ul className={styles.quickChips}>
                  {recentTools.map((tool) => {
                    const toolTitle = t(tool.titleKey);
                    return (
                      <li
                        key={tool.id}
                        className={styles.quickChipWrap}
                        style={
                          {
                            '--accent-light': tool.accentLight,
                            '--accent-dark': tool.accentDark,
                          } as React.CSSProperties
                        }
                      >
                        {tool.hardNavigation ? (
                          <a href={tool.href} className={styles.quickChipLink}>
                            <span className={styles.quickChipIcon} aria-hidden="true">
                              <ToolIcon name={tool.icon} color="currentColor" size={15} />
                            </span>
                            <span>{toolTitle}</span>
                          </a>
                        ) : (
                          <Link href={tool.href} className={styles.quickChipLink}>
                            <span className={styles.quickChipIcon} aria-hidden="true">
                              <ToolIcon name={tool.icon} color="currentColor" size={15} />
                            </span>
                            <span>{toolTitle}</span>
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <button
                  type="button"
                  className={styles.clearRecentBtn}
                  onClick={handleClearRecent}
                >
                  {t('home.quickAccess.clearRecent')}
                </button>
              </div>
            )}
          </section>
        )}

        <section className={styles.catalog} aria-label={t('home.toolsNavAria')}>
          <div className={styles.discovery}>
            <div className={styles.filterWrap}>
              <PillTabs<CategoryFilterId>
                items={categoryTabs}
                value={activeCategory}
                onChange={(id) => setActiveCategory(id)}
                ariaLabel={t('home.filterAria')}
              />
            </div>

            <div className={styles.searchWrap}>
              <span className={styles.searchIcon}>
                <SearchIcon />
              </span>
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    if (searchQuery) {
                      setSearchQuery('');
                    } else {
                      searchInputRef.current?.blur();
                    }
                  }
                }}
                placeholder={t('home.searchPlaceholder')}
                aria-label={t('home.searchAria')}
                className={styles.searchInput}
                autoComplete="off"
                spellCheck={false}
              />
              {searchQuery ? (
                <button
                  type="button"
                  className={styles.clearBtn}
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label={t('home.searchClear')}
                  title={t('home.searchClear')}
                >
                  <ClearIcon />
                </button>
              ) : (
                !searchFocused && (
                  <kbd className={styles.kbdHint} aria-hidden="true">
                    /
                  </kbd>
                )
              )}
            </div>
          </div>

          {normalizedQuery && filteredTools.length > 0 && (
            <p className={styles.resultsStatus} role="status" aria-live="polite">
              {t('home.resultsCount', { count: filteredTools.length, total: SITE_TOOLS.length })}
            </p>
          )}

          {showGroupedSections ? (
            <div className={styles.sections}>
              {CATEGORY_GROUPS.map((group) => {
                const groupTools = SITE_TOOLS.filter((tool) => tool.group === group.id);
                return (
                  <section
                    key={group.id}
                    className={styles.groupSection}
                    aria-labelledby={`group-${group.id}`}
                  >
                    <div className={styles.groupHeader}>
                      <h2 id={`group-${group.id}`} className={styles.groupTitle}>
                        {t(group.labelKey)}
                      </h2>
                      <span className={styles.groupCount}>{groupTools.length}</span>
                      <span className={styles.groupRule} aria-hidden="true" />
                    </div>
                    <ul className={styles.grid}>
                      {groupTools.map((tool) => (
                        <ToolCard
                          key={tool.id}
                          tool={tool}
                          query=""
                          pinned={pinnedSet.has(tool.id)}
                          onTogglePin={handleTogglePin}
                        />
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          ) : filteredTools.length > 0 ? (
            <ul className={styles.grid}>
              {filteredTools.map((tool) => (
                <ToolCard
                  key={tool.id}
                  tool={tool}
                  query={normalizedQuery}
                  pinned={pinnedSet.has(tool.id)}
                  onTogglePin={handleTogglePin}
                />
              ))}
            </ul>
          ) : (
            <div className={styles.emptyState} role="status" aria-live="polite">
              <p className={styles.emptyTitle}>
                {t('home.noResults', { query: searchQuery.trim() })}
              </p>
              <p className={styles.emptyHint}>{t('home.noResultsHint')}</p>
              <button type="button" className={styles.resetBtn} onClick={resetFilters}>
                {t('home.resetFilters')}
              </button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
