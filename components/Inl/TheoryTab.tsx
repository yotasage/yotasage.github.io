/**
 * P3 (D49, R18; replaces V1d's TheoryPanel.tsx): the Theory tab's frame, in the main chunk. A full-width view over the
 * analyser's place under the title bar (the analyser stays laid out under it, hidden and inert, InlTool.tsx), scrolling
 * on its own: "← Back to the analyser", the title, then the theory (Theory.tsx with KaTeX and the bibliography, the part
 * `theory` loaded when the tab first opens, its wait shown after 150 ms; never fetched on idle). Theory.tsx lays out
 * the sticky contents list and the text column (at most 760 px) and moves to the topic asked for; this frame focuses
 * the title when the tab opens at its top from a link, a hash or a session (the tabs keep the focus on the tab). The
 * view holds the page's `main` while it shows.
 */
import { useEffect, useRef } from 'react';
import type { BibEntry } from '../../lib/bibtex';
import { useI18n } from '../../lib/ui/i18n';
import css from '../../styles/InlTheory.module.css';
import { part, PartLoading, usePart } from './lazyPart';
import type TheoryComponent from './Theory';
import type { TheoryTabState } from './useTheoryTab';

// @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
const THEORY = part('theory', () => import('./Theory') as Promise<{ default: typeof TheoryComponent }>, false);

export default function TheoryTab({ tab, references }: { tab: TheoryTabState; references: BibEntry[] }) {
  const { t } = useI18n();
  const on = tab.ws === 'theory';
  const th = usePart(THEORY, on);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const viewRef = useRef<HTMLElement | null>(null);
  const { at } = tab;
  const loaded = !!th.mod;

  // Each opening at the top from a link, a hash or a session: the focus on the title; a topic asked for before the
  // theory has loaded holds the focus on the title until Theory.tsx moves it to the topic's heading.
  useEffect(() => {
    if (!on || !at.focus) return;
    if (!at.topic) {
      if (viewRef.current) viewRef.current.scrollTop = 0;
      titleRef.current?.focus({ preventScroll: true });
    } else if (!loaded) titleRef.current?.focus({ preventScroll: true });
  }, [on, at.seq, at.topic, at.focus, loaded]);

  if (!on) return null;
  const head = (
    <div className={css.head}>
      <button type="button" className={css.back} onClick={tab.back} data-testid="inl-theory-back">
        {t('inl.ws.back')}
      </button>
      <h2 id="inl-theory-title" ref={titleRef} tabIndex={-1} className={css.title}>
        {t('inl.th.title')}
      </h2>
    </div>
  );
  return (
    <main
      ref={viewRef}
      className={css.view}
      aria-labelledby="inl-theory-title"
      data-testid="inl-theory-view"
      data-theory-body=""
      data-topic={at.topic ?? ''}
      data-part={at.part ?? undefined}
    >
      {/* The page's main landmark while Theory shows (the analyser's `main` is hidden and inert under it); K8 (BL410): the
          tab panel inside it, so its name is not content outside a landmark. */}
      <div id="inl-ws-panel-theory" role="tabpanel" aria-labelledby="inl-ws-tab-theory">
        {th.mod ? (
          <th.mod.default references={references} at={at.topic} part={at.part} seq={at.seq} focus={at.focus} head={head} />
        ) : (
          <div className={css.waiting}>
            {head}
            <PartLoading name="theory" failed={th.failed} />
          </div>
        )}
      </div>
    </main>
  );
}
