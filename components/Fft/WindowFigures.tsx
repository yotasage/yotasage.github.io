// The Window tab's figure strip (plan docs/plotter/fft-window.md, FW2): Harris's figures for the window in use at the
// record's length (Welch: the segment length), each tile with a one-sentence tooltip, then a line naming the window
// and its length and the source. Reads AnalysisResult.windowView (FW1).
import type { BibEntry } from '../../lib/bibtex';
import type { WindowView } from '../../lib/fft/types';
import { WINDOW_CATALOGUE } from '../../lib/fft/dsp/windows';
import { formatSi } from '../../lib/fft/metrics/report';
import { useI18n } from '../../lib/ui/i18n';
import { Reference } from '../Bibliography';
import styles from '../../styles/Fft.module.css';
import win from '../../styles/FftWindow.module.css';

export interface WindowFiguresProps {
  view: WindowView;
  references: BibEntry[];
}

/** Integer with a no-break space between groups of three digits ("1 048 576"). */
function groupInt(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function windowName(kind: string): string {
  return WINDOW_CATALOGUE.find((w) => w.id === kind)?.label ?? kind;
}

export default function WindowFigures({ view, references }: WindowFiguresProps) {
  const { t, locale } = useI18n();
  const f = view.facts;
  const num = (v: number, digits: number): string =>
    Number.isFinite(v)
      ? v
          .toLocaleString(locale === 'nb' ? 'nb-NO' : 'en-US', {
            minimumFractionDigits: digits,
            maximumFractionDigits: digits,
            useGrouping: false,
          })
          .replace(/^-/, '−')
      : '—';
  const pct = (v: number): string => (Number.isFinite(v) ? `${num(v * 100, 1)} %` : '—');
  const bins = t('fft.win.bins');

  const tiles: { id: string; label: string; value: string; sub?: string; tip: string }[] = [
    { id: 'cg', label: t('fft.win.cg'), value: num(f.coherentGain, 3), sub: `${num(f.coherentGainDb, 2)} dB`, tip: t('fft.win.cgTip') },
    {
      id: 'enbw',
      label: t('fft.win.enbw'),
      value: `${num(f.enbwBins, 2)} ${bins}`,
      sub: Number.isFinite(view.enbwHz) ? formatSi(view.enbwHz, 'Hz', 3) : '—',
      tip: t('fft.win.enbwTip'),
    },
    { id: 'bw3', label: t('fft.win.bw3'), value: `${num(f.bw3dBBins, 2)} ${bins}`, tip: t('fft.win.bw3Tip') },
    { id: 'bw6', label: t('fft.win.bw6'), value: `${num(f.bw6dBBins, 2)} ${bins}`, tip: t('fft.win.bw6Tip') },
    { id: 'scallop', label: t('fft.win.scallop'), value: `${num(f.scallopLossDb, 2)} dB`, tip: t('fft.win.scallopTip') },
    { id: 'wcpl', label: t('fft.win.wcpl'), value: `${num(f.worstCaseLossDb, 2)} dB`, tip: t('fft.win.wcplTip') },
    {
      id: 'sidelobe',
      label: t('fft.win.sidelobe'),
      value: `${num(f.highestSidelobeDb, 1)} dB`,
      sub: Number.isFinite(f.highestSidelobeBins) ? t('fft.win.sidelobeAt', { bins: num(f.highestSidelobeBins, 2) }) : undefined,
      tip: t('fft.win.sidelobeTip'),
    },
    { id: 'null', label: t('fft.win.null'), value: `${num(f.firstNullBins, 2)} ${bins}`, sub: t('fft.win.nullSub'), tip: t('fft.win.nullTip') },
    { id: 'ov50', label: t('fft.win.ov', { pct: '50' }), value: pct(f.overlap50), tip: t('fft.win.ovTip', { pct: '50' }) },
    { id: 'ov75', label: t('fft.win.ov', { pct: '75' }), value: pct(f.overlap75), tip: t('fft.win.ovTip', { pct: '75' }) },
  ];
  if (view.overlapInUse !== null && view.welch) {
    tiles.push({
      id: 'ovUse',
      label: t('fft.win.ovInUse'),
      value: pct(view.overlapInUse),
      sub: t('fft.win.ovInUseSub', { pct: num(view.welch.overlap * 100, 1) }),
      tip: t('fft.win.ovInUseTip'),
    });
  }

  const name = windowName(view.kind);
  const line = view.welch
    ? t('fft.win.lineWelch', { name, k: groupInt(view.welch.count), l: groupInt(view.length) })
    : t('fft.win.lineN', { name, n: groupInt(view.length) });
  const harris = references.find((r) => r.key === 'Harris1978');

  return (
    <div
      data-testid="fft-window-figures"
      data-kind={view.kind}
      data-length={view.length}
      data-enbw={f.enbwBins}
      data-scallop={f.scallopLossDb}
    >
      <div className={win.strip}>
        {tiles.map((tile) => (
          <div key={tile.id} className={`${styles.kpiCell} ${win.cell}`} title={tile.tip} data-fig={tile.id}>
            <div className={`${styles.kpiLabel} ${win.label}`}>{tile.label}</div>
            <div className={`${styles.kpiValue} ${win.value}`}>{tile.value}</div>
            {tile.sub && <div className={`${styles.kpiSub} ${win.sub}`}>{tile.sub}</div>}
          </div>
        ))}
      </div>
      <p className={win.note} data-testid="fft-window-line">
        <strong>{line}</strong>
      </p>
      <p className={win.source}>
        {harris ? (
          <>
            {t('fft.win.source')} <Reference entry={harris} />
          </>
        ) : (
          t('fft.win.sourcePlain')
        )}
      </p>
    </div>
  );
}
