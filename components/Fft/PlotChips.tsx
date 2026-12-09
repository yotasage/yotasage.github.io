// U3c (ux.md §5, design.md §3): the measurement chips along the bottom of the plot area, after the plotter's
// MeasureChips. U4d-1 (D38): the five headline chips (SNR, SINAD, ENOB, SFDR, THD) went: the headline strip above the
// plot (./HeadlineStrip) shows those figures and more. The band chips stay: with cursors A and B placed on a view that
// shows them, the band's power and SNR as the dock's Cursors tab words them (./CursorReadout publishes them through
// ./pageMarks; the strip offers them as tiles too). A chip opens the dock's Cursors tab, scrolls to its row and
// flashes it. They sit inside the plot area just above the X axis and its badges, left-aligned (the legend's corner is
// the upper right), on the Spectrum and Integrated noise views. D35: a chip is a pointer to its row, not a second home.
import { memo, type CSSProperties } from 'react';
import type { PlotTabId } from '../../lib/fft/types';
import { useI18n } from '../../lib/ui/i18n';
import { useStore } from './fftStore';
import { pageMarks, useSignal } from './pageMarks';
import { flashWhen } from './flashRow';
import type { PlotHosts } from './plotStageTypes';
import p from '../../styles/FftPlot.module.css';

/** The plot area the chips sit in (CSS px of the plot box). */
export interface ChipBox {
  left: number;
  bottom: number;
  width: number;
}

const BAND_ON: ReadonlySet<PlotTabId> = new Set(['spectrum', 'intnoise']);

interface Props {
  tab: PlotTabId;
  box: ChipBox | null;
  hosts: PlotHosts | undefined;
}

function PlotChips({ tab, box, hosts }: Props) {
  const { t } = useI18n();
  const store = useStore();
  const band = useSignal(pageMarks(store).band);
  if (!box || !band || !BAND_ON.has(tab)) return null;
  const openCell = (cell: string) => () => {
    hosts?.dock?.show('cursors');
    void flashWhen(() => document.querySelector<HTMLElement>(`[data-testid=fft-cursor-${cell}]`)?.closest('tr') ?? null);
  };
  const name = t('fft.chips.band');
  const snrName = t('fft.chips.bandSnr');
  const chips = [{ key: 'band-power', label: name, value: band.power, tip: t('fft.chips.openCursors', { name }), open: openCell('power') }];
  if (band.snr) chips.push({ key: 'band-snr', label: snrName, value: band.snr, tip: t('fft.chips.openCursors', { name: snrName }), open: openCell('snr') });
  return (
    <div
      className={p.chips}
      style={{ '--area-l': `${box.left}px`, '--area-b': `${box.bottom}px`, '--area-w': `${box.width}px` } as CSSProperties}
      role="group"
      aria-label={t('fft.chips.label')}
      data-testid="fft-chips"
    >
      {chips.map((c) => (
        <button
          key={c.key}
          type="button"
          className={p.chip}
          data-testid={`fft-chip-${c.key}`}
          data-band="1"
          data-value={c.value}
          title={c.tip}
          onClick={c.open}
        >
          <span className={p.chipLabel}>{c.label}</span>
          <span className={p.chipValue}>{c.value}</span>
        </button>
      ))}
    </div>
  );
}

export default memo(PlotChips);
