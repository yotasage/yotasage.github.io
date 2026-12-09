// U4c-1 (P18, D37): the checks in words. The header counts them in words, each check says its level in words (its id
// stays in `data-check` for the harness and in the results exports) and what it found, then either a button that
// applies the one setting that clears it (lib/fft/checkFixes.ts; one undo entry worded with its change, said under the
// header while it is the last entry, AppliedNote) or, when no single setting does, what to look at (`fft.look.<id>`).
// The coherence fix uses the coherence home's own Snap (`onSnap`), so both give the same N.
import { useMemo } from 'react';
import type { AnalysisResult } from '../../lib/fft/types';
import type { TranslationKey } from '../../lib/ui/translations';
import { useI18n } from '../../lib/ui/i18n';
import { fmtParams, windowShortName, type NameWords } from '../../lib/fft/format';
import { checkFix, type CheckFix } from '../../lib/fft/checkFixes';
import { whatLabel } from '../../lib/fft/state/history';
import { selectActiveDataset } from '../../lib/fft/state/store';
import { undoText, useStore } from './fftStore';
import AppliedNote, { useApplied } from './AppliedNote';
import styles from '../../styles/Fft.module.css';
import r from '../../styles/FftPanels.module.css';

/** A check's parameters as the page words them: numbers by the formatter, the window by its one name (P7). Also the
 * Compare tab's Checks column (U5b-2, BL307). */
export function checkWords(params: Record<string, string | number> | undefined, words?: NameWords): Record<string, string | number> | undefined {
  const p = fmtParams(params);
  return p && typeof p.window === 'string' ? { ...p, window: windowShortName(p.window, null, words) } : p;
}

export interface ChecksListProps {
  result: AnalysisResult;
  /** The coherence home's Snap, named by `what`; true when it changed N. */
  onSnap: (what: string) => boolean;
}

export default function ChecksList({ result, onSnap }: ChecksListProps) {
  const { t } = useI18n();
  const store = useStore();
  const { shown, mark } = useApplied();
  // The fixes from the analysis and the setup it ran with (a new analysis follows every change of the setup).
  const fixes = useMemo(() => {
    const st = store.getState();
    const doc = st.history.present;
    const ctx = { result, setup: doc.setup, signal: doc.signal, rows: selectActiveDataset(st)?.rows ?? 0 };
    return result.checks.map((c) => {
      const fix = checkFix(c, ctx);
      if (!fix) return null;
      const after = { ...doc, setup: { ...doc.setup, ...fix.setup }, signal: { ...doc.signal, ...fix.signal } };
      return { fix, label: whatLabel(`fft.fix.${fix.id}`, doc, after) };
    });
  }, [result, store]);

  const apply = (fix: CheckFix) => {
    const label = { key: 'fft.undo.what', params: { what: `fft.fix.${fix.id}` } };
    let changed = true;
    if (fix.id === 'coherent') changed = onSnap(`fft.fix.${fix.id}`);
    else if (fix.signal) store.dispatch({ type: 'signal', patch: fix.signal, label });
    else if (fix.setup) store.dispatch({ type: 'setup', patch: fix.setup, label });
    if (changed) mark();
  };

  const n = result.checks.length;
  return (
    <section className={r.section} aria-label={t('fft.checks.title')} data-testid="fft-checks">
      <h3 className={r.secHead}>
        {t('fft.checks.title')}
        <span className={r.secMeta} data-testid="fft-checks-count">
          {n === 0 ? t('fft.checks.none') : n === 1 ? t('fft.checks.one') : t('fft.checks.many', { count: n })}
        </span>
      </h3>
      {shown && <AppliedNote label={shown} testId="fft-check-applied" className={styles.checkApplied} />}
      {n === 0 ? (
        <div className={`${styles.checkItem} ${styles.checkInfo}`} data-testid="fft-check-none">
          <span>{t('fft.checks.allClear')}</span>
        </div>
      ) : (
        <div className={styles.checkList}>
          {result.checks.map((chk, idx) => {
            const cls = chk.level === 'error' ? styles.checkError : chk.level === 'warn' ? styles.checkWarn : styles.checkInfo;
            const levelCls = chk.level === 'error' ? styles.statusBad : chk.level === 'warn' ? styles.statusWarn : '';
            const f = fixes[idx];
            return (
              <div key={`${chk.id}-${idx}`} className={`${styles.checkItem} ${cls}`} data-testid="fft-check" data-check={chk.id} data-level={chk.level}>
                <span className={`${styles.checkLevel} ${levelCls}`}>{t(`fft.checks.level.${chk.level}`)}</span>
                <div className={styles.checkBody}>
                  <span>{t(`fft.checks.${chk.id}` as TranslationKey, checkWords(chk.params, t))}</span>
                  {f ? (
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnSmall} ${styles.checkFix}`}
                      data-testid="fft-check-fix"
                      data-fix={f.fix.id}
                      onClick={() => apply(f.fix)}
                    >
                      {undoText(f.label, t)}
                    </button>
                  ) : (
                    <span className={styles.checkLook} data-testid="fft-check-look">
                      {t(`fft.look.${chk.id}` as TranslationKey)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
