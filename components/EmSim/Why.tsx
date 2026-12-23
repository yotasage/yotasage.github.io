// The short lines of the EM simulation page (step M2.4d; the words in the word lists, the keys and topics in
// whyTopics.ts, the written record in whys.ts): quiet text under a control or a group of
// controls, "Name: line → theory". Always visible text (never only on hover); the bar's "?" button hides or shows all
// of them at once by the root's data-whys (CSS only, nothing re-renders). The link is a plain `#topic`: the page's
// hashchange loads the Theory chunk if needed and scrolls to the topic, and useReplayHighlight replays its highlight.
// Both components are memoised on string props, so a drag frame that renders their parent costs nothing here.

import React from 'react';

import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/EmSim.module.css';
import { topicTitle, whyLabel, whyText } from './emText';
import { WHY_TOPIC } from './whyTopics';

/** One line; `bare` leaves out the control's name (for a line right under its only control). */
export const Why = React.memo(function Why({ k, bare }: { k: string; bare?: boolean }) {
  const { t, locale } = useI18n();
  const topic = WHY_TOPIC.get(k);
  if (topic === undefined) throw new Error(`Unknown short line "${k}" on the EM simulation page.`);
  const label = whyLabel(k, locale);
  const text = whyText(k, locale);
  return (
    <span className={styles.why} data-why={k}>
      {!bare && <b className={styles.whyLabel}>{label}: </b>}
      {text}
      {topic && (
        <>
          {' '}
          <a href={`#${topic}`} className={styles.whyLink} data-why-link={k} aria-label={t('em.why.aria', { label, topic: topicTitle(topic, locale) })}>{t('em.why.link')}</a>
        </>
      )}
    </span>
  );
});

/** Several lines under a row of controls; `ks` is the keys separated by spaces (a string, so memo holds). */
export const Whys = React.memo(function Whys({ ks }: { ks: string }) {
  return (
    <div className={styles.whys}>
      {ks.split(' ').filter(Boolean).map((k) => <Why key={k} k={k} />)}
    </div>
  );
});
