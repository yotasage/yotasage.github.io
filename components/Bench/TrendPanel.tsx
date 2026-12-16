import React from 'react';
import type { TFunc } from '../../lib/ui/i18n';
import tr from '../../styles/BenchTrend.module.css';

/**
 * A card's last minute (step C7a): the frame `TrendView` (trend.ts) draws into, never rendered again per reading.
 * A meter has one plot with its lowest and highest reading at the right; a supply a plot per channel with volts (at
 * the left) and amperes (at the right), each on its own scale; the labels' colours are the lines'. `side`: the panel is Flip's second side and fills the
 * display's shape (a supply's channels one above the other); else Fold's strip under the display.
 */
export default function TrendPanel({ kind, channels, side, t }: { kind: 'meter' | 'supply'; channels: number; side: boolean; t: TFunc }) {
  const supply = kind === 'supply';
  const plots = supply ? Math.max(1, channels) : 1;
  return (
    <div className={tr.panel} data-trend-panel="" data-kind={kind} data-side={side ? '' : undefined}>
      <p className={tr.head}>{t('bench.trend.span')}</p>
      <div className={tr.plots} style={{ '--plots': plots } as React.CSSProperties}>
        {Array.from({ length: plots }, (_, i) => (
          <div key={i} className={tr.plot}>
            <canvas className={tr.canvas} data-trend-plot={i} aria-hidden="true" />
            {supply && <span className={tr.ch}>{t('bench.trend.ch', { n: i + 1 })}</span>}
            <span className={tr.hiA} data-tl="hiA" />
            <span className={tr.loA} data-tl="loA" />
            {supply && <span className={tr.hiB} data-tl="hiB" />}
            {supply && <span className={tr.loB} data-tl="loB" />}
            <span className={tr.msg} data-tl="msg" />
          </div>
        ))}
      </div>
    </div>
  );
}
