// FFT U5a (design.md §5, after the plotter's PhoneSheet.tsx and PhoneTopBar.tsx, docs/plotter/modules-page-phone.md):
// below 768 px the plot comes first. The toolbar row is a top bar (the plot view menu, Undo, Redo and More, whose panel
// holds the rest of the toolbar: the view's choices, Show, the tools and view buttons, Export); Data & Setup, Results
// and the dock are bottom sheets over the plot, one at a time, opened from the bottom bar. The plotter's sheet code
// names its own panes, words and test ids, so the FFT keeps this small copy on the plotter's `sheetAfterSwipe`.
// U7: the sheets' state is ./fftSheets.ts (first load); these bars and heads load only on a phone (./lazy.tsx).
import { DIALOG_FOCUSABLE } from './useDialogFocus';
import { useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode, Ref } from 'react';
import { FFT_SHELL } from '../../lib/fft/layout';
import { sheetAfterSwipe } from '../../lib/plotter/shellLayout';
import { useI18n } from '../../lib/ui/i18n';
import shell from '../../styles/FftShell.module.css';
import { IconDockUp, IconMaximize, IconMinimize, IconMore, IconPanelLeft, IconPanelRight, IconX } from '../Plotter/PlotterIcons';
import { UndoRedo } from './fftStore';
import { KEEP, NAV, paneOf, type FftSheets, type SheetId } from './fftSheets';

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
/** U7 (D40): `tabs`, the Analyzer · Theory tabs, come first; while Theory shows (`away`) they stay and the rest of the
 *  bar is hidden and inert under the view (FftShell). */
/** X2b-2: `help`, the Keyboard shortcuts button (FftShell), last in More's panel. */
export function PhoneTopBar({ views, toolbar, exports, tabs, away, help }: { views: Ref<HTMLDivElement>; toolbar: Ref<HTMLDivElement>; exports: Ref<HTMLDivElement>; tabs: ReactNode; away: boolean; help?: ReactNode }) {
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
      {tabs}
      <div className={shell.contents} inert={away} data-away={away ? '' : undefined}>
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
          {help}
        </div>
      </div>
      </div>
    </>
  );
}
