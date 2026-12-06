import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import s from '../../styles/PlotterToolbar.module.css';

/**
 * The toolbar's menus and popovers (U3a, design.md §4): a button that opens a menu (`kind="menu"`, WAI-ARIA menu
 * button: items are `menuitem`, `menuitemradio` or `menuitemcheckbox`, Down/Up/Home/End move, Enter or Space chooses,
 * Escape closes and returns the focus, Tab closes) or a small non-modal dialog (`kind="dialog"`, the view bookmarks).
 * Opening moves the focus to the first item. The popup is `position: fixed` under the button (kept inside the window),
 * so the toolbar's horizontal scroll at phone width never clips it; it closes on a press outside and on resize.
 */

const CloseCtx = createContext<() => void>(() => undefined);

interface ToolbarMenuProps {
  /** Tooltip and accessible name. */
  label: string;
  testId?: string;
  icon?: ReactNode;
  /** Visible text after the icon (hidden where the toolbar is narrow when `textClass` says so). */
  text?: ReactNode;
  textClass?: string;
  kind?: 'menu' | 'dialog';
  /** The chosen value, as `data-value` on the button (the harness reads it). */
  value?: string;
  active?: boolean;
  className?: string;
  children: ReactNode;
}

const ITEMS = '[role=menuitem]:not([disabled]),[role=menuitemradio]:not([disabled]),[role=menuitemcheckbox]:not([disabled])';
const FOCUSABLE = 'button:not([disabled]),input,[tabindex="0"]';

export default function ToolbarMenu({ label, testId, icon, text, textClass, kind = 'menu', value, active, className, children }: ToolbarMenuProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const id = useId();

  const close = useCallback((focusButton = true) => {
    setOpen(false);
    setPos(null);
    if (focusButton) btnRef.current?.focus();
  }, []);

  // Placed under the button, right-aligned when it would run off the window, then the first item focused.
  useLayoutEffect(() => {
    if (!open) return;
    const b = btnRef.current?.getBoundingClientRect();
    const pop = popRef.current;
    if (!b || !pop) return;
    const w = pop.offsetWidth;
    const left = Math.max(4, Math.min(b.left, window.innerWidth - w - 4));
    setPos({ left, top: b.bottom + 4 });
  }, [open]);
  // The first item takes the focus once the popup is placed (a hidden popup cannot take it).
  const placed = pos !== null;
  useLayoutEffect(() => {
    if (open && placed) popRef.current?.querySelector<HTMLElement>(kind === 'menu' ? ITEMS : FOCUSABLE)?.focus();
  }, [open, placed, kind]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!popRef.current?.contains(t) && !btnRef.current?.contains(t)) close(false);
    };
    const onResize = () => close(false);
    // Escape with the focus outside the popup (WebKit does not focus a clicked button) still closes it.
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [open, close]);

  const onPopKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (kind !== 'menu') return;
    if (e.key === 'Tab') { close(false); return; }
    const items = [...(popRef.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];
    if (items.length === 0) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === 'ArrowDown') next = (i + 1) % items.length;
    else if (e.key === 'ArrowUp') next = (i - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    if (next >= 0) {
      e.preventDefault();
      items[next].focus();
    }
  };

  const onBtnKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' && !open) {
      e.preventDefault();
      setOpen(true);
    }
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`${s.btn} ${s.menuBtn} ${active ? s.on : ''} ${className ?? ''}`}
        title={label}
        aria-label={text != null ? `${label}: ${text}` : label}
        aria-haspopup={kind === 'menu' ? 'menu' : 'dialog'}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-testid={testId}
        data-value={value}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={onBtnKey}
      >
        {icon}
        {/* Drawn by CSS: the name says "label: text" (axe label-content-name-mismatch, U6a). */}
        {text != null && <span className={`${textClass ?? ''} ${s.cssText}`} data-text={text} />}
        <svg className={s.caret} width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><path d="M1.5 3 4 5.5 6.5 3" /></svg>
      </button>
      {open && (
        <div
          ref={popRef}
          id={id}
          role={kind}
          aria-label={label}
          className={s.pop}
          style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden', left: 0, top: 0 }}
          onKeyDown={onPopKey}
          data-testid={testId ? `${testId}-pop` : undefined}
        >
          <CloseCtx.Provider value={close}>{children}</CloseCtx.Provider>
        </div>
      )}
    </>
  );
}

interface MenuItemProps {
  onSelect: () => void;
  /** Radio or checkbox items show their state with a tick. */
  checked?: boolean;
  role?: 'menuitem' | 'menuitemradio' | 'menuitemcheckbox';
  testId?: string;
  value?: string;
  icon?: ReactNode;
  /** The key from the key table, shown at the right. */
  keys?: string;
  disabled?: boolean;
  /** Tooltip (O1a: why a disabled item cannot run). */
  title?: string;
  children: ReactNode;
}

export function MenuItem({ onSelect, checked, role = 'menuitem', testId, value, icon, keys, disabled, title, children }: MenuItemProps) {
  const close = useContext(CloseCtx);
  return (
    <button
      type="button"
      role={role}
      tabIndex={-1}
      className={s.item}
      aria-checked={role === 'menuitem' ? undefined : Boolean(checked)}
      data-testid={testId}
      data-value={value}
      disabled={disabled}
      title={title}
      onClick={() => {
        close();
        onSelect();
      }}
    >
      <span className={s.tick} aria-hidden="true">{role !== 'menuitem' && checked ? '✓' : icon}</span>
      <span className={s.itemText}>{children}</span>
      {keys && <kbd className={s.itemKeys}>{keys}</kbd>}
    </button>
  );
}

export function MenuSeparator() {
  return <div role="separator" className={s.menuSep} />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className={s.menuLabel} role="presentation">{children}</div>;
}

/** Closes the popover from inside a dialog-kind popover's own buttons. */
export function useCloseMenu() {
  return useContext(CloseCtx);
}
