import React from 'react';
import { type TFunc, useI18n } from '../../lib/ui/i18n';
import looks from '../../styles/BenchLooks.module.css';
import tr from '../../styles/BenchTrend.module.css';
import { CARD_SIZES, CARDS_MODES, type CardsMode, setCardSize, setCardsMode, useCardSize, useCardsMode, useCardsSwitcher } from './cardsMode';

const NAME: Record<CardsMode, string> = { none: 'bench.cards.none', trends: 'bench.cards.trends', sizes: 'bench.cards.sizes' };

/**
 * The card experiments' switcher (step C7a): floating at the Instruments view's lower right, shown only when the visit
 * asked for them (`?cards=…`, then for the rest of the visit). It says it is an experiment and changes the cards at
 * once.
 */
export default function CardsSwitch() {
  const { t } = useI18n();
  const shown = useCardsSwitcher();
  const mode = useCardsMode();
  if (!shown) return null;
  return (
    <div className={tr.switch} role="group" aria-label={t('bench.cards.label')} data-testid="bench-cards-switch">
      <span className={tr.switchTag} title={t('bench.cards.help')}>{t('bench.cards.exp')}</span>
      {CARDS_MODES.map((m) => (
        <button key={m} type="button" data-cards={m} aria-pressed={mode === m} onClick={() => setCardsMode(m)}>
          {t(NAME[m])}
        </button>
      ))}
    </div>
  );
}

/**
 * Option Sizes (step C7b): the cards' size beside Look in the Instruments bar, a segmented switch like Look's, for
 * the whole row (kept in `localStorage` as the look is kept). Shown only while option Sizes is.
 */
export function SizeSwitch({ t }: { t: TFunc }) {
  const mode = useCardsMode();
  const size = useCardSize();
  if (mode !== 'sizes') return null;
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
