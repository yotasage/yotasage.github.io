/**
 * The Studio's array work, done by the data core (P3c3a): the formula catalog and its alignment across datasets
 * (what PlotterTool did with `buildSignalCatalog`, `alignCatalogToX` and `evaluateExpressionAsync`), the analog →
 * digital slice and the marker's extremum jump. The page only names things; these read the samples.
 */

import { fromWaveformDataset, toWaveformDataset, type PlotDataset } from '../data/dataset';
import { type SweepInfo, joinRuns } from '../../waveforms/spiceSweep';
import { isStrictlyAscending } from '../data/timeAxis';
import { sliceAnalogToDigital } from '../decoders';
import { type ExtremumDirection, type ExtremumKind, findDirectionalExtremum } from '../extrema';
import { type AlignSignal, alignSignal } from '../alignRuns';
import { FormulaError } from '../formulaError';
import { evaluateFormula } from '../math';
import { measuredTrace } from '../measuredRun';
import { materialX, materialY } from '../traceData';
import type { PlotMarker, ResolvedTrace } from '../types';

export type Signal = AlignSignal;

export { signalNames } from '../signalNames';

/**
 * Every name a formula may use: `c<n>`, each channel's name (made unique over several datasets), lower case too,
 * then each trace's label (its transformed copy). Copies are made only when an expression reads the signal.
 */
export function buildSignalCatalog(datasets: PlotDataset[], traces: ResolvedTrace[]): Map<string, Signal> {
  const map = new Map<string, Signal>();
  let colIdx = 1;
  for (const ds of datasets) {
    for (const ch of ds.channels) {
      const sig = { get x() { return materialX(ds.time, 0); }, get y() { return materialY(ch.values, 1, 0); }, sweep: ds.sweep };
      map.set(`c${colIdx++}`, sig);
      const uniqueKey = datasets.length > 1 ? `${ch.name}_${ds.runLabel.replace(/[^a-zA-Z0-9]/g, '')}` : ch.name;
      const key = map.has(ch.name) ? uniqueKey : ch.name;
      map.set(key, sig);
      map.set(key.toLowerCase(), sig);
    }
  }
  for (const tr of traces) {
    const sig = { get x() { return tr.x; }, get y() { return tr.y; }, sweep: tr.sweep };
    map.set(tr.config.label, sig);
    map.set(tr.config.label.toLowerCase(), sig);
  }
  return map;
}

/** The catalog resampled onto `targetX`, whose runs are `target` (`alignSignal`), each name only when the expression reads it. */
class AlignedCatalog extends Map<string, Float64Array> {
  constructor(private readonly catalog: Map<string, Signal>, private readonly targetX: Float64Array, private readonly target?: SweepInfo) {
    super();
  }

  override get(name: string): Float64Array | undefined {
    const hit = super.get(name);
    if (hit) return hit;
    const sig = this.catalog.get(name);
    if (!sig) return undefined;
    const v = alignSignal(name, sig, this.targetX, this.target);
    super.set(name, v);
    return v;
  }
}

/**
 * Evaluates `expression` over the times of `target` with every catalog signal aligned to them: the same values as
 * the page's former `alignCatalogToX` + `evaluateWaveformExpression` (which aligned every name first). N4a:
 * `gridOffset` shifts the target's times (a formula trace's own X offset: the result then lies on the samples it is
 * drawn at, so `A − B` on the reference's grid reads A as it is); a formula with its own X (`xcorr`, `tf…`) returns it
 * as `x` (else `x` is null).
 */
export function evaluateCatalogFormulaXY(
  expression: string,
  datasets: PlotDataset[],
  traces: ResolvedTrace[],
  target: PlotDataset,
  onProgress?: (done: number) => void,
  gridOffset = 0
): { x: Float64Array | null; y: Float64Array } {
  const x = materialX(target.time, gridOffset);
  return evaluateFormula(expression, { x, channels: new AlignedCatalog(buildSignalCatalog(datasets, traces), x, target.sweep), runs: target.sweep?.runs, onProgress });
}

/** `evaluateCatalogFormulaXY` for a formula on the target's times (one with its own X is refused). */
export function evaluateCatalogFormula(expression: string, datasets: PlotDataset[], traces: ResolvedTrace[], target: PlotDataset, onProgress?: (done: number) => void): Float64Array {
  const r = evaluateCatalogFormulaXY(expression, datasets, traces, target, onProgress);
  if (r.x) throw new FormulaError('ownAxisKept');
  return r.y;
}

