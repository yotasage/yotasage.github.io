// Focus handling for the FFT tool's modal dialogs (the Coherent setup panel, the metric info dialog; P39): the dialog
// takes the focus when it opens, Tab and Shift+Tab stay inside it, Escape closes it, and the focus goes back to what
// had it before (the button that opened it) when it closes.

import { useCallback, useEffect, useRef } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react';

/** What Tab steps through inside a dialog unless the caller names its own set. */
export const DIALOG_FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]';

export interface DialogFocus<T extends HTMLElement> {
  /** For the dialog element, which needs `tabIndex={-1}` to take the focus itself. */
  ref: RefObject<T | null>;
  /** For the dialog element's `onKeyDown`: Escape calls `onClose`, Tab wraps around. */
  onKeyDown: (e: ReactKeyboardEvent<T>) => void;
}

/**
 * Call in a component that is mounted while the dialog is open (the dialog itself): the focus moves to the dialog on
 * mount and back to the element that had it on unmount, if that is still in the document.
 */
export function useDialogFocus<T extends HTMLElement>(onClose: () => void, focusable: string = DIALOG_FOCUSABLE): DialogFocus<T> {
  const ref = useRef<T>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => {
      if (before && document.contains(before)) before.focus();
    };
  }, []);

  const onKeyDown = useCallback(
    (e: ReactKeyboardEvent<T>) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close.current();
        return;
      }
      const box = ref.current;
      if (e.key !== 'Tab' || !box) return;
      const items = Array.from(box.querySelectorAll<HTMLElement>(focusable));
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === box)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    },
    [focusable],
  );

  return { ref, onKeyDown };
}
