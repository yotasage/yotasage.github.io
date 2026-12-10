// E1d-2 (docs/fft/notes-E1d-2.md; research notes-E1-research.md §3, D24): the Export dialog's caption part, in its
// setup column: the switch that draws the conditions caption under the figure (./captionSetting.ts, on by default,
// remembered), a short note beside it when the figure cuts the caption at this size (IEEE one column keeps 6 lines and
// ends them with "…"), the caption's whole text, and Copy, which always carries the whole text escaped for a LaTeX
// `\caption{…}` (a paper's caption belongs in the text: lib/fft/export/escape.ts `escapeLatex`). The text and Copy are
// there with the switch off too. BL336 (E1e): with no choice stored the switch starts off at a size that would cut the
// caption, and a note beside it says why (`offByDefault`).
import { useState } from 'react';
import { useI18n } from '../../../lib/ui/i18n';
import { escapeLatex } from '../../../lib/fft/export/escape';
import { IconCheck, IconCopy } from '../../Plotter/PlotterIcons';
import styles from '../../../styles/Plotter.module.css';
import x from '../../../styles/FftExport.module.css';

export interface ExportCaptionProps {
  on: boolean;
  onChange: (on: boolean) => void;
  /** The caption's whole text (lib/fft/export/caption.ts `captionText`). */
  text: string;
  /** The lines the figure keeps when it cuts the caption at this size, else null. */
  cutAt: number | null;
  /** BL336: off because nothing is stored and this size would cut it (a note says so). */
  offByDefault: boolean;
}

export default function ExportCaption({ on, onChange, text, cutAt, offByDefault }: ExportCaptionProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState<'ok' | 'no' | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(escapeLatex(text));
      setCopied('ok');
    } catch {
      setCopied('no');
    }
    window.setTimeout(() => setCopied(null), 1800);
  };
  return (
    <div className={`${styles.field} ${x.caption}`} role="group" aria-labelledby="fft-export-caption-head" data-testid="fft-export-caption-part" data-on={on} data-cut={cutAt ?? ''}>
      <span id="fft-export-caption-head" className={styles.fieldLabel}>{t('fft.export.captionHead')}</span>
      <label className={`${styles.checkLabel} ${x.check}`}>
        <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} data-testid="fft-export-caption" />
        {t('fft.export.captionOn')}
      </label>
      {!on && offByDefault && (
        <p className={styles.infoNote} data-testid="fft-export-caption-off">{t('fft.export.captionOffCut')}</p>
      )}
      {on && cutAt !== null && (
        <p className={styles.infoNote} data-testid="fft-export-caption-cut">{t('fft.export.captionCut', { n: cutAt })}</p>
      )}
      <p className={x.captionText} data-testid="fft-export-caption-text">{text}</p>
      <div className={x.captionRow}>
        <button type="button" className={styles.toolBtn} onClick={copy} title={t('fft.export.captionCopyTip')} data-testid="fft-export-caption-copy">
          {copied === 'ok' ? <IconCheck size={13} /> : <IconCopy size={13} />}
          {copied === 'ok' ? t('fft.export.copied') : t('fft.export.captionCopy')}
        </button>
        <span className={x.captionStatus} role="status" aria-live="polite">{copied === 'no' ? t('fft.export.noClipboardText') : ''}</span>
      </div>
    </div>
  );
}
