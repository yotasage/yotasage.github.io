/**
 * The Studio's array work, done by the data core (P3c3a): the formula catalog and its alignment across datasets
 * (what PlotterTool did with `buildSignalCatalog`, `alignCatalogToX` and `evaluateExpressionAsync`), the analog →
 * digital slice and the marker's extremum jump. The page only names things; these read the samples.
 */

import type { PlotDataset } from '../data/dataset';
import { isStrictlyAscending } from '../data/timeAxis';
import { sliceAnalogToDigital } from '../decoders';
import { type ExtremumDirection, type ExtremumKind, findDirectionalExtremum } from '../extrema';
import { alignChannelToX, evaluateWaveformExpression } from '../math';
import { materialX, materialY } from '../traceData';
import type { PlotMarker, ResolvedTrace } from '../types';

export interface Signal {
  readonly x: Float64Array;
  readonly y: Float64Array;
}

/** The names of the catalog's channels in `c1`, `c2`, … order (FormulaChips); metadata only. */
export function signalNames(datasets: ReadonlyArray<{ runLabel: string; channels: ReadonlyArray<Omit<PlotDataset['channels'][number], 'values'>> }>): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  let colIdx = 1;
  for (const ds of datasets) {
    for (const ch of ds.channels) {
      seen.add(`c${colIdx++}`);
      const uniqueKey = datasets.length > 1 ? `${ch.name}_${ds.runLabel.replace(/[^a-zA-Z0-9]/g, '')}` : ch.name;
      const key = seen.has(ch.name) ? uniqueKey : ch.name;
      seen.add(key);
      seen.add(key.toLowerCase());
      names.push(key);
    }
  }
  return names;
}

/**
 * Every name a formula may use: `c<n>`, each channel's name (made unique over several datasets), lower case too,
 * then each trace's label (its transformed copy). Copies are made only when an expression reads the signal.
 */
export function buildSignalCatalog(datasets: PlotDataset[], traces: ResolvedTrace[]): Map<string, Signal> {
  const map = new Map<string, Signal>();
  let colIdx = 1;
  for (const ds of datasets) {
    for (const ch of ds.channels) {
      const sig = { get x() { return materialX(ds.time, 0); }, get y() { return materialY(ch.values, 1, 0); } };
      map.set(`c${colIdx++}`, sig);
      const uniqueKey = datasets.length > 1 ? `${ch.name}_${ds.runLabel.replace(/[^a-zA-Z0-9]/g, '')}` : ch.name;
      const key = map.has(ch.name) ? uniqueKey : ch.name;
      map.set(key, sig);
      map.set(key.toLowerCase(), sig);
    }
  }
  for (const tr of traces) {
    const sig = { get x() { return tr.x; }, get y() { return tr.y; } };
    map.set(tr.config.label, sig);
    map.set(tr.config.label.toLowerCase(), sig);
  }
  return map;
}

/** The catalog resampled onto `targetX` (`alignChannelToX`), each name only when the expression reads it. */
class AlignedCatalog extends Map<string, Float64Array> {
  constructor(private readonly catalog: Map<string, Signal>, private readonly targetX: Float64Array) {
    super();
  }

  override get(name: string): Float64Array | undefined {
    const hit = super.get(name);
    if (hit) return hit;
    const sig = this.catalog.get(name);
    if (!sig) return undefined;
    const v = alignChannelToX(sig.x, sig.y, this.targetX);
    super.set(name, v);
    return v;
  }
}

/**
 * Evaluates `expression` over the times of `target` with every catalog signal aligned to them: the same values as
 * the page's former `alignCatalogToX` + `evaluateWaveformExpression` (which aligned every name first).
 */
export function evaluateCatalogFormula(expression: string, datasets: PlotDataset[], traces: ResolvedTrace[], target: PlotDataset): Float64Array {
  const x = materialX(target.time, 0);
  return evaluateWaveformExpression(expression, { x, channels: new AlignedCatalog(buildSignalCatalog(datasets, traces), x) });
}

/** The 1-bit digital dataset sliced from an analog trace (the page chooses the ids). */
export function slicedDigitalDataset(source: ResolvedTrace, ids: { datasetId: string; channelId: string }): PlotDataset {
  const x = source.x;
  const digital = sliceAnalogToDigital(x, source.y);
  return {
    id: ids.datasetId,
    name: `${source.config.label} (Digital)`,
    runLabel: 'Sliced',
    time: { kind: 'samples', values: new Float64Array(x), ascending: isStrictlyAscending(x) },
    xName: 'Time',
    xUnit: 's',
    channels: [
      {
        id: ids.channelId,
        name: `${source.config.label}_DIG`,
        unit: '',
        kind: 'digital',
        values: new Float64Array(x.length),
        precision: 'f64',
        digital,
        group: 'Sliced',
      },
    ],
    warnings: [],
    precisionSetting: 'f64',
    precision: 'f64',
    maxError: 0,
    source: { format: 'vcd' },
  };
}

/** Moves a snapped marker to the nearest local peak or pit in `direction` along its trace. */
export function computeJumpedMarker(marker: PlotMarker, trace: ResolvedTrace | undefined, direction: ExtremumDirection, kind: ExtremumKind): PlotMarker | null {
  if (!trace || trace.kind !== 'analog' || trace.x.length < 3) return null;
  const hit = findDirectionalExtremum(trace.x, trace.y, marker.x, kind, direction);
  if (!hit) return null;
  return { ...marker, x: hit.x, y: hit.y };
}
