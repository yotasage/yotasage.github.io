/**
 * L6a: the start area when nothing is open (design.md "States", plotter ux.md §6): drop zone, Open, Paste, "Try an
 * example" (D15), the formats read, and "Files stay on this device". While files are read it says so; the status line
 * shows the progress.
 */
import { useState, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { IconPaste, IconSparkles, IconUploadCloud } from '../Plotter/PlotterIcons';
import s from '../../styles/InlPanels.module.css';

export default function StartArea({ opening, error, onOpen, onPaste, onExample, recent }: { opening: boolean; error: string | null; onOpen(): void; onPaste(text: string): void; onExample(): void; recent?: ReactNode }) {
  const { t } = useI18n();
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  return (
    <div className={s.start} data-testid="inl-start">
      <div className={s.startCol}>
      {recent}
      <div className={s.drop}>
        <IconUploadCloud size={32} />
        <h2 className={s.startTitle}>{opening ? t('inl.start.opening') : t('inl.start.title')}</h2>
        <p className={s.muted}>{t('inl.start.lead')}</p>
        <div className={s.rowBtns}>
          <button type="button" className={`${s.btn} ${s.primary}`} onClick={onOpen} data-testid="inl-start-open" disabled={opening}>{t('inl.open.files')}</button>
          <button type="button" className={s.btn} onClick={() => setPasting((p) => !p)} aria-expanded={pasting} data-testid="inl-start-paste" disabled={opening}>
            <IconPaste /> {t('inl.open.paste')}
          </button>
          <button type="button" className={s.btn} onClick={onExample} data-testid="inl-start-example" disabled={opening}>
            <IconSparkles /> {t('inl.open.example')}
          </button>
        </div>
        {pasting && (
          <form
            className={s.pasteForm}
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) onPaste(text);
            }}
          >
            <textarea className={s.textarea} value={text} onChange={(e) => setText(e.target.value)} rows={6} aria-label={t('inl.open.pasteLabel')} placeholder={t('inl.open.pasteHint')} spellCheck={false} data-testid="inl-paste-text" />
            <button type="submit" className={s.btn} disabled={!text.trim()}>{t('inl.open.pasteOpen')}</button>
          </form>
        )}
        <p className={s.muted}>{t('inl.start.formats')}</p>
        <p className={s.private}>{t('inl.start.private')}</p>
        {error && <p className={s.failed} role="alert">{error}</p>}
      </div>
      </div>
    </div>
  );
}
