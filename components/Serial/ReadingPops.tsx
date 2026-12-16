// The toolbar's Marks ▾ popover (S5b, D133), moved out of ReadingTools.tsx by S5d1 so it loads on first use (lazy.tsx,
// B-JS): mounted with its Popover only while open, so the Popover's own focus and placing run once the content is
// there. Colours ▾ was here too until S6d2, whose Inspector › Colour rules (RulesInspector.tsx) is now their one home.
import type { RefObject } from 'react';
import { BOOKMARK } from '../../lib/serial/store';
import css from '../../styles/SerialSend.module.css';
import Popover from './Popover';
import type { Reading } from './useReading';
import '../../lib/ui/i18nRegister/serialReadParts';

type PopProps = { rd: Reading; anchor: RefObject<HTMLElement | null>; onClose: () => void };

export function MarksPop({ rd, anchor, onClose }: PopProps) {
  return (
    <Popover open label={rd.t('serialSend.marks.title')} anchor={anchor} onClose={onClose} testId="serial-marks">
      <Marks rd={rd} onClose={onClose} />
    </Popover>
  );
}

function Marks({ rd, onClose }: { rd: Reading; onClose: () => void }) {
  const { t, mirror } = rd;
  void rd.marksTick;
  const lines = rd.markList(200);
  return (
    <>
      <div className={css.popHead}>
        <strong>{t('serialSend.marks.title')}</strong>
        <button type="button" className={css.x} data-close onClick={onClose} aria-label={t('serialSend.close')}>×</button>
      </div>
      <div className={css.row3}>
        <button type="button" className={css.link} onClick={() => rd.toggleMark()} data-testid="serial-mark-toggle">{t('serialSend.marks.toggle')}</button>
        <button type="button" className={css.link} onClick={() => rd.jumpMark(-1)}>{t('serialSend.marks.prev')}</button>
        <button type="button" className={css.link} onClick={() => rd.jumpMark(1)}>{t('serialSend.marks.next')}</button>
      </div>
      {lines.length === 0 ? (
        <p className={css.dim}>{t('serialSend.marks.empty')}</p>
      ) : (
        <ul className={css.markList} data-testid="serial-mark-list">
          {lines.map((n) => (
            <li key={n} className={css.markItem}>
              <button type="button" className={css.markGo} onClick={() => rd.viewRef.current?.scrollToLine(n, 'center')} data-testid="serial-mark-item">
                <span className={css.dim}>{t('serialSend.marks.line', { n: (n + 1).toLocaleString() })}</span>
                <span className={css.markText}>{mirror && mirror.has(n) ? mirror.text(n) : '…'}</span>
              </button>
              <button type="button" className={css.x} aria-label={t('serialSend.marks.remove')} title={t('serialSend.marks.remove')} onClick={() => {
                if (mirror && mirror.has(n) && mirror.flags(n) & BOOKMARK) rd.toggleMark(n);
              }}>×</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
