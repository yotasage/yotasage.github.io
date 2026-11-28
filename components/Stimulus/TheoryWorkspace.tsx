// Theory & Formats reference workspace with KaTeX equations and PRBS polynomial table.
import KatexSpan from '../KatexSpan';
import { PRBS_ORDERS, PRBS_SPECS } from '../../lib/stimulus/prbs';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Stimulus.module.css';

function renderInlineCode(text: string) {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code key={idx} className={styles.inlineCode}>
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

export default function TheoryWorkspace() {
  const { t } = useI18n();

  return (
    <div className={styles.theoryStack}>
      <section className={styles.card} aria-labelledby="stim-theory-title">
        <div className={styles.sectionHeader}>
          <h2 id="stim-theory-title" className={styles.sectionTitle}>
            {t('stim.theory.title')}
          </h2>
          <p className={styles.sectionLead}>{t('stim.theory.subtitle')}</p>
        </div>

        <h3 className={styles.subTitle}>{t('stim.theory.mtTitle')}</h3>
        <div className={styles.formulaBox}>
          <KatexSpan
            displayMode
            text={
              'x[n] = V_{\\text{DC}} + \\sum_{m=1}^{M} A_m \\sin\\!\\left(2\\pi \\frac{N_{\\text{cyc},m}}{N} n + \\phi_m\\right), \\qquad \\phi_m^{\\text{Schroeder}} = -\\frac{\\pi m(m-1)}{M}'
            }
          />
        </div>
        <p className={styles.theoryText}>{t('stim.theory.mtBody')}</p>
      </section>

      <section className={styles.card} aria-labelledby="stim-theory-jitter">
        <h3 id="stim-theory-jitter" className={styles.subTitle}>
          {t('stim.theory.jitterTitle')}
        </h3>
        <div className={styles.formulaBox}>
          <KatexSpan
            displayMode
            text={
              't_k^{\\prime} = t_k + \\sigma_t z_k + A_{\\text{PJ}}\\sin(2\\pi f_{\\text{PJ}} t_k), \\qquad \\text{SNR}_{\\text{jitter}} = -20\\log_{10}(2\\pi f_0 \\sigma_t)'
            }
          />
        </div>
        <p className={styles.theoryText}>{t('stim.theory.jitterBody')}</p>
      </section>

      <section className={styles.card} aria-labelledby="stim-theory-prbs">
        <h3 id="stim-theory-prbs" className={styles.subTitle}>
          {t('stim.theory.prbsTitle')}
        </h3>
        <p className={styles.theoryText}>{t('stim.theory.prbsBody')}</p>
        <div className={styles.polyTableWrap}>
          <table className={styles.polyTable}>
            <thead>
              <tr>
                <th>Sequence</th>
                <th>Primitive Polynomial</th>
                <th>Taps (1-indexed)</th>
                <th>Period (2ⁿ − 1)</th>
              </tr>
            </thead>
            <tbody>
              {PRBS_ORDERS.map((order) => {
                const spec = PRBS_SPECS[order];
                return (
                  <tr key={order}>
                    <td>PRBS-{order}</td>
                    <td>{spec.polynomial}</td>
                    <td>[{spec.taps.join(', ')}]</td>
                    <td>{spec.periodBits.toLocaleString('en-US')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.card} aria-labelledby="stim-theory-dac">
        <h3 id="stim-theory-dac" className={styles.subTitle}>
          {t('stim.theory.dacTitle')}
        </h3>
        <div className={styles.formulaBox}>
          <KatexSpan
            displayMode
            text={
              'c[n] = \\operatorname{round}\\!\\left(L_{\\min} + \\frac{x[n] - x_{\\min}}{x_{\\max} - x_{\\min}}(L_{\\max} - L_{\\min})\\right), \\qquad c[n] = \\sum_{k=0}^{W-1} b_k[n]\\,2^k'
            }
          />
        </div>
        <p className={styles.theoryText}>{t('stim.theory.dacBody')}</p>
      </section>

      <section className={styles.card} aria-labelledby="stim-theory-formats">
        <h3 id="stim-theory-formats" className={styles.subTitle}>
          {t('stim.theory.formatsTitle')}
        </h3>
        <div className={styles.formatGrid}>
          <div className={styles.formatCard}>
            <h4>SPICE PWL (.pwl / .cir)</h4>
            <p>{renderInlineCode(t('stim.theory.spiceCard'))}</p>
          </div>
          <div className={styles.formatCard}>
            <h4>CSV / TSV (.csv)</h4>
            <p>{renderInlineCode(t('stim.theory.csvCard'))}</p>
          </div>
          <div className={styles.formatCard}>
            <h4>NumPy Binary (.npy v1.0)</h4>
            <p>{renderInlineCode(t('stim.theory.npyCard'))}</p>
          </div>
          <div className={styles.formatCard}>
            <h4>Uncompressed WAV (.wav)</h4>
            <p>{renderInlineCode(t('stim.theory.wavCard'))}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
