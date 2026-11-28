import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

export type SettingsTabId = 'general' | 'math' | 'data';

export interface SettingsModalContextValue {
  open: boolean;
  initialTab: SettingsTabId;
  openSettingsModal: (trigger?: HTMLButtonElement | null, tab?: SettingsTabId) => void;
  closeSettingsModal: () => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}

const SettingsModalContext = createContext<SettingsModalContextValue>({
  open: false,
  initialTab: 'general',
  openSettingsModal: () => {},
  closeSettingsModal: () => {},
  triggerRef: { current: null },
});

export function SettingsModalProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [initialTab, setInitialTab] = useState<SettingsTabId>('general');
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const openSettingsModal = useCallback(
    (trigger?: HTMLButtonElement | null, tab: SettingsTabId = 'general') => {
      if (trigger !== undefined) {
        triggerRef.current = trigger;
      }
      setInitialTab(tab);
      setOpen(true);
    },
    [],
  );

  const closeSettingsModal = useCallback(() => {
    setOpen(false);
  }, []);

  const value = useMemo<SettingsModalContextValue>(
    () => ({ open, initialTab, openSettingsModal, closeSettingsModal, triggerRef }),
    [open, initialTab, openSettingsModal, closeSettingsModal],
  );

  return <SettingsModalContext.Provider value={value}>{children}</SettingsModalContext.Provider>;
}

export function useSettingsModal(): SettingsModalContextValue {
  return useContext(SettingsModalContext);
}
