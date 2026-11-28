import KatexSpan from '../KatexSpan';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';

export default function PlotterGuide() {
  const { t } = useI18n();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div>
        <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.2rem', color: 'var(--ds-ink)' }}>{t('plotter.guide.title')}</h2>
        <p style={{ margin: 0, color: 'var(--ds-ink-2)', fontSize: '0.9rem' }}>
          {t('plotter.guide.subtitle')}
        </p>
      </div>

      <div className={styles.guideGrid}>
        <article className={styles.guideCard}>
          <h3>{t('plotter.guide.formatsTitle')}</h3>
          <p>{t('plotter.guide.formatsBody')}</p>
        </article>

        <article className={styles.guideCard}>
          <h3>{t('plotter.guide.measureTitle')}</h3>
          <p>{t('plotter.guide.measureBody')}</p>
          <div className={styles.formulaRow}>
            <KatexSpan text="x_{\mathrm{RMS}} = \sqrt{\frac{1}{N}\sum_{i=1}^{N} x_i^2}" />
            <KatexSpan text="\mathrm{CF}_{\mathrm{dB}} = 20\log_{10}\!\left(\frac{|x|_{\max}}{x_{\mathrm{RMS}}}\right)" />
            <KatexSpan text="R^2 = 1 - \frac{\sum (y_i - \hat{y}_i)^2}{\sum (y_i - \bar{y})^2}" />
          </div>
        </article>

        <article className={styles.guideCard}>
          <h3>{t('plotter.guide.calcTitle')}</h3>
          <p>{t('plotter.guide.calcBody')}</p>
          <div className={styles.formulaRow}>
            <KatexSpan text="\frac{dy}{dx}\Big|_i \approx \frac{y_{i+1}-y_{i-1}}{x_{i+1}-x_{i-1}}" />
            <KatexSpan text="\int_{x_0}^{x_k} y\,dx \approx \sum_{i=1}^{k} \frac{y_i + y_{i-1}}{2}\,\Delta x_i" />
          </div>
        </article>

        <article className={styles.guideCard}>
          <h3>{t('plotter.guide.exportTitle')}</h3>
          <p>{t('plotter.guide.exportBody')}</p>
          <div className={styles.formulaRow}>
            <KatexSpan text="\mathrm{Opening}\% = 100 \cdot \frac{\min(V_1) - \max(V_0)}{\mu_1 - \mu_0}" />
            <KatexSpan text="f_{\Delta} = \frac{1}{|\Delta X|}" />
          </div>
        </article>
      </div>
    </div>
  );
}
