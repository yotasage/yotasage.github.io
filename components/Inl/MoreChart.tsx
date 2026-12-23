/**
 * V6d (B-JS, BL438): the More ▾ charts in one part loaded on first use (lazyPart.tsx): the comparisons (Runs, Drift,
 * Logs, Pair, Noise, Up/down: CompareBox), the architecture charts (Bits, Averaging: ArchBox) and the drift charts
 * (Drift model, Auxiliary: DriftBox), with their data shaping and chart builders. ResultCharts.tsx keeps the strip and
 * the code selector; this part hands back the chart's note and its one-code choice (V6c) through `onInfo`.
 */
import '../../lib/ui/i18nRegister/inlLater';

export { moreShows } from './moreShows';
// K9 (B-JS): the code selector of Drift, Averaging and Auxiliary comes with this part (ResultCharts.tsx draws it).
export { default as CodeSelector } from './CodeSelector';
// K28 (BL715): the codes shown, typed, on the charts drawn against the code (ResultCharts.tsx puts it in the strip).
export { default as DacRange } from './DacRange';
// K15 (BL273): the limits' paths (per code range or a curve) come with this part, asked for when a limit has rows.
export { limitGuides } from '../../lib/inl/limitPath';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { ArchKind, CompareKind, DriftKind } from '../../lib/inl/chart/kinds';
import type { Guides } from '../../lib/inl/chart/results';
import ArchBox, { useArch } from './ArchBox';
import type { AllanMore } from './export/inputs/arch';
import type { DriftOptions } from './export/inputs/compare';
import type { VisitReader } from './CompareBox';
import CompareBox, { useCompare } from './CompareBox';
import DriftBox, { useDriftView, type DriftPn } from './DriftBox';
import { driftView } from './export/inputs/drift';
import { useI18n } from '../../lib/ui/i18n';
import type { CodeChoice } from './CodeSelector';
import type { LaneMeta } from './overviewLanes';
import { PAIR_SOURCE, type ResultSource } from './resultSources';
import { shownPair } from './logLook';
import type { BitWeightResult } from '../../lib/inl/bitweights';
import type { InlSession } from './useInlSession';
import type { InlPick } from './warnings';

export interface MoreInfo {
  /** The kind shown, so a note of the kind before is not taken for this one's. */
  kind: string;
  note: string;
  choice: CodeChoice | null;
}

export interface MoreChartProps {
  compareKind: CompareKind | null;
  archKind: ArchKind | null;
  driftKind: DriftKind | null;
  sources: readonly ResultSource[];
  source: ResultSource;
  x: InlSession;
  metas: readonly LaneMeta[];
  interval: '95' | 'u';
  pick: InlPick | null;
  onPick(p: Omit<InlPick, 'seq'>): void;
  /** Bits: the change view. */
  change: boolean;
  guides: Guides;
  diffView: boolean;
  side: boolean;
  /** Auxiliary: the linked log's name. */
  auxName: string;
  /** K11 (BL289): Averaging's other codes and strip; K9 (BL290): the pair's Bits as P and N side by side. */
  allanMore?: AllanMore;
  /** K11 (BL268, BL266): Drift's other codes and, for the pair, P − N (default) or P's visits. */
  drift?: DriftOptions;
  /** K11 (BL268): Show in overview for a picked visit (the log's own clock). */
  onShow?(log: string, fromMs: number, toMs: number): void;
  onInfo(info: MoreInfo | null): void;
}

export default function MoreChart(p: MoreChartProps) {
  const code = p.pick?.code ?? null;
  const dview = useDriftView(p.driftKind, p.source, p.interval, code, p.auxName);
  const cmp = useCompare(p.compareKind, p.sources, p.source, p.x, p.metas, p.interval, code, p.drift);
  // K11 (BL268): the picked visit's readings, through the overview's request on the lanes' clock (span already on it).
  const overview = p.x.overview;
  const meta = p.metas.find((m) => m.id === p.source.log);
  const clock = meta?.clock ?? null;
  const readVisit = useCallback<VisitReader>(async (fromMs, toMs) => {
    const r = await overview(fromMs, toMs, 1024, [{ log: p.source.log, clock }]);
    const l = r?.lanes[0];
    return l ? { fromMs, toMs, kind: l.kind, t: l.t, v: l.v, min: l.min, max: l.max, mean: NaN } : null;
  }, [overview, p.source.log, clock]);
  // K9 (BL290): the pair's P and N bit weights for Bits side by side, found here so the first load carries none of it.
  const xr = p.x.result;
  const archSource = useMemo(() => {
    if (p.source.id !== PAIR_SOURCE || !p.archKind) return p.source;
    const sp = shownPair(p.x);
    const bw = (id: string | undefined) => xr?.logs.find((a) => a.log === id)?.linearity.value?.bitWeights ?? null;
    return { ...p.source, pnBw: [bw(sp?.p.id), bw(sp?.n.id)] as [BitWeightResult | null, BitWeightResult | null] };
  }, [p.source, p.archKind, p.x, xr]);
  const arch = useArch(p.archKind, archSource, p.interval, code, p.change, p.allanMore);
  // K25a (BL298): the pair's P and N drift models beside the differential's (Show ▾ "P and N beside").
  const { t } = useI18n();
  const pnOn = p.driftKind === 'model' && p.source.id === PAIR_SOURCE && !!p.allanMore?.pn;
  const dpn = useMemo((): DriftPn | null => {
    if (!pnOn) return null;
    const sp = shownPair(p.x);
    const ps = p.sources.find((s) => s.id === sp?.p.id);
    const ns = p.sources.find((s) => s.id === sp?.n.id);
    if (!ps || !ns) return null;
    const pv = driftView('model', ps, p.interval, null, '', t);
    const nv = driftView('model', ns, p.interval, null, '', t);
    return pv && nv ? { views: [pv, nv], sources: [ps, ns] } : null;
  }, [pnOn, p.x, p.sources, p.interval, t]);
  const shown = p.driftKind ? dview : p.archKind ? arch : p.compareKind ? cmp : null;
  const note = shown?.note ?? null;
  const choice = shown?.choice ?? null;
  const onInfo = useRef(p.onInfo);
  onInfo.current = p.onInfo;
  // Handed on when it changes by value (a comparison's data is remade with the session's objects).
  const kind = p.driftKind ?? p.archKind ?? p.compareKind ?? '';
  const key = note === null ? '' : `${kind}|${note}\u0000${choice ? `${choice.code} ${choice.suggestion} ${choice.sugWhy} ${choice.why} ${choice.codes.join(',')}` : ''}`;
  const latest = useRef<MoreInfo | null>(null);
  latest.current = note === null ? null : { kind, note, choice };
  useEffect(() => {
    onInfo.current(latest.current);
  }, [key]);
  useEffect(() => () => onInfo.current(null), []);
  if (p.driftKind && dview) return <DriftBox view={dview} source={p.source} pn={dpn} />;
  if (p.archKind && arch) return <ArchBox view={arch} source={p.source} onCode={(c) => p.onPick({ log: p.source.log, code: c, visitMs: null, run: null })} />;
  if (p.compareKind && cmp) return <CompareBox kind={p.compareKind} data={cmp} source={p.source} guides={p.guides} diffView={p.diffView} side={p.side} pick={p.pick} onPick={p.onPick} interval={p.interval} readVisit={readVisit} onShow={p.onShow} />;
  return null;
}
