/**
 * N7b: the harmonic and peak table in the dock's Measurements tab (SpecDock.tsx), for the FFT inset's trace and range
 * in the time modes and for the spectrogram's trace over the view in Spectrogram mode (useHarmonics.ts): the
 * fundamental, harmonics 2…N with frequency (and where a harmonic above Nyquist folds from), dBc and dB of the unit or
 * dBFS; THD in dB and %, THD+N, SINAD, SNR, SFDR with the spur's frequency, ENOB; the FFT tool's definitions
 * (lib/plotter/harmonics.ts). The harmonics counted and the full scale are choices of the page (shared with the marks
 * on the inset). Copy table puts it on the clipboard as tab-separated text. While the job runs its place shows JobBusy.
 */
import { useState } from 'react';
import type { HarmonicTable as Table } from '../../lib/plotter/harmonics';
import { measuredLabel } from '../../lib/plotter/sweepView';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { formatEng, type CursorState, type FigureConfig } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import css from '../../styles/PlotterSpec.module.css';
import styles from '../../styles/Plotter.module.css';
import { Field } from './inspector/Field';
import { JobStatus } from './JobBusy';
import SiNumberInput from './SiNumberInput';
import { setHarmonicChoice, useHarmonicChoice, useHarmonics } from './useHarmonics';
import type { PlotHostLink } from './usePlotHost';
import '../../lib/ui/i18nRegister/plotterSpec';

export interface HarmonicTableProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  figure: FigureConfig;
  cursors: CursorState;
}

const db = (v: number) => (Number.isFinite(v) ? `${v.toFixed(2)} dB` : '—');
const dbc = (v: number) => (Number.isFinite(v) ? `${v.toFixed(2)} dBc` : '—');
const dbfs = (v: number | null) => (v !== null && Number.isFinite(v) ? `${v.toFixed(2)} dBFS` : '');

/** The table as tab-separated text: a header, the fundamental, each harmonic, then the figures. */
export function harmonicTsv(tb: Table, levelUnit: string, words: { order: string; freq: string; fund: string }): string {
  const fs = tb.fundamental.dbfs !== null;
  const rows = [[words.order, `${words.freq} [Hz]`, 'dBc', levelUnit, ...(fs ? ['dBFS'] : [])].join('\t')];
  rows.push([words.fund, String(tb.fundamental.freq), '0', tb.fundamental.db.toFixed(4), ...(fs ? [String(tb.fundamental.dbfs?.toFixed(4))] : [])].join('\t'));
  for (const h of tb.harmonics) rows.push([`H${h.order}`, String(h.folded), h.dbc.toFixed(4), h.db.toFixed(4), ...(fs ? [String(h.dbfs?.toFixed(4))] : [])].join('\t'));
  rows.push('');
  rows.push(`THD\t${tb.thdDb.toFixed(4)} dB\t${tb.thdPercent.toFixed(6)} %`);
  rows.push(`THD+N\t${tb.thdnDb.toFixed(4)} dB`);
  rows.push(`SINAD\t${tb.sinadDb.toFixed(4)} dB`);
  rows.push(`SNR\t${tb.snrDb.toFixed(4)} dB`);
  rows.push(`SFDR\t${tb.sfdrDbc.toFixed(4)} dBc\t${tb.spur ? tb.spur.freq : ''} Hz`);
  rows.push(`ENOB\t${tb.enob.toFixed(4)} bit`);
  return rows.join('\n') + '\n';
}

