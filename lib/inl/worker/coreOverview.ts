/**
 * The analysis core's overview serving (L6b, moved out of core.ts in V2a): each requested lane's view reduced by
 * `overviewLane`. A lane is a log by id (the group stage's joined view) or, V2a (D34), a pair's sweep by
 * `pairLaneId('diff' | 'cm', P, N)` (`pairSweep.ts`): P − N or (P + N)/2 on P's times, made with the clock and
 * `pairWithin` of the pair's last pairs-stage result and kept per pair while P's and N's parts, that clock and
 * `pairWithin` stay (`cm` added to the kept sweep the first time it is asked for). A pair not analysed yet is
 * `no-data`.
 */

import { overviewLane } from '../overviewLane';
import type { PairResult } from '../pairTypes';
import { pairSweepViews, parsePairLaneId, type PairLaneKind } from '../pairSweep';
import type { Log, LogClock, LogView } from '../types';
import type { OverviewPayload } from './protocol';

/** What the overview needs from the core. */
export interface OverviewHost {
  logOf(id: string): Log;
  /** The group stage's view of a log. */
  groupView(log: Log): LogView;
  /** The pairs stage's last result for P and N, or null. */
  pairResult(p: Log, n: Log): PairResult | null;
  /** An error to throw (the core's `InlError`). */
  fail(code: 'unknown-log' | 'no-data', message: string): Error;
}

interface KeptSweep {
  key: string;
  p: LogView;
  n: LogView;
  clock: LogClock;
  pairWithin: number;
  diff: LogView;
  cm: LogView | null;
}

export class OverviewServer {
  /** Sweeps built (the tests count rebuilds with it). */
  sweepBuilds = 0;
  /** Milliseconds the last sweep build took. */
  lastSweepMs = 0;
  private readonly sweeps = new Map<string, KeptSweep>();

  constructor(private readonly host: OverviewHost, private readonly now: () => number = () => performance.now()) {}

  overview(req: { fromMs: number; toMs: number; width: number; lanes: ReadonlyArray<{ log: string; clock: LogClock | null }> }): OverviewPayload {
    return { lanes: req.lanes.map((spec) => overviewLane(this.laneView(spec.log), spec.clock, req.fromMs, req.toMs, req.width)) };
  }

  /** The view behind a lane id: a log's, or a pair sweep's. */
  laneView(id: string): LogView {
    const pair = parsePairLaneId(id);
    if (!pair) return this.host.groupView(this.host.logOf(id));
    return this.sweep(pair.kind, this.host.logOf(pair.p), this.host.logOf(pair.n));
  }

  /** Drops the kept sweeps of pairs whose logs are gone. */
  prune(logs: readonly Log[]): void {
    const ids = new Set(logs.map((l) => l.id));
    for (const slot of [...this.sweeps.keys()]) {
      const [p, n] = JSON.parse(slot) as [string, string];
      if (!ids.has(p) || !ids.has(n)) this.sweeps.delete(slot);
    }
  }

  private sweep(kind: PairLaneKind, p: Log, n: Log): LogView {
    if (p === n) throw this.host.fail('unknown-log', 'A pair needs two logs.');
    const r = this.host.pairResult(p, n);
    if (!r) throw this.host.fail('no-data', 'The pair has not been analysed yet.');
    const clock = r.clock;
    const pairWithin = r.settings.pairWithin;
    const key = JSON.stringify([p.parts, n.parts, clock.offsetMs, clock.ratePpm, clock.refMs ?? null, pairWithin]);
    const slot = JSON.stringify([p.id, n.id]);
    let kept = this.sweeps.get(slot);
    // K27a: the views too, since a time correction makes new ones from the same parts.
    const pv = this.host.groupView(p);
    const nv = this.host.groupView(n);
    if (!kept || kept.key !== key || kept.p !== pv || kept.n !== nv) {
      this.sweeps.delete(slot);
      const t = this.now();
      const s = pairSweepViews(pv, nv, clock, pairWithin, kind === 'cm' ? 'both' : 'diff');
      this.lastSweepMs = this.now() - t;
      this.sweepBuilds++;
      kept = { key, p: pv, n: nv, clock, pairWithin, diff: s.diff!, cm: s.cm };
      this.sweeps.set(slot, kept);
    }
    if (kind === 'diff') return kept.diff;
    if (!kept.cm) kept.cm = pairSweepViews(kept.p, kept.n, kept.clock, kept.pairWithin, 'cm').cm!;
    return kept.cm;
  }
}
