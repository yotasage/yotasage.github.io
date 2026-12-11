// The Window tab's figure strip (plan docs/plotter/fft-window.md, FW2): Harris's figures for the window in use at the
// record's length (Welch: the segment length), each tile with a one-sentence tooltip, then a line naming the window
// and its length and the source. Reads AnalysisResult.windowView (FW1).
import type { BibEntry } from '../../lib/bibtex';
import type { WindowView } from '../../lib/fft/types';
import { DB_DECIMALS, fmtBins, fmtDb, fmtInt, fmtPct, fmtSi, fmtSig, windowShortName } from '../../lib/fft/format';
import { useI18n } from '../../lib/ui/i18n';
import { Reference } from '../Bibliography';
import styles from '../../styles/Fft.module.css';
import win from '../../styles/FftWindow.module.css';
import '../../lib/ui/i18nRegister/fftWin';

export interface WindowFiguresProps {
  view: WindowView;
  references: BibEntry[];
}

export default function WindowFigures({ view, references }: WindowFiguresProps) {
  const { t } = useI18n();
  const f = view.facts;
  const pct = (v: number): string => fmtPct(v * 100);
  // U4b-2 (D36): ENBW's one home; a width of exactly one bin is "1 bin" ("1 bøtte"), as the Theory text says it.
  const bins = t('fft.win.bins');
  const bin = t('fft.win.bin');
  const inBins = (v: number): string => {
    const s = fmtBins(v);
    return `${s} ${s === '1' ? bin : bins}`;
  };

  const tiles: { id: string; label: string; value: string; sub?: string; tip: string }[] = [
    { id: 'cg', label: t('fft.win.cg'), value: fmtSig(f.coherentGain, 4), sub: fmtDb(f.coherentGainDb), tip: t('fft.win.cgTip') },
    {
      id: 'enbw',
      label: t('fft.win.enbw'),
      value: inBins(f.enbwBins),
      sub: fmtSi(view.enbwHz, 'Hz'),
      tip: t('fft.win.enbwTip'),
    },
    { id: 'bw3', label: t('fft.win.bw3'), value: inBins(f.bw3dBBins), tip: t('fft.win.bw3Tip') },
    { id: 'bw6', label: t('fft.win.bw6'), value: inBins(f.bw6dBBins), tip: t('fft.win.bw6Tip') },
    { id: 'scallop', label: t('fft.win.scallop'), value: fmtDb(f.scallopLossDb), tip: t('fft.win.scallopTip') },
    { id: 'wcpl', label: t('fft.win.wcpl'), value: fmtDb(f.worstCaseLossDb), tip: t('fft.win.wcplTip') },
    {
      id: 'sidelobe',
      label: t('fft.win.sidelobe'),
      value: fmtDb(f.highestSidelobeDb, DB_DECIMALS.note),
      sub: Number.isFinite(f.highestSidelobeBins) ? t('fft.win.sidelobeAt', { bins: fmtBins(f.highestSidelobeBins) }) : undefined,
      tip: t('fft.win.sidelobeTip'),
    },
    { id: 'null', label: t('fft.win.null'), value: inBins(f.firstNullBins), sub: t('fft.win.nullSub'), tip: t('fft.win.nullTip') },
    { id: 'ov50', label: t('fft.win.ov', { pct: '50' }), value: pct(f.overlap50), tip: t('fft.win.ovTip', { pct: '50' }) },
    { id: 'ov75', label: t('fft.win.ov', { pct: '75' }), value: pct(f.overlap75), tip: t('fft.win.ovTip', { pct: '75' }) },
  ];
  if (view.overlapInUse !== null && view.welch) {
    tiles.push({
      id: 'ovUse',
      label: t('fft.win.ovInUse'),
      value: pct(view.overlapInUse),
      sub: t('fft.win.ovInUseSub', { pct: fmtSig(view.welch.overlap * 100, 3) }),
      tip: t('fft.win.ovInUseTip'),
    });
  }

  const name = windowShortName(view.kind, null, t);
  const line = view.welch
    ? t('fft.win.lineWelch', { name, k: fmtInt(view.welch.count), l: fmtInt(view.length) })
    : t('fft.win.lineN', { name, n: fmtInt(view.length) });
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
