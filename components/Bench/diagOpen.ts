import { createContext, type RefObject, useEffect, useLayoutEffect, useRef } from 'react';

/** How any part of the page opens step X5's dialogs (BenchTool provides it): the diagnostics view on one instrument
 * (or on all with null), and "Copy debug". */
export interface DiagOpen {
  diagnostics(key: string | null): void;
  debug(): void;
}

export const DiagOpenContext = createContext<DiagOpen | null>(null);

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * A native modal `<dialog>` for the life of the component: shown with `showModal` on mount (the browser keeps the
 * focus inside it, makes the rest of the page inert and turns Escape into `cancel` → `close`), `first()` focused,
 * and on unmount closed with the focus given back to what had it before (the button that opened it).
 */
export function useModal(ref: RefObject<HTMLDialogElement | null>, first: () => HTMLElement | null): void {
  const firstRef = useRef(first);
  firstRef.current = first;
  useIsoLayoutEffect(() => {
    const d = ref.current;
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (d !== null && !d.open) d.showModal();
    const f = firstRef.current();
    if (f !== null) f.focus();
    return () => {
      if (d !== null && d.open) d.close();
      if (back !== null && back.isConnected) back.focus({ preventScroll: true });
    };
  }, [ref]);
}
