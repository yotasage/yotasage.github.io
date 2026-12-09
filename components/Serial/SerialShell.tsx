import type { CSSProperties, ReactNode } from 'react';
import type { TFunc } from '../../lib/ui/i18n';
import shell from '../../styles/PlotterShell.module.css';
import ph from '../../styles/SerialPhone.module.css';
import { usePreloadParts } from './lazy';
import { PhoneNav, SheetHead, useSerialSheets } from './PhoneSheets';
import type { SerialSplitterProps, useSerialLayout } from './useSerialLayout';

/** No Inspector yet: its splitter's and its own columns take no room. */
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
  status: ReactNode;
}

/**
 * The serial monitor's studio shell (D13, design.md "The shell"; after PlotterShell with the plotter's own regions and
 * styles): title bar, toolbar row, Ports | terminal | Inspector with splitters, and the status line, filling the
 * window (100dvh) above the site footer. No dock in phase 1. Slots are plain nodes, so each step adds its parts without
 * touching the frame. From 1024 px the panels sit beside the terminal and narrow it (D301); from 768 to 1023 px they
 * overlay it; below 768 px they are bottom sheets opened from the bottom bar (S5d1, PhoneSheets.tsx), one at a time,
 * the left one showing only the part asked for (D300).
 */
export default function SerialShell({ t, layout: L, titleBar, toolbar, left, stage, right, status }: ShellProps) {
  const phone = L.mode === 'phone';
  const noRight = right === null;
  usePreloadParts();
  const sheets = useSerialSheets({ phone, leftOpen: L.leftOpen, rightOpen: L.rightOpen && !noRight, setOpen: L.setOpen, part: L.leftPart, setPart: L.setLeftPart });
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
    >
      {titleBar}
      <div className={shell.toolbarRow} role="region" aria-label={t('serial.a11y.toolbar')}>
        {toolbar}
      </div>
      <main id="main-content" ref={L.bodyRef} className={shell.body}>
        <div className={shell.mainRow} style={noRight ? NO_RIGHT : undefined}>
          <div id="serial-left-pane" className={`${shell.left} ${ph.leftPane}`} role="region" aria-label={t('serial.a11y.ports')} data-part={L.leftPart}>
            {phone && <SheetHead id="left" title={t(L.leftPart === 'loggers' ? 'serialPhone.loggersTitle' : 'serialPhone.portsTitle')} sheets={sheets} t={t} />}
            <div className={ph.sheetBody}>{left}</div>
          </div>
          <Splitter label={t('serial.shell.splitLeft')} props={L.splitter('left')} />
          <div className={shell.stage}>{stage}</div>
          {!noRight && <Splitter label={t('serial.shell.splitRight')} props={L.splitter('right')} />}
          <div id="serial-right-pane" className={`${shell.right} ${ph.rightPane}`} role="region" aria-label={t('serial.a11y.inspector')} hidden={noRight}>
            {phone && !noRight && <SheetHead id="right" title={t('serialPhone.rightTitle')} sheets={sheets} t={t} />}
            {right}
          </div>
        </div>
      </main>
      <div className={shell.status} data-testid="serial-status-line" role="region" aria-label={t('serial.a11y.status')}>
        {status}
      </div>
      {phone && <PhoneNav sheets={sheets} t={t} hasRight={!noRight} />}
    </div>
  );
}
