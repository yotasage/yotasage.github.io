/**
 * V1d (D33; notes-V0.md §3): the Theory panel's frame, in the main chunk. A non-modal dialog drawn in the stage row over
 * the Results rail (at least 480 px wide, so it covers part of the stage and the chart stays in view beside it), with
 * Full width (covers the row) and ×; on a phone it covers the screen. The content (Theory.tsx with KaTeX and the
 * bibliography) is loaded on the first opening, so the page's first load stays inside B-JS. The focus goes to the
 * panel's title at once (Theory.tsx moves it to the topic asked for once it is drawn); Escape inside the panel or ×
 * closes it, and useTheoryPanel gives the focus back to what opened it. Not modal, so the focus is not trapped: the
 * chart and the rail stay in reach.
 */
import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';
import type { BibEntry } from '../../lib/bibtex';
import { useI18n } from '../../lib/ui/i18n';
import { IconMaximize, IconMinimize, IconX } from '../Plotter/PlotterIcons';
import s from '../../styles/InlShell.module.css';
import type TheoryComponent from './Theory';
import type { TheoryPanelState } from './useTheoryPanel';

function Loading() {
  const { t } = useI18n();
  return (
    <p className={s.theoryLoading} role="status" data-testid="inl-theory-loading">
      {t('inl.theory.loading')}
    </p>
  );
}

// With "module": "node16" TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
const Theory = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./Theory') as Promise<{ default: typeof TheoryComponent }>,
  { ssr: false, loading: () => <Loading /> },
);

export default function TheoryPanel({ panel, references }: { panel: TheoryPanelState; references: BibEntry[] }) {
  const { t } = useI18n();
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const asideRef = useRef<HTMLElement | null>(null);
  const { open, at, wide } = panel;

  // Each opening: the focus into the panel at once (its title), unless it is already inside (a contents link).
  useEffect(() => {
    if (open && !asideRef.current?.contains(document.activeElement)) titleRef.current?.focus({ preventScroll: true });
  }, [open, at.seq]);

  if (!open) return null;
  return (
    <aside
      ref={asideRef}
      className={s.theoryPanel}
      data-wide={wide ? '' : undefined}
      role="dialog"
      aria-modal="false"
      aria-labelledby="inl-theory-title"
      data-testid="inl-theory-panel"
      data-topic={at.topic ?? ''}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        panel.close();
      }}
    >
      <div className={s.theoryHead}>
        <h2 id="inl-theory-title" ref={titleRef} tabIndex={-1} className={s.theoryTitle}>
          {t('inl.th.title')}
        </h2>
        <button type="button" className={`${s.titleBtn} ${s.hideOnPhone}`} data-testid="inl-theory-full" aria-pressed={wide} aria-label={t('inl.theory.wide')} title={t(wide ? 'inl.theory.narrow' : 'inl.theory.wide')} onClick={() => panel.setWide(!wide)}>
          {wide ? <IconMinimize /> : <IconMaximize />}
        </button>
        <button type="button" className={s.titleBtn} data-testid="inl-theory-close" aria-label={t('inl.theory.close')} title={`${t('inl.theory.close')} (Esc)`} onClick={panel.close}>
          <IconX />
        </button>
      </div>
      <div className={s.theoryBody} data-theory-body="" data-testid="inl-theory-body">
        <Theory references={references} at={at.topic} seq={at.seq} />
      </div>
    </aside>
  );
}
