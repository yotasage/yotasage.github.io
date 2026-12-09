// FFT U7 (owner's D40; design.md §3 "Theory"): the Theory tab's view, a full-width panel of the page under the title bar
// (on a phone under the top bar): "Back to the analyzer" over the scrolling theory and references (./TheoryPanel.tsx).
// Loaded on first use with its content (./lazy.tsx); the tab's state and ways in and out are ./theoryTab.tsx.
import { useEffect, useRef } from 'react';
import type { BibEntry } from '../../lib/bibtex';
import type { MetricValue } from '../../lib/fft/types';
import { useI18n } from '../../lib/ui/i18n';
import shell from '../../styles/FftShell.module.css';
import TheoryPanel from './TheoryPanel';
import type { TheoryAt } from './theoryTab';

export interface TheoryViewProps {
  references: BibEntry[];
  metrics: readonly MetricValue[];
  theory: TheoryAt;
  onBack: () => void;
}

/** The Theory tab's panel: "Back to the analyzer" over the scrolling theory and references. */
export default function TheoryView({ references, metrics, theory, onBack }: TheoryViewProps) {
  const { t } = useI18n();
  const bodyRef = useRef<HTMLDivElement>(null);
  const { at, nonce } = theory;
  useEffect(() => {
    if (at === null) bodyRef.current?.scrollTo({ top: 0 });
  }, [at, nonce]);
  return (
    <div
      id="fft-ws-panel-theory"
      role="tabpanel"
      aria-labelledby="fft-ws-tab-theory"
      className={`${shell.theory} ds-no-print`}
      data-testid="fft-theory"
      data-at={at ?? ''}
    >
      {/* A landmark named by the title, so the view's every part is in one (axe region). */}
      <section className={shell.theorySection} aria-labelledby="fft-theory-title">
      <div className={shell.theoryHead}>
        <div className={shell.theoryMeasure}>
          <a
            href="#main-content"
            className={shell.theoryBack}
            data-testid="fft-theory-back"
            onClick={(e) => {
              e.preventDefault();
              onBack();
            }}
          >
            {t('fft.theory.back')}
          </a>
        </div>
      </div>
      <div ref={bodyRef} className={shell.theoryBody} data-testid="fft-theory-body">
        <div className={shell.theoryMeasure}>
          <h2 id="fft-theory-title" className={shell.theoryTitle}>{t('fft.theory.title')}</h2>
          <TheoryPanel references={references} metrics={metrics} at={at} nonce={nonce} />
        </div>
      </div>
      </section>
    </div>
  );
}
