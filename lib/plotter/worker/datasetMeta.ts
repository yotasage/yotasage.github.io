/** A dataset's description for the page (`meta` replies; the core keeps the samples). From core.ts (BL743). */

import { datasetBytes, type PlotDataset } from '../data/dataset';
import { getPyramid, minPositiveAll, rangeMinMax } from '../data/pyramid';
import { axisLength, axisRange, axisSorted, timeAt } from '../data/timeAxis';
import type { DatasetMeta } from './protocol';

/** With `bounds`, also each analog channel's raw bounds from its (complete) pyramid. */
export function datasetMeta(ds: PlotDataset, rev: number, bounds: boolean): DatasetMeta {
  const t = ds.time;
  const n = axisLength(t);
  const r = axisRange(t);
  const meta: DatasetMeta = {
    id: ds.id,
    name: ds.name,
    runLabel: ds.runLabel,
    rev,
    xName: ds.xName,
    xUnit: ds.xUnit,
    time: { kind: t.kind, n, sorted: axisSorted(t), min: r.min, max: r.max, first: n > 0 ? timeAt(t, 0) : Number.NaN, last: n > 0 ? timeAt(t, n - 1) : Number.NaN, maxError: ds.maxError },
    channels: ds.channels.map((c) => {
      const cm: DatasetMeta['channels'][number] = { id: c.id, name: c.name, unit: c.unit, kind: c.kind, precision: c.precision, length: c.values.length };
      if (bounds && c.kind === 'analog') {
        const p = getPyramid(c.values);
        const mm = rangeMinMax(p, c.values, 0, p.n - 1);
        cm.min = mm.min;
        cm.max = mm.max;
        cm.minPositive = minPositiveAll(p, c.values, { gain: 1, offset: 0 });
      }
      return cm;
    }),
    bytes: datasetBytes(ds).total,
    warnings: ds.warnings.slice(0, 100),
    precision: ds.precision,
    precisionSetting: ds.precisionSetting,
  };
  if (t.kind === 'uniform') {
    meta.time.t0 = t.t0;
    meta.time.dt = t.dt;
  }
  return meta;
}
