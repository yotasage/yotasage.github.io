/**
 * K9 (B-JS): Show ▾'s items of the More ▾ charts (Runs, Drift, Pair, Averaging, Bits), moved out of ResultCharts.tsx
 * into the part `more` (MoreChart.tsx re-exports them), so the first load carries none of them; their switches stay in
 * ResultCharts.tsx (some are kept in the session). They show once the part has loaded, as the chart itself does.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import rs from '../../styles/InlResults.module.css';
import { PAIR_SOURCE, type ResultSource } from './resultSources';
import type { AllanMore } from './export/inputs/arch';
import type { ArchEdit } from './stageEdit';

type SetState<T> = (v: T | ((old: T) => T)) => void;

export interface MoreShowState {
  kind: string;
  source: ResultSource;
  t: TFunc;
  diffView: boolean;
  setDiffView(on: boolean): void;
  runsFit: boolean;
  setRunsFit(on: boolean): void;
  mapFixed: boolean;
  setMapFixed(on: boolean): void;
  driftCodes: readonly number[];
  setDriftCodes(c: number[]): void;
  driftDiff: boolean;
  setDriftDiff(on: boolean): void;
  side: boolean;
  setSide(on: boolean): void;
  allanMore: AllanMore;
  setAllanMore: SetState<AllanMore>;
  change: boolean;
  setChange(on: boolean): void;
  /** K7p: the choices kept with the stage settings (undo, session, link): `setArch(key, value, what)`. */
  arch: ArchEdit;
  setArch<K extends keyof ArchEdit>(k: K, v: ArchEdit[K], what: string): void;
}

/** A check box of Show ▾ (`inl-chart-<id>`). */
function box(key: string, label: string, title: string | undefined, checked: boolean, on: (v: boolean) => void, disabled = false): ReactNode {
  return (
    <label key={key} className={rs.chartField} title={title}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => on(e.target.checked)} data-testid={`inl-chart-${key}`} />
      {label}
    </label>
  );
}

/** The items for the chart shown (none for the results charts). */
export function moreShows(s: MoreShowState): ReactNode[] {
  const { kind, t } = s;
  const pair = s.source.id === PAIR_SOURCE;
  const am = (k: keyof AllanMore) => (v: boolean) => s.setAllanMore((m) => ({ ...m, [k]: v }));
  const out: ReactNode[] = [];
  // K7p: a Show ▾ box of an `ArchEdit` choice; the undo entry names it.
  const ab = (key: string, k: keyof ArchEdit, label: string, title: string) => box(key, label, title, !!s.arch[k], (v) => s.setArch(k, v, label));
  if (kind === 'runs') {
    out.push(box('diff', t('inl.cmp.diffView'), t('inl.cmp.diffViewTitle'), s.diffView, s.setDiffView));
    out.push(box('diff-fit', t('inl.cmp.diffFit'), t('inl.cmp.diffFitTitle'), s.runsFit, s.setRunsFit));
    // K9 (BL269): the map on a fixed scale.
    out.push(box('map-fixed', t('inl.cmp.mapFixed'), t('inl.cmp.mapFixedTitle'), s.mapFixed, s.setMapFixed));
  } else if (kind === 'drift') {
    out.push(<DriftCodesField key="dcodes" codes={s.driftCodes} onCodes={s.setDriftCodes} />);
    if (pair) out.push(box('drift-diff', t('inl.cmp.driftDiffShow'), t('inl.cmp.driftDiffTitle'), s.driftDiff, s.setDriftDiff));
  } else if (kind === 'pair') out.push(box('side', t('inl.cmp.side'), undefined, s.side, s.setSide));
  else if (kind === 'allan') {
    out.push(box('allan-others', t('inl.arch.others'), t('inl.arch.othersTitle'), s.allanMore.others, am('others')));
    out.push(box('allan-strip', t('inl.arch.strip'), t('inl.arch.stripTitle'), s.allanMore.strip, am('strip')));
    // K7p (BL286): the 95 % bounds and the clipping on the Allan series (an engine setting: the curves are made again).
    out.push(ab('allan-ci', 'allanCi', t('inl.arch.ci'), t('inl.arch.ciTitle')));
    out.push(ab('allan-clip', 'allanClip', t('inl.arch.clip'), t('inl.arch.clipTitle')));
  } else if (kind === 'updown') {
    // K7p (BL271): the bars on up − down, and each run keeping its offset between the directions.
    out.push(ab('ud-bars', 'udBars', t('inl.ud.bars'), t('inl.ud.barsTitle')));
    out.push(ab('ud-offset', 'keepOffset', t('inl.ud.keepOffset'), t('inl.ud.keepOffsetTitle')));
  } else if (kind === 'noise') {
    // K7p (BL272): the pair's differential and common mode, and the batch-means ratio (the 1/f part) per code.
    if (pair) out.push(ab('noise-pair', 'pairNoise', t('inl.noise.pairShow'), t('inl.noise.pairShowTitle')));
    out.push(ab('noise-ratio', 'ratio', t('inl.noise.ratio'), t('inl.noise.ratioTitle')));
  } else if (kind === 'model') {
    // K25a (BL298): the pair's P and N drift models beside the differential's (the same choice as Bits' P and N).
    if (pair) out.push(box('model-pn', t('inl.drift.pn'), t('inl.drift.pnTitle'), !!s.allanMore.pn, am('pn')));
  } else if (kind === 'bits') {
    // K9 (BL290): the pair's Bits as P and N side by side (the error view).
    if (pair) out.push(box('bits-pn', t('inl.arch.pn'), t('inl.arch.pnTitle'), !!s.allanMore.pn && !s.change, am('pn'), s.change));
    out.push(box('change', t('inl.arch.change'), t('inl.arch.changeTitle'), s.change, s.setChange));
  }
  return out;
}

/** K11 (BL268): Show ▾'s "Also codes" on Drift: whole numbers by commas or spaces, set on Enter or leaving the field. */
function DriftCodesField({ codes, onCodes }: { codes: readonly number[]; onCodes(c: number[]): void }) {
  const { t } = useI18n();
  const [text, setText] = useState(codes.join(', '));
  useEffect(() => setText(codes.join(', ')), [codes]);
  const commit = () => {
    const cs = Array.from(new Set(text.split(/[\s,;]+/).filter(Boolean).map((w) => Number(w.replace('−', '-'))).filter(Number.isSafeInteger))).slice(0, 5);
    setText(cs.join(', '));
    if (cs.join(',') !== codes.join(',')) onCodes(cs);
  };
  return (
    <label className={rs.chartField} title={t('inl.cmp.driftCodesTitle')}>
      {t('inl.cmp.driftCodes')}
      <input type="text" inputMode="numeric" size={9} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }} data-testid="inl-chart-drift-codes" />
    </label>
  );
}
