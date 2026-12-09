// FFT U1c-2b: the dock's Harmonics table and Spurs tabs (the tables that sat under the Figures of Merit until U1c-1).
// `show` picks the tab's table; 'both' is the page without a dock (the tables follow Results). U5b-2 (BL308): below
// 600 px the Harmonics table is stacked rows (`.stackTable`: the order across, then each value under its column's
// name from `data-label`), so it does not scroll sideways in the phone's dock sheet.
import type { AnalysisResult } from '../../lib/fft/types';
import { fmtDb, fmtInt, fmtSi } from '../../lib/fft/format';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Fft.module.css';
import r from '../../styles/FftPanels.module.css';

export default function DockTables({ result, show }: { result: AnalysisResult; show: 'harmonics' | 'spurs' | 'both' }) {
  const { t } = useI18n();
  return (
    <>
      {show !== 'spurs' && (
        <div className={styles.tableScroll} data-testid="fft-harmonics-table">
          <table className={`${styles.table} ${styles.stackTable}`} aria-label={t('fft.results.harmonicsTitle')}>
            <caption className={r.caption}>
              {t('fft.results.harmonicsTitle')} ({result.harmonics.length})
            </caption>
            <thead>
              <tr>
                <th>Order</th>
                <th>Ideal freq</th>
                <th>Folded freq</th>
                <th>Zone</th>
                <th className={styles.numHead}>Level (dBc)</th>
                <th>Overlap</th>
              </tr>
            </thead>
            <tbody>
              {result.harmonics.map((h) => (
                <tr key={h.order} data-order={h.order}>
                  <td className={styles.mono} data-head="">H{h.order}</td>
                  <td className={styles.mono} data-label="Ideal freq">{fmtSi(h.idealFreqHz, 'Hz', 5)}</td>
                  <td className={styles.mono} data-label="Folded freq">{fmtSi(h.foldedFreqHz, 'Hz', 5)}</td>
                  <td className={styles.mono} data-label="Zone">NZ{h.nyquistZone}</td>
                  <td className={styles.numCell} data-label="Level (dBc)" data-part="value">{fmtDb(h.dbc, 2, 'dBc')}</td>
                  <td className={styles.convCell} data-label="Overlap">{h.overlappedWith ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {show !== 'harmonics' &&
        (result.topSpurs.length > 0 ? (
          <div className={styles.tableScroll} data-testid="fft-spurs-table">
            <table className={styles.table} aria-label={t('fft.results.spursTitle')}>
              <caption className={r.caption}>
                {t('fft.results.spursTitle')} ({result.topSpurs.length})
              </caption>
              <thead>
                <tr>
                  <th>Label</th>
                  <th>Frequency</th>
                  <th>Bin</th>
                  <th className={styles.numHead}>Level (dBc)</th>
                </tr>
              </thead>
              <tbody>
                {result.topSpurs.map((s) => (
                  <tr key={`${s.bin}-${s.label}`}>
                    <td className={styles.mono}>{s.label}</td>
                    <td className={styles.mono}>{fmtSi(s.freqHz, 'Hz', 5)}</td>
                    <td className={styles.mono}>{fmtInt(s.bin)}</td>
                    <td className={styles.numCell}>{fmtDb(s.dbc, 2, 'dBc')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={r.dockEmpty} data-testid="fft-spurs-table">{t('fft.dock.noSpurs')}</p>
        ))}
    </>
  );
}
