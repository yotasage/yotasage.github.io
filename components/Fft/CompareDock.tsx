// FFT U1c-3a (D22, P45): Compare as the dock's Compare tab (it was a workspace with a plot of its own). The toggle
// draws the other shown datasets' spectra over the analysed one on the Analyzer's plot (the plot choice `compare`);
// the table has a row per listed dataset (its colour on the plot, name, fs, N, window, the figures of merit, the
// checks), each other one shown or hidden on the plot (`datasets.compareIds`), each one undo entry; the comparison CSV
// and LaTeX of the analysed rows. U4b-2 (D36, P60): a dataset is removed in the Datasets section only (its ×, one undo
// entry); a line under the table says so. Loaded on first use (./lazy.tsx); the page portals it into the dock.
// Comparable rows with one shared setup, hover and legend control on the overlays are N2's (P44).
// U5b-2: the Checks column in words as Results has them since U4c-1 (BL307: the count, then each check's level and
// finding; the id only in `data-check`), and below 600 px the table is stacked rows (BL308, Fft.module.css
// `.stackTable`): the colour and show box with the name across, then each value under its column's name.
import type { CSSProperties } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { AnalysisResult } from '../../lib/fft/types';
import { fmtInt, fmtSi, windowShortName } from '../../lib/fft/format';
import { COMPARE_COLOURS, ROLE, plotStyle } from '../../lib/fft/plot/figureParts';
import { resolvePlotTheme } from '../../lib/plotter/types';
import { shownColor } from '../../lib/plotter/traceStyle';
import { useTheme } from '../../lib/ui/theme';
import { exportBatchCompareCsv, exportBatchCompareLatex } from '../../lib/fft/export/results';
import type { FftState } from '../../lib/fft/state/store';
import type { TranslationKey } from '../../lib/ui/translations';
import { checkWords } from './ChecksList';
import { useFft, useStore } from './fftStore';
import type { CompareRow } from './useFftAnalysis';
import styles from '../../styles/Fft.module.css';
import r from '../../styles/FftPanels.module.css';
import plotCss from '../../styles/FftPlot.module.css';
import '../../lib/ui/i18nRegister/fftCompare';
import '../../lib/ui/i18nRegister/fftCheckText';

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
const levelClass = (level: string) => (level === 'error' ? styles.statusBad : level === 'warn' ? styles.statusWarn : '');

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
        <table className={`${styles.table} ${styles.stackTable}`} aria-label={t('fft.dock.compare')}>
          <caption className={r.caption}>{t('fft.compare.caption')}</caption>
          <thead>
            <tr>
              <th>
                <span className={plotCss.srOnly}>{t('fft.compare.overlay')}</span>
              </th>
              <th>{t('fft.compare.dataset')}</th>
              <th className={styles.numHead}>fs</th>
              <th className={styles.numHead}>N</th>
              <th>{t('fft.compare.window')}</th>
              {METRICS.map(([id, label]) => (
                <th key={id} className={styles.numHead}>
                  {label}
                </th>
              ))}
              <th>{t('fft.compare.checks')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const res = row.result;
              const name = row.ds.name;
              return (
                <tr key={row.ds.id} data-testid="fft-compare-row" data-name={name} data-active={row.active ? '1' : '0'} data-shown={row.shown ? '1' : '0'} data-state={res ? 'done' : 'pending'}>
                  <td className={r.compareShow} data-lead="">
                    {row.active ? (
                      <>
                        {row.colour >= 0 && <span className={r.swatch} style={{ '--sw': swatch(row.colour) } as CSSProperties} aria-hidden="true" />}
                        <span className={r.compareNote}>{t('fft.compare.analysed')}</span>
                      </>
                    ) : (
                      <label className={r.compareShowLabel} title={t('fft.compare.show', { name })}>
                        {row.colour >= 0 && <span className={r.swatch} style={{ '--sw': swatch(row.colour) } as CSSProperties} aria-hidden="true" />}
                        <input type="checkbox" checked={row.shown} aria-label={t('fft.compare.show', { name })} onChange={() => toggleShown(row.ds.id)} />
                      </label>
                    )}
                  </td>
                  <td data-head="">
                    <strong>{name}</strong>
                  </td>
                  {res ? (
                    <>
                      <td className={styles.numCell} data-label="fs">{res.setup.fs ? fmtSi(res.setup.fs, 'S/s', 5) : '—'}</td>
                      <td className={styles.numCell} data-label="N">{fmtInt(res.setup.n)}</td>
                      <td className={styles.mono} data-label={t('fft.compare.window')}>{windowShortName(res.resolvedWindow, res.conditions?.kaiserBeta ?? null, t)}</td>
                      {METRICS.map(([id, label]) => (
                        <td key={id} className={styles.numCell} data-label={label}>
                          {valOf(res, id)}
                        </td>
                      ))}
                      <td className={`${styles.convCell} ${r.compareChecks}`} data-label={t('fft.compare.checks')} data-wide="" data-testid="fft-compare-checks" data-checks={res.checks.length}>
                        <span>{res.checks.length === 0 ? t('fft.checks.none') : res.checks.length === 1 ? t('fft.checks.one') : t('fft.checks.many', { count: res.checks.length })}</span>
                        {res.checks.length > 0 && (
                          <ul>
                            {res.checks.map((c, i) => (
                              <li key={`${c.id}-${i}`} data-check={c.id} data-level={c.level}>
                                <span className={`${styles.checkLevel} ${levelClass(c.level)}`}>{t(`fft.checks.level.${c.level}`)}</span>{' '}
                                {t((c.words ?? `fft.checks.${c.id}`) as TranslationKey, checkWords(c.params, t))}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </>
                  ) : (
                    <td colSpan={4 + METRICS.length} className={r.compareNote} aria-busy="true" data-wide="">
                      {t('fft.compare.rowPending')}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > 1 && (
        <p className={r.dockEmpty} data-testid="fft-compare-remove-note">
          {t('fft.compare.removeWhere')}
        </p>
      )}
    </div>
  );
}
