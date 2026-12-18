import React from 'react';
import type { TFunc } from '../../lib/ui/i18n';
import looks from '../../styles/BenchLooks.module.css';
import { CARD_SIZES, setCardSize, useCardSize } from './cardPrefs';

/**
 * The cards' size (step C7b; the cards' one design since BL567): Compact, Standard or Detailed beside Look in the
 * Instruments bar, a segmented switch like Look's, for the whole row (kept in `localStorage` as the look is kept).
 */
export default function SizeSwitch({ t }: { t: TFunc }) {
  const size = useCardSize();
  return (
    <span className={looks.switchWrap}>
      <span className={looks.switch} role="group" aria-label={t('bench.size.label')} data-act="card-size">
        <span className={looks.switchLabel} aria-hidden="true">{t('bench.size.label')}</span>
        {CARD_SIZES.map((s) => (
          <button key={s} type="button" data-size={s} aria-pressed={size === s} title={t(`bench.size.${s}Help`)} onClick={() => setCardSize(s)}>
            {t(`bench.size.${s}`)}
          </button>
        ))}
      </span>
    </span>
  );
}
