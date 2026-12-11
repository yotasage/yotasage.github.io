// V2b (feedback-2.md "The model", D570): the left column's Captures section, between Ports and Loggers, foldable as
// they are (R21: kept in `serial.layout`; folded it shows how many captures the list has). Its header and empty line
// are on the first load; the rows (each capture in words, its values with their latest reading, unit and pin, "Used
// by" with its links, the delete question) are CaptureRows.tsx, loaded on first use (B-JS). "+" and a click on a row
// call the page's `openCapture` (Inspector › Capture, V3).
import type { ReactNode } from 'react';
import type { ListCapture } from '../../lib/serial/page/captureList';
import type { TFunc } from '../../lib/ui/i18n';
import s from '../../styles/Serial.module.css';
import lg from '../../styles/SerialLoggers.module.css';
import { model } from './modelLoad';
import { FoldHead } from './SectionFold';

export function CapturesPanel({ t, captures, folded, onFold, onNew, rows }: {
  t: TFunc;
  captures: readonly ListCapture[];
  folded: boolean;
  onFold: (fold: boolean) => void;
  onNew: () => void;
  /** The rows (CaptureRows), drawn while the section is open and the list has captures. */
  rows: ReactNode;
}) {
  const n = captures.length;
  return (
    <section className={`${lg.panel} ${lg.capsPanel} ${s.foldable}`} data-testid="serial-captures" aria-label={t('serial.caps.title')} data-folded={folded ? '' : undefined}>
      <div className={`${s.panelHead} ${lg.head}`}>
        <FoldHead
          title={t('serial.caps.title')}
          folded={folded}
          onFold={onFold}
          testId="serial-captures-fold"
          controls="serial-captures-body"
          summary={<span className={s.foldCount} data-testid="serial-captures-count">{n === 1 ? t('serial.fold.captures1') : t('serial.fold.captures', { n })}</span>}
        />
        <button type="button" className={lg.headBtn} onClick={onNew} title={t('serial.caps.newTitle')} aria-label={t('serial.caps.new')} data-testid="serial-capture-new">
          +
        </button>
      </div>
      {/* until the model part has read the kept list (D560) the list is not known: no "No captures yet" flash */}
      {folded || (n === 0 && !model()) ? null : n === 0 ? <p className={s.empty} id="serial-captures-body">{t('serial.caps.none')}</p> : rows}
    </section>
  );
}
