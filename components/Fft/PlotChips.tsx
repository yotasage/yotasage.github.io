// U3c (ux.md §5, design.md §3): the measurement chips along the bottom of the plot area, after the plotter's
// MeasureChips: the headline figures as the Results list shows them (SNR, SINAD, ENOB, SFDR, THD: the analysis's own
// formatted value and unit, so the numbers are the same) and, with cursors A and B placed on a view that shows them,
// the band's power and SNR as the dock's Cursors tab words them (./CursorReadout publishes them through ./pageMarks).
// A chip opens its row (the Results pane, or the dock at its Cursors tab), scrolls to it and flashes it. They sit
// inside the plot area just above the X axis and its badges, left-aligned (the legend's corner is the upper right), and
// are not shown on the Time and Window views. U4b-1 (D35, P1): a chip is a pointer to its row in the results rail, not
// a second home: it shows that row's value exactly and opens it (the harness counts the two as one place).
import { memo, type CSSProperties } from 'react';
import type { AnalysisResult, PlotTabId } from '../../lib/fft/types';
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

/** The headline figures, in the chips' order, with the Results list's label for each. */
const HEAD: readonly { key: string; id: string; label: string }[] = [
  { key: 'snr', id: 'M-SNR', label: 'SNR' },
  { key: 'sinad', id: 'M-SNDR', label: 'SINAD' },
  { key: 'enob', id: 'M-ENOB', label: 'ENOB' },
  { key: 'sfdr', id: 'M-SFDR', label: 'SFDR' },
  { key: 'thd', id: 'M-THD', label: 'THD' },
];

const SHOWN_ON: ReadonlySet<PlotTabId> = new Set(['spectrum', 'harmonics', 'intnoise']);
const BAND_ON: ReadonlySet<PlotTabId> = new Set(['spectrum', 'intnoise']);

interface Props {
  result: AnalysisResult;
  tab: PlotTabId;
  box: ChipBox | null;
  hosts: PlotHosts | undefined;
}

function PlotChips({ result, tab, box, hosts }: Props) {
  const { t } = useI18n();
  const store = useStore();
  const band = useSignal(pageMarks(store).band);
  if (!box || !SHOWN_ON.has(tab)) return null;
  const byId = new Map(result.metrics.map((m) => [m.id, m]));
  const chips: { key: string; label: string; value: string; metric?: string; band?: boolean; open: () => void; tip: string }[] = [];
  for (const h of HEAD) {
    const m = byId.get(h.id);
    if (!m || !m.formatted || m.formatted === '—') continue;
    chips.push({
      key: h.key,
      label: h.label,
      value: m.unit ? `${m.formatted} ${m.unit}` : m.formatted,
      metric: h.id,
      tip: t('fft.chips.open', { name: h.label }),
      open: () => {
        hosts?.showResults?.();
        void flashWhen(() => document.querySelector<HTMLElement>(`[data-testid=fft-results-list] [data-testid=fft-result-row][data-metric="${h.id}"]`));
      },
    });
  }
  if (band && BAND_ON.has(tab)) {
    const openCell = (cell: string) => () => {
      hosts?.dock?.show('cursors');
      void flashWhen(() => document.querySelector<HTMLElement>(`[data-testid=fft-cursor-${cell}]`)?.closest('tr') ?? null);
    };
    const name = t('fft.chips.band');
    chips.push({ key: 'band-power', label: name, value: band.power, band: true, tip: t('fft.chips.openCursors', { name }), open: openCell('power') });
    if (band.snr) {
      const snrName = t('fft.chips.bandSnr');
      chips.push({ key: 'band-snr', label: snrName, value: band.snr, band: true, tip: t('fft.chips.openCursors', { name: snrName }), open: openCell('snr') });
    }
  }
  if (chips.length === 0) return null;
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
          data-metric={c.metric}
          data-band={c.band ? '1' : undefined}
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
