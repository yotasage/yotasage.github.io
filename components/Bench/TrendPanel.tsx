import React from 'react';
import type { TFunc } from '../../lib/ui/i18n';
import tr from '../../styles/BenchTrend.module.css';
import { trendAxis, trendLabel } from './TrendLength';

/** Where a trend panel stands: Fold's strip under the display, Flip's second side, Compact's small line (C7b), or
 * Detailed's strip with the last minute's figures under it (C7b). */
export type TrendVariant = 'strip' | 'side' | 'mini' | 'detail';

/**
 * A card's trend (steps C7a, C7b; C7c: its length, `minutes`, the label's menu and the time axis' left end): the frame `TrendView` (trend.ts) draws into, never rendered again per reading.
 * A meter has one plot with its lowest and highest reading at the right; a supply a plot per channel with volts in
 * the upper lane (its highest at the top left, lowest at the middle left) and amperes in the lower lane (highest at
 * the middle right, lowest at the bottom right), each on its own scale; the labels' colours are the lines'. On the
 * Screen look (`look`) the panel is dark in the display's own colours. `mini` has no labels; `detail` adds a table of
 * the minute's min, max and mean per series and the rate, written by `TrendView` (`data-tf`).
 */
export default function TrendPanel({ kind, channels, variant, look, minutes = 1, menu, t }: {
  kind: 'meter' | 'supply';
  channels: number;
  variant: TrendVariant;
  look: string;
  /** C7c: how much the trend shows, for its label and the time axis' left end. */
  minutes?: number;
  /** C7c: the label as a button with the length's choices (`TrendLengthMenu`), else the label's words. */
  menu?: React.ReactNode;
  t: TFunc;
}) {
  const supply = kind === 'supply';
  const plots = supply ? Math.max(1, channels) : 1;
  const labels = variant !== 'mini';
  return (
    <div className={tr.panel} data-trend-panel="" data-kind={kind} data-variant={variant} data-look={look} data-side={variant === 'side' ? '' : undefined}>
      <div className={tr.head}>{menu ?? trendLabel(minutes, t)}</div>
      <div className={tr.plots} style={{ '--plots': plots } as React.CSSProperties}>
        {Array.from({ length: plots }, (_, i) => (
          <div key={i} className={tr.plot}>
            <canvas className={tr.canvas} data-trend-plot={i} aria-hidden="true" />
            {supply && labels && <span className={tr.ch}>{t('bench.trend.ch', { n: i + 1 })}</span>}
            {labels && <span className={tr.hiA} data-tl="hiA" />}
            {labels && <span className={tr.loA} data-tl="loA" />}
            {supply && labels && <span className={tr.hiB} data-tl="hiB" />}
            {supply && labels && <span className={tr.loB} data-tl="loB" />}
            {labels && <span className={tr.ax} aria-hidden="true">{trendAxis(minutes, t)}</span>}
            <span className={tr.msg} data-tl="msg" />
          </div>
        ))}
      </div>
      {variant === 'detail' && <Figures supply={supply} channels={plots} label={trendLabel(minutes, t)} t={t} />}
    </div>
  );
}

/** Detailed's figures: a row per series (a meter's one reading, without a row name, so its values have the room; a
 * supply's volts and amperes per channel). */
function Figures({ supply, channels, label, t }: { supply: boolean; channels: number; label: string; t: TFunc }) {
  const rows: { name: string; s: number; b: boolean }[] = [];
  if (!supply) rows.push({ name: t('bench.trend.reading'), s: 0, b: false });
  else for (let c = 0; c < channels; c++) rows.push({ name: `${t('bench.trend.ch', { n: c + 1 })} V`, s: c * 2, b: false }, { name: `${t('bench.trend.ch', { n: c + 1 })} A`, s: c * 2 + 1, b: true });
  return (
    <div className={tr.figs} data-testid="trend-figures">
      <table aria-label={supply ? t('bench.trend.figures') : `${t('bench.trend.figures')}: ${t('bench.trend.reading')}`}>
        <thead>
          <tr>
            {supply && <th scope="col"><span className={tr.sr}>{label}</span></th>}
            <th scope="col">{t('bench.trend.min')}</th>
            <th scope="col">{t('bench.trend.max')}</th>
            <th scope="col">{t('bench.trend.mean')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.s} data-b={r.b ? '' : undefined}>
              {supply ? <th scope="row">{r.name}</th> : null}
              <td data-tf={`min${r.s}`} />
              <td data-tf={`max${r.s}`} />
              <td data-tf={`mean${r.s}`} />
            </tr>
          ))}
        </tbody>
      </table>
      <p className={tr.rate}>{t('bench.trend.rate')} <b data-tf="rate" /></p>
    </div>
  );
}
