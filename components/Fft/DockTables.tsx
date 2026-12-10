// FFT U1c-2b: the dock's Harmonics table and Spurs tabs (the tables that sat under the Figures of Merit until U1c-1).
// `show` picks the tab's table; 'both' is the page without a dock (the tables follow Results). U5b-2 (BL308): below
// 600 px the Harmonics table is stacked rows (`.stackTable`: the order across, then each value under its column's
// name from `data-label`), so it does not scroll sideways in the phone's dock sheet. U6a-1 (P19, P41): the headers
// and the overlap's words in English and Norwegian (`fft.table.*`, lib/ui/i18n/fftResults.ts). U7h-2 (D45): on two tones
// the table lists the distortion products m·f₁ + n·f₂ of orders 2 up to the Harmonics count, each by its name
// ("2f₁ − f₂") with an order column. E2c-1: the rows' cells from lib/fft/resultsWords.ts `harmonicCells` and
// `spurCells`, the functions the results files (lib/fft/export/reportModel.ts) call, so the page and the files show the
// same strings.
import type { AnalysisResult } from '../../lib/fft/types';
import { tonePair } from '../../lib/fft/tonePair';
import { harmonicCells, spurCells, type Words } from '../../lib/fft/resultsWords';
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
              {result.harmonics.map((h) => {
                const c = harmonicCells(h, t as Words);
                return (
                  <tr key={h.label ?? h.order} data-order={h.order} data-m={h.m} data-n={h.n}>
                    <td className={styles.mono} data-head="">{c.name}</td>
                    {two && <td className={styles.mono} data-label={t('fft.table.order')}>{c.order}</td>}
                    <td className={styles.mono} data-label={t('fft.table.ideal')}>{c.ideal}</td>
                    <td className={styles.mono} data-label={t('fft.table.folded')}>{c.folded}</td>
                    <td className={styles.mono} data-label={t('fft.table.zone')}>{c.zone}</td>
                    <td className={styles.numCell} data-label={t('fft.table.level')} data-part="value">{c.level}</td>
                    <td className={styles.convCell} data-label={t('fft.table.overlap')}>{c.overlap}</td>
                  </tr>
                );
              })}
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
                {result.topSpurs.map((s) => {
                  const c = spurCells(s);
                  return (
                    <tr key={`${s.bin}-${s.label}`}>
                      <td className={styles.mono}>{c.label}</td>
                      <td className={styles.mono}>{c.freq}</td>
                      <td className={styles.mono}>{c.bin}</td>
                      <td className={styles.numCell}>{c.level}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={r.dockEmpty} data-testid="fft-spurs-table">{t('fft.dock.noSpurs')}</p>
        ))}
    </>
  );
}
