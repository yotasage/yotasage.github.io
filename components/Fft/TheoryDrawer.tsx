// FFT U1c-3b (D22, P47; design.md §3 "Theory panel"): the Theory panel's frame, a drawer over the Results pane
// (FftShell's `panel`), opened from the title bar's Theory button and from each metric's "i". Not modal: the numbers
// stay in reach while it is open, so the focus is not trapped (P39's useDialogFocus is for the modal dialogs); Escape
// inside it or its × closes it, and FftTool gives the focus back to what opened it. "Full width" widens it over the
// whole row and is kept while the page is open. Its content (./TheoryPanel.tsx) loads on first use (P2).
import { useEffect, useRef } from 'react';
import type { BibEntry } from '../../lib/bibtex';
import type { MetricValue } from '../../lib/fft/types';
import { useI18n } from '../../lib/ui/i18n';
import shell from '../../styles/FftShell.module.css';
import { IconMaximize, IconMinimize, IconX } from '../Plotter/PlotterIcons';
import { TheoryPanel } from './lazy';

export interface TheoryDrawerProps {
  references: BibEntry[];
  metrics: readonly MetricValue[];
  /** The metric whose part is shown (its "i"), or null (the title bar). */
  at: string | null;
  nonce: number;
  wide: boolean;
  onWide: (wide: boolean) => void;
  onClose: () => void;
}

export default function TheoryDrawer({ references, metrics, at, nonce, wide, onWide, onClose }: TheoryDrawerProps) {
  const { t } = useI18n();
  const asideRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  // Each opening: from the title bar the top of the panel. The focus goes inside at once (the title), so Escape
  // works while the content still loads; a metric's part, once drawn, takes it itself (its effect runs first when
  // the content is already loaded, so the title only takes it when nothing in the panel has it).
  useEffect(() => {
    if (at === null) bodyRef.current?.scrollTo({ top: 0 });
    if (at === null || !asideRef.current?.contains(document.activeElement)) titleRef.current?.focus({ preventScroll: true });
  }, [at, nonce]);
  const wideLabel = wide ? t('fft.theory.narrow') : t('fft.theory.wide');
  return (
    <aside
      ref={asideRef}
      id="fft-theory"
      className={`${shell.theory} ds-no-print`}
      role="dialog"
      aria-modal="false"
      aria-labelledby="fft-theory-title"
      data-testid="fft-theory"
      data-wide={wide ? '' : undefined}
      data-at={at ?? ''}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
      }}
    >
      <div className={shell.theoryHead}>
        <h2 id="fft-theory-title" ref={titleRef} tabIndex={-1} className={shell.theoryTitle}>{t('fft.theory.title')}</h2>
        <button type="button" className={shell.titleBtn} data-testid="fft-theory-wide" aria-pressed={wide} aria-label={t('fft.theory.wide')} title={wideLabel} onClick={() => onWide(!wide)}>
          {wide ? <IconMinimize /> : <IconMaximize />}
        </button>
        <button type="button" className={shell.titleBtn} data-testid="fft-theory-close" aria-label={t('fft.theory.close')} title={`${t('fft.theory.close')} (Esc)`} onClick={onClose}>
          <IconX />
        </button>
      </div>
      <div ref={bodyRef} className={shell.theoryBody} data-testid="fft-theory-body">
        <div className={shell.theoryMeasure}>
          <TheoryPanel references={references} metrics={metrics} at={at} nonce={nonce} />
        </div>
      </div>
    </aside>
  );
}
