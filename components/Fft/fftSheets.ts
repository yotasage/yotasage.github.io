// FFT U5a (design.md §5): the phone's sheets' state, out of FftPhone.tsx (U7: the bars and heads load only below
// 768 px, ./lazy.tsx, so this hook and its words are all the first load keeps of the phone layout).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FFT_SHELL } from '../../lib/fft/layout';
import type { SheetSize } from '../../lib/plotter/shellLayout';
import { keysOff } from './fftStore';

export type SheetId = 'left' | 'right' | 'dock';
const ORDER = ['right', 'left', 'dock'] as const;
export const NAV = 'fft-phone-nav';
/** A press inside these never closes a sheet: its own dialogs (Coherent setup, the site's palette and settings), Theory
 *  and the Analyzer · Theory tabs (U7: a sheet left open under Theory is there on the way back). */
export const KEEP = '[role=dialog], [aria-modal=true], [data-testid=fft-theory], [data-testid=fft-ws-tabs]';

export interface FftSheets {
  /** The open sheet, or null (always null above the phone width). */
  open: SheetId | null;
  size: SheetSize;
  setSize: (s: SheetSize) => void;
  close: (id: SheetId) => void;
  toggle: (id: SheetId) => void;
}

interface Panes {
  phone: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  dockOpen: boolean;
  setOpen: (id: SheetId, open: boolean) => void;
}

export const paneOf = (id: SheetId) => document.getElementById(FFT_SHELL.ids[id]);

/**
 * One sheet at a time from the panes' own open state (so nothing mounts again across 768 px): a newly opened sheet
 * closes the others, starts half height and takes the focus (its title) before paint; the last one closed gives the
 * focus back to what opened it. Escape, or a press outside the sheet and the bottom bar, closes it.
 */
export function useFftSheets({ phone, leftOpen, rightOpen, dockOpen, setOpen }: Panes): FftSheets {
  const [size, setSize] = useState<SheetSize>('half');
  const prev = useRef({ left: false, right: false, dock: false });
  const returnTo = useRef<HTMLElement | null>(null);
  const last = useRef<SheetId | null>(null);
  const now = { left: leftOpen, right: rightOpen, dock: dockOpen };
  const open: SheetId | null = !phone ? null : ORDER.find((k) => now[k]) ?? null;

  useLayoutEffect(() => {
    const p = prev.current;
    prev.current = { left: leftOpen, right: rightOpen, dock: dockOpen };
    if (!phone) return;
    const opened = ORDER.find((k) => now[k] && !p[k]);
    if (opened) {
      const wasOpen = p.left || p.right || p.dock;
      for (const k of ORDER) if (k !== opened && now[k]) setOpen(k, false);
      setSize('half');
      last.current = opened;
      if (!wasOpen) returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      paneOf(opened)?.querySelector<HTMLElement>('[data-sheet-title]')?.focus({ preventScroll: true });
    } else if (!leftOpen && !rightOpen && !dockOpen && (p.left || p.right || p.dock)) {
      // WebKit does not focus a pressed button: then the focus goes to the bottom bar's button of the sheet.
      const kept = returnTo.current;
      const inSheet = !!kept && !!last.current && !!paneOf(last.current)?.contains(kept);
      const back = kept?.isConnected && kept !== document.body && !inSheet
        ? kept
        : last.current ? document.querySelector<HTMLElement>(`[data-testid=${NAV}] [aria-controls=${FFT_SHELL.ids[last.current]}]`) : null;
      returnTo.current = null;
      back?.focus({ preventScroll: true });
    }
    // `now` is rebuilt from the three flags each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, leftOpen, rightOpen, dockOpen, setOpen]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || keysOff()) return;
      const target = e.target as Node | null;
      if (target && target !== document.body && !paneOf(open)?.contains(target)) return;
      e.preventDefault();
      setOpen(open, false);
    };
    const onDown = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (!el?.isConnected || paneOf(open)?.contains(el) || el.closest(`[data-testid=${NAV}], ${KEEP}`)) return;
      setOpen(open, false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [open, setOpen]);

  return { open, size, setSize, close: (id) => setOpen(id, false), toggle: (id) => setOpen(id, !now[id]) };
}

