import { Select } from '../UI/Fields';
import {
  DECIMALS_MAX, DECIMALS_MIN, DIGITS_MAX, DIGITS_MIN, type Notation, type NumberFormat,
} from '../../lib/calc/display';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Calculator.module.css';

const range = (lo: number, hi: number): [string, string][] =>
  Array.from({ length: hi - lo + 1 }, (_, i) => [String(lo + i), String(lo + i)]);
// Lists rather than number fields: nothing to type on a phone, and no half-typed value ("1" on the way to 12) is clamped.
const DIGIT_OPTIONS = range(DIGITS_MIN, DIGITS_MAX);
const DECIMAL_OPTIONS = range(DECIMALS_MIN, DECIMALS_MAX);

export interface DisplaySettingsProps {
  format: NumberFormat;
  onChange: (next: NumberFormat) => void;
}

/** Notation and significant digits (decimals in Fixed) of every result in Hybrid, Notebook and Quick bar. */
export default function DisplaySettings({ format, onChange }: DisplaySettingsProps) {
  const { t } = useI18n();
  const fixed = format.notation === 'fixed';
  return (
    <div className={styles.displaySettings} role="group" aria-label={t('calc.display.aria')} title={t('calc.display.help')}>
      <label className={styles.displayField}>
        <span>{t('calc.display.notation')}</span>
        <span className={styles.displaySelect}>
          <Select<Notation>
            value={format.notation}
            onChange={(notation) => onChange({ ...format, notation })}
            options={[
              ['auto', t('calc.display.auto')],
              ['eng', t('calc.display.eng')],
              ['sci', t('calc.display.sci')],
              ['fixed', t('calc.display.fixed')],
            ]}
          />
        </span>
      </label>
      <label className={styles.displayField}>
        <span>{fixed ? t('calc.display.decimals') : t('calc.display.digits')}</span>
        <span className={styles.displayNumber}>
          <Select<string>
            value={String(fixed ? format.decimals : format.digits)}
            onChange={(v) => onChange(fixed ? { ...format, decimals: Number(v) } : { ...format, digits: Number(v) })}
            options={fixed ? DECIMAL_OPTIONS : DIGIT_OPTIONS}
          />
        </span>
      </label>
    </div>
  );
}
