/**
 * W1 (D57): a toolbar menu's button that cannot open on the chart shown, kept in its place disabled with the reason as
 * its tooltip (the plotter's ToolbarMenu has no disabled state, and its files are shared with the FFT): the same
 * classes, icon and caret as ToolbarMenu's button, so nothing moves when it turns on. Used by FigureButton.tsx (no
 * figure in the slot yet) (W5b: the Traces button, TracesButton.tsx, is a plain button).
 */
import type { ReactNode } from 'react';
import tb from '../../styles/PlotterToolbar.module.css';

export default function OffMenu({ label, why, icon, testId, kind = 'menu' }: { label: string; why: string; icon: ReactNode; testId: string; kind?: 'menu' | 'dialog' }) {
  return (
    <button type="button" className={`${tb.btn} ${tb.menuBtn}`} disabled aria-label={label} title={why} aria-haspopup={kind} data-testid={testId}>
      {icon}
      <svg className={tb.caret} width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><path d="M1.5 3 4 5.5 6.5 3" /></svg>
    </button>
  );
}
