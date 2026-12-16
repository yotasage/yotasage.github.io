import Link from 'next/link';
import React, { useEffect, useMemo, useState } from 'react';

import ToolIcon from '../components/Home/ToolIcon';
import PageHead from '../components/PageHead';
import PdfToolIcon from '../components/PdfTools/ToolIcon';
import ToolHeader from '../components/UI/ToolHeader';
import { useI18n } from '../lib/ui/i18n';
import { mainSiteHref } from '../lib/ui/standalone';
import { useDesignSystemPage } from '../lib/ui/theme';
import { searchCatalog, suggestRouteMatches } from '../lib/ui/toolCatalog';
import styles from '../styles/NotFound.module.css';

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

export default function Custom404() {
  useDesignSystemPage('#2563eb', '#60a5fa');
  const { t } = useI18n();
  const [requestedPath, setRequestedPath] = useState<string>('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setRequestedPath(window.location.pathname || '');
    }
  }, []);

  const suggestions = useMemo(
    () => (requestedPath && requestedPath !== '/404' ? suggestRouteMatches(requestedPath, t) : []),
    [requestedPath, t],
  );

  const primarySuggestion =
    suggestions.length > 0 &&
    (suggestions[0].reason === 'missing-main' ||
      suggestions[0].reason === 'alias' ||
      suggestions[0].reason === 'pdf-subtool')
      ? suggestions[0]
      : null;

  const secondarySuggestions = primarySuggestion ? suggestions.slice(1) : suggestions;

  const searchHits = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    return searchCatalog(trimmed, t).slice(0, 8);
  }, [query, t]);

  return (
    <div className={styles.page} data-ds="v2">
      <PageHead
        title={t('notFound.pageTitle')}
        description={t('notFound.leadGeneric')}
        path="/404"
        noIndex
      />

      <ToolHeader title="404" titleAsSpan showExperienceMode={false} />

      <main id="main-content" className={styles.main}>
        <section className={styles.heroCard} aria-labelledby="not-found-title">
          <span className={styles.eyebrow}>{t('notFound.eyebrow')}</span>
          <h1 id="not-found-title" className={styles.title}>
            {t('notFound.title')}
          </h1>
          <p className={styles.lead}>
            {requestedPath && requestedPath !== '/404'
              ? t('notFound.lead', { path: requestedPath })
              : t('notFound.leadGeneric')}
          </p>

          {primarySuggestion && (
            <div className={styles.suggestionBox}>
              <div className={styles.suggestionMeta}>
                <span className={styles.suggestionEyebrow}>{t('notFound.didYouMean')}</span>
                <strong className={styles.suggestionTitle}>{primarySuggestion.title}</strong>
                <span className={styles.suggestionPath}>
                  <code>{primarySuggestion.href}</code>
                  {primarySuggestion.reason === 'missing-main' && (
                    <span> · {t('notFound.missingMainHint')}</span>
                  )}
                </span>
              </div>
              {primarySuggestion.hardNavigation ? (
                <a href={mainSiteHref(primarySuggestion.href)} className={styles.primaryCta}>
                  {t('notFound.openSuggested', { tool: primarySuggestion.title })} &rarr;
                </a>
              ) : (
                <Link href={mainSiteHref(primarySuggestion.href)} className={styles.primaryCta}>
                  {t('notFound.openSuggested', { tool: primarySuggestion.title })} &rarr;
                </Link>
              )}
            </div>
          )}

          {secondarySuggestions.length > 0 && (
            <div className={styles.secondaryBlock}>
              <h2 className={styles.sectionHeading}>{t('notFound.otherMatches')}</h2>
              <ul className={styles.matchList}>
                {secondarySuggestions.map((item) => (
                  <li key={item.href}>
                    {item.hardNavigation ? (
                      <a href={mainSiteHref(item.href)} className={styles.matchLink}>
                        <span className={styles.matchTitle}>{item.title}</span>
                        <code className={styles.matchHref}>{item.href}</code>
                      </a>
                    ) : (
                      <Link href={mainSiteHref(item.href)} className={styles.matchLink}>
                        <span className={styles.matchTitle}>{item.title}</span>
                        <code className={styles.matchHref}>{item.href}</code>
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className={styles.searchSection}>
            <div className={styles.searchWrap}>
              <span className={styles.searchIcon} aria-hidden="true">
                <SearchIcon />
              </span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('notFound.searchPlaceholder')}
                aria-label={t('notFound.searchAria')}
                className={styles.searchInput}
                autoComplete="off"
                spellCheck={false}
              />
            </div>

            {query.trim().length > 0 && (
              searchHits.length > 0 ? (
                <ul className={styles.searchResults}>
                  {searchHits.map((hit) => {
                    const inner = (
                      <>
                        <span className={styles.hitIcon} aria-hidden="true">
                          {hit.kind === 'tool' && hit.toolIcon ? (
                            <ToolIcon name={hit.toolIcon} color="currentColor" size={16} />
                          ) : hit.kind === 'pdf' && hit.pdfIcon ? (
                            <PdfToolIcon name={hit.pdfIcon} color="currentColor" size={15} />
                          ) : null}
                        </span>
                        <span className={styles.hitText}>
                          <span className={styles.hitTitle}>{hit.title}</span>
                          <span className={styles.hitSubtitle}>{hit.subtitle}</span>
                        </span>
                        <code className={styles.matchHref}>{hit.href}</code>
                      </>
                    );
                    return (
                      <li key={hit.id}>
                        {hit.hardNavigation ? (
                          <a href={mainSiteHref(hit.href)} className={styles.hitLink}>
                            {inner}
                          </a>
                        ) : (
                          <Link href={mainSiteHref(hit.href)} className={styles.hitLink}>
                            {inner}
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className={styles.noHits}>{t('home.noResults', { query: query.trim() })}</p>
              )
            )}
          </div>

          <div className={styles.footerRow}>
            <Link href={mainSiteHref('/')} className={styles.homeBtn}>
              &larr; {t('notFound.backHome')}
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
