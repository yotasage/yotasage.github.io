import React from 'react';
import type { ReadingFormat } from '../../lib/bench/view/format';
import type { InstrumentView } from '../../lib/bench/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import tr from '../../styles/BenchTrend.module.css';

/**
 * Option Sizes' Compact card (step C7b): the reading alone, no display chrome. A meter's value and unit; a supply's
 * channels as two short lines (its name with CV or CC, volts, amperes). The values are the card's `data-live` elements,
 * written by the same `paintValues` as every other face.
 */
export default function CompactFront({ inst, reading, held, t }: { inst: InstrumentView; reading: ReadingFormat | null; held: boolean; t: TFunc }) {
  const meter = inst.meter;
  const supply = inst.supply;
  if (meter !== null && reading !== null) {
    return (
      <p className={tr.cRead} data-compact="meter">
        {held && <b className={styles.heldTag} data-testid="bench-held">{t('bench.hold.mark')}</b>}
        <span data-live="value" className={tr.cValue} />
        <span data-live="unit" className={tr.cUnit} />
      </p>
    );
  }
  if (supply === null) return null;
  return (
    <div className={tr.cChannels} data-compact="supply">
      {supply.channels.map((ch, n) => {
        const on = ch.armed && supply.master;
        return (
          <p key={n} className={tr.cCh} data-on={on ? '' : undefined}>
            <span className={tr.cName}>
              {t('bench.trend.ch', { n: n + 1 })}
              {on && ch.mode !== 'off' && ch.mode !== '?' && <b>{ch.mode}</b>}
            </span>
            <span data-live={n === 0 ? 'u1' : 'u2'} className={tr.cValue} />
            <span data-live={n === 0 ? 'i1' : 'i2'} className={tr.cValue2} />
          </p>
        );
      })}
    </div>
  );
}
