// The old address /python/main on yotasage.github.io (docs/python/move.md M5 and M6, PM4). The playground lives at
// https://python.yotasage.com/python/main, built from this repository with NEXT_PUBLIC_PYTHON_STANDALONE=1. This page
// unregisters the old playground's service worker (/python/coi-sw.js, scope /python/), says that the playground has
// moved and that files and settings start empty there, and then forwards the visitor, keeping the query (?net=) and
// the hash. The button stays for when forwarding does not happen. No files are exported (owner, 2026-12-14).
import { useEffect, useState } from 'react';

import '../../lib/ui/i18nRegister/pythonMove';
import { useI18n } from '../../lib/ui/i18n';
import { PYTHON_ORIGIN } from '../../lib/ui/standalone';
import { useDesignSystemPage } from '../../lib/ui/theme';
import styles from '../../styles/NotFound.module.css';
import ToolHeader from '../UI/ToolHeader';

export const PYTHON_NEW_URL = `${PYTHON_ORIGIN}/python/main`;

/** Forwarding waits at most this long for the service worker to be unregistered. */
const UNREGISTER_WAIT_MS = 3000;

/** Unregisters every service worker registration whose scope is /python/ on this origin. */
async function unregisterOldServiceWorker(): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.serviceWorker?.getRegistrations) return;
  const regs = await navigator.serviceWorker.getRegistrations();
  await Promise.all(
    regs
      .filter((r) => new URL(r.scope).pathname === '/python/')
      .map((r) => r.unregister().catch(() => false)),
  );
}

export default function PythonMoved() {
  useDesignSystemPage('#2563eb', '#60a5fa');
  const { t } = useI18n();
  const [href, setHref] = useState(PYTHON_NEW_URL);

  useEffect(() => {
    const target = `${PYTHON_NEW_URL}${window.location.search}${window.location.hash}`;
    setHref(target);
    let gone = false;
    const go = () => {
      if (gone) return;
      gone = true;
      window.location.replace(target);
    };
    const timer = window.setTimeout(go, UNREGISTER_WAIT_MS);
    unregisterOldServiceWorker().then(go, go);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <div className={styles.page} data-ds="v2">
      <ToolHeader title={t('python.title')} titleAsSpan showExperienceMode={false} />
      <main id="main-content" className={styles.main}>
        <section className={styles.heroCard} aria-labelledby="python-moved-title" data-testid="python-moved">
          <span className={styles.eyebrow}>{t('python.moved.eyebrow')}</span>
          <h1 id="python-moved-title" className={styles.title}>
            {t('python.moved.title')}
          </h1>
          <p className={styles.lead}>{t('python.moved.lead')}</p>
          <p className={styles.lead}>{t('python.moved.empty')}</p>
          <div className={styles.suggestionBox}>
            <div className={styles.suggestionMeta}>
              <span className={styles.suggestionEyebrow} role="status">
                {t('python.moved.going')}
              </span>
              <span className={styles.suggestionPath}>
                <code>python.yotasage.com/python/main</code>
              </span>
            </div>
            <a href={href} className={styles.primaryCta} data-testid="python-moved-link">
              {t('python.moved.link')}
            </a>
          </div>
          <p className={styles.lead}>{t('python.moved.manual')}</p>
        </section>
      </main>
    </div>
  );
}
