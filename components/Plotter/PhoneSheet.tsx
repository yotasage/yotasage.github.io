import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { sheetAfterSwipe } from '../../lib/plotter/shellLayout';
import type { SheetSize } from '../../lib/plotter/shellLayout';
import shell from '../../styles/PlotterShell.module.css';
import { IconDockUp, IconMaximize, IconMinimize, IconPanelLeft, IconPanelRight, IconX } from './PlotterIcons';
import type { PlotterController } from './usePlotterController';

/*
 * The phone layout's sheets (U5a, design.md §9): below 768 px Data & Layers, the Inspector and the Analysis dock are
 * bottom sheets over the plot, half or nearly full height, one at a time. Each has a head with a drag handle (a swipe
 * up makes it full, down makes it half or closes it: sheetAfterSwipe), a size button and a close button; opening one
 * moves the focus to its title and closing it gives the focus back to what opened it; Escape closes it. The bottom
 * bar (PhoneNav) opens them. The sheets are the shell's own panes (`.left`, `.right`, `.dock`) styled as sheets, so
 * nothing is mounted again when the width crosses 768 px.
 */

export type SheetId = 'left' | 'right' | 'dock';

const PANE_ID: Record<SheetId, string> = { left: 'plotter-left-pane', right: 'plotter-right-pane', dock: 'plotter-dock' };

type T = PlotterController['t'];

