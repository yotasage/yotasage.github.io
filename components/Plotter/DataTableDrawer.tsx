import { IconCopy as Copy, IconX as X } from './PlotterIcons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { formatEng } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { PlotHostLink } from './usePlotHost';

interface DataTableDrawerProps {
  open: boolean;
  traces: PageTrace[];
  xUnit: string;
  plotHost: PlotHostLink;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

const ROW_H = 26;
const VIEW_H = 360;
/** Rows the table asks the data core for at once (`slice` jobs, P3c3b). */
const PAGE = 256;

/** Samples `i0..i1` of a trace as the page showed them before P3c3b (`tr.x` / `tr.y`: the transform applied). */
async function traceRows(host: PlotHostLink, tr: PageTrace, which: 'x' | 'y', i0: number, i1: number): Promise<Float64Array> {
  const { xOffset, gain, offset } = tr.transform;
  const raw = await host.slice(tr.config.datasetId, which === 'x' ? null : tr.config.channelId, i0, i1);
  const out = new Float64Array(raw.length);
  if (which === 'x') for (let i = 0; i < raw.length; i++) out[i] = raw[i] + xOffset;
  else if (gain === 1 && offset === 0) out.set(raw);
  else for (let i = 0; i < raw.length; i++) out[i] = raw[i] * gain + offset;
  return out;
}

export default function DataTableDrawer({
  open,
  traces,
  xUnit,
  plotHost,
  onClose,
  onNotify,
}: DataTableDrawerProps) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus(open, dialogRef, onClose);
  const [scrollTop, setScrollTop] = useState(0);
  const [, setPagesIn] = useState(0);

  const visibleAnalog = useMemo(
    () => traces.filter((tr) => tr.config.visible && tr.kind === 'analog' && tr.length > 0).slice(0, 6),
    [traces]
  );

  // Pages of rows by trace object (a new object: its config or transform changed, so its pages are asked again).
  const pages = useRef(new WeakMap<PageTrace, Map<string, Float64Array | null>>());
  const refTrace = visibleAnalog[0];
  const totalRows = refTrace ? refTrace.length : 0;
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_H) - 4);
  const visibleCount = Math.ceil(VIEW_H / ROW_H) + 8;
  const endIdx = Math.min(totalRows, startIdx + visibleCount);
  const colTemplate = `64px 120px ${visibleAnalog.map(() => 'minmax(100px, 1fr)').join(' ')}`;

  const pageOf = (tr: PageTrace, which: 'x' | 'y', p: number): Float64Array | null | undefined => pages.current.get(tr)?.get(`${which}${p}`);
  const cell = (tr: PageTrace, which: 'x' | 'y', idx: number): number | undefined => {
    const page = pageOf(tr, which, Math.floor(idx / PAGE));
    return page ? page[idx % PAGE] : undefined;
  };

  useEffect(() => {
    if (!open || !refTrace) return;
    const first = Math.floor(startIdx / PAGE);
    const last = Math.floor(Math.max(startIdx, endIdx - 1) / PAGE);
    const wanted: Array<[PageTrace, 'x' | 'y']> = [[refTrace, 'x'], ...visibleAnalog.map((tr): [PageTrace, 'y'] => [tr, 'y'])];
    for (let p = first; p <= last; p++) {
      for (const [tr, which] of wanted) {
        let m = pages.current.get(tr);
        if (!m) pages.current.set(tr, (m = new Map()));
        const key = `${which}${p}`;
        if (m.has(key)) continue;
        m.set(key, null);
        const i0 = p * PAGE;
        void traceRows(plotHost, tr, which, i0, Math.min(tr.length, i0 + PAGE)).then(
          (rows) => {
            m.set(key, rows);
            setPagesIn((n) => n + 1);
          },
          () => m.delete(key)
        );
      }
    }
  }, [open, refTrace, visibleAnalog, startIdx, endIdx, plotHost]);

  if (!open) return null;

  const handleCopyCsv = async () => {
    if (!refTrace) return;
    const cap = Math.min(totalRows, 10_000);
    const header = ['X', ...visibleAnalog.map((tr) => tr.config.label)].join(',');
    const lines = [header];
    try {
      const xs = await traceRows(plotHost, refTrace, 'x', 0, cap);
      const ys = await Promise.all(visibleAnalog.map((tr) => traceRows(plotHost, tr, 'y', 0, Math.min(cap, tr.length))));
      for (let i = 0; i < cap; i++) {
        const cols = [String(xs[i])];
        for (const y of ys) cols.push(i < y.length && Number.isFinite(y[i]) ? String(y[i]) : '');
        lines.push(cols.join(','));
      }
    } catch {
      onNotify('Clipboard access unavailable.');
      return;
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onNotify(`Copied ${cap.toLocaleString()} rows to clipboard.`);
    } catch {
      onNotify('Clipboard access unavailable.');
    }
  };

  const xCell = (idx: number) => {
    const v = cell(refTrace, 'x', idx);
    return v === undefined ? '…' : formatEng(v, xUnit);
  };

  return (
    <div
      className={styles.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label={t('plotter.studio.dataTableTitle')}
      data-testid="plotter-data-table-modal"
        ref={dialogRef}
        tabIndex={-1}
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
              aria-label={t('plotter.sheet.close')}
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
                      <span style={{ color: 'var(--pl-ink-3)' }}>{idx}</span>
                      <span>{xCell(idx)}</span>
                      {visibleAnalog.map((tr) => {
                        const v = idx < tr.length ? cell(tr, 'y', idx) : NaN;
                        return <span key={tr.config.id}>{v === undefined ? '…' : Number.isFinite(v) ? formatEng(v, tr.config.unit) : '—'}</span>;
                      })}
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
