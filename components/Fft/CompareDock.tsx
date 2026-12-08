// FFT U1c-3a (D22, P45): Compare as the dock's Compare tab (it was a workspace with a plot of its own). The toggle
// draws the other shown datasets' spectra over the analysed one on the Analyzer's plot (the plot choice `compare`);
// the table has a row per listed dataset (its colour on the plot, name, fs, N, window, the figures of merit, the
// checks), each other one shown or hidden on the plot (`datasets.compareIds`) or removed, each one undo entry; the
// comparison CSV and LaTeX of the analysed rows. Loaded on first use (./lazy.tsx); the page portals it into the dock.
// Comparable rows with one shared setup, hover and legend control on the overlays are N2's (P44).
import { useI18n } from '../../lib/ui/i18n';
import type { AnalysisResult } from '../../lib/fft/types';
import { fmtInt, fmtSi, windowShortName } from '../../lib/fft/format';
import { COMPARE_COLOURS, ROLE, plotStyle } from '../../lib/fft/plot/figureParts';
import { resolvePlotTheme } from '../../lib/plotter/types';
import { shownColor } from '../../lib/plotter/traceStyle';
import { useTheme } from '../../lib/ui/theme';
import { exportBatchCompareCsv, exportBatchCompareLatex } from '../../lib/fft/export/results';
import type { FftState } from '../../lib/fft/state/store';
import { useFft, useStore } from './fftStore';
import type { CompareRow } from './useFftAnalysis';
import styles from '../../styles/Fft.module.css';
import r from '../../styles/FftPanels.module.css';

export interface CompareDockProps {
  rows: CompareRow[];
}

const selectOn = (s: FftState) => s.history.present.plot.compare;
const selectTab = (s: FftState) => s.history.present.plot.tab;
const selectTheme = (s: FftState) => s.history.present.plot.theme;

function downloadText(content: string, filename: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const METRICS = [
  ['M-SNDR', 'SNDR (dB)'],
  ['M-ENOB', 'ENOB'],
  ['M-SNR', 'SNR (dB)'],
  ['M-THD', 'THD (dBc)'],
  ['M-SFDR', 'SFDR (dBc)'],
] as const;

const valOf = (res: AnalysisResult, id: string) => res.metrics.find((m) => m.id === id)?.formatted ?? '—';

export default function CompareDock({ rows }: CompareDockProps) {
  const { t } = useI18n();
  const store = useStore();
  const on = useFft(selectOn);
  const tab = useFft(selectTab);
  const theme = useFft(selectTheme);
  // U2a-3a: the swatches in the colours the scene draws (the figure's slots in the shown theme).
  const { theme: site } = useTheme();
  const plotTokens = resolvePlotTheme(plotStyle(theme), site === 'hc' ? 'hc' : site === 'dark');
  const swatch = (k: number) => shownColor(plotTokens, k === 0 ? ROLE.primary : COMPARE_COLOURS[(k - 1) % COMPARE_COLOURS.length]);
  const done = rows.map((x) => x.result).filter((x): x is AnalysisResult => !!x);
  const pending = rows.length - done.length;

  const toggleShown = (id: string) => {
    const ids = store.getState().history.present.datasets.compareIds;
    store.dispatch({ type: 'compare', ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] });
  };
  // As the Datasets section: the last dataset stays (the page always has one to analyse).
  const remove = (id: string) => {
    if (store.getState().history.present.datasets.list.length > 1) store.dispatch({ type: 'removeDataset', id });
  };

  return (
    <div className={r.compare} data-testid="fft-compare" data-on={on ? '1' : '0'} data-rows={rows.length} data-pending={pending}>
      <div className={r.compareHead}>
        <label className={r.toggle} title={t('fft.compare.overlayTip')}>
          <input type="checkbox" data-testid="fft-compare-overlay" checked={on} onChange={() => store.dispatch({ type: 'plot', patch: { compare: !on } })} />
          {t('fft.compare.overlay')}
        </label>
        {on && tab !== 'spectrum' && <span className={r.dockEmpty}>{t('fft.compare.onSpectrum')}</span>}
        {pending > 0 && (
          <span className={r.dockEmpty} role="status" data-testid="fft-compare-pending">
            {t('fft.compare.pending', { count: pending })}
          </span>
        )}
        {done.length > 0 && (
          <span className={r.compareExports}>
            <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={() => downloadText(exportBatchCompareCsv(done), 'fft_compare.csv', 'text/csv;charset=utf-8')}>
              {t('fft.compare.exportCsv')}
            </button>
            <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={() => downloadText(exportBatchCompareLatex(done), 'fft_compare.tex', 'text/x-tex;charset=utf-8')}>
              {t('fft.compare.exportLatex')}
            </button>
          </span>
        )}
      </div>
      {rows.length < 2 && <p className={r.dockEmpty}>{t('fft.compare.empty')}</p>}
      <div className={styles.tableScroll} data-testid="fft-compare-table">
        <table className={styles.table} aria-label={t('fft.dock.compare')}>
          <caption className={r.caption}>{t('fft.compare.caption')}</caption>
          <thead>
            <tr>
              <th aria-label={t('fft.compare.overlay')} />
              <th>Dataset</th>
              <th style={{ textAlign: 'right' }}>fs</th>
              <th style={{ textAlign: 'right' }}>N</th>
              <th>Window</th>
              {METRICS.map(([id, label]) => (
                <th key={id} style={{ textAlign: 'right' }}>
                  {label}
                </th>
              ))}
              <th>Checks</th>
              <th aria-label={t('fft.data.removeFile')} />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const res = row.result;
              const name = row.ds.name;
              return (
                <tr key={row.ds.id} data-testid="fft-compare-row" data-name={name} data-active={row.active ? '1' : '0'} data-shown={row.shown ? '1' : '0'} data-state={res ? 'done' : 'pending'}>
                  <td className={r.compareShow}>
                    {row.colour >= 0 && <span className={r.swatch} style={{ background: swatch(row.colour) }} aria-hidden="true" />}
                    {row.active ? (
                      <span className={r.compareNote}>{t('fft.compare.analysed')}</span>
                    ) : (
                      <input type="checkbox" checked={row.shown} aria-label={t('fft.compare.show', { name })} title={t('fft.compare.show', { name })} onChange={() => toggleShown(row.ds.id)} />
                    )}
                  </td>
                  <td>
                    <strong>{name}</strong>
                  </td>
                  {res ? (
                    <>
                      <td className={styles.numCell}>{res.setup.fs ? fmtSi(res.setup.fs, 'S/s', 5) : '—'}</td>
                      <td className={styles.numCell}>{fmtInt(res.setup.n)}</td>
                      <td className={styles.mono}>{windowShortName(res.resolvedWindow, res.conditions?.kaiserBeta ?? null)}</td>
                      {METRICS.map(([id]) => (
                        <td key={id} className={styles.numCell}>
                          {valOf(res, id)}
                        </td>
                      ))}
                      <td className={styles.convCell}>{res.checks.length === 0 ? 'OK' : res.checks.map((c) => c.id).join(', ')}</td>
                    </>
                  ) : (
                    <td colSpan={4 + METRICS.length} className={r.compareNote} aria-busy="true">
                      {t('fft.compare.rowPending')}
                    </td>
                  )}
                  <td>
                    {rows.length > 1 && (
                      <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={() => remove(row.ds.id)} aria-label={`${t('fft.data.removeFile')} ${name}`} title={`${t('fft.data.removeFile')} ${name}`}>
                        ×
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
