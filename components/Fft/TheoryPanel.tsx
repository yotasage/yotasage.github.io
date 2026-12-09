// FFT U1c-3b (D22, P47): the theory and references as the Theory's content (U7, D40: the Theory tab's view, TheoryView.tsx, which loads it),
// loaded on first use (./lazy.tsx, P2). Section 2 holds each figure of the analysis shown with its description, formula,
// convention and source: a metric's "i" or `#fft-theory-m-<id>` opens the tab there (`at`, the metric's id), scrolls it
// into view and gives its heading the focus (U4b-1: the convention in words, lib/fft/resultsWords.ts, not the exports'
// code); without `at` the focus stays where it is (the tab). KaTeX MathML; citations through the
// IEEE `Bibliography` from getStaticProps (pages/fft/main.tsx). U6a-2 (P41): every word is in lib/ui/i18n/fftTheory.ts
// and fftTheoryMetrics.ts (EN and NB); a sentence holding formulas or citations has `{name}` places that `fill` puts
// them in, and the citations are made in this code's order, so they are numbered the same in both languages. Formulas
// stay TeX; a `\text{}` that is a word (linear, cubic) comes from the words, one that is a symbol (P_sig, SNDR) stays.
import { Fragment, useEffect, type ReactNode } from 'react';
import KatexSpan from '../KatexSpan';
import Bibliography from '../Bibliography';
import type { BibEntry } from '../../lib/bibtex';
import type { MetricValue } from '../../lib/fft/types';
import { useI18n } from '../../lib/ui/i18n';
import { conventionWords, metricDescription, metricText, type Words } from '../../lib/fft/resultsWords';
import styles from '../../styles/Fft.module.css';
import '../../lib/ui/i18nRegister/fftTheory';
import { theoryPartId } from './theoryTab';

export interface TheoryPanelProps {
  references: BibEntry[];
  /** The figures of the analysis shown (none before the first result). */
  metrics: readonly MetricValue[];
  /** The metric whose part is brought into view, or null for the top. */
  at: string | null;
  /** Changes on every opening, so the same "i" twice scrolls again. */
  nonce: number;
}


/** A sentence of the words with its `{name}` places filled by nodes (inline formulas, citations). */
function fill(text: string, parts: Record<string, ReactNode>): ReactNode[] {
  return text.split(/\{(\w+)\}/).map((piece, i) => (i % 2 ? <Fragment key={i}>{parts[piece] ?? `{${piece}}`}</Fragment> : piece));
}

