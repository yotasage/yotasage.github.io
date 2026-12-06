import { useEffect, useMemo, useState, useRef } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { IconX } from './PlotterIcons';
import { useI18n } from '../../lib/ui/i18n';
import { CsvMappingConfig, inspectDelimitedText } from '../../lib/plotter/csvMapper';
import { parseEngNumber } from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';

interface CsvImportModalProps {
  open: boolean;
  rawText: string;
  filename: string;
  onImport: (text: string, filename: string, mapping: CsvMappingConfig) => void;
  onClose: () => void;
}

export default function CsvImportModal({
  open,
  rawText,
  filename,
  onImport,
  onClose,
}: CsvImportModalProps) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus(open, dialogRef);
  const [delimiterOverride, setDelimiterOverride] = useState<'auto' | ',' | ';' | '\t' | 'ws'>('auto');
  const [decimalCommaOverride, setDecimalCommaOverride] = useState<'auto' | 'yes' | 'no'>('auto');
  const [xColumn, setXColumn] = useState<number | 'index'>(0);
  const [sampleRateRaw, setSampleRateRaw] = useState('');
  const [selectedCols, setSelectedCols] = useState<number[]>([]);
  const [runLabel, setRunLabel] = useState('');

  const preview = useMemo(() => {
    if (!open || !rawText.trim()) return null;
    return inspectDelimitedText(
      rawText,
      delimiterOverride === 'auto' ? undefined : delimiterOverride,
      decimalCommaOverride === 'auto' ? undefined : decimalCommaOverride === 'yes'
    );
  }, [open, rawText, delimiterOverride, decimalCommaOverride]);

  useEffect(() => {
    if (!preview) return;
    setXColumn(preview.suggestedXCol);
    const defaultYs = preview.headers
      .map((_, i) => i)
      .filter((i) => preview.suggestedXCol === 'index' || i !== preview.suggestedXCol);
    setSelectedCols(defaultYs);
    setRunLabel(filename.replace(/\.[^.]+$/, ''));
  }, [preview, filename]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const toggleYCol = (idx: number) => {
    setSelectedCols((prev) =>
      prev.includes(idx) ? prev.filter((c) => c !== idx) : [...prev, idx].sort((a, b) => a - b)
    );
  };

  const handleConfirm = () => {
    if (!preview) return;
    const fs = parseEngNumber(sampleRateRaw);
    onImport(rawText, filename, {
      xColumn,
      sampleRateHz: xColumn === 'index' && fs && fs > 0 ? fs : null,
      includeColumns: selectedCols,
      delimiter: delimiterOverride === 'auto' ? undefined : delimiterOverride,
      decimalComma: decimalCommaOverride === 'auto' ? undefined : decimalCommaOverride === 'yes',
      runLabel: runLabel.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      className={styles.modalBackdrop}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('plotter.csv.title')}
        data-testid="plotter-csv-modal"
        ref={dialogRef}
        tabIndex={-1}
        className={`${styles.modalDialog} ${styles.modalDialogWide}`}
      >
        <div className={styles.modalHeader}>
          <div>
            <h2 className={styles.modalTitle}>{t('plotter.csv.title')}</h2>
            <p className={styles.modalSubtitle}>
              {filename}
              {preview ? ` · ${preview.totalRows.toLocaleString()} rows · ${preview.headers.length} columns` : ''}
            </p>
          </div>
          <button type="button" className={styles.iconBtn} aria-label={t('plotter.sheet.close')} onClick={onClose}>
            <IconX size={16} />
          </button>
        </div>

        {!preview ? (
          <div className={styles.errorBanner}>{t('plotter.csv.invalid')}</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div className={styles.controlRow} style={{ marginBottom: 0 }}>
              <div className={styles.field} style={{ flex: '1 1 150px' }}>
                <label className={styles.fieldLabel}>{t('plotter.csv.xAxisCol')}</label>
                <select
                  className={styles.select}
                  value={String(xColumn)}
                  onChange={(e) => {
                    const v = e.target.value;
                    const nextX = v === 'index' ? 'index' : Number(v);
                    setXColumn(nextX);
                    if (nextX !== 'index') {
                      setSelectedCols((prev) => prev.filter((c) => c !== nextX));
                    }
                  }}
                >
                  <option value="index">{t('plotter.csv.sampleIndex')}</option>
                  {preview.headers.map((h, i) => (
                    <option key={i} value={String(i)}>
                      Col {i + 1}: {h}
                    </option>
                  ))}
                </select>
              </div>

              {xColumn === 'index' && (
                <div className={styles.field} style={{ width: '140px' }}>
                  <label className={styles.fieldLabel}>{t('plotter.csv.sampleRate')}</label>
                  <input
                    type="text"
                    className={`${styles.input} ${styles.inputMono}`}
                    placeholder="e.g. 1MHz"
                    value={sampleRateRaw}
                    onChange={(e) => setSampleRateRaw(e.target.value)}
                  />
                </div>
              )}

              <div className={styles.field} style={{ width: '125px' }}>
                <label className={styles.fieldLabel}>{t('plotter.csv.delimiter')}</label>
                <select
                  className={styles.select}
                  value={delimiterOverride}
                  onChange={(e) => setDelimiterOverride(e.target.value as typeof delimiterOverride)}
                >
                  <option value="auto">Auto ({preview.delimiter === '\t' ? 'Tab' : preview.delimiter === 'ws' ? 'Space' : preview.delimiter})</option>
                  <option value=",">Comma (,)</option>
                  <option value=";">Semicolon (;)</option>
                  <option value={'\t'}>Tab</option>
                  <option value="ws">Whitespace</option>
                </select>
              </div>

              <div className={styles.field} style={{ width: '125px' }}>
                <label className={styles.fieldLabel}>{t('plotter.csv.decimal')}</label>
                <select
                  className={styles.select}
                  value={decimalCommaOverride}
                  onChange={(e) => setDecimalCommaOverride(e.target.value as typeof decimalCommaOverride)}
                >
                  <option value="auto">Auto ({preview.decimalComma ? ',' : '.'})</option>
                  <option value="no">Dot (1.23)</option>
                  <option value="yes">Comma (1,23)</option>
                </select>
              </div>

              <div className={styles.field} style={{ flex: '1 1 130px' }}>
                <label className={styles.fieldLabel}>{t('plotter.csv.runLabel')}</label>
                <input
                  type="text"
                  className={styles.input}
                  value={runLabel}
                  onChange={(e) => setRunLabel(e.target.value)}
                />
              </div>
            </div>

            {preview.timestampColDetected && (
              <div className={styles.infoNote}>{t('plotter.csv.timestampNote')}</div>
            )}

            <div className={styles.field}>
              <span className={styles.fieldLabel}>{t('plotter.csv.yCols')}</span>
              <div className={styles.signalChips}>
                {preview.headers.map((h, i) => {
                  if (xColumn !== 'index' && i === xColumn) return null;
                  const active = selectedCols.includes(i);
                  return (
                    <button
                      key={i}
                      type="button"
                      className={`${styles.signalChip} ${active ? styles.signalChipActive : ''}`}
                      onClick={() => toggleYCol(i)}
                    >
                      {h}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={styles.previewTableWrap}>
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    {preview.headers.map((h, i) => (
                      <th key={i}>
                        {h}
                        {xColumn === i ? ' (X)' : selectedCols.includes(i) ? ' (Y)' : ''}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.sampleRows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {preview.headers.map((_, cIdx) => (
                        <td key={cIdx}>{row[cIdx] ?? ''}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className={styles.modalFooter}>
          <span className={styles.runMeta}>
            {selectedCols.length} {t('plotter.csv.channelsSelected')}
          </span>
          <div className={styles.toolbarGroup}>
            <button type="button" className={styles.toolBtn} onClick={onClose}>
              {t('plotter.data.pasteCancel')}
            </button>
            <button
              type="button"
              className={`${styles.toolBtn} ${styles.toolBtnPrimary}`}
              disabled={!preview || selectedCols.length === 0}
              onClick={handleConfirm}
            >
              {t('plotter.csv.importBtn')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
