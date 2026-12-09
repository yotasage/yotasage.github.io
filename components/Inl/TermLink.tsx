/**
 * L14a: a term in a short line on the page (a tile's label, a hint) as a link to its theory topic. V1d (D33): following
 * it opens the Theory panel at that topic; P3 (D49): the Theory tab (useTheoryTab.ts catches the click). The text stays the term itself,
 * dotted underlined.
 */
import type { ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import css from '../../styles/InlTheory.module.css';
import { theoryHref, type TheoryTopic } from './theoryTopics';

export default function TermLink({ topic, children, about = false }: { topic: TheoryTopic; children?: ReactNode; about?: boolean }) {
  const { t } = useI18n();
  const name = t(`inl.th.short.${topic}`);
  return (
    <a href={theoryHref(topic)} className={about ? css.about : css.term} data-testid="inl-theory-link" data-topic={topic} title={t('inl.th.topicLink', { topic: name })}>
      {about ? t('inl.th.about', { topic: name }) : children}
    </a>
  );
}
