import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

/** A command a page adds to the palette while it is open (X3a: the plotter's key table). */
export interface PageCommand {
  id: string;
  title: string;
  /** The keys, as the page's shortcut sheet writes them ("Shift+V"). */
  keys?: string;
  keywords?: string;
  run: () => void;
}

/** The page's group, listed first; read when the palette opens, so titles follow the language and runs stay current. */
export interface PageCommandGroup {
  label: string;
  items: PageCommand[];
}

export interface CommandPaletteContextValue {
  open: boolean;
  /** Sets the page's commands (one page at a time); returns the function that removes them. */
  registerPageCommands: (get: () => PageCommandGroup) => () => void;
  /** The page's commands now, or null. */
  getPageCommands: () => PageCommandGroup | null;
  openPalette: (trigger?: HTMLButtonElement | null) => void;
  closePalette: () => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}

const CommandPaletteContext = createContext<CommandPaletteContextValue>({
  open: false,
  registerPageCommands: () => () => {},
  getPageCommands: () => null,
  openPalette: () => {},
  closePalette: () => {},
  triggerRef: { current: null },
});

export function CommandPaletteProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const pageRef = useRef<(() => PageCommandGroup) | null>(null);
  const registerPageCommands = useCallback((get: () => PageCommandGroup) => {
    pageRef.current = get;
    return () => {
      if (pageRef.current === get) pageRef.current = null;
    };
  }, []);
  const getPageCommands = useCallback(() => pageRef.current?.() ?? null, []);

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
    () => ({ open, registerPageCommands, getPageCommands, openPalette, closePalette, triggerRef }),
    [open, registerPageCommands, getPageCommands, openPalette, closePalette],
  );

  return <CommandPaletteContext.Provider value={value}>{children}</CommandPaletteContext.Provider>;
}

export function useCommandPalette(): CommandPaletteContextValue {
  return useContext(CommandPaletteContext);
}

/** Adds the page's commands to the site palette while the calling component is mounted; `get` may change every render. */
export function usePageCommands(get: () => PageCommandGroup): void {
  const { registerPageCommands } = useCommandPalette();
  const ref = useRef(get);
  ref.current = get;
  useEffect(() => registerPageCommands(() => ref.current()), [registerPageCommands]);
}
