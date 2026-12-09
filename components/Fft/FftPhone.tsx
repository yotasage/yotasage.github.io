// FFT U5a (design.md §5, after the plotter's PhoneSheet.tsx and PhoneTopBar.tsx, docs/plotter/modules-page-phone.md):
// below 768 px the plot comes first. The toolbar row is a top bar (the plot view menu, Undo, Redo and More, whose panel
// holds the rest of the toolbar: the view's choices, Show, the tools and view buttons, Export); Data & Setup, Results
// and the dock are bottom sheets over the plot, one at a time, opened from the bottom bar. The plotter's sheet code
// names its own panes, words and test ids, so the FFT keeps this small copy on the plotter's `sheetAfterSwipe`.
import { DIALOG_FOCUSABLE } from './useDialogFocus';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode, Ref } from 'react';
import { FFT_SHELL } from '../../lib/fft/layout';
import { sheetAfterSwipe, type SheetSize } from '../../lib/plotter/shellLayout';
import { useI18n } from '../../lib/ui/i18n';
import shell from '../../styles/FftShell.module.css';
import { IconDockUp, IconMaximize, IconMinimize, IconMore, IconPanelLeft, IconPanelRight, IconX } from '../Plotter/PlotterIcons';
import { UndoRedo } from './fftStore';

export type SheetId = 'left' | 'right' | 'dock';
const ORDER = ['right', 'left', 'dock'] as const;
const NAV = 'fft-phone-nav';
/** A press inside these never closes a sheet: its own dialogs (Coherent setup, the site's palette and settings) and Theory. */
const KEEP = '[role=dialog], [aria-modal=true], [data-testid=fft-theory]';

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

const paneOf = (id: SheetId) => document.getElementById(FFT_SHELL.ids[id]);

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
      if (e.key !== 'Escape' || e.defaultPrevented) return;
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

/** A sheet's head: the handle with the title (a swipe up makes it full, down half or closed), size and close. */
export function SheetHead({ id, title, sheets }: { id: SheetId; title: string; sheets: FftSheets }) {
  const { t } = useI18n();
  const drag = useRef<{ y0: number; pointer: number } | null>(null);
  const full = sheets.size === 'full';
  const sheetOf = () => paneOf(id);

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    drag.current = { y0: e.clientY, pointer: e.pointerId };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer cannot be captured */ }
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    // The sheet follows the finger down; up it moves a little only, as a hint that it grows.
    sheetOf()?.style.setProperty('--sheet-dy', `${Math.round(Math.max(e.clientY - d.y0, -24))}px`);
  };
  const onEnd = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    drag.current = null;
    const sheet = sheetOf();
    sheet?.style.removeProperty('--sheet-dy');
    if (cancelled) return;
    const next = sheetAfterSwipe(sheets.size, e.clientY - d.y0, sheet?.offsetHeight ?? 0);
    if (next === 'closed') sheets.close(id);
    else if (next !== sheets.size) sheets.setSize(next);
  };
  const sizeLabel = full ? t('fft.sheet.half') : t('fft.sheet.full');

  return (
    <div
      className={shell.sheetHead}
      data-testid={`fft-sheet-head-${id}`}
      title={t('fft.sheet.handle')}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={(e) => onEnd(e, false)}
      onPointerCancel={(e) => onEnd(e, true)}
    >
      <span className={shell.sheetGrip} aria-hidden="true" />
      <h2 className={shell.sheetTitle} tabIndex={-1} data-sheet-title="">{title}</h2>
      <button type="button" className={shell.sheetBtn} aria-label={sizeLabel} title={sizeLabel} data-testid={`fft-sheet-size-${id}`} onClick={() => sheets.setSize(full ? 'half' : 'full')}>
        {full ? <IconMinimize /> : <IconMaximize />}
      </button>
      <button type="button" className={shell.sheetBtn} aria-label={t('fft.sheet.close')} title={t('fft.sheet.close')} data-testid={`fft-sheet-close-${id}`} onClick={() => sheets.close(id)}>
        <IconX />
      </button>
    </div>
  );
}

/** The bottom bar: Data & Setup, Results and the dock, each a labelled button with the desktop toggle's test id. */
export function PhoneNav({ sheets }: { sheets: FftSheets }) {
  const { t } = useI18n();
  const items: { id: SheetId; label: string; icon: ReactNode }[] = [
    { id: 'left', label: t('fft.shell.left'), icon: <IconPanelLeft /> },
    { id: 'right', label: t('fft.shell.right'), icon: <IconPanelRight /> },
    { id: 'dock', label: t('fft.sheet.dock'), icon: <IconDockUp /> },
  ];
  return (
    <nav className={shell.phoneNav} aria-label={t('fft.sheet.nav')} data-testid={NAV}>
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          className={shell.phoneNavBtn}
          aria-expanded={sheets.open === it.id}
          aria-controls={FFT_SHELL.ids[it.id]}
          data-testid={`fft-toggle-${it.id}`}
          onClick={() => sheets.toggle(it.id)}
        >
          {it.icon}
          <span>{it.label}</span>
        </button>
      ))}
    </nav>
  );
}

/** A press on a button that acts (not one that opens a list or a menu) closes More, so the plot shows the change. */
function acts(e: ReactMouseEvent<HTMLElement>): boolean {
  const b = (e.target as HTMLElement).closest('button');
  return !!b && !b.disabled && !b.hasAttribute('aria-expanded') && !b.hasAttribute('aria-haspopup') && b.getAttribute('role') !== 'option';
}

/**
 * The phone's top bar (the toolbar row's content below 768 px): the plot view menu (PlotToolbar fills `views`), Undo,
 * Redo and More. More's panel holds the places of the plot's toolbar part and the view bar and exports, mounted while
 * it is closed (hidden), so nothing in the plot renders again when it opens. It closes on Escape (the focus back on
 * More), a press outside, and after a button that acts.
 */
export function PhoneTopBar({ views, toolbar, exports }: { views: Ref<HTMLDivElement>; toolbar: Ref<HTMLDivElement>; exports: Ref<HTMLDivElement> }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // U6b-1 (P39): opened, the focus goes to More's first control (Escape or an acting button give it back to More).
  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>(DIALOG_FOCUSABLE)?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const down = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (el?.isConnected && !wrap.current?.contains(el) && !el.closest(KEEP)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !wrap.current?.contains(e.target as Node)) return;
      e.preventDefault();
      setOpen(false);
      btn.current?.focus();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  return (
    <>
      <div ref={views} className={shell.phoneViews} />
      <UndoRedo />
      <div ref={wrap} className={shell.phoneMoreWrap}>
        <button
          ref={btn}
          type="button"
          className={shell.phoneMore}
          aria-expanded={open}
          aria-controls="fft-phone-more-panel"
          title={t('fft.phone.moreTip')}
          data-testid="fft-phone-more"
          onClick={() => setOpen((o) => !o)}
        >
          <IconMore />
          <span>{t('fft.phone.more')}</span>
        </button>
        <div
          id="fft-phone-more-panel"
          role="group"
          aria-label={t('fft.phone.moreTip')}
          className={shell.phoneMorePanel}
          data-testid="fft-phone-more-panel"
          ref={panel}
          hidden={!open}
          onClick={(e) => {
            if (!acts(e)) return;
            setOpen(false);
            btn.current?.focus({ preventScroll: true });
          }}
        >
          <div ref={toolbar} className={shell.toolbarPlot} />
          <div ref={exports} className={shell.toolbarExports} role="group" aria-label={t('fft.shell.exports')} />
        </div>
      </div>
    </>
  );
}
