// FFT U1c-3b (D22, P47): the theory and references as the Theory panel's content (it was the Theory workspace), loaded
// on first use (./lazy.tsx, P2). Section 2 holds each figure of the analysis shown with its description, formula,
// convention and source: a metric's "i" opens the panel there (`at`, the metric's id), scrolls it into view and gives
// its heading the focus (U4b-1: the convention in words, lib/fft/resultsWords.ts, not the exports' code); without `at` the frame's title has it (TheoryDrawer.tsx). KaTeX MathML; citations through the
// IEEE `Bibliography` from getStaticProps (pages/fft/main.tsx). The words are today's (translation is U6's).
import { useEffect } from 'react';
import KatexSpan from '../KatexSpan';
import Bibliography from '../Bibliography';
import type { BibEntry } from '../../lib/bibtex';
import type { MetricValue } from '../../lib/fft/types';
import { useI18n } from '../../lib/ui/i18n';
import { conventionWords, type Words } from '../../lib/fft/resultsWords';
import styles from '../../styles/Fft.module.css';
import '../../lib/ui/i18nRegister/fftTheory';

export interface TheoryPanelProps {
  references: BibEntry[];
  /** The figures of the analysis shown (none before the first result). */
  metrics: readonly MetricValue[];
  /** The metric whose part is brought into view, or null for the top. */
  at: string | null;
  /** Changes on every opening, so the same "i" twice scrolls again. */
  nonce: number;
}

/** The element id of a metric's part in the panel. */
export const theoryPartId = (metricId: string) => `fft-theory-m-${metricId}`;

export default function TheoryPanel({ references, metrics, at, nonce }: TheoryPanelProps) {
  const { t } = useI18n();
  const bib = new Bibliography(references);
  const known = new Set(references.map((r) => r.key));

  useEffect(() => {
    if (at === null) return;
    const part = document.getElementById(theoryPartId(at));
    if (!part) return;
    part.scrollIntoView({ block: 'start' });
    part.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true });
  }, [at, nonce]);

  return (
    <div data-testid="fft-theory-content">
      <p className={styles.cardSub}>{t('fft.theory.subtitle')}</p>

      <div className={styles.theorySection}>
        <h2>{t('fft.theory.s1Title')}</h2>
        <p>{t('fft.theory.s1Body')}</p>
        <div className={styles.formulaBox}>
          <KatexSpan
            text={String.raw`S_2 = \sum_{n=0}^{N-1} w[n]^2,\qquad P[k] = \frac{c_k}{N S_2}\left|\sum_{n=0}^{N-1} w[n] x[n] e^{-j 2\pi k n / N}\right|^2`}
            displayMode
          />
        </div>
        <p>
          Here <KatexSpan text="c_k = 1" /> for DC (<KatexSpan text="k=0" />) and Nyquist (
          <KatexSpan text="k=N/2" /> when <KatexSpan text="N" /> is even), and{' '}
          <KatexSpan text="c_k = 2" /> for all interior bins. By Parseval&apos;s theorem,{' '}
          <KatexSpan text={String.raw`\sum_k P[k] = \frac{1}{S_2}\sum_n w[n]^2 x[n]^2`} />, so
          every tone, harmonic, and noise integral sums linearly in power without double-counting
          scaling factors {bib.cite('Harris1978')} {bib.cite('Welch1967')}.
        </p>
      </div>

      <div className={styles.theorySection}>
        <h2>{t('fft.theory.s2Title')}</h2>
        <p>
          {t('fft.theory.s2Body')} {bib.cite('IEEE1241')} {bib.cite('IEEE1057')}{' '}
          {bib.cite('KesterMT003')}
        </p>
        <div className={styles.formulaBox}>
          <KatexSpan
            text={String.raw`\text{SNDR} = 10\log_{10}\!\left(\frac{P_{\text{sig}}}{P_{\text{noise}} + P_{\text{harm}}}\right),\qquad \text{ENOB} = \frac{\text{SNDR} - 1.7609}{6.0206}`}
            displayMode
          />
        </div>
        <div className={styles.formulaBox}>
          <KatexSpan
            text={String.raw`\text{FoM}_W = \frac{P}{2^{\text{ENOB}}\cdot 2\,\text{BW}},\qquad \text{FoM}_S = \text{SNDR} + 10\log_{10}\!\left(\frac{\text{BW}}{P}\right)`}
            displayMode
          />
        </div>
        <p>
          Walden and Schreier figures of merit allow apples-to-apples efficiency comparisons across
          Nyquist and oversampled <KatexSpan text="\Delta\Sigma" /> converters{' '}
          {bib.cite('Walden1999')} {bib.cite('SchreierTemes2005')}.
        </p>
        {metrics.map((m) => (
          <section key={m.id} id={theoryPartId(m.id)} className={styles.theoryMetric} data-metric={m.id} aria-labelledby={`${theoryPartId(m.id)}-h`}>
            <h3 id={`${theoryPartId(m.id)}-h`} tabIndex={-1}>{m.label}</h3>
            <p>{m.description}</p>
            <div className={styles.formulaBox}>
              <KatexSpan text={m.formulaTex} displayMode />
            </div>
            {conventionWords(m, t as Words) && (
              <div className={styles.convCell}>
                <strong>{t('fft.results.convention')}:</strong> {conventionWords(m, t as Words)}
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
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Window</th>
                <th className={styles.numHead}>Coherent gain</th>
                <th className={styles.numHead}>ENBW (bins)</th>
                <th className={styles.numHead}>Highest sidelobe</th>
                <th className={styles.numHead}>Scalloping loss</th>
              </tr>
            </thead>
            <tbody>
              {WINDOWS.map(([name, cg, enbw, side, scallop]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td className={styles.numCell}>{cg}</td>
                  <td className={styles.numCell}>{enbw}</td>
                  <td className={styles.numCell}>{side}</td>
                  <td className={styles.numCell}>{scallop}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className={styles.theorySection}>
        <h2>{t('fft.theory.s4Title')}</h2>
        <p>{t('fft.theory.s4Body')}</p>
        <div className={styles.formulaBox}>
          <KatexSpan
            text={String.raw`|e_{\text{linear}}| \le \frac{h^2}{8}\max|x''(t)|,\qquad |e_{\text{cubic}}| \le \frac{5\,h^4}{384}\max|x^{(4)}(t)|`}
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

/** Harris (1978) Table 1's figures for the windows the analyzer offers: name, coherent gain, ENBW (bins), highest
 *  sidelobe, scalloping loss. */
const WINDOWS: readonly (readonly [string, string, string, string, string])[] = [
  ['Rectangular', '1.000', '1.000', '−13.3 dB', '3.92 dB'],
  ['Hann', '0.500', '1.500', '−31.5 dB', '1.42 dB'],
  ['Blackman', '0.420', '1.727', '−58.1 dB', '1.10 dB'],
  ['4-term Blackman-Harris', '0.359', '2.004', '−92.0 dB', '0.83 dB'],
  ['4-term Nuttall', '0.356', '2.021', '−98.1 dB', '0.82 dB'],
  ['Flat-Top (ISO 18431)', '0.216', '3.770', '−93.0 dB', '0.01 dB'],
];
