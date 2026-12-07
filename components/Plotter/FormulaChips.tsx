import { useLayoutEffect, useRef, type RefObject } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { FormulaEdit, formulaRefForSignal, insertFunction, insertSignal } from '../../lib/plotter/formulaInsert';
import styles from '../../styles/Plotter.module.css';
import '../../lib/ui/i18nRegister/plotterAlign';

const CALC_FUNCTIONS = [
  'diff()',
  'integ()',
  'movavg(, 11)',
  'savgol(, 11)',
  'lowpass(, 1e3)',
  'highpass(, 100)',
  'bandpass(, 100, 1e4)',
  'delay(, 1e-6)',
  'db20()',
  'unwrap()',
  'detrend()',
  'norm()',
  'rms()',
  'envelope()',
  'clamp(, -1, 1)',
  'atan2(, )',
  'if( > 0, 1, 0)',
  'abs()',
  'sqrt()',
];

/** N4b: functions whose result has an X of its own (lag, frequency): each is the whole formula, kept in a lane of its own. */
const OWN_AXIS_FUNCTIONS = [
  ['xcorr', 'xcorr(, )'],
  ['tfmag', 'tfmag(, )'],
  ['tfphase', 'tfphase(, )'],
  ['tfcoh', 'tfcoh(, )'],
] as const;

interface FormulaChipsProps {
  /** Signal names in `c1`, `c2`, … order (buildSignalCatalog). */
  signalNames: string[];
  inputRef: RefObject<HTMLInputElement | null>;
  expr: string;
  setExpr: (value: string) => void;
}

/**
 * The Calculator's signal and function chips (F18, F50). A chip inserts at the formula's caret, a function chip wraps
 * the selection, and a signal chip inserts a name the formula reader accepts; its tooltip gives the `c<n>` name too.
 */
export default function FormulaChips({ signalNames, inputRef, expr, setExpr }: FormulaChipsProps) {
  const { t } = useI18n();

  // The caret after a chip's edit, set once React has written the new value into the field.
  const pending = useRef<FormulaEdit | null>(null);
  useLayoutEffect(() => {
    const next = pending.current;
    const el = inputRef.current;
    if (!next || !el || el.value !== next.value) return;
    pending.current = null;
    el.focus();
    el.setSelectionRange(next.selStart, next.selEnd);
  }, [expr, inputRef]);

  const apply = (edit: (value: string, a: number, b: number) => FormulaEdit) => {
    const input = inputRef.current;
    const a = input?.selectionStart ?? expr.length;
    const b = input?.selectionEnd ?? a;
    const next = edit(expr, a, b);
    pending.current = next;
    setExpr(next.value);
  };

  return (
    <>
      <div style={{ marginTop: '0.6rem' }}>
        <div className={styles.fieldLabel} style={{ marginBottom: '0.25rem' }}>
          {t('plotter.calc.signalsHint')}
        </div>
        <div className={styles.signalChips} data-testid="plotter-calc-signal-chips">
          {signalNames.slice(0, 16).map((name, i) => {
            const ref = formulaRefForSignal(name, `c${i + 1}`);
            return (
              <button
                key={name}
                type="button"
                className={styles.signalChip}
                title={t('plotter.calc.chipTitle', { ref, alias: `c${i + 1}` })}
                data-ref={ref}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => apply((v, a, b) => insertSignal(v, a, b, ref))}
              >
                {name}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ marginTop: '0.5rem' }}>
        <div className={styles.fieldLabel} style={{ marginBottom: '0.25rem' }}>
          {t('plotter.calc.funcsHint')}
        </div>
        <div className={styles.signalChips} data-testid="plotter-calc-function-chips">
          {CALC_FUNCTIONS.map((fn) => (
            <button
              key={fn}
              type="button"
              className={styles.signalChip}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => apply((v, a, b) => insertFunction(v, a, b, fn))}
            >
              {fn}
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginTop: '0.5rem' }}>
        <div className={styles.fieldLabel} style={{ marginBottom: '0.25rem' }}>
          {t('plotter.align.ownHint')}
        </div>
        <div className={styles.signalChips} data-testid="plotter-calc-own-chips">
          {OWN_AXIS_FUNCTIONS.map(([id, fn]) => (
            <button
              key={id}
              type="button"
              className={styles.signalChip}
              title={t(`plotter.align.fn.${id}`)}
              data-fn={id}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => apply((v, a, b) => insertFunction(v, a, b, fn))}
            >
              {fn}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
