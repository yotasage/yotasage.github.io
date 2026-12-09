// FFT U7 (owner's D40; design.md §3 "Theory"): the Theory tab's view, a full-width panel of the page under the title bar
// (on a phone under the top bar): "Back to the analyzer" over the scrolling theory and references (./TheoryPanel.tsx),
// in the page's `main` while it shows (U7b).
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

type NextRouter = { asPath: string; beforePopState(cb: (state: { as: string }) => boolean): void };
let popHeld = false;

/** The Theory tab's panel: "Back to the analyzer" over the scrolling theory and references. */
export default function TheoryView({ references, metrics, theory, onBack }: TheoryViewProps) {
  const { t } = useI18n();
  const bodyRef = useRef<HTMLDivElement>(null);
  const { at, nonce } = theory;
  useEffect(() => {
    if (at === null) bodyRef.current?.scrollTo({ top: 0 });
  }, [at, nonce]);
  // U7b: the browser's Back or Forward between entries of this page that differ by their hash only (#theory, a part,
  // a citation's #ref-…, the analyzer's none) is the page's own (theoryTab.tsx's hashchange): Next.js's router would
  // write its own address of the entry over it ("/fft/main" without the hash) and the Theory would not open. Held from
  // the first opening on (no hash entry exists before); window.next, so next/router stays off the first load.
  useEffect(() => {
    const router = (window as unknown as { next?: { router?: NextRouter } }).next?.router;
    if (popHeld || !router) return;
    popHeld = true;
    router.beforePopState((st) => st.as.split('#')[0] !== router.asPath.split('#')[0]);
  }, []);
  return (
    <div
      id="fft-ws-panel-theory"
      role="tabpanel"
      aria-labelledby="fft-ws-tab-theory"
      className={`${shell.theory} ds-no-print`}
      data-testid="fft-theory"
      data-at={at ?? ''}
    >
      {/* U7b (BL315): the page's main landmark while Theory shows, named by the title (the analyzer's <main> under it is
          inert and hidden, so out of the accessibility tree); the skip link focuses its text. */}
      <main id="fft-theory-main" className={shell.theorySection} aria-labelledby="fft-theory-title" data-testid="fft-theory-main">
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
      </main>
    </div>
  );
}
