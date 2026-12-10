// FFT U1c-2b: a toolbar button that opens a small panel under it ("Show ▾", "Export ▾"): a disclosure, so its items
// stay ordinary buttons and checkboxes. Closes on Escape (the focus back on the button), on a press outside, and, with
// `closeOnPick`, after an item's button is pressed.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import r from '../../styles/FftPanels.module.css';

export interface ToolbarMenuProps {
  label: string;
  title: string;
  testId: string;
  children: ReactNode;
  /** The panel's right edge under the button's (for a button near the row's right end). */
  alignEnd?: boolean;
  closeOnPick?: boolean;
  disabled?: boolean;
}

export default function ToolbarMenu({ label, title, testId, children, alignEnd, closeOnPick, disabled }: ToolbarMenuProps) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [open]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape' || !open) return;
    e.stopPropagation();
    setOpen(false);
    btn.current?.focus();
  };

  return (
    // X2b-1a: while open, the page's plain keys (lib/fft/keys.ts OWN_KEYS) leave the menu alone.
    <div ref={wrap} className={r.menuWrap} onKeyDown={onKeyDown} data-own-keys={open || undefined}>
      <button
        ref={btn}
        type="button"
        className={r.menuBtn}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        title={title}
        disabled={disabled}
        data-testid={testId}
        onClick={() => setOpen((o) => !o)}
      >
        {label}
        <span className={r.chev} aria-hidden="true" />
      </button>
      {open && (
        <div
          id={id}
          role="group"
          aria-label={title}
          className={`${r.menuPanel} ${alignEnd ? r.menuEnd : ''}`}
          data-testid={`${testId}-panel`}
          onClick={closeOnPick ? (e) => {
            if (!(e.target as HTMLElement).closest('button')) return;
            setOpen(false);
            btn.current?.focus(); // U6b-1: the picked item goes with the panel; the focus goes back to the button
          } : undefined}
        >
          {children}
        </div>
      )}
    </div>
  );
}