/** N4a: the dataset that keeps a formula result with its own X (lag or frequency) as channel `store.channelId`. */
export function ownAxisDataset(target: PlotDataset, r: { x: Float64Array; y: Float64Array }, expression: string, store: { channelId: string; name: string; unit: string; axisDatasetId: string }): PlotDataset {
  const lag = /^\s*xcorr\s*\(/i.test(expression);
  const xUnit = lag ? target.xUnit : target.xUnit === 's' ? 'Hz' : target.xUnit ? `1/${target.xUnit}` : '';
  return {
    id: store.axisDatasetId,
    name: store.name,
    runLabel: lag ? 'Correlation' : 'Transfer function',
    time: { kind: 'samples', values: r.x, ascending: isStrictlyAscending(r.x) },
    xName: lag ? 'Lag' : 'Frequency',
    xUnit,
    channels: [{ id: store.channelId, name: store.name, unit: store.unit, kind: 'analog', values: r.y, precision: 'f64', group: 'Calculator' }],
    warnings: [],
    precisionSetting: 'f64',
    precision: 'f64',
    maxError: 0,
    source: { format: target.source.format },
  };
}

/** What the core does with a formula's result: a dataset to add (or replace) and the reply's value. */
export interface FormulaOutcome {
  dataset: PlotDataset | null;
  value: unknown;
  transfer: ArrayBuffer[];
}

/**
 * The core's `formula` request (P3c3a, N4a): evaluated over `target`'s times (shifted by `gridOffset`); with `store`
 * kept as that channel of the target (replaced in place when it exists), or for a result with its own X as the dataset
 * `store.axisDatasetId` (refused without one); without `store` the values (or `{ x, y }`) are the reply. Throws the
 * evaluator's error.
 */
export function formulaOutcome(
  m: { expression: string; datasetId: string; store?: { channelId: string; name: string; unit: string; axisDatasetId?: string }; gridOffset?: number },
  target: PlotDataset,
  datasets: PlotDataset[],
  traces: ResolvedTrace[],
  onProgress: (done: number) => void
): FormulaOutcome {
  const r = evaluateCatalogFormulaXY(m.expression, datasets, traces, target, onProgress, m.gridOffset ?? 0);
  const st = m.store;
  if (r.x) {
    if (!st) return { dataset: null, value: { x: r.x, y: r.y }, transfer: [r.x.buffer as ArrayBuffer, r.y.buffer as ArrayBuffer] };
    const axisDatasetId = st.axisDatasetId;
    if (!axisDatasetId) throw new FormulaError('ownAxisDataset');
    return { dataset: ownAxisDataset(target, { x: r.x, y: r.y }, m.expression, { ...st, axisDatasetId }), value: { datasetId: axisDatasetId }, transfer: [] };
  }
  if (!st) return { dataset: null, value: r.y, transfer: [r.y.buffer as ArrayBuffer] };
  const values = r.y;
  const has = target.channels.some((c) => c.id === st.channelId);
  const channels = has
    ? target.channels.map((c) => (c.id === st.channelId ? { ...c, values } : c))
    : [...target.channels, { id: st.channelId, name: st.name, unit: st.unit, kind: 'analog' as const, values, precision: 'f64' as const, group: 'Calculator' }];
  return { dataset: { ...target, channels }, value: { datasetId: m.datasetId }, transfer: [] };
}

/** The 1-bit digital dataset sliced from an analog trace (the page chooses the ids). */
export function slicedDigitalDataset(from: ResolvedTrace, ids: { datasetId: string; channelId: string }): PlotDataset {
  // BL765: of a family, the measured run (named in the label).
  const source = measuredTrace(from, true);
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

/** N2b: open datasets of one circuit joined as one family of runs (spiceSweep.ts `joinRuns`) as `datasetId`; a missing dataset or a refusal as words. */
export function joinedDataset(list: readonly (PlotDataset | undefined)[], datasetId: string, name: string): PlotDataset | string {
  const ok = list.filter((d): d is PlotDataset => !!d);
  if (ok.length !== list.length) return 'a dataset is no longer open';
  const r = joinRuns(ok.map(toWaveformDataset), name || 'family');
  if (!r.ds) return r.problem ?? 'the datasets cannot be joined';
  r.ds.id = datasetId;
  return fromWaveformDataset(r.ds, { precision: ok[0].precisionSetting });
}