export interface PhoneSheets {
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

/** One sheet at a time, its size, the focus moved in and back, and Escape. */
export function usePhoneSheets({ phone, leftOpen, rightOpen, dockOpen, setOpen }: Panes): PhoneSheets {
  const [size, setSize] = useState<SheetSize>('half');
  const prev = useRef({ left: false, right: false, dock: false });
  const returnTo = useRef<HTMLElement | null>(null);
  const last = useRef<SheetId | null>(null);
  const now = { left: leftOpen, right: rightOpen, dock: dockOpen };
  const open: SheetId | null = !phone ? null : rightOpen ? 'right' : leftOpen ? 'left' : dockOpen ? 'dock' : null;

  // Before paint: the newly opened sheet closes the others, starts half height and takes the focus.
  useLayoutEffect(() => {
    const p = prev.current;
    prev.current = { left: leftOpen, right: rightOpen, dock: dockOpen };
    if (!phone) return;
    const opened = (['right', 'left', 'dock'] as const).find((k) => now[k] && !p[k]);
    if (opened) {
      const wasOpen = p.left || p.right || p.dock;
      for (const k of ['left', 'right', 'dock'] as const) if (k !== opened && now[k]) setOpen(k, false);
      setSize('half');
      last.current = opened;
      if (!wasOpen) returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      document.querySelector<HTMLElement>(`#${PANE_ID[opened]} [data-sheet-title]`)?.focus({ preventScroll: true });
    } else if (!leftOpen && !rightOpen && !dockOpen && (p.left || p.right || p.dock)) {
      // WebKit does not focus a pressed button: then the focus goes to the bottom bar's button of the sheet.
      const kept = returnTo.current;
      const back = kept?.isConnected && kept !== document.body
        ? kept
        : last.current ? document.querySelector<HTMLElement>(`[data-testid=plotter-phone-nav] [aria-controls=${PANE_ID[last.current]}]`) : null;
      returnTo.current = null;
      back?.focus({ preventScroll: true });
    }
    // `now` is rebuilt from the three flags each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, leftOpen, rightOpen, dockOpen, setOpen]);

  // Escape closes the open sheet when nothing inside it (a list, a menu) has taken the key first.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const pane = document.getElementById(PANE_ID[open]);
      const target = e.target as Node | null;
      if (target && target !== document.body && !pane?.contains(target)) return;
      e.preventDefault();
      setOpen(open, false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  return {
    open,
    size,
    setSize,
    close: (id) => setOpen(id, false),
    toggle: (id) => setOpen(id, !now[id]),
  };
}

/** A sheet's head: the drag handle with the title, the size button and the close button. */
export function SheetHead({ id, title, sheets, t }: { id: SheetId; title: string; sheets: PhoneSheets; t: T }) {
  const drag = useRef<{ y0: number; pointer: number } | null>(null);
  const full = sheets.size === 'full';
  const sheetOf = (el: HTMLElement) => el.closest<HTMLElement>(`#${PANE_ID[id]}`);

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    drag.current = { y0: e.clientY, pointer: e.pointerId };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer cannot be captured */ }
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const sheet = sheetOf(e.currentTarget);
    // The sheet follows the finger down; up it moves a little only, as a hint that it grows.
    if (sheet) sheet.style.transform = `translateY(${Math.round(Math.max(e.clientY - d.y0, -24))}px)`;
  };
  const onEnd = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    drag.current = null;
    const sheet = sheetOf(e.currentTarget);
    if (sheet) sheet.style.transform = '';
    if (cancelled) return;
    const next = sheetAfterSwipe(sheets.size, e.clientY - d.y0, sheet?.offsetHeight ?? 0);
    if (next === 'closed') sheets.close(id);
    else if (next !== sheets.size) sheets.setSize(next);
  };

  return (
    <div
      className={shell.sheetHead}
      data-testid={`plotter-sheet-head-${id}`}
      title={t('plotter.sheet.handle')}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={(e) => onEnd(e, false)}
      onPointerCancel={(e) => onEnd(e, true)}
    >
      <span className={shell.sheetGrip} aria-hidden="true" />
      <h2 className={shell.sheetTitle} tabIndex={-1} data-sheet-title="">{title}</h2>
      <button
        type="button"
        className={shell.sheetBtn}
        aria-label={full ? t('plotter.sheet.half') : t('plotter.sheet.full')}
        title={full ? t('plotter.sheet.half') : t('plotter.sheet.full')}
        data-testid={`plotter-sheet-size-${id}`}
        onClick={() => sheets.setSize(full ? 'half' : 'full')}
      >
        {full ? <IconMinimize /> : <IconMaximize />}
      </button>
      <button
        type="button"
        className={shell.sheetBtn}
        aria-label={t('plotter.sheet.close')}
        title={t('plotter.sheet.close')}
        data-testid={`plotter-sheet-close-${id}`}
        onClick={() => sheets.close(id)}
      >
        <IconX />
      </button>
    </div>
  );
}

/**
 * The phone's bottom bar: Data & Layers, the Inspector and the Analysis dock, each a labelled 44 px button that opens
 * or closes its sheet. The Inspector's button is marked while something is selected (its settings are on offer).
 */
export function PhoneNav({ sheets, t, offer }: { sheets: PhoneSheets; t: T; offer: boolean }) {
  const items: { id: SheetId; label: string; testId: string; icon: ReactNode }[] = [
    { id: 'left', label: t('plotter.sheet.data'), testId: 'plotter-toggle-left-drawer', icon: <IconPanelLeft /> },
    { id: 'right', label: t('plotter.sheet.inspector'), testId: 'plotter-toggle-right-drawer', icon: <IconPanelRight /> },
    { id: 'dock', label: t('plotter.sheet.analysis'), testId: 'plotter-dock-toggle', icon: <IconDockUp /> },
  ];
  return (
    <nav className={shell.phoneNav} aria-label={t('plotter.sheet.nav')} data-testid="plotter-phone-nav">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          className={shell.phoneNavBtn}
          aria-expanded={sheets.open === it.id}
          aria-controls={PANE_ID[it.id]}
          data-testid={it.testId}
          data-offer={it.id === 'right' && offer && sheets.open !== 'right' ? '' : undefined}
          onClick={() => sheets.toggle(it.id)}
        >
          {it.icon}
          <span>{it.label}</span>
        </button>
      ))}
    </nav>
  );
}
