import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import styles from '../../../styles/BenchFrame.module.css';
import Icon, { type IconName } from './icons';

interface Props {
  /** The words on the button; `labelLive` puts a `data-live` name on them for a ticking text. */
  label: React.ReactNode;
  /** The button's accessible name when its words are not enough (or it shows an icon only). */
  aria?: string;
  title?: string;
  icon?: IconName;
  /** How the button is drawn: a chip of the run bar, a plain icon button, or a quiet text button. */
  kind?: 'chip' | 'icon' | 'text' | 'tag';
  /** The button's class instead of the kind's (a card's head draws its buttons its own way). */
  buttonClass?: string;
  /** The chip says something is set, needs a look or is wrong. */
  tone?: 'set' | 'warn' | 'bad' | 'sim';
  /** Which edge of the button the panel lines up with. */
  align?: 'start' | 'end';
  /** `data-act` of the button. */
  act?: string;
  testId?: string;
  /** Opened by the page (a line elsewhere leads here). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Kept in the page while closed (its state, and what the page's checks read), only not shown. */
  keep?: boolean;
  width?: number;
  heading?: string;
  children: React.ReactNode;
}

/**
 * A button that opens a small panel under itself: the run bar's Stop time, Note and advice, the honest note, the
 * simulated instruments' line, the bench view's legend. Not modal: the page behind stays live. Escape, a press
 * outside or the button again closes it and gives the focus back; the first field inside takes the focus when it
 * opens. Under 760 px the panel is a sheet at the bottom of the window.
 */
export default function Popover({ label, aria, title, icon, kind = 'chip', buttonClass, tone, align = 'start', act, testId, open: openProp, onOpenChange, keep = false, width, heading, children }: Props) {
  const [openOwn, setOpenOwn] = useState(false);
  const open = openProp ?? openOwn;
  const root = useRef<HTMLSpanElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const id = useId();
  const set = useCallback((next: boolean): void => {
    setOpenOwn(next);
    if (onOpenChange) onOpenChange(next);
  }, [onOpenChange]);

  useEffect(() => {
    if (!open) return undefined;
    const p = panel.current;
    if (p !== null) {
      const first = p.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href]');
      (first ?? p).focus({ preventScroll: true });
    }
    const outside = (e: PointerEvent): void => {
      if (root.current !== null && e.target instanceof Node && !root.current.contains(e.target)) set(false);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open, set]);

  const onKey = (e: React.KeyboardEvent): void => {
    if (e.key !== 'Escape' || !open || e.defaultPrevented) return;
    e.stopPropagation();
    set(false);
    if (button.current !== null) button.current.focus();
  };

  return (
    <span className={styles.pop} ref={root} data-open={open ? '' : undefined} onKeyDown={onKey}>
      <button
        type="button"
        ref={button}
        className={buttonClass !== undefined ? buttonClass : kind === 'chip' ? styles.chip : kind === 'icon' ? styles.iconBtn : kind === 'tag' ? styles.tagBtn : styles.textBtn}
        data-tone={tone}
        data-act={act}
        data-testid={testId}
        aria-expanded={open}
        aria-controls={id}
        aria-label={aria}
        title={title}
        onClick={() => set(!open)}
      >
        {icon !== undefined && <Icon name={icon} size={kind === 'tag' ? 12 : 15} />}
        {label !== null && label !== '' && <span className={styles.chipText}>{label}</span>}
      </button>
      {(open || keep) && (
        <div className={styles.popPanel} id={id} ref={panel} role="group" aria-label={heading ?? aria ?? (typeof label === 'string' ? label : undefined)} tabIndex={-1} data-align={align} hidden={!open} style={width !== undefined ? { width } : undefined}>
          {heading !== undefined && <p className={styles.popHead}>{heading}</p>}
          {children}
        </div>
      )}
    </span>
  );
}
