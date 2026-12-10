// U1c-2a: the Datasets section: open files (drop or click; the formats line), paste, each failed read with its fixes
// (A3, P23), the starter waveforms, the open datasets (choose, remove; the last one stays) with the active one's read
// notes. U1c-3a: an opened dataset is a Compare row; whether it is shown on the plot is chosen in the Compare dock tab.
// U1c-3b (D22, P3): the starter waveforms are the examples' one home (the Examples workspace went), each described in
// its tooltip; X1's start screen adds their pictures.
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { useI18n } from '../../../lib/ui/i18n';
import type { TranslationKey } from '../../../lib/ui/translations';
import type { ParsedDataset } from '../../../lib/fft/types';
import { BUILTIN_PRESETS, type BuiltinPresetId } from '../../../lib/fft/data/presets';
import { OPEN_ACCEPT, type ReadProblem } from '../../../lib/fft/data/open';
import { fmtInt, fmtParams } from '../../../lib/fft/format';
import type { ImportFixId } from '../../../lib/waveforms/stream/csv';
import { selectActivePreset, type FftState } from '../../../lib/fft/state/store';
import { useFft, useStore } from '../fftStore';
import { SetupSection } from './Section';
import s from '../../../styles/FftSetup.module.css';

/** A3 (P23): a failed read as the section shows it; `retry` re-reads that file with one of the readers' fixes. */
export interface ReadProblemView extends ReadProblem {
  retry?: (fix: ImportFixId) => void;
}

export interface DatasetsSectionProps {
  datasets: ParsedDataset[];
  parseError: string | null;
  readProblems: ReadProblemView[];
  onSelectDataset: (id: string) => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onPasteText: (text: string) => void;
  onLoadPreset: (id: BuiltinPresetId) => void;
}

const selectDatasetsDoc = (st: FftState) => st.history.present.datasets;

/** X1b-1a: the window event that opens the paste text box and focuses it (the start screen's Paste data, FftTool). */
export const PASTE_OPEN = 'fft-paste-open';

export default function DatasetsSection({ datasets, parseError, readProblems, onSelectDataset, onUploadFiles, onPasteText, onLoadPreset }: DatasetsSectionProps) {
  const { t } = useI18n();
  const store = useStore();
  const doc = useFft(selectDatasetsDoc);
  const activePresetId = useFft(selectActivePreset);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  const [pasteAsk, setPasteAsk] = useState(0);
  useEffect(() => {
    const ask = () => {
      setPasteOpen(true);
      setPasteAsk((n) => n + 1);
    };
    window.addEventListener(PASTE_OPEN, ask);
    return () => window.removeEventListener(PASTE_OPEN, ask);
  }, []);
  useEffect(() => {
    if (pasteAsk) pasteRef.current?.focus();
  }, [pasteAsk]);

  const activeId = (doc.activeId && datasets.some((d) => d.id === doc.activeId) ? doc.activeId : datasets[0]?.id) ?? '';
  const active = datasets.find((d) => d.id === activeId);
  // The last dataset stays (the page always has one to analyse).
  const remove = (id: string) => {
    if (store.getState().history.present.datasets.list.length > 1) store.dispatch({ type: 'removeDataset', id });
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) onUploadFiles(e.dataTransfer.files);
  };

  return (
    <SetupSection id="datasets">
      <div
        role="button"
        tabIndex={0}
        className={`${s.drop} ${dragging ? s.dropActive : ''}`}
        onClick={() => fileRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <span className={s.dropMain}>{t('fft.setup.open')}</span>
        {t('fft.data.formats')}
        <input
          ref={fileRef}
          type="file"
          multiple
          accept={OPEN_ACCEPT}
          data-testid="fft-file-input"
          hidden
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onUploadFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
      </div>
      <div className={s.actions}>
        <button type="button" className={s.btn} aria-expanded={pasteOpen} onClick={() => setPasteOpen((v) => !v)}>
          {t('fft.data.pasteBtn')}
        </button>
      </div>
      {pasteOpen && (
        <>
          <textarea
            ref={pasteRef}
            className={s.textarea}
            placeholder={t('fft.data.pastePlaceholder')}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            aria-label={t('fft.data.pastePlaceholder')}
          />
          <div className={s.actions}>
            <button type="button" className={s.btn} onClick={() => setPasteOpen(false)}>
              {t('fft.data.pasteCancel')}
            </button>
            <button
              type="button"
              className={s.btn}
              onClick={() => {
                if (!pasteText.trim()) return;
                onPasteText(pasteText);
                setPasteText('');
                setPasteOpen(false);
              }}
            >
              {t('fft.data.pasteLoad')}
            </button>
          </div>
        </>
      )}

      {parseError && <div className={`${s.error} ${s.wide}`} role="alert" data-testid="fft-parse-error">{parseError}</div>}
      {readProblems.map((p, i) => (
        <div
          key={`${p.file}-${i}`}
          className={`${s.error} ${s.wide}`}
          role="alert"
          data-testid="fft-read-error"
          data-key={p.key}
          data-line={p.line ?? ''}
          data-column={p.column ?? ''}
        >
          <div>{t(`fft.data.err.${p.key}` as TranslationKey, fmtParams(p.params))}</div>
          {p.line !== undefined && p.params.excerpt && <code>{p.params.excerpt}</code>}
          {p.retry && p.fixes.length > 0 && (
            <div className={s.actions}>
              {p.fixes.map((f) => (
                <button key={f} type="button" className={s.btn} data-fix={f} onClick={() => p.retry?.(f)}>
                  {t(`fft.data.fix.${f}` as TranslationKey)}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}

      <div className={s.subhead}>{t('fft.data.presetsLabel')}</div>
      <div className={s.presets}>
        {BUILTIN_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            title={t(`fft.preset.${p.id}.tip`)}
            data-testid={`fft-example-${p.id}`}
            aria-pressed={activePresetId === p.id}
            className={`${s.preset} ${activePresetId === p.id ? s.presetOn : ''}`}
            onClick={() => onLoadPreset(p.id)}
          >
            {t(`fft.preset.${p.id}`)}
          </button>
        ))}
      </div>

      {datasets.length > 0 && (
        <>
          <div className={s.subhead}>{t('fft.data.loadedFiles')}</div>
          <div className={s.list}>
            {datasets.map((ds) => (
              <div key={ds.id} className={`${s.dataset} ${ds.id === activeId ? s.datasetOn : ''}`} data-active={ds.id === activeId ? '' : undefined}>
                <button type="button" className={s.datasetName} data-testid="fft-dataset-name" title={ds.name} aria-current={ds.id === activeId ? 'true' : undefined} onClick={() => onSelectDataset(ds.id)}>
                  {ds.name}
                </button>
                <span className={s.datasetRows}>{fmtInt(ds.rows)}</span>
                {datasets.length > 1 && (
                  <button type="button" className={s.datasetRemove} onClick={() => remove(ds.id)} aria-label={`${t('fft.data.removeFile')} ${ds.name}`}>
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
          {active?.readNotes?.map((n, i) => (
            <p key={`${n.key}-${i}`} className={s.hint} data-testid="fft-read-note" data-key={n.key}>
              {t(`fft.data.note.${n.key}` as TranslationKey, fmtParams(n.params))}
            </p>
          ))}
        </>
      )}
    </SetupSection>
  );
}
