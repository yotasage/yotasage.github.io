import { CONSTANTS } from '../../lib/calc/constants';
import { GUIDE_SECTIONS, type GuideItem } from '../../lib/calc/guide';
import { useI18n } from '../../lib/ui/i18n';
import calcStyles from '../../styles/Calculator.module.css';
import styles from '../../styles/CalculatorLayouts.module.css';
import SafeKatex from './SafeKatex';

export interface GuideViewProps {
  onTryExample: (expr: string) => void;
  /** Opens a sheet in the Notebook (the Lines / Plain text entry). */
  onTryNotebook: (sheet: string) => void;
  onOpenExamples: () => void;
}

export default function GuideView({ onTryExample, onTryNotebook, onOpenExamples }: GuideViewProps) {
  const { t } = useI18n();

  const handleTry = (item: GuideItem) => {
    if (item.target === 'notebook') onTryNotebook(item.expr);
    else if (item.target === 'examples') onOpenExamples();
    else onTryExample(item.expr);
  };

  const renderExamples = (items: readonly GuideItem[]) => (
    <div className={styles.tryList}>
      {items.map((item) => (
        <div key={item.noteKey} className={styles.tryRow}>
          <div>
            {item.expr && (
              <div className={`${styles.tryCode} ${item.target === 'notebook' ? styles.trySheet : ''}`}>{item.expr}</div>
            )}
            <div className={styles.tryNote}>{t(item.noteKey)}</div>
          </div>
          <button
            type="button"
            className={`${calcStyles.btn} ${calcStyles.btnSmall}`}
            onClick={() => handleTry(item)}
          >
            {t(item.target === 'examples' ? 'calc.guide.openExamples' : 'calc.guide.tryIt')}
          </button>
        </div>
      ))}
    </div>
  );

  return (
    <div className={styles.layoutsShell}>
      <div>
        <h2 className={styles.solverTitle}>{t('calc.guide.title')}</h2>
        <p className={styles.solverDesc}>{t('calc.guide.lead')}</p>
      </div>

      <div className={styles.guideGrid}>
        {GUIDE_SECTIONS.map((section) => (
          <section key={section.id} className={styles.guideCard}>
            <h2>{t(section.titleKey)}</h2>
            {renderExamples(section.items)}
          </section>
        ))}
      </div>

      <section className={styles.guideCard}>
        <h2>{t('calc.guide.constantsTitle')}</h2>
        <div className={calcStyles.varTableWrap}>
          <table className={styles.constTable}>
            <thead>
              <tr>
                <th>{t('calc.guide.thSymbol')}</th>
                <th>{t('calc.guide.thIdentifier')}</th>
                <th>{t('calc.guide.thValue')}</th>
                <th>{t('calc.guide.thDescription')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {CONSTANTS.map((c) => {
                const descKey = `calc.const.${c.name}`;
                const desc = t(descKey);
                return (
                  <tr key={c.name}>
                    <td>
                      <SafeKatex text={c.latex} />
                    </td>
                    <td>
                      <code>{c.name}</code>
                    </td>
                    <td>
                      <code>
                        {c.value.toPrecision(7)} {c.unitDisplay}
                      </code>
                    </td>
                    <td>{desc === descKey ? c.description : desc}</td>
                    <td>
                      <button
                        type="button"
                        className={`${calcStyles.btnGhost} ${calcStyles.btnSmall}`}
                        onClick={() => onTryExample(c.name)}
                      >
                        {t('calc.guide.tryIt')}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