export default function TheoryPanel({ references, metrics, at, nonce }: TheoryPanelProps) {
  const { t } = useI18n();
  const say = t as Words;
  const bib = new Bibliography(references);
  const known = new Set(references.map((r) => r.key));

  // U7: an address naming a part can come before the first analysis; its part is found once the figures are in.
  const has = metrics.length > 0;
  useEffect(() => {
    if (at === null) return;
    const part = document.getElementById(theoryPartId(at));
    if (!part) return;
    part.scrollIntoView({ block: 'start' });
    part.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true });
  }, [at, nonce, has]);

  return (
    <div data-testid="fft-theory-content">
      <p className={styles.cardSub}>{t('fft.theory.subtitle')}</p>

      <div className={styles.theorySection}>
        <h2>{t('fft.theory.s1Title')}</h2>
        <p>{t('fft.theory.s1Body')}</p>
        <div className={styles.formulaBox} tabIndex={0}>
          <KatexSpan
            text={String.raw`S_2 = \sum_{n=0}^{N-1} w[n]^2,\qquad P[k] = \frac{c_k}{N S_2}\left|\sum_{n=0}^{N-1} w[n] x[n] e^{-j 2\pi k n / N}\right|^2`}
            displayMode
          />
        </div>
        <p>
          {fill(t('fft.theory.s1Note'), {
            ck1: <KatexSpan text="c_k = 1" />,
            k0: <KatexSpan text="k=0" />,
            kNyq: <KatexSpan text="k=N/2" />,
            n: <KatexSpan text="N" />,
            ck2: <KatexSpan text="c_k = 2" />,
            parseval: <KatexSpan text={String.raw`\sum_k P[k] = \frac{1}{S_2}\sum_n w[n]^2 x[n]^2`} />,
            cites: <>{bib.cite('Harris1978')} {bib.cite('Welch1967')}</>,
          })}
        </p>
      </div>

      <div className={styles.theorySection}>
        <h2>{t('fft.theory.s2Title')}</h2>
        <p>
          {t('fft.theory.s2Body')} {bib.cite('IEEE1241')} {bib.cite('IEEE1057')}{' '}
          {bib.cite('KesterMT003')}
        </p>
        <div className={styles.formulaBox} tabIndex={0}>
          <KatexSpan
            text={String.raw`\text{SNDR} = 10\log_{10}\!\left(\frac{P_{\text{sig}}}{P_{\text{noise}} + P_{\text{harm}}}\right),\qquad \text{ENOB} = \frac{\text{SNDR} - 1.7609}{6.0206}`}
            displayMode
          />
        </div>
        <div className={styles.formulaBox} tabIndex={0}>
          <KatexSpan
            text={String.raw`\text{FoM}_W = \frac{P}{2^{\text{ENOB}}\cdot 2\,\text{BW}},\qquad \text{FoM}_S = \text{SNDR} + 10\log_{10}\!\left(\frac{\text{BW}}{P}\right)`}
            displayMode
          />
        </div>
        <p>
          {fill(t('fft.theory.fomNote'), {
            ds: <KatexSpan text="\Delta\Sigma" />,
            cites: <>{bib.cite('Walden1999')} {bib.cite('SchreierTemes2005')}</>,
          })}
        </p>
        {metrics.map((m) => (
          <section key={m.id} id={theoryPartId(m.id)} className={styles.theoryMetric} data-metric={m.id} aria-labelledby={`${theoryPartId(m.id)}-h`}>
            <h3 id={`${theoryPartId(m.id)}-h`} tabIndex={-1}>{metricText(m, say).label}</h3>
            <p>{metricDescription(m, say)}</p>
            <div className={styles.formulaBox} tabIndex={0}>
              <KatexSpan text={m.formulaTex} displayMode />
            </div>
            {conventionWords(m, say) && (
              <div className={styles.convCell}>
                <strong>{t('fft.results.convention')}:</strong> {conventionWords(m, say)}
              </div>
            )}
            {m.referenceKey && (
              <div className={styles.convCell}>
                <strong>{t('fft.results.reference')}:</strong> {known.has(m.referenceKey) ? bib.cite(m.referenceKey) : m.referenceKey}
              </div>
            )}
          </section>
        ))}
      </div>

      <div className={styles.theorySection}>
        <h2>{t('fft.theory.s3Title')}</h2>
        <p>
          {t('fft.theory.s3Body')} {bib.cite('Harris1978')} {bib.cite('AN9675')} {t('fft.theory.s3Tab')}
        </p>
        <div className={styles.tableScroll} tabIndex={0} role="group" aria-label={t('fft.theory.s3Title')} data-testid="fft-theory-windows">
          <table className={`${styles.table} ${styles.stackTable}`} data-wrap="">
            <thead>
              <tr>
                <th>{t('fft.theory.th.window')}</th>
                <th className={styles.numHead}>{t('fft.theory.th.gain')}</th>
                <th className={styles.numHead}>{t('fft.theory.th.enbw')}</th>
                <th className={styles.numHead}>{t('fft.theory.th.sidelobe')}</th>
                <th className={styles.numHead}>{t('fft.theory.th.scallop')}</th>
              </tr>
            </thead>
            <tbody>
              {WINDOWS.map(([id, cg, enbw, side, scallop]) => (
                <tr key={id}>
                  <td data-head="">{t(`fft.theory.w.${id}`)}</td>
                  <td className={styles.numCell} data-label={t('fft.theory.th.gain')}>{cg}</td>
                  <td className={styles.numCell} data-label={t('fft.theory.th.enbw')}>{enbw}</td>
                  <td className={styles.numCell} data-label={t('fft.theory.th.sidelobe')}>{side}</td>
                  <td className={styles.numCell} data-label={t('fft.theory.th.scallop')}>{scallop}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className={styles.theorySection}>
        <h2>{t('fft.theory.s4Title')}</h2>
        <p>{t('fft.theory.s4Body')}</p>
        <div className={styles.formulaBox} tabIndex={0}>
          <KatexSpan
            text={String.raw`|e_{\text{${t('fft.theory.tex.linear')}}}| \le \frac{h^2}{8}\max|x''(t)|,\qquad |e_{\text{${t('fft.theory.tex.cubic')}}}| \le \frac{5\,h^4}{384}\max|x^{(4)}(t)|`}
            displayMode
          />
        </div>
      </div>

      <div className={styles.theorySection}>
        <h2>{t('fft.theory.refsTitle')}</h2>
        {bib.list()}
      </div>
    </div>
  );
}

/** Harris (1978) Table 1's figures for the windows the analyzer offers: the window (its name is `fft.theory.w.<id>`),
 *  coherent gain, ENBW (bins), highest sidelobe, scalloping loss. */
const WINDOWS: readonly (readonly [string, string, string, string, string])[] = [
  ['rectangular', '1.000', '1.000', '−13.3 dB', '3.92 dB'],
  ['hann', '0.500', '1.500', '−31.5 dB', '1.42 dB'],
  ['blackman', '0.420', '1.727', '−58.1 dB', '1.10 dB'],
  ['blackman-harris', '0.359', '2.004', '−92.0 dB', '0.83 dB'],
  ['nuttall', '0.356', '2.021', '−98.1 dB', '0.82 dB'],
  ['flattop', '0.216', '3.770', '−93.0 dB', '0.01 dB'],
];
