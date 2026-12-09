// FFT U1c-2b: the dock's Harmonics table and Spurs tabs (the tables that sat under the Figures of Merit until U1c-1).
// `show` picks the tab's table; 'both' is the page without a dock (the tables follow Results). U5b-2 (BL308): below
// 600 px the Harmonics table is stacked rows (`.stackTable`: the order across, then each value under its column's
// name from `data-label`), so it does not scroll sideways in the phone's dock sheet. U6a-1 (P19, P41): the headers
// and the overlap's words in English and Norwegian (`fft.table.*`, lib/ui/i18n/fftResults.ts). U7h-2 (D45): on two tones
// the table lists the distortion products m·f₁ + n·f₂ of orders 2 up to the Harmonics count, each by its name
// ("2f₁ − f₂") with an order column.
import type { AnalysisResult } from '../../lib/fft/types';
import { harmonicName, tonePair } from '../../lib/fft/tonePair';
import { fmtDb, fmtInt, fmtSi } from '../../lib/fft/format';
import { overlapWords } from '../../lib/fft/resultsWords';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Fft.module.css';
import r from '../../styles/FftPanels.module.css';

export default function DockTables({ result, show }: { result: AnalysisResult; show: 'harmonics' | 'spurs' | 'both' }) {
  const { t } = useI18n();
  const two = tonePair(result) !== null;
  const title = two ? t('fft.results.productsTitle', { n: result.conditions.harmonics }) : t('fft.results.harmonicsTitle');
  return (
    <>
      {show !== 'spurs' && (
        <div className={styles.tableScroll} data-testid="fft-harmonics-table">
          <table className={`${styles.table} ${styles.stackTable}`} aria-label={title} data-products={two ? '1' : undefined}>
            <caption className={r.caption}>
              {title} ({result.harmonics.length})
            </caption>
            <thead>
              <tr>
                <th>{t(two ? 'fft.table.product' : 'fft.table.order')}</th>
                {two && <th>{t('fft.table.order')}</th>}
                <th>{t('fft.table.ideal')}</th>
                <th>{t('fft.table.folded')}</th>
                <th>{t('fft.table.zone')}</th>
                <th className={styles.numHead}>{t('fft.table.level')}</th>
                <th>{t('fft.table.overlap')}</th>
              </tr>
            </thead>
            <tbody>
              {result.harmonics.map((h) => (
                <tr key={h.label ?? h.order} data-order={h.order} data-m={h.m} data-n={h.n}>
                  <td className={styles.mono} data-head="">{harmonicName(h)}</td>
                  {two && <td className={styles.mono} data-label={t('fft.table.order')}>{h.order}</td>}
                  <td className={styles.mono} data-label={t('fft.table.ideal')}>{fmtSi(h.idealFreqHz, 'Hz', 5)}</td>
                  <td className={styles.mono} data-label={t('fft.table.folded')}>{fmtSi(h.foldedFreqHz, 'Hz', 5)}</td>
                  <td className={styles.mono} data-label={t('fft.table.zone')}>NZ{h.nyquistZone}</td>
                  <td className={styles.numCell} data-label={t('fft.table.level')} data-part="value">{fmtDb(h.dbc, 2, 'dBc')}</td>
                  <td className={styles.convCell} data-label={t('fft.table.overlap')}>{h.overlappedWith ? overlapWords(h.overlappedWith, t) : '—'}</td>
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
                  <th>{t('fft.table.label')}</th>
                  <th>{t('fft.table.freq')}</th>
                  <th>{t('fft.table.bin')}</th>
                  <th className={styles.numHead}>{t('fft.table.level')}</th>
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
