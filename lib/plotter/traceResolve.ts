/**
 * Stable resolution of trace configs into drawable traces (F5; F6 fixed in P2c).
 *
 * Each trace carries its channel's time axis and values as stored (uniform axis, 64-bit or 32-bit values) and its
 * draw-time transform (`traceTransform`: X offset, Y gain, Y offset plus the waterfall step × rank); nothing is
 * copied (`tr.x` / `tr.y` materialise on demand, see `traceData.ts`). `TraceResolver` keeps:
 * - each `ResolvedTrace` object until its config object, axis, values, transform, kind, digital track or run label
 *   change (a transform change makes a new object; the arrays stay);
 * - the returned array itself when every element is the one returned before.
 */
import type { PlotDataset } from './data/dataset';
import { traceTransform, type Transform } from './data/draw';
import { IDENTITY_TRANSFORM } from './data/draw';
import { makeTrace } from './traceData';
import type { ResolvedTrace, TraceConfig, TraceInfo } from './types';
import type { DatasetShell } from './data/shell';

const sameTransform = (a: Transform | undefined, b: Transform): boolean =>
  !!a && Object.is(a.xOffset, b.xOffset) && Object.is(a.gain, b.gain) && Object.is(a.offset, b.offset);

export class TraceResolver {
  private objects = new Map<string, ResolvedTrace>();
  private last: ResolvedTrace[] = [];

  resolve(datasets: PlotDataset[], traces: TraceConfig[], waterfallOffset: number | undefined): ResolvedTrace[] {
    const dsMap = new Map<string, PlotDataset>();
    for (const d of datasets) dsMap.set(d.id, d);
    const out: ResolvedTrace[] = [];
    const seen = new Set<string>();
    let analogRank = 0;
    for (const cfg of traces) {
      const ds = dsMap.get(cfg.datasetId);
      const ch = ds?.channels.find((c) => c.id === cfg.channelId);
      if (!ds || !ch) continue;
      let t: Transform = IDENTITY_TRANSFORM;
      if (ch.kind === 'analog') {
        const rank = cfg.visible ? analogRank++ : 0;
        t = traceTransform(cfg, rank, waterfallOffset);
      }
      seen.add(cfg.id);
      const prev = this.objects.get(cfg.id);
      let tr: ResolvedTrace;
      if (
        prev &&
        prev.config === cfg &&
        prev.axis === ds.time &&
        prev.values === ch.values &&
        sameTransform(prev.transform, t) &&
        prev.kind === ch.kind &&
        prev.digital === ch.digital &&
        prev.runLabel === ds.runLabel &&
        prev.sweep === ds.sweep
      ) {
        tr = prev;
      } else {
        tr = makeTrace(cfg, ds.time, ch.values, t, ch.kind, ch.digital, ds.runLabel, ds.sweep);
        this.objects.set(cfg.id, tr);
      }
      out.push(tr);
    }
    for (const id of [...this.objects.keys()]) if (!seen.has(id)) this.objects.delete(id);
    const last = this.last;
    if (last.length === out.length && out.every((tr, i) => tr === last[i])) return last;
    this.last = out;
    return out;
  }
}

/** A page trace (P3c3b): what the panels and the overlay read, without samples; `length` is its channel's samples. */
export interface PageTrace extends TraceInfo {
  transform: Transform;
  length: number;
}

/** `TraceResolver` over the page's dataset shells: the same transforms and the same object-keeping rules. */
export class PageTraceResolver {
  private objects = new Map<string, PageTrace>();
  private last: PageTrace[] = [];

  resolve(datasets: DatasetShell[], traces: TraceConfig[], waterfallOffset: number | undefined): PageTrace[] {
    const dsMap = new Map<string, DatasetShell>();
    for (const d of datasets) dsMap.set(d.id, d);
    const out: PageTrace[] = [];
    const seen = new Set<string>();
    let analogRank = 0;
    for (const cfg of traces) {
      const ds = dsMap.get(cfg.datasetId);
      const ch = ds?.channels.find((c) => c.id === cfg.channelId);
      if (!ds || !ch) continue;
      let t: Transform = IDENTITY_TRANSFORM;
      if (ch.kind === 'analog') {
        const rank = cfg.visible ? analogRank++ : 0;
        t = traceTransform(cfg, rank, waterfallOffset);
      }
      seen.add(cfg.id);
      const length = Math.min(ds.time.n, ch.length);
      const prev = this.objects.get(cfg.id);
      let tr: PageTrace;
      if (prev && prev.config === cfg && prev.length === length && sameTransform(prev.transform, t) && prev.kind === ch.kind && prev.digital === ch.digital && prev.runLabel === ds.runLabel && prev.sweep === ds.sweep) {
        tr = prev;
      } else {
        tr = { config: cfg, kind: ch.kind, digital: ch.digital, runLabel: ds.runLabel, transform: t, length };
        if (!ch.digital) delete tr.digital;
        if (ds.sweep) tr.sweep = ds.sweep;
        this.objects.set(cfg.id, tr);
      }
      out.push(tr);
    }
    for (const id of [...this.objects.keys()]) if (!seen.has(id)) this.objects.delete(id);
    const last = this.last;
    if (last.length === out.length && out.every((tr, i) => tr === last[i])) return last;
    this.last = out;
    return out;
  }
}
