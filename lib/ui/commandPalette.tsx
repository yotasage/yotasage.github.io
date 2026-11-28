import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

export interface CommandPaletteContextValue {
  open: boolean;
  openPalette: (trigger?: HTMLButtonElement | null) => void;
  closePalette: () => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}

const CommandPaletteContext = createContext<CommandPaletteContextValue>({
  open: false,
  openPalette: () => {},
  closePalette: () => {},
  triggerRef: { current: null },
});

export function CommandPaletteProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const openPalette = useCallback((trigger?: HTMLButtonElement | null) => {
    if (trigger !== undefined) {
      triggerRef.current = trigger;
    }
    setOpen(true);
  }, []);

  const closePalette = useCallback(() => {
    setOpen(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const value = useMemo<CommandPaletteContextValue>(
    () => ({ open, openPalette, closePalette, triggerRef }),
    [open, openPalette, closePalette],
  );

  return <CommandPaletteContext.Provider value={value}>{children}</CommandPaletteContext.Provider>;
}

export function useCommandPalette(): CommandPaletteContextValue {
  return useContext(CommandPaletteContext);
}
