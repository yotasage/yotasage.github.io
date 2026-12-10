import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { sheetAfterSwipe } from '../../lib/plotter/shellLayout';
import type { SheetSize } from '../../lib/plotter/shellLayout';
import type { TFunc } from '../../lib/ui/i18n';
import shell from '../../styles/PlotterShell.module.css';
import type { LeftPart } from './useSerialLayout';

/*
 * The serial monitor's phone layout (S5d1, design.md "Phone layout", D230–D233), on the plotter's pattern
 * (components/Plotter/PhoneSheet.tsx, plotter design.md §9): below 768 px the left column (Ports, or Loggers with Logs:
 * the part the bottom bar asked for, D300) and the Inspector (a port, the logger editor or a tile) are bottom sheets over the terminal, half or nearly full
 * height, one at a time. Each has a head with a drag handle (sheetAfterSwipe), a size button and a close button;
 * opening one moves the focus to its title and closing it gives the focus back to what opened it; Escape closes it.
 * The bottom bar (PhoneNav) opens them. The sheets are the shell's own panes (`.left`, `.right`) styled as sheets by
 * PlotterShell.module.css's phone rules, so nothing is mounted again when the width crosses 768 px, and the terminal
 * behind keeps following.
 */

export type SheetId = 'left' | 'right';
export type { LeftPart };

const PANE_ID: Record<SheetId, string> = { left: 'serial-left-pane', right: 'serial-right-pane' };

export interface PhoneSheets {
  /** The open sheet, or null (always null above the phone width). */
  open: SheetId | null;
  size: SheetSize;
  part: LeftPart;
  setSize: (s: SheetSize) => void;
  close: (id: SheetId) => void;
  toggle: (id: SheetId, part?: LeftPart) => void;
}

interface Panes {
  phone: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  setOpen: (id: SheetId, open: boolean) => void;
  /** The left column's part (useSerialLayout): on a phone the left sheet shows only it (D300). */
  part: LeftPart;
  setPart: (p: LeftPart) => void;
  /** U1a (D353): a part opened from the bottom bar is unfolded, so its sheet never opens on a bare header. */
  onShowPart?: (p: LeftPart) => void;
}

