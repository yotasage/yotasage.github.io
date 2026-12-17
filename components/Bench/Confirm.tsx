import React, { useEffect, useId, useRef, useState } from 'react';
import styles from '../../styles/Bench.module.css';

interface Props {
  label: string;
  className: string;
  disabled?: boolean;
  title?: string;
  testId?: string;
  /** `data-act` of the button; the two answers get `<act>-yes` and `<act>-no`. */
  act?: string;
  /** The time a long run has logged for, or null when the button may act at once. */
  guard: () => string | null;
  /** The question, given that time. */
  question: (time: string) => string;
  yes: string;
  no: string;
  onYes: () => void;
  /** The label may go where the button is narrow (a card's secondary actions): `data-fold` on the button. */
  fold?: boolean;
  children?: React.ReactNode;
}

/**
 * A button that would end a log. On a short run it acts at once; once a run is long (the page decides: ten minutes)
 * it asks first, in its own place, with the keeping answer focused, so one stray click or key press cannot put a gap
 * in a run of hours. Escape keeps the log too. No dialog and no mode: the question is two buttons where the one was.
 */
export default function Confirm({ label, className, disabled, title, testId, act, guard, question, yes, no, onYes, fold, children }: Props) {
  const [asked, setAsked] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const back = useRef(false);
  const id = useId();
  useEffect(() => {
    if (asked !== null || !back.current) return;
    back.current = false;
    if (button.current !== null) button.current.focus();
  }, [asked]);
  const keep = (): void => {
    back.current = true;
    setAsked(null);
  };
  if (asked !== null) {
    return (
      <span className={styles.ask} role="group" aria-labelledby={id} onKeyDown={(e) => { if (e.key === 'Escape') keep(); }}>
        <span id={id}>{question(asked)}</span>
        <button type="button" className={styles.btnDanger} data-act={act !== undefined ? `${act}-yes` : undefined} onClick={() => { setAsked(null); onYes(); }}>{yes}</button>
        <button type="button" className={styles.btn} data-act={act !== undefined ? `${act}-no` : undefined} autoFocus onClick={keep}>{no}</button>
      </span>
    );
  }
  return (
    <button
      type="button"
      ref={button}
      className={className}
      disabled={disabled}
      title={title}
      data-testid={testId}
      data-act={act}
      data-fold={fold ? '' : undefined}
      aria-label={fold ? label : undefined}
      onClick={() => {
        const time = guard();
        if (time === null) onYes();
        else setAsked(time);
      }}
    >
      {children}<span data-lbl="">{label}</span>
    </button>
  );
}
