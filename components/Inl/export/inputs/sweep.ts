/**
 * E2b (D83): a Sweep figure's lanes asked of the worker through the session's `overview`, apart from the Analyser's Sweep
 * (Overview.tsx): each `SweepRequests` keeps a generation of its own, so a reply to an older ask is dropped and never
 * reaches another figure, and each ask is a request of its own in the client (its own id), so none reaches the Analyser's.
 * The lanes are those the Analyser draws (overviewLanes.ts: `sweepLanes` of the log metas, `laneSteps`, `sweepSpan`,
 * `sweepLaneInputs`): the whole span at `SWEEP_COLUMNS` and the figure's own columns at its plot width. Progress is passed
 * on as requests answered of three. `sweepInput` draws them at any theme and size.
 */
import { overviewLayout } from '../../../../lib/inl/chart/overview';
import type { OverviewLane } from '../../../../lib/inl/overview';
import type { OverviewPayload } from '../../../../lib/inl/worker/protocol';
import type { TFunc } from '../../../../lib/ui/i18n';
import { laneMetas, laneSteps, sweepLaneInputs, sweepLanes, sweepSpan, SWEEP_COLUMNS, type PairTrace, type SweepLanes } from '../../overviewLanes';
import type { InlSession } from '../../useInlSession';

export { sweepInput, type SweepLanes } from '../../overviewLanes';

export interface SweepProgress {
  /** Requests answered. */
  done: number;
  of: number;
}

export interface SweepAsk {
  /** The pair's traces given a lane (A − B's lane stays when none is shown). */
  traces: Readonly<Record<PairTrace, boolean>>;
  /** The bands' colours: by code (the Analyser's default) or by run. */
  colourBy?: 'code' | 'run';
  /** The figure's size in units: the view's columns are asked at its plot width. */
  width: number;
  height: number;
  t: TFunc;
  onProgress?(p: SweepProgress): void;
}

const byLog = (p: OverviewPayload | null): Map<string, OverviewLane> => new Map(p ? p.lanes.map((l) => [l.log, l]) : []);

/** The Sweep's lanes for figures, one ask at a time per instance (the latest wins). */
export class SweepRequests {
  private gen = 0;

  /** The generation of the latest ask (0 before the first). */
  get generation(): number {
    return this.gen;
  }

  /** The lanes of the session's Sweep at the figure's size; null when a later ask or `cancel` replaced this one, or with no lanes. */
  async lanes(x: InlSession, o: SweepAsk): Promise<SweepLanes | null> {
    const gen = ++this.gen;
    const t = o.t;
    const ms = sweepLanes(x, laneMetas(x), o.traces, (p, n) => t('inl.ov.cm', { p, n }));
    if (!ms.length) return null;
    const runWord = (n: number) => t('inl.ov.run', { n });
    const st = ms.map((m) => laneSteps(x, m, o.colourBy ?? 'code', runWord));
    const specs = ms.map((m) => ({ log: m.id, clock: m.clock }));
    const of = 3;
    o.onProgress?.({ done: 0, of });
    const span = await sweepSpan(x, ms, specs);
    if (gen !== this.gen || !span) return null;
    o.onProgress?.({ done: 1, of });
    const full = await x.overview(span[0], span[1], SWEEP_COLUMNS, specs);
    if (gen !== this.gen || !full) return null;
    o.onProgress?.({ done: 2, of });
    const L = overviewLayout(o.width, o.height, ms.length);
    const view = await x.overview(span[0], span[1], Math.max(1, Math.min(8192, Math.round(L.plotW))), specs);
    if (gen !== this.gen) return null;
    o.onProgress?.({ done: 3, of });
    return { fromMs: span[0], toMs: span[1], timed: ms.every((m) => m.timed), lanes: sweepLaneInputs(x, ms, st, byLog(full), byLog(view), t) };
  }

  /** Drops the ask in flight: its reply is never used. */
  cancel(): void {
    this.gen++;
  }
}
