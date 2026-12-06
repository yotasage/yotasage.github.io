/**
 * Focus for the plotter's dialogs (U6a, ux.md §11): on open the focus moves into the dialog (its `[data-autofocus]`
 * element, else its first control, else the dialog itself), Tab and Shift+Tab stay inside it, and on close the focus
 * goes back to the element that had it before (when that is still in the page). With `onClose`, Escape closes it
 * (the dialogs that had no Escape of their own).
 */
import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useDialogFocus(open: boolean, ref: RefObject<HTMLElement | null>, onClose?: () => void): void {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const list = () => [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((el) => el.getClientRects().length > 0);
    const root = ref.current;
    if (root && !root.contains(document.activeElement)) (root.querySelector<HTMLElement>('[data-autofocus]') ?? list()[0] ?? root).focus();
    const onKey = (e: KeyboardEvent) => {
      const r = ref.current;
      if (e.key === 'Escape' && close.current && r && !e.defaultPrevented) { e.preventDefault(); close.current(); return; }
      if (e.key !== 'Tab' || !r) return;
      const els = list();
      if (els.length === 0) { e.preventDefault(); return; }
      const first = els[0];
      const last = els[els.length - 1];
      const at = document.activeElement;
      if (e.shiftKey && (at === first || !r.contains(at))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (at === last || !r.contains(at))) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (back?.isConnected && (!ref.current || ref.current.contains(document.activeElement) || document.activeElement === document.body)) back.focus();
    };
  }, [open, ref]);
}
