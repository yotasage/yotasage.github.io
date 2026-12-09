import type { CSSProperties, ReactNode } from 'react';
import type { TFunc } from '../../lib/ui/i18n';
import shell from '../../styles/PlotterShell.module.css';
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
 * touching the frame. Below 1024 px the side panels overlay the terminal (S5d makes the phone's sheets).
 */
export default function SerialShell({ t, layout: L, titleBar, toolbar, left, stage, right, status }: ShellProps) {
  const mode = L.mode === 'phone' ? 'narrow' : L.mode;
  const noRight = right === null;
  return (
    <div
      ref={L.shellRef}
      className={shell.shell}
      style={L.style}
      data-testid="serial-shell"
      data-mode={mode}
      data-left-open={L.leftOpen ? '' : undefined}
      data-right-open={L.rightOpen && !noRight ? '' : undefined}
    >
      {titleBar}
      <div className={shell.toolbarRow} role="region" aria-label={t('serial.a11y.toolbar')}>
        {toolbar}
      </div>
      <main id="main-content" ref={L.bodyRef} className={shell.body}>
        <div className={shell.mainRow} style={noRight ? NO_RIGHT : undefined}>
          <div id="serial-left-pane" className={shell.left} role="region" aria-label={t('serial.a11y.ports')}>
            {left}
          </div>
          <Splitter label={t('serial.shell.splitLeft')} props={L.splitter('left')} />
          <div className={shell.stage}>{stage}</div>
          {!noRight && <Splitter label={t('serial.shell.splitRight')} props={L.splitter('right')} />}
          <div id="serial-right-pane" className={shell.right} role="region" aria-label={t('serial.a11y.inspector')} hidden={noRight}>
            {right}
          </div>
        </div>
      </main>
      <div className={shell.status} data-testid="serial-status-line" role="region" aria-label={t('serial.a11y.status')}>
        {status}
      </div>
    </div>
  );
}
