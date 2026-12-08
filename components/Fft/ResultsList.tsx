// FFT U1c-2b: Results as one narrow list of rows (label, value, unit; design.md §3): the headline figures (the tiles
// that sat above the plot, with their sub-lines and the coherence line that opens Coherent setup), then every figure of
// merit with its "i" button (U1c-3b: it opens the Theory panel at the metric's part), at the values and precision the analysis formatted. Fits 200 px in English and Norwegian:
// a label wraps at its spaces, a value that does not fit beside it goes under it, nothing is cut.
import type { ReactNode } from 'react';
import type { AnalysisResult } from '../../lib/fft/types';
import { fmtCycles, fmtSi } from '../../lib/fft/format';
import { windowName } from '../../lib/fft/plot/spectrumY';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Fft.module.css';
import r from '../../styles/FftPanels.module.css';

export interface ResultsListProps {
  result: AnalysisResult;
  /** U1c-3b: a metric's "i": the Theory panel opens at its part; `opener` gets the focus back when it closes. */
  onInfo: (metricId: string, opener: HTMLElement) => void;
  /** Opens the "Coherent setup…" panel from the coherence line under Fundamental f₀ (BL227). */
  onOpenCoherent?: () => void;
}

function Row({ id, label, value, unit, sub, info, title, children }: {
  id: string;
  title?: string;
  label: string;
  value: string;
  unit?: string;
  sub?: string;
  info?: (opener: HTMLElement) => void;
  children?: ReactNode;
}) {
  return (
    <li className={r.row} data-testid="fft-result-row" data-metric={id} title={title}>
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

export default function ResultsList({ result, onInfo, onOpenCoherent }: ResultsListProps) {
  const { t } = useI18n();
  const byId = new Map(result.metrics.map((m) => [m.id, m]));
  const head = (id: string, label: string, sub: string | undefined) => {
    const m = byId.get(id);
    return <Row key={id} id={`head-${id}`} label={label} value={m ? m.formatted : '—'} unit={m?.unit} sub={sub || undefined} />;
  };
  const sfdr = byId.get('M-SFDR');
  const coherenceText = result.tone.isCoherent
    ? `${t('fft.kpi.coherent')} · M=${fmtCycles(result.tone.cycles, true)}`
    : `${t('fft.kpi.nonCoherent')} · ${fmtCycles(result.tone.cycles, false)} cyc`;
  const cohCls = result.tone.isCoherent ? styles.statusGood : styles.statusWarn;

  return (
    <div className={r.section} data-testid="fft-results-list">
      <h3 className={r.secHead}>{t('fft.results.headline')}</h3>
      <ul className={r.list} aria-label={t('fft.results.headline')}>
        {head('M-SNDR', 'SNDR / SINAD', windowName(result))}
        {head('M-ENOB', 'ENOB', byId.get('M-ENOB')?.convention)}
        {head('M-SFDR', 'SFDR', result.worstSpur ? `${result.worstSpur.label} @ ${fmtSi(result.worstSpur.freqHz, 'Hz', 4)}` : sfdr?.secondary)}
        {head('M-THD', 'THD', byId.get('M-THD')?.secondary)}
        {head('M-SNR', 'SNR', byId.get('M-SNR')?.convention)}
        <Row id="head-f0" label="Fundamental f₀" value={fmtSi(result.tone.refinedFreqHz, 'Hz', 5)}>
          {onOpenCoherent ? (
            <button
              type="button"
              className={`${r.subBtn} ${cohCls}`}
              onClick={onOpenCoherent}
              aria-haspopup="dialog"
              aria-label={`${coherenceText}. ${t('fft.kpi.coherentOpen')}`}
              title={`${coherenceText} — ${t('fft.kpi.coherentOpen')}`}
              data-testid="fft-coherence-badge"
            >
              {coherenceText}
            </button>
          ) : (
            <span className={`${r.sub} ${cohCls}`}>{coherenceText}</span>
          )}
        </Row>
      </ul>
      <h3 className={r.secHead}>{t('fft.results.all')}</h3>
      <ul className={r.list} aria-label={t('fft.results.all')}>
        {result.metrics.map((m) => (
          <Row key={m.id} id={m.id} label={m.label} value={m.formatted} unit={m.unit} sub={m.secondary} title={m.convention} info={(el) => onInfo(m.id, el)} />
        ))}
      </ul>
    </div>
  );
}
