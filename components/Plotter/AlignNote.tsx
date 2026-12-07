/**
 * N4b: the note over the plot while a formula result over its own X (xcorr over the lag, H(f) over the frequency) is
 * shown: the plot has one X axis, so the traces over time were hidden when it opened. "Show the time traces" brings
 * them back (one undo step; also in the palette), × closes the note (ux.md §1 "No forced modes").
 */
import { useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import css from '../../styles/PlotterAlign.module.css';
import { IconX } from './PlotterIcons';
import type { OwnView } from './useFormulaTraces';
import '../../lib/ui/i18nRegister/plotterAlign';

export default function AlignNote({ view, onBack }: { view: OwnView; onBack: () => void }) {
  const { t } = useI18n();
  const [closed, setClosed] = useState<OwnView | null>(null);
  if (closed === view) return null;
  return (
    <div className={css.dock}>
      <div className={css.note} role="status" data-testid="plotter-ownx-note" data-kind={view.kind}>
        <span className={css.text}>{t(view.kind === 'freq' ? 'plotter.align.ownFreq' : 'plotter.align.ownLag', { name: view.name })}</span>
        <button type="button" className={styles.toolBtn} onClick={onBack} data-testid="plotter-ownx-back">{t('plotter.align.showTime')}</button>
        <button type="button" className={styles.iconBtn} aria-label={t('plotter.align.dismiss')} title={t('plotter.align.dismiss')} onClick={() => setClosed(view)} data-testid="plotter-ownx-dismiss">
          <IconX size={14} />
        </button>
      </div>
    </div>
  );
}
