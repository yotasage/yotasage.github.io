/**
 * V6d (B-JS, BL438): the More ▾ charts in one part loaded on first use (lazyPart.tsx): the comparisons (Runs, Drift,
 * Logs, Pair, Noise, Up/down: CompareBox), the architecture charts (Bits, Averaging: ArchBox) and the drift charts
 * (Drift model, Auxiliary: DriftBox), with their data shaping and chart builders. ResultCharts.tsx keeps the strip and
 * the code selector; this part hands back the chart's note and its one-code choice (V6c) through `onInfo`.
 */
import '../../lib/ui/i18nRegister/inlLater';
import { useEffect, useRef } from 'react';
import type { ArchKind, CompareKind, DriftKind } from '../../lib/inl/chart/kinds';
import type { Guides } from '../../lib/inl/chart/results';
import ArchBox, { useArch } from './ArchBox';
import type { AllanMore } from './export/inputs/arch';
import CompareBox, { useCompare } from './CompareBox';
import DriftBox, { useDriftView } from './DriftBox';
import type { CodeChoice } from './CodeSelector';
import type { LaneMeta } from './overviewLanes';
import type { ResultSource } from './resultSources';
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
  /** K11 (BL289): Averaging's other codes and strip. */
  allanMore?: AllanMore;
  onInfo(info: MoreInfo | null): void;
}

export default function MoreChart(p: MoreChartProps) {
  const code = p.pick?.code ?? null;
  const dview = useDriftView(p.driftKind, p.source, p.interval, code, p.auxName);
  const cmp = useCompare(p.compareKind, p.sources, p.source, p.x, p.metas, p.interval, code);
  const arch = useArch(p.archKind, p.source, p.interval, code, p.change, p.allanMore);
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
  if (p.driftKind && dview) return <DriftBox view={dview} source={p.source} />;
  if (p.archKind && arch) return <ArchBox view={arch} source={p.source} onCode={(c) => p.onPick({ log: p.source.log, code: c, visitMs: null, run: null })} />;
  if (p.compareKind && cmp) return <CompareBox kind={p.compareKind} data={cmp} source={p.source} guides={p.guides} diffView={p.diffView} side={p.side} pick={p.pick} onPick={p.onPick} interval={p.interval} />;
  return null;
}
