import { Copy, X } from './StudioIcons';
import { useMemo, useState } from 'react';
import { ResolvedTrace, formatEng } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';
import { traceLength } from '../../lib/plotter/traceData';

interface DataTableDrawerProps {
  open: boolean;
  traces: ResolvedTrace[];
  xUnit: string;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

const ROW_H = 26;
const VIEW_H = 360;

export default function DataTableDrawer({
  open,
  traces,
  xUnit,
  onClose,
  onNotify,
}: DataTableDrawerProps) {
  const { t } = useI18n();
  const [scrollTop, setScrollTop] = useState(0);

  const visibleAnalog = useMemo(
    () => traces.filter((tr) => tr.config.visible && tr.kind === 'analog' && traceLength(tr) > 0).slice(0, 6),
    [traces]
  );

  if (!open) return null;

  const refTrace = visibleAnalog[0];
  const totalRows = refTrace ? refTrace.x.length : 0;
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_H) - 4);
  const visibleCount = Math.ceil(VIEW_H / ROW_H) + 8;
  const endIdx = Math.min(totalRows, startIdx + visibleCount);
  const colTemplate = `64px 120px ${visibleAnalog.map(() => 'minmax(100px, 1fr)').join(' ')}`;

  const handleCopyCsv = async () => {
    if (!refTrace) return;
    const cap = Math.min(totalRows, 10_000);
    const header = ['X', ...visibleAnalog.map((tr) => tr.config.label)].join(',');
    const lines = [header];
    for (let i = 0; i < cap; i++) {
      const cols = [String(refTrace.x[i])];
      for (const tr of visibleAnalog) {
        cols.push(i < tr.y.length && Number.isFinite(tr.y[i]) ? String(tr.y[i]) : '');
      }
      lines.push(cols.join(','));
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onNotify(`Copied ${cap.toLocaleString()} rows to clipboard.`);
    } catch {
      onNotify('Clipboard access unavailable.');
    }
  };

  return (
    <div
      className={styles.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label={t('plotter.studio.dataTableTitle')}
      data-testid="plotter-data-table-modal"
      onClick={onClose}
    >
      <div
        className={`${styles.modalDialog} ${styles.modalDialogWide}`}
        style={{ width: 'min(820px, 96vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.modalHeader}>
          <h3 className={styles.modalTitle}>
            {t('plotter.studio.dataTableTitle')} ({totalRows.toLocaleString()} pts)
          </h3>
          <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
            <button
              type="button"
              className={styles.toolBtn}
              onClick={handleCopyCsv}
              disabled={totalRows === 0}
            >
              <Copy size={13} /> {t('plotter.studio.copyCsv')}
            </button>
            <button
              type="button"
              className={styles.iconBtn}
              aria-label="Close"
              onClick={onClose}
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div>
          {totalRows === 0 ? (
            <div className={studio.inspectorEmpty}>{t('plotter.data.noTraces')}</div>
          ) : (
            <div
              className={studio.dataTableScroll}
              onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
            >
              <div
                className={`${studio.dataTableRow} ${studio.dataTableHeader}`}
                style={{ gridTemplateColumns: colTemplate }}
              >
                <span>#</span>
                <span>X {xUnit ? `[${xUnit}]` : ''}</span>
                {visibleAnalog.map((tr) => (
                  <span key={tr.config.id} style={{ color: tr.config.color, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {tr.config.label}
                  </span>
                ))}
              </div>
              <div style={{ position: 'relative', height: `${totalRows * ROW_H}px` }}>
                {Array.from({ length: endIdx - startIdx }, (_, offset) => {
                  const idx = startIdx + offset;
                  return (
                    <div
                      key={idx}
                      className={studio.dataTableRow}
                      style={{
                        position: 'absolute',
                        top: `${idx * ROW_H}px`,
                        left: 0,
                        right: 0,
                        height: `${ROW_H}px`,
                        gridTemplateColumns: colTemplate,
                      }}
                    >
                      <span style={{ color: 'var(--ds-ink-3)' }}>{idx}</span>
                      <span>{formatEng(refTrace.x[idx], xUnit)}</span>
                      {visibleAnalog.map((tr) => (
                        <span key={tr.config.id}>
                          {idx < tr.y.length && Number.isFinite(tr.y[idx])
                            ? formatEng(tr.y[idx], tr.config.unit)
                            : '—'}
                        </span>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
