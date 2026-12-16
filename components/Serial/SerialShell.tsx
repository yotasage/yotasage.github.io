import { useEffect } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { TFunc } from '../../lib/ui/i18n';
import shell from '../../styles/PlotterShell.module.css';
import ph from '../../styles/SerialPhone.module.css';
import sv from '../../styles/Serial.module.css';
import { usePreloadParts } from './lazy';
import { PhoneNav, SheetHead, useSerialSheets } from './PhoneSheets';
import type { SerialSplitterProps, useSerialLayout } from './useSerialLayout';

/** No Inspector yet, or hidden (V0: no rail, the toolbar's right end shows it again): its splitter's and its own
 * columns take no room. In the 768–1023 px overlay it lays over the terminal from the row's right edge either way. */
const NO_RIGHT = { gridTemplateColumns: 'var(--sh-lw, var(--sh-left)) var(--sh-split) minmax(0, 1fr) 0 0' } as CSSProperties;

function Splitter({ label, props }: { label: string; props: SerialSplitterProps }) {
  return <div {...props} className={shell.splitter} aria-label={label} title={label} data-testid={`serial-splitter-${props['data-pane']}`} />;
}

interface ShellProps {
  t: TFunc;
  layout: ReturnType<typeof useSerialLayout>;
  titleBar: ReactNode;
  toolbar: ReactNode;
  /** The left panel (Ports; S5a2 fills it, S5c adds Loggers). */
  left: ReactNode;
  /** The centre: the terminal (and later the values strip, the send bar and the macro row). */
  stage: ReactNode;
  /** The Inspector, or null while nothing has one (its column then takes no room). */
  right: ReactNode | null;
  /** U1b (D386): the Inspector's tabs for the phone's sheet head, in place of its title. */
  rightTabs?: ReactNode;
  status: ReactNode;
  /** U1a (R17): the Logs or Guide tab's view, shown over the Monitor while its tab is chosen (null on the Monitor). */
  view: ReactNode | null;
}

/**
 * The serial monitor's studio shell (D13, design.md "The shell"; after PlotterShell with the plotter's own regions and
 * styles): title bar, toolbar row, Ports | terminal | Inspector with splitters, and the status line, filling the
 * window (100dvh) above the site footer. No dock in phase 1. Slots are plain nodes, so each step adds its parts without
 * touching the frame. From 1024 px the panels sit beside the terminal and narrow it (D301); from 768 to 1023 px they
 * overlay it; below 768 px they are bottom sheets opened from the bottom bar (S5d1, PhoneSheets.tsx), one at a time,
 * the left one showing only the part asked for (D300). U1a (R17, D347): the title bar's Logs and Guide tabs show their
 * view over the Monitor (its toolbar and body), which stays laid out, hidden and inert underneath, so the terminal keeps
 * its size, scroll and selection and the ports their reading; the status line stays for every tab.
 */
export default function SerialShell({ t, layout: L, titleBar, toolbar, left, stage, right, rightTabs, status, view }: ShellProps) {
  const phone = L.mode === 'phone';
  const away = L.view !== 'monitor';
  // A phone's sheet belongs to the Monitor: it closes when another tab is chosen, and the bottom bar (kept, so the
  // Monitor keeps its height) goes back to the Monitor before it opens one (D353).
  const setOpen = L.setOpen;
  useEffect(() => {
    if (!away || !phone) return;
    setOpen('left', false);
    setOpen('right', false);
  }, [away, phone, setOpen]);
  // Escape in the Logs or Guide view is that view's: it never reaches the Monitor's document-level handlers (the
  // Inspector's close, the logger editor's), which would close what is hidden underneath (D349).
  const shellRef = L.shellRef;
  useEffect(() => {
    if (!away) return undefined;
    const root = shellRef.current;
    const inShell = (e: KeyboardEvent) => {
      if (e.key === 'Escape') e.stopPropagation();
    };
    const onBody = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (e.target === document.body || e.target === document.documentElement)) e.stopPropagation();
    };
    root?.addEventListener('keydown', inShell);
    window.addEventListener('keydown', onBody, true);
    return () => {
      root?.removeEventListener('keydown', inShell);
      window.removeEventListener('keydown', onBody, true);
    };
  }, [away, shellRef]);
  const noRight = right === null;
  // V0 (R23, D511): a hidden Inspector leaves no rail; its column and splitter take no room (a phone's sheets are not
  // in the grid)
  const rightGone = noRight || (!phone && (!L.rightOpen || L.mode === 'narrow'));
  const rightHidden = noRight || (!phone && !L.rightOpen);
  usePreloadParts();
  const sheets = useSerialSheets({ phone, leftOpen: L.leftOpen, rightOpen: L.rightOpen && !noRight, setOpen: L.setOpen, part: L.leftPart, setPart: L.setLeftPart, onShowPart: (p) => L.setFold(p, false) });
  return (
    <div
      ref={L.shellRef}
      className={shell.shell}
      style={L.style}
      data-testid="serial-shell"
      data-mode={L.mode}
      data-left-open={L.leftOpen ? '' : undefined}
      data-right-open={L.rightOpen && !noRight ? '' : undefined}
      data-sheet={sheets.open ?? undefined}
      data-sheet-size={sheets.open ? sheets.size : undefined}
      data-view={L.view}
    >
      {titleBar}
      <div className={sv.views}>
      <div id="serial-ws-panel-monitor" className={sv.monitorView} role="tabpanel" aria-labelledby="serial-ws-tab-monitor" inert={away} data-away={away ? '' : undefined} data-testid="serial-monitor-view">
      <div className={shell.toolbarRow} role="region" aria-label={t('serial.a11y.toolbar')}>
        {toolbar}
      </div>
      <main id="main-content" ref={L.bodyRef} className={shell.body}>
        <div className={shell.mainRow} style={rightGone ? NO_RIGHT : undefined}>
          <div id="serial-left-pane" className={`${shell.left} ${ph.leftPane}`} role="region" aria-label={t('serial.a11y.ports')} data-part={L.leftPart}>
            {phone && <SheetHead id="left" title={t(L.leftPart === 'loggers' ? 'serialPhone.loggersTitle' : 'serialPhone.portsTitle')} sheets={sheets} t={t} />}
            <div className={ph.sheetBody}>{left}</div>
          </div>
          <Splitter label={t('serial.shell.splitLeft')} props={L.splitter('left')} />
          <div className={shell.stage}>{stage}</div>
          {!rightHidden && <Splitter label={t('serial.shell.splitRight')} props={L.splitter('right')} />}
          <div id="serial-right-pane" className={`${shell.right} ${ph.rightPane}`} role="region" aria-label={t('serial.a11y.inspector')} hidden={rightHidden}>
            {phone && !noRight && <SheetHead id="right" title={t('serialPhone.rightTitle')} sheets={sheets} t={t} tabs={rightTabs} />}
            {right}
          </div>
        </div>
      </main>
      </div>
      {away && view}
      </div>
      <div className={shell.status} data-testid="serial-status-line" role="region" aria-label={t('serial.a11y.status')}>
        {status}
      </div>
      {phone && <PhoneNav sheets={away ? { ...sheets, toggle: (id, part) => { L.setView('monitor'); sheets.toggle(id, part); } } : sheets} t={t} hasRight={!noRight} />}
    </div>
  );
}