export default function HarmonicTable({ plotHost, traces, figure, cursors }: HarmonicTableProps) {
  const { t } = useI18n();
  const { trace, scope, byCursors, value, job } = useHarmonics(plotHost, traces, figure, cursors);
  const ch = useHarmonicChoice();
  const [copied, setCopied] = useState(false);
  const unit = trace?.config.unit ?? '';
  const levelUnit = unit === 'V' ? 'dBV' : unit ? `dB(${unit})` : 'dB';
  const tb = value && !('reason' in value) ? value : null;
  const reason = value && 'reason' in value ? value.reason : null;
  const where = scope === 'visible' ? (figure.xLim ? t('plotter.harm.rangeView') : t('plotter.harm.rangeAll')) : byCursors ? t('plotter.harm.rangeCursors') : t('plotter.harm.rangeAll');
  const copy = () => {
    if (!tb) return;
    const text = harmonicTsv(tb, levelUnit, { order: t('plotter.harm.order'), freq: t('plotter.harm.freq'), fund: t('plotter.harm.fund') });
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }, () => {});
  };
  return (
    <div className={css.box} data-testid="plotter-harm" data-meas="harmonics" aria-busy={job.state === 'busy'}>
      <div className={css.head}>
        <div className={css.title}>{t('plotter.harm.title')}</div>
        {tb && (
          <button type="button" className={styles.toolBtn} data-testid="plotter-harm-copy" title={t('plotter.harm.copyTip')} onClick={copy}>
            {copied ? t('plotter.harm.copied') : t('plotter.harm.copy')}
          </button>
        )}
      </div>
      {trace ? <div className={css.sub}>{t('plotter.harm.of', { trace: measuredLabel(trace), range: where })}</div> : <p className={css.note}>{t('plotter.harm.none')}</p>}
      <div className={css.fields}>
        <Field label={t('plotter.harm.count')}>
          <SiNumberInput value={ch.harmonics} min={2} max={50} step={1} testId="plotter-harm-count" onCommit={(v) => v !== null && setHarmonicChoice({ harmonics: Math.max(2, Math.min(50, Math.round(v))) })} />
        </Field>
        <Field label={t('plotter.harm.fullScale')}>
          <SiNumberInput value={ch.fullScale} unit={unit} allowEmpty testId="plotter-harm-fullscale" onCommit={(v) => setHarmonicChoice({ fullScale: v !== null && v > 0 ? v : null })} />
        </Field>
      </div>
      <JobStatus job={job} testId="plotter-harm-busy" />
      {reason && <p className={css.note} data-testid="plotter-harm-reason" data-reason={reason}>{t(reason === 'noRate' ? 'plotter.harm.noRate' : 'plotter.harm.tooShort')}</p>}
      {tb && job.state !== 'busy' && (
        <div
          data-testid="plotter-harm-result"
          data-f0={tb.fundamental.freq}
          data-thd={tb.thdDb}
          data-thdn={tb.thdnDb}
          data-sinad={tb.sinadDb}
          data-snr={tb.snrDb}
          data-sfdr={tb.sfdrDbc}
          data-enob={tb.enob}
          data-dbc={tb.harmonics.map((h) => h.dbc).join(',')}
        >
          <div className={css.tableWrap}>
            <table className={css.table}>
              <thead>
                <tr>
                  <th scope="col">{t('plotter.harm.order')}</th>
                  <th scope="col">{t('plotter.harm.freq')}</th>
                  <th scope="col">dBc</th>
                  <th scope="col">{t('plotter.harm.level')}</th>
                </tr>
              </thead>
              <tbody>
                <tr data-order="1">
                  <th scope="row">{t('plotter.harm.fund')}</th>
                  <td>{formatEng(tb.fundamental.freq, 'Hz', 6)}</td>
                  <td>0</td>
                  <td>
                    {tb.fundamental.db.toFixed(2)} {levelUnit}
                    {tb.fundamental.dbfs !== null && <span className={css.dim}> · {dbfs(tb.fundamental.dbfs)}</span>}
                  </td>
                </tr>
                {tb.harmonics.map((h) => (
                  <tr key={h.order} data-order={h.order} title={h.overlapped ? t('plotter.harm.overlapped') : undefined}>
                    <th scope="row">H{h.order}{h.overlapped ? ' *' : ''}</th>
                    <td>
                      {formatEng(h.folded, 'Hz', 6)}
                      {h.zone > 1 && <span className={css.dim}> ({t('plotter.harm.folded', { f: formatEng(h.freq, 'Hz', 4) })})</span>}
                    </td>
                    <td>{dbc(h.dbc)}</td>
                    <td>
                      {Number.isFinite(h.db) ? `${h.db.toFixed(2)} ${levelUnit}` : '—'}
                      {h.dbfs !== null && <span className={css.dim}> · {dbfs(h.dbfs)}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className={css.figures}>
            <div><dt>THD</dt><dd data-testid="plotter-harm-thd">{db(tb.thdDb)} · {Number.isFinite(tb.thdPercent) ? `${formatEng(tb.thdPercent, '', 4)} %` : '—'}</dd></div>
            <div><dt>THD+N</dt><dd>{db(tb.thdnDb)}</dd></div>
            <div><dt>SINAD</dt><dd>{db(tb.sinadDb)}</dd></div>
            <div><dt>SNR</dt><dd>{db(tb.snrDb)}</dd></div>
            <div><dt>SFDR</dt><dd>{tb.spur ? t('plotter.harm.sfdrAt', { db: dbc(tb.sfdrDbc), f: tb.spur.order ? `H${tb.spur.order}, ${formatEng(tb.spur.freq, 'Hz', 4)}` : formatEng(tb.spur.freq, 'Hz', 4) }) : dbc(tb.sfdrDbc)}</dd></div>
            <div><dt>ENOB</dt><dd>{Number.isFinite(tb.enob) ? `${tb.enob.toFixed(2)} bit` : '—'}</dd></div>
          </dl>
          <p className={css.note}>{t('plotter.harm.how', { n: tb.n, df: formatEng(tb.df, 'Hz', 4) })}</p>
        </div>
      )}
    </div>
  );
}
