// Instrument control: the reading of an instrument written into a face's live elements (`value`, `unit`, `u1`,
// `i1`, `u2`, `i2`, `w1`, `w2`, and `wt`: a supply's total power, as its own status line shows it). One function
// for every face (the cards' looks, the bench view's panels), so the same answer reads the same wherever it is shown.

import type { FixedFormat, ReadingFormat } from '../../lib/bench/view/format';
import type { InstrumentView, LiveView } from '../../lib/bench/worker/protocol';
import type { TFunc } from '../../lib/ui/i18n';
import type { LiveWriter } from './live';

export function paintValues(
  w: LiveWriter,
  l: LiveView | undefined,
  reading: ReadingFormat | null,
  supply: InstrumentView['supply'],
  /** U1, I1, U2, I2. */
  fixed: readonly FixedFormat[],
  /** A channel's power (V·I of the same answer) for the faces that show it, and the total (the sum over the live
   * channels: '' while none is live), else null. */
  power: readonly FixedFormat[] | null,
  t: TFunc,
): void {
  if (l === undefined) {
    w.set('value', '–');
    w.set('unit', reading !== null ? reading.unit : '');
  } else if (reading !== null) {
    w.set('value', l.t === 0 ? '–' : l.value !== null && Number.isFinite(l.value) ? reading.format(l.value as number) : t('bench.panel.overRange'));
    w.set('unit', reading.unit);
  } else if (supply !== null) {
    const ch = l.channels;
    let total = 0;
    let any = false;
    for (let n = 0; n < 2; n++) {
      const u = ch === null ? null : ch[n * 2];
      const i = ch === null ? null : ch[n * 2 + 1];
      w.set(n === 0 ? 'u1' : 'u2', u === null ? (supply.channels[n].armed && supply.master ? t('bench.supply.settling') : t('bench.panel.off')) : fixed[n * 2].format(u));
      w.set(n === 0 ? 'i1' : 'i2', i === null ? '' : fixed[n * 2 + 1].format(i));
      if (power === null) continue;
      const p = u === null || i === null ? NaN : Number(u) * Number(i);
      w.set(n === 0 ? 'w1' : 'w2', p === p ? power[n].format(p.toFixed(4)) : '');
      if (p === p) {
        total += p;
        any = true;
      }
    }
    if (power !== null && power.length > 2) w.set('wt', any ? power[2].format(total.toFixed(4)) : '');
  }
}
