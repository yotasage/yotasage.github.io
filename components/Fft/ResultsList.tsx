// FFT U1c-2b: Results as one narrow list of rows (label, value, unit; design.md §3). U4b-1 (D35, P1): the results rail;
// every figure has one row: the six headline figures (SNR, SINAD, ENOB, SFDR, THD and f₀, with the coherence line
// that points at the coherence home in Record, U4c-1) come first under their heading, then the rest of the figures of merit, each with its
// sub-line, its convention in words as the tooltip and its "i" (U1c-3b: the Theory panel at the metric's part). The
// plot's chips point at these rows (PlotChips: the same value, a click opens the row and flashes it). Fits 200 px in
// English and Norwegian: a label wraps at its spaces, a value that does not fit beside it goes under it, nothing is cut.
// U4b-2 (D36, P59): the cycles in the record M are the "Cycles in record (M)" row's alone (the f₀ row's coherence line
// says coherent or not, without M), and HD2 and HD3 are the dock's Harmonics table's (every harmonic is there), so
// the rail leaves the "HD2 / HD3" row out; the results exports keep both.
import type { ReactNode } from 'react';
import type { AnalysisResult, MetricValue } from '../../lib/fft/types';
import { conventionWords, type Words } from '../../lib/fft/resultsWords';
import { useI18n } from '../../lib/ui/i18n';
import { coherenceKey } from './setup/CoherenceBox';
import styles from '../../styles/Fft.module.css';
import r from '../../styles/FftPanels.module.css';

export interface ResultsListProps {
  result: AnalysisResult;
  /** U1c-3b: a metric's "i": the Theory panel opens at its part; `opener` gets the focus back when it closes. */
  onInfo: (metricId: string, opener: HTMLElement) => void;
  /** U4c-1 (D37): the coherence line under f₀ opens and flashes the coherence home in Record. */
  onShowCoherence?: () => void;
}

/** The headline figures in the rail's order (design.md §3; the chips follow it). */
export const HEADLINE_METRICS = ['M-SNR', 'M-SNDR', 'M-ENOB', 'M-SFDR', 'M-THD', 'M-FUND'] as const;
const HEADLINE = new Set<string>(HEADLINE_METRICS);
/** Figures whose home is elsewhere on the page (D36): HD2 and HD3 in the dock's Harmonics table. Exports keep them. */
const NOT_IN_RAIL = new Set<string>(['M-HD2']);

function Row({ id, headline, label, value, unit, sub, info, title, children }: {
  id: string;
  headline?: boolean;
  title?: string;
  label: string;
  value: string;
  unit?: string;
  sub?: string;
  info?: (opener: HTMLElement) => void;
  children?: ReactNode;
}) {
  return (
    <li className={r.row} data-testid="fft-result-row" data-metric={id} data-headline={headline ? '1' : undefined} title={title || undefined}>
      <span className={r.label} data-part="label">
        {label}
        {info && (
          <button type="button" className={styles.infoBtn} aria-label={`Formula and convention for ${label}`} aria-haspopup="dialog" onClick={(e) => info(e.currentTarget)}>
            i
          </button>
        )}
      </span>
      <span className={r.value} data-part="value">
        {value}
        {unit ? <span className={r.unit}>{unit}</span> : null}
      </span>
      {sub ? <span className={r.sub}>{sub}</span> : null}
      {children}
    </li>
  );
}

export default function ResultsList({ result, onInfo, onShowCoherence }: ResultsListProps) {
  const { t } = useI18n();
  // U4c-1 (P2, D37): the coherence line is a pointer to the coherence home in Record, with exactly its words (M is
  // the Cycles row's, D36); a click opens Data & Setup and the Record section and flashes the home.
  const coherenceText = t(coherenceKey(result.tone.isCoherent));
  const cohCls = result.tone.isCoherent ? styles.statusGood : styles.statusWarn;
  const row = (m: MetricValue, headline: boolean) => (
    <Row key={m.id} id={m.id} headline={headline} label={m.label} value={m.formatted} unit={m.unit} sub={m.secondary} title={conventionWords(m, t as Words)} info={(el) => onInfo(m.id, el)}>
      {m.id === 'M-FUND' &&
        (onShowCoherence ? (
          <button
            type="button"
            className={`${r.subBtn} ${cohCls}`}
            onClick={onShowCoherence}
            aria-label={`${coherenceText}. ${t('fft.kpi.coherentOpen')}`}
            title={`${coherenceText} — ${t('fft.kpi.coherentOpen')}`}
            data-testid="fft-coherence-badge"
          >
            {coherenceText}
          </button>
        ) : (
          <span className={`${r.sub} ${cohCls}`}>{coherenceText}</span>
        ))}
    </Row>
  );
  const byId = new Map(result.metrics.map((m) => [m.id, m]));
  const head = HEADLINE_METRICS.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  const rest = result.metrics.filter((m) => !HEADLINE.has(m.id) && !NOT_IN_RAIL.has(m.id));

  return (
    <div className={r.section} data-testid="fft-results-list">
      <h3 className={r.secHead}>{t('fft.results.headline')}</h3>
      <ul className={r.list} aria-label={t('fft.results.headline')}>
        {head.map((m) => row(m, true))}
      </ul>
      <h3 className={r.secHead}>{t('fft.results.all')}</h3>
      <ul className={r.list} aria-label={t('fft.results.all')}>
        {rest.map((m) => row(m, false))}
      </ul>
    </div>
  );
}
