import React from 'react';
import { useI18n } from '../../lib/ui/i18n';
import tr from '../../styles/BenchTrend.module.css';
import { CARDS_BUILT, CARDS_MODES, type CardsMode, setCardsMode, useCardsMode, useCardsSwitcher } from './cardsMode';

const NAME: Record<CardsMode, string> = { none: 'bench.cards.none', fold: 'bench.cards.fold', flip: 'bench.cards.flip', sizes: 'bench.cards.sizes' };

/**
 * The card experiments' switcher (step C7a): floating at the Instruments view's lower right, shown only when the visit
 * asked for them (`?cards=…`, then for the rest of the visit). It says it is an experiment and changes the cards at
 * once; Sizes is the next step's and waits disabled.
 */
export default function CardsSwitch() {
  const { t } = useI18n();
  const shown = useCardsSwitcher();
  const mode = useCardsMode();
  if (!shown) return null;
  return (
    <div className={tr.switch} role="group" aria-label={t('bench.cards.label')} data-testid="bench-cards-switch">
      <span className={tr.switchTag} title={t('bench.cards.help')}>{t('bench.cards.exp')}</span>
      {CARDS_MODES.map((m) => {
        const built = CARDS_BUILT.has(m);
        return (
          <button
            key={m}
            type="button"
            data-cards={m}
            aria-pressed={mode === m}
            disabled={!built}
            title={built ? undefined : t('bench.cards.nextHelp')}
            onClick={() => setCardsMode(m)}
          >
            {t(NAME[m])}
            {!built && <small> · {t('bench.cards.next')}</small>}
          </button>
        );
      })}
    </div>
  );
}
