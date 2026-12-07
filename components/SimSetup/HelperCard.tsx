import Link from 'next/link';

import { Check, Tone } from '../../lib/simsetup/calc';
import { DigitGrouping } from '../../lib/simsetup/numbers';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/SimSetup.module.css';
import PillTabs, { PillTabItem } from '../UI/PillTabs';
import { CheckList, CheckText } from './CalcBox';
import PowerBox from './PowerBox';
import PrimeBox from './PrimeBox';

export type HelperTabId = 'primes' | 'powers' | 'rules';

export interface HelperCardState {
  id: number;
  tab: HelperTabId;
  primeText: string;
  powerText: string;
}

export function defaultHelperCard(id: number, tab: HelperTabId = 'primes'): HelperCardState {
  return { id, tab, primeText: '11', powerText: '16' };
}

/** What the Rules tab shows about Box 1, worked out once by the page for every card. */
export interface RulesStatus {
  ncycChecks: readonly Check[];
  nptsChecks: readonly Check[];
  tone: Tone;
  label: string;
  badge: string;
  stimulusHref: string;
  fftHref: string;
}

/** One helper card (Primes / Powers of 2 / Rules) in the workbench's side column. */
export default function HelperCard({
  card,
  index,
  grouping,
  rules,
  canClose,
  onChange,
  onClose,
  onApply,
  onOpenTheory,
}: {
  card: HelperCardState;
  index: number;
  grouping: DigitGrouping;
  rules: RulesStatus;
  canClose: boolean;
  onChange: (card: HelperCardState) => void;
  onClose: () => void;
  onApply: (param: 'ncyc' | 'npts', value: string) => void;
  onOpenTheory: (targetId?: string) => void;
}) {
  const { t } = useI18n();
  const prefix = `simsetup-helper-${card.id}`;
  const setTab = (tab: HelperTabId) => onChange({ ...card, tab });

  const tabs: readonly PillTabItem<HelperTabId>[] = [
    { id: 'primes', label: t('simsetup.helper.primes') },
    { id: 'powers', label: t('simsetup.helper.powers') },
    { id: 'rules', label: t('simsetup.helper.rules'), badge: rules.badge },
  ];

  return (
    <div className={[styles.card, styles.helperCard].join(' ')}>
      <div className={styles.helperTabsWrap}>
        <PillTabs<HelperTabId>
          items={tabs}
          value={card.tab}
          onChange={setTab}
          ariaLabel={t('simsetup.helperNavAria')}
          size="sm"
          idPrefix={prefix}
        />
        <button
          type="button"
          className={styles.helperClose}
          onClick={onClose}
          disabled={!canClose}
          aria-label={t('simsetup.helper.closeAria', { n: index + 1 })}
          title={canClose ? t('simsetup.helper.close') : t('simsetup.helper.closeLast')}
        >
          ×
        </button>
      </div>

      <div
        id={`${prefix}-panel-primes`}
        role="tabpanel"
        aria-labelledby={`${prefix}-tab-primes`}
        hidden={card.tab !== 'primes'}
      >
        <PrimeBox
          grouping={grouping}
          text={card.primeText}
          onTextChange={(primeText) => onChange({ ...card, primeText })}
          onApply={(val) => onApply('ncyc', val)}
          embedded
        />
      </div>

      <div
        id={`${prefix}-panel-powers`}
        role="tabpanel"
        aria-labelledby={`${prefix}-tab-powers`}
        hidden={card.tab !== 'powers'}
      >
        <PowerBox
          grouping={grouping}
          text={card.powerText}
          onTextChange={(powerText) => onChange({ ...card, powerText })}
          onApply={(val) => onApply('npts', val)}
          embedded
        />
      </div>

      <div
        id={`${prefix}-panel-rules`}
        role="tabpanel"
        aria-labelledby={`${prefix}-tab-rules`}
        hidden={card.tab !== 'rules'}
      >
        <section className={styles.helperSection} aria-labelledby={`${prefix}-rules-title`}>
          <div className={styles.helperHeader}>
            <h3 id={`${prefix}-rules-title`} className={styles.helperTitle}>
              {t('simsetup.rules.title')}
            </h3>
            <CheckText tone={rules.tone}>{rules.label}</CheckText>
          </div>
          <p className={styles.helperSubtext}>{t('simsetup.rules.subtitle')}</p>

          <div className={styles.liveRuleList}>
            <div className={styles.liveRuleItem}>
              <div className={styles.liveRuleHead}>
                <strong>{t('simsetup.rules.rule1Title')}</strong>
                <button type="button" className={styles.linkBtn} onClick={() => setTab('primes')}>
                  {t('simsetup.rules.openPrimes')}
                </button>
              </div>
              <p className={styles.liveRuleDesc}>{t('simsetup.rules.rule1Desc')}</p>
              {rules.ncycChecks.length > 0 ? (
                <CheckList checks={rules.ncycChecks as Check[]} />
              ) : (
                <p className={styles.liveRuleEmpty}>{t('simsetup.rules.noData')}</p>
              )}
            </div>

            <div className={styles.liveRuleItem}>
              <div className={styles.liveRuleHead}>
                <strong>{t('simsetup.rules.rule2Title')}</strong>
                <button type="button" className={styles.linkBtn} onClick={() => setTab('powers')}>
                  {t('simsetup.rules.openPowers')}
                </button>
              </div>
              <p className={styles.liveRuleDesc}>{t('simsetup.rules.rule2Desc')}</p>
              {rules.nptsChecks.length > 0 ? (
                <CheckList checks={rules.nptsChecks as Check[]} />
              ) : (
                <p className={styles.liveRuleEmpty}>{t('simsetup.rules.noData')}</p>
              )}
            </div>

            <div className={styles.liveRuleItem}>
              <div className={styles.liveRuleHead}>
                <strong>{t('simsetup.rules.rule3Title')}</strong>
              </div>
              <p className={styles.liveRuleDesc}>{t('simsetup.rules.rule3Desc')}</p>
            </div>
          </div>

          <div className={styles.helperFooter}>
            <button
              type="button"
              className={styles.buttonGhost}
              onClick={() => onOpenTheory('coherent-title')}
            >
              {t('simsetup.rules.openTheory')}
            </button>
            <Link href={rules.stimulusHref} className={styles.buttonGhost}>
              {t('simsetup.rules.openStimulus')}
            </Link>
            <Link href={rules.fftHref} className={styles.buttonGhost}>
              {t('simsetup.rules.openFft')}
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