/** One sheet at a time, its size, the focus moved in and back, and Escape. */
export function useSerialSheets({ phone, leftOpen, rightOpen, setOpen, part, setPart, onShowPart }: Panes): PhoneSheets {
  const [size, setSize] = useState<SheetSize>('half');
  const prev = useRef({ left: false, right: false });
  const returnTo = useRef<HTMLElement | null>(null);
  const last = useRef<SheetId | null>(null);
  const now = { left: leftOpen, right: rightOpen };
  const open: SheetId | null = !phone ? null : rightOpen ? 'right' : leftOpen ? 'left' : null;

  // Before paint: the newly opened sheet closes the other, starts half height and takes the focus.
  useLayoutEffect(() => {
    const p = prev.current;
    prev.current = { left: leftOpen, right: rightOpen };
    if (!phone) return;
    const opened = (['right', 'left'] as const).find((k) => now[k] && !p[k]);
    if (opened) {
      const wasOpen = p.left || p.right;
      for (const k of ['left', 'right'] as const) if (k !== opened && now[k]) setOpen(k, false);
      setSize('half');
      last.current = opened;
      if (!wasOpen) returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      document.querySelector<HTMLElement>(`#${PANE_ID[opened]} [data-sheet-title]`)?.focus({ preventScroll: true });
    } else if (!leftOpen && !rightOpen && (p.left || p.right)) {
      // WebKit does not focus a pressed button: then the focus goes to the bottom bar's button of the sheet.
      const kept = returnTo.current;
      const back = kept?.isConnected && kept !== document.body && !kept.closest('[hidden]')
        ? kept
        : last.current ? document.querySelector<HTMLElement>(`[data-testid=serial-nav-${last.current === 'left' ? part : 'inspector'}]`) : null;
      returnTo.current = null;
      back?.focus({ preventScroll: true });
    }
    // `now` is rebuilt from the two flags each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, leftOpen, rightOpen, setOpen]);

  // Escape closes the open sheet when nothing inside it (a list, a menu, a field) has taken the key first.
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
    part,
    setSize,
    close: (id) => setOpen(id, false),
    toggle: (id, want) => {
      if (id === 'left' && want) {
        setPart(want);
        if (!now.left || want !== part) onShowPart?.(want);
        // Open on the other part: the sheet stays, shows the part asked for under its own title, and the focus moves
        // to that title.
        if (now.left && want !== part) {
          requestAnimationFrame(() => document.querySelector<HTMLElement>(`#${PANE_ID.left} [data-sheet-title]`)?.focus({ preventScroll: true }));
          return;
        }
      }
      setOpen(id, !now[id]);
    },
  };
}

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

const ICONS = {
  full: <Svg><path d="M3 6V3h3M13 6V3h-3M3 10v3h3M13 10v3h-3" /></Svg>,
  half: <Svg><path d="M6 3v3H3M10 3v3h3M6 13v-3H3M10 13v-3h3" /></Svg>,
  close: <Svg><path d="M4 4l8 8M12 4l-8 8" /></Svg>,
  ports: <Svg><path d="M6 2v3M10 2v3M4.5 5h7v2.5a3.5 3.5 0 0 1-7 0V5ZM8 11v3" /></Svg>,
  loggers: <Svg><circle cx="8" cy="8" r="3" /><circle cx="8" cy="8" r="5.75" /></Svg>,
  inspector: <Svg><rect x="2.5" y="2.5" width="11" height="11" rx="1.5" /><path d="M10 2.5v11" /></Svg>,
};

/** A sheet's head: the drag handle with the title, the size button and the close button. */
/** `tabs` (U1b, D386: the Inspector's tabs) take the title's place; the shown tab then carries `data-sheet-title`. */
export function SheetHead({ id, title, sheets, t, tabs }: { id: SheetId; title: string; sheets: PhoneSheets; t: TFunc; tabs?: ReactNode }) {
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
      data-testid={`serial-sheet-head-${id}`}
      title={t('serialPhone.handle')}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={(e) => onEnd(e, false)}
      onPointerCancel={(e) => onEnd(e, true)}
    >
      <span className={shell.sheetGrip} aria-hidden="true" />
      {tabs ?? <h2 className={shell.sheetTitle} tabIndex={-1} data-sheet-title="">{title}</h2>}
      <button
        type="button"
        className={shell.sheetBtn}
        aria-label={full ? t('serialPhone.half') : t('serialPhone.full')}
        title={full ? t('serialPhone.half') : t('serialPhone.full')}
        data-testid={`serial-sheet-size-${id}`}
        onClick={() => sheets.setSize(full ? 'half' : 'full')}
      >
        {full ? ICONS.half : ICONS.full}
      </button>
      <button
        type="button"
        className={shell.sheetBtn}
        aria-label={t('serialPhone.close')}
        title={t('serialPhone.close')}
        data-testid={`serial-sheet-close-${id}`}
        onClick={() => sheets.close(id)}
      >
        {ICONS.close}
      </button>
    </div>
  );
}

/**
 * The phone's bottom bar: Ports and Loggers (the left sheet, on the part asked for) and the Inspector, each a labelled
 * button of the bar's height that opens or closes its sheet. The Inspector's is disabled, with its reason, until
 * something has one (a port, a logger being edited or a tile).
 */
export function PhoneNav({ sheets, t, hasRight }: { sheets: PhoneSheets; t: TFunc; hasRight: boolean }) {
  const items: { key: string; id: SheetId; part?: LeftPart; label: string; icon: ReactNode }[] = [
    { key: 'ports', id: 'left', part: 'ports', label: t('serialPhone.ports'), icon: ICONS.ports },
    { key: 'loggers', id: 'left', part: 'loggers', label: t('serialPhone.loggers'), icon: ICONS.loggers },
    { key: 'inspector', id: 'right', label: t('serialPhone.inspector'), icon: ICONS.inspector },
  ];
  return (
    <nav className={shell.phoneNav} aria-label={t('serialPhone.nav')} data-testid="serial-phone-nav">
      {items.map((it) => {
        const off = it.id === 'right' && !hasRight;
        const shown = sheets.open === it.id && (!it.part || sheets.part === it.part);
        return (
          <button
            key={it.key}
            type="button"
            className={shell.phoneNavBtn}
            aria-expanded={shown}
            aria-controls={PANE_ID[it.id]}
            disabled={off}
            title={off ? t('serialPhone.noInspector') : undefined}
            data-testid={`serial-nav-${it.key}`}
            onClick={() => sheets.toggle(it.id, it.part)}
          >
            {it.icon}
            <span>{it.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
