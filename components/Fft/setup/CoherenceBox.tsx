// U4c-1 (P2, D37): the one home of coherence, under N in the Record section: whether the record is coherent (the f₀
// row's coherence line in Results points here and shows exactly this), "Snap to integer cycles" (lib/fft/checkFixes.ts's
// snapN, one undo entry worded with its change and said here, AppliedNote), "Coherent setup…" (the search panel) and
// the link to the Simulation setup calculator, which plans a coherent capture before it is taken.
import Link from 'next/link';
import { useI18n } from '../../../lib/ui/i18n';
import type { AnalysisResult } from '../../../lib/fft/types';
import { buildSimSetupHref } from '../../../lib/fft/state/settings';
import { selectSetup } from '../../../lib/fft/state/store';
import { useFft } from '../fftStore';
import AppliedNote, { useApplied } from '../AppliedNote';
import s from '../../../styles/FftSetup.module.css';

export interface CoherenceBoxProps {
  result: AnalysisResult | null;
  /** True when it changed N (the line under the buttons then says how). */
  onSnap: () => boolean;
  onOpenCoherent: () => void;
}

/** The coherence line's words, shared with the f₀ row's pointer so both say the same. */
export const coherenceKey = (coherent: boolean) => (coherent ? 'fft.kpi.coherent' : 'fft.kpi.nonCoherent');

export default function CoherenceBox({ result, onSnap, onOpenCoherent }: CoherenceBoxProps) {
  const { t } = useI18n();
  const setup = useFft(selectSetup);
  const { shown, mark } = useApplied();
  const coherent = result ? result.tone.isCoherent : null;
  const simHref = buildSimSetupHref(setup.fs, result?.tone.refinedFreqHz ?? setup.f0Hint, setup.n);
  return (
    <div className={s.coherence} data-testid="fft-coherence" data-coherent={coherent === null ? undefined : coherent ? '1' : '0'}>
      <div className={s.cohHead}>
        <span className={s.cohTitle}>{t('fft.coh.home')}</span>
        {coherent !== null && (
          <span className={`${s.cohState} ${coherent ? s.cohGood : s.cohWarn}`} data-testid="fft-coherence-state">
            {t(coherenceKey(coherent))}
          </span>
        )}
      </div>
      <div className={s.actions}>
        <button
          type="button"
          className={s.btn}
          data-testid="fft-snap"
          disabled={!result}
          onClick={() => {
            if (onSnap()) mark();
          }}
        >
          {t('fft.setup.snapCycles')}
        </button>
        <button type="button" className={s.btn} onClick={onOpenCoherent} aria-haspopup="dialog" data-testid="fft-open-coherent">
          {t('fft.setup.coherent')}
        </button>
      </div>
      <Link href={simHref} className={s.cohLink} data-testid="fft-simsetup-link">
        {t('fft.setup.checkSimsetup')}
      </Link>
      {shown && <AppliedNote label={shown} testId="fft-coherence-note" className={s.cohNote} />}
    </div>
  );
}
