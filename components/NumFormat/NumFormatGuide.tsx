import Link from 'next/link';

import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/NumberFormats.module.css';

const FLOAT_REF_ROWS = [
  { name: 'FP64 (double)', layout: '1 / 11 / 52', bias: '1023', max: '1.7977 × 10³⁰⁸', minSub: '4.9407 × 10⁻³²⁴' },
  { name: 'FP32 (float)', layout: '1 / 8 / 23', bias: '127', max: '3.4028 × 10³⁸', minSub: '1.4013 × 10⁻⁴⁵' },
  { name: 'FP16 (half)', layout: '1 / 5 / 10', bias: '15', max: '65,504', minSub: '5.9605 × 10⁻⁸ (2⁻²⁴)' },
  { name: 'BF16 (bfloat16)', layout: '1 / 8 / 7', bias: '127', max: '3.3895 × 10³⁸', minSub: '9.1835 × 10⁻⁴¹' },
  { name: 'FP8 E4M3FN', layout: '1 / 4 / 3', bias: '7', max: '448 (no Inf)', minSub: '0.001953125 (2⁻⁹)' },
  { name: 'FP8 E5M2', layout: '1 / 5 / 2', bias: '15', max: '57,344', minSub: '1.5259 × 10⁻⁵ (2⁻¹⁶)' },
];

export default function NumFormatGuide() {
  const { t } = useI18n();

  return (
    <div className={styles.stack}>
      <section className={styles.card}>
        <h2 className={styles.cardTitle}>{t('nf.guide.floatTableTitle')}</h2>
        <div className={styles.tableWrap}>
          <table className={styles.refTable}>
            <thead>
              <tr>
                <th>{t('nf.guide.colFormat')}</th>
                <th>{t('nf.guide.colLayout')}</th>
                <th>{t('nf.guide.colBias')}</th>
                <th>{t('nf.guide.colMaxFinite')}</th>
                <th>{t('nf.guide.colMinSub')}</th>
              </tr>
            </thead>
            <tbody>
              {FLOAT_REF_ROWS.map((row) => (
                <tr key={row.name}>
                  <td>{row.name}</td>
                  <td>{row.layout}</td>
                  <td>{row.bias}</td>
                  <td>{row.max}</td>
                  <td>{row.minSub}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.card}>
        <h2 className={styles.cardTitle}>{t('nf.guide.encodingTitle')}</h2>
        <p className={styles.guideParagraph}>{t('nf.guide.encodingBody')}</p>
      </section>

      <section className={styles.card}>
        <h2 className={styles.cardTitle}>{t('nf.guide.qTitle')}</h2>
        <p className={styles.guideParagraph}>{t('nf.guide.qBody')}</p>
        <h3 className={styles.cardTitle} style={{ fontSize: '0.94rem', marginTop: 4 }}>
          {t('nf.guide.qFormulasTitle')}
        </h3>
        <ul className={styles.guideList}>
          <li>{t('nf.guide.qFormulaEncode')}</li>
          <li>{t('nf.guide.qFormulaDecode')}</li>
        </ul>
      </section>

      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <p className={styles.guideParagraph}>{t('nf.guide.siblingText')}</p>
          <Link href="/base-converter/main" className={styles.siblingLink}>
            {t('nf.siblingBase')} →
          </Link>
        </div>
      </section>
    </div>
  );
}
