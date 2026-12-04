/**
 * Stable resolution of trace configs into drawable traces (F5, F6 per-frame part).
 *
 * `resolveTracesFromDatasets` + `applyTraceTransforms` build new trace objects, and new transformed
 * `Float64Array`s for every trace with gain, offset, X offset or a waterfall rank, on each call. The pyramid
 * and bounds caches are keyed on the array, and every memo downstream is keyed on the trace object, so a new
 * call per frame rebuilt them all. `TraceResolver` gives the same result (same numbers, same order) but keeps:
 * - each transformed copy until its source array or its transform (X offset, Y gain, Y offset incl. waterfall)
 *   changes;
 * - each `ResolvedTrace` object until its config object, arrays, kind, digital track or run label change;
 * - the returned array itself when every element is the one returned before.
 * Draw-time transforms (no copies at all) are P2.
 */
import type { WaveformDataset } from '../waveforms/types';
import type { ResolvedTrace, TraceConfig } from './types';

interface TransformEntry {
  srcX: Float64Array;
  srcY: Float64Array;
  xOff: number;
  yGain: number;
  yOff: number;
  hasX: boolean;
  hasY: boolean;
  x: Float64Array;
  y: Float64Array;
}

export class TraceResolver {
  private transforms = new Map<string, TransformEntry>();
  private objects = new Map<string, ResolvedTrace>();
  private last: ResolvedTrace[] = [];

  resolve(datasets: WaveformDataset[], traces: TraceConfig[], waterfallOffset: number | undefined): ResolvedTrace[] {
    const dsMap = new Map<string, WaveformDataset>();
    for (const d of datasets) dsMap.set(d.id, d);
    const wf = waterfallOffset ?? 0;
    const out: ResolvedTrace[] = [];
    const seen = new Set<string>();
    let analogRank = 0;
    for (const cfg of traces) {
      const ds = dsMap.get(cfg.datasetId);
      const ch = ds?.channels.find((c) => c.id === cfg.channelId);
      if (!ds || !ch) continue;
      let x = ds.x;
      let y = ch.values;
      if (ch.kind === 'analog') {
        const rank = cfg.visible ? analogRank++ : 0;
        const xOff = cfg.xOffset ?? 0;
        const yGain = cfg.yGain ?? 1;
        const yOff = (cfg.yOffset ?? 0) + (cfg.visible ? rank * wf : 0);
        const hasX = Number.isFinite(xOff) && xOff !== 0;
        const hasY = (Number.isFinite(yGain) && yGain !== 1) || (Number.isFinite(yOff) && yOff !== 0);
        if (hasX || hasY) {
          const t = this.transformed(cfg.id, x, y, xOff, yGain, yOff, hasX, hasY);
          x = t.x;
          y = t.y;
        } else this.transforms.delete(cfg.id);
      }
      seen.add(cfg.id);
      const prev = this.objects.get(cfg.id);
      let tr: ResolvedTrace;
      if (prev && prev.config === cfg && prev.x === x && prev.y === y && prev.kind === ch.kind && prev.digital === ch.digital && prev.runLabel === ds.runLabel) {
        tr = prev;
      } else {
        tr = { config: cfg, x, y, kind: ch.kind, digital: ch.digital, runLabel: ds.runLabel };
        this.objects.set(cfg.id, tr);
      }
      out.push(tr);
    }
    for (const id of [...this.objects.keys()]) if (!seen.has(id)) this.objects.delete(id);
    for (const id of [...this.transforms.keys()]) if (!seen.has(id)) this.transforms.delete(id);
    const last = this.last;
    if (last.length === out.length && out.every((tr, i) => tr === last[i])) return last;
    this.last = out;
    return out;
  }

  private transformed(
    id: string,
    srcX: Float64Array,
    srcY: Float64Array,
    xOff: number,
    yGain: number,
    yOff: number,
    hasX: boolean,
    hasY: boolean
  ): TransformEntry {
    const prev = this.transforms.get(id);
    if (
      prev &&
      prev.srcX === srcX &&
      prev.srcY === srcY &&
      prev.hasX === hasX &&
      prev.hasY === hasY &&
      (!hasX || Object.is(prev.xOff, xOff)) &&
      (!hasY || (Object.is(prev.yGain, yGain) && Object.is(prev.yOff, yOff)))
    ) {
      return prev;
    }
    let x = srcX;
    let y = srcY;
    if (hasX) {
      // The X copy only depends on the source X and the offset: keep it when only Y changed.
      if (prev && prev.hasX && prev.srcX === srcX && Object.is(prev.xOff, xOff)) x = prev.x;
      else {
        x = new Float64Array(srcX.length);
        for (let i = 0; i < srcX.length; i++) x[i] = srcX[i] + xOff;
      }
    }
    if (hasY) {
      if (prev && prev.hasY && prev.srcY === srcY && Object.is(prev.yGain, yGain) && Object.is(prev.yOff, yOff)) y = prev.y;
      else {
        y = new Float64Array(srcY.length);
        for (let i = 0; i < srcY.length; i++) y[i] = srcY[i] * yGain + yOff;
      }
    }
    const entry: TransformEntry = { srcX, srcY, xOff, yGain, yOff, hasX, hasY, x, y };
    this.transforms.set(id, entry);
    return entry;
  }
}
