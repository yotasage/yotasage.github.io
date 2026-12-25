// BL752: reading a record at the X of a family of runs, whose X goes back at every run start. The answers are worked out
// by hand on y = 100·(k + 1) + x (run k), so that every value names its run and its X, and on a tent for the plain
// record: 10·x up to its middle sample at 1.5, 10·(3 − x) after it (a straight line would hide the old fault, which went
// on along the record's last piece). Covered: the CSV and TSV, the script's data file, formulas across files, delay(), the formula's base.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { SweepInfo } from '../waveforms/spiceSweep';
import { alignInto, runsMatch, sameRows, seekFrom } from './alignRuns';
import { familyBase } from './alignPage';
import { IDENTITY_TRANSFORM } from './data/draw';
import type { PlotDataset } from './data/dataset';
import { detectTimeAxis } from './data/timeAxis';
import { exportMatplotlibZipBundle, exportTracesDelimited, generateMatplotlibCode } from './exporters';
import { renderFixtures } from './render/renderFixtures';
import { ownRows } from './scene/code';
import { makeTrace } from './traceData';
import type { FigureConfig, ResolvedTrace, TraceConfig } from './types';
import { evaluateCatalogFormula } from './worker/studioJobs';
import { strFromU8, unzipSync } from 'fflate';

const cfg = (id: string, over: Partial<TraceConfig> = {}): TraceConfig => ({
  id, datasetId: `ds-${id}`, channelId: id, label: id, unit: 'V', visible: true, color: '#d55e00', lineWidth: 2, lineStyle: 'solid',
  marker: 'none', markerSize: 4, opacity: 1, yAxis: 'left', subplot: 0, ...over,
});

interface Rec { x: Float64Array; y: Float64Array; sweep?: SweepInfo }
/** A family: run k over `xs[k]` with y = 100·(k + 1) + x, named r=1, r=2, … */
function fam(xs: number[][], names = xs.map((_, k) => k + 1)): Rec {
  const runs: SweepInfo['runs'] = [];
  let start = 0;
  xs.forEach((r, k) => {
    runs.push({ start, count: r.length, label: `r=${names[k]}`, values: [names[k]] });
    start += r.length;
  });
  return { x: Float64Array.from(xs.flat()), y: Float64Array.from(xs.flatMap((r, k) => r.map((v) => 100 * (k + 1) + v))), sweep: { params: ['r'], runs, from: 'log' } };
}
const tent = (x: number) => 10 * Math.min(x, 3 - x);
const line = (xs: number[]): Rec => ({ x: Float64Array.from(xs), y: Float64Array.from(xs, tent) });
const trace = (id: string, r: Rec, over: Partial<TraceConfig> = {}, xOffset = 0): ResolvedTrace =>
  makeTrace(cfg(id, over), detectTimeAxis(r.x), r.y, { ...IDENTITY_TRANSFORM, xOffset }, 'analog', undefined, id, r.sweep);
const dataset = (id: string, r: Rec): PlotDataset => ({
  id, name: id, runLabel: id, time: detectTimeAxis(r.x), xName: 'Time', xUnit: 's', warnings: [], precisionSetting: 'f64', precision: 'f64', maxError: 0, source: { format: 'csv' },
  channels: [{ id, name: id, unit: 'V', kind: 'analog', values: r.y, precision: 'f64' }], ...(r.sweep ? { sweep: r.sweep } : {}),
} as unknown as PlotDataset);
const table = (text: string, sep = ',') => text.split('\n').map((r) => r.split(sep));
const column = (rows: string[][], j: number) => rows.slice(1).map((r) => (r[j] === '' ? null : Number(r[j])));

test('CSV: a plain trace beside a family has its own value at each X, in every run', () => {
  const f = trace('f', fam([[0, 1, 2, 3], [0, 0.5, 2.5, 3], [1, 2]]));
  // Six samples, so the family's 10 rows are not its own.
  const p = trace('p', line([0, 0.4, 1.1, 1.5, 2.6, 3]));
  for (const [sep, text] of [[',', exportTracesDelimited([f, p])], ['\t', exportTracesDelimited([f, p], '\t')], [',', exportTracesDelimited([f, p], ',', true)]] as const) {
    const rows = table(text, sep);
    assert.deepEqual(column(rows, 1), [100, 101, 102, 103, 200, 200.5, 202.5, 203, 301, 302]);
    column(rows, 2).forEach((v, i) => assert.ok(Math.abs(v! - [0, 10, 10, 0, 0, 5, 5, 0, 10, 10][i]) < 1e-12, `row ${i + 1}: ${v}`));
  }
  // As many samples as the family's rows and the same ends: still not the family's rows.
  const same = trace('s', line([0, 0.1, 0.2, 0.3, 0.5, 0.7, 1.1, 1.5, 1.9, 2]));
  assert.equal(ownRows([f, same], same), false);
  column(table(exportTracesDelimited([f, same])), 2).forEach((v, i) => assert.ok(Math.abs(v! - [0, 10, 10, 10, 0, 5, 10, 10, 10, 10][i]) < 1e-12, `row ${i + 1}: ${v}`));
});

test('CSV: an X that goes back without runs (a sweep up and down) is read right too', () => {
  const loop = trace('l', { x: Float64Array.of(0, 1, 2, 3, 2, 1, 0.5), y: new Float64Array(7) });
  const p = trace('p', line([0, 0.5, 1.5, 2.5, 3]));
  assert.deepEqual(column(table(exportTracesDelimited([loop, p])), 2), [0, 10, 10, 0, 10, 10, 5]);
});

test('CSV: a family beside a plain X has a column per shown run, named by the run', () => {
  const p = trace('p', line([0, 1, 2, 3]));
  const f = fam([[0, 1.5, 3], [0, 0.5, 3], [0, 1, 2, 3]]);
  let rows = table(exportTracesDelimited([p, trace('V(out)', f)]));
  assert.deepEqual(rows[0], ['X', 'p', 'V(out) r=1', 'V(out) r=2', 'V(out) r=3']);
  for (let k = 0; k < 3; k++) assert.deepEqual(column(rows, 2 + k), [0, 1, 2, 3].map((x) => 100 * (k + 1) + x), `run ${k + 1}`);
  rows = table(exportTracesDelimited([p, trace('V(out)', f, { sweepView: { hidden: [1] } })]));
  assert.deepEqual(rows[0], ['X', 'p', 'V(out) r=1', 'V(out) r=3']);
  // The script's file counts its columns: one, empty, and the script brings the runs' points.
  rows = table(exportTracesDelimited([p, trace('V(out)', f)], ',', true));
  assert.deepEqual(rows[0], ['x', 'y_1', 'y_2']);
  assert.deepEqual(column(rows, 2), [null, null, null, null]);
});

test('CSV: many runs beside a plain X stop at 200 columns and say so', () => {
  const p = trace('p', line([0, 1]));
  const rows = table(exportTracesDelimited([p, trace('f', fam(Array.from({ length: 501 }, () => [0, 1])))]));
  assert.equal(rows[0].length, 2 + 200);
  assert.equal(rows[0][2], 'f r=1 (200 of 501 runs)');
  assert.equal(rows[0][201], 'f r=501');
  assert.equal(rows[2][201], String(100 * 501 + 1));
});

test('CSV: two families with the same runs are read run by run; with other runs, a column per run', () => {
  const a = trace('a', fam([[0, 1, 2], [0, 1, 2, 3]]));
  const b = fam([[0, 0.5, 2.5], [0, 3]]);
  let rows = table(exportTracesDelimited([a, trace('b', b)]));
  assert.deepEqual(rows[0], ['X', 'a', 'b']);
  assert.deepEqual(column(rows, 2), [100, 101, 102, 200, 201, 202, 203]);
  rows = table(exportTracesDelimited([a, trace('b', { ...b, sweep: fam([[0, 0.5, 2.5], [0, 3]], [1, 7]).sweep })]));
  assert.deepEqual(rows[0], ['X', 'a', 'b r=1', 'b r=7']);
  assert.deepEqual(column(rows, 2), [100, 101, 102, 100, 101, 102, 102.5]);
  assert.deepEqual(column(rows, 3), [200, 201, 202, 200, 201, 202, 203]);
  // As many samples in each run and the same ends of the record, but not of its runs: read, not taken row by row.
  const c = trace('c', fam([[0, 1, 2], [0, 1]]));
  const d = trace('d', fam([[0, 1, 4], [0, 1]]));
  assert.equal(ownRows([c, d], d), false);
  assert.deepEqual(column(table(exportTracesDelimited([c, d])), 2), [100, 101, 102, 200, 201]);
});

test('CSV: runs longer than a chunk of rows keep their own values', () => {
  const xs = (n: number) => Array.from({ length: n }, (_, i) => (3 * i) / (n - 1));
  const f = trace('f', fam([xs(3000), xs(5001), xs(2500)]));
  const g = trace('g', fam([xs(700), xs(900), xs(1100)]));
  const p = trace('p', line(xs(777)));
  const rows = table(exportTracesDelimited([f, p, g]));
  assert.equal(rows.length, 1 + 10501);
  for (let i = 1; i < rows.length; i++) {
    const [x, y, q, w] = rows[i].map(Number);
    assert.ok(Math.abs(q - tent(x)) < 1e-9 && Math.abs(w - y) < 1e-9, `row ${i}: ${rows[i]}`);
  }
});

test('the ZIP bundle and the script\'s histogram', () => {
  const FX = renderFixtures()[0];
  const f = trace('f', fam([[0, 1, 2], [0, 1, 2]]));
  const p = trace('p', line([0, 0.5, 1, 1.5, 2]));
  const fig: FigureConfig = { ...FX.figure, mode: 'line', subplotMode: 'single', subplotConfigs: {}, refLines: [], spans: [], markers: [], annotations: [] };
  const csv = strFromU8(unzipSync(exportMatplotlibZipBundle([f, p], fig, FX.cursors, 'b'))['b_data.csv']);
  assert.deepEqual(column(table(csv), 2), [0, 10, 10, 0, 10, 10]);
  // The histogram of the plain trace counts its 5 samples, not the family's 6 rows.
  const hist: FigureConfig = { ...fig, mode: 'histogram', histogram: { bins: 5, density: false, showGaussianFit: false, traceId: 'p' } };
  const code = generateMatplotlibCode([f, p], hist, FX.cursors);
  const counts = /vals, counts = np\.array\(\[[^\]]*\]\), np\.array\(\[([^\]]*)\]\)/.exec(code);
  assert.ok(counts && code.includes('weights=counts'), code.slice(0, 200));
  assert.equal(counts[1].split(',').filter((v) => v.trim()).reduce((s, v) => s + Number(v), 0), 5);
});

test('formulas across files: a plain record on a family, families of the same runs, and a family without a place', () => {
  const f = dataset('f', fam([[0, 1, 2, 3], [0, 0.5, 2.5, 3]]));
  const p = dataset('p', line([0, 0.4, 1.1, 1.5, 2.6, 3]));
  const same = dataset('g', fam([[0, 3], [0, 1, 3]]));
  const near = (got: Float64Array, want: number[]) => want.forEach((v, i) => assert.ok(Math.abs(got[i] - v) < 1e-9, `${i}: ${got[i]} for ${v}`));
  near(evaluateCatalogFormula('f - p', [f, p], [], f), [100, 91, 92, 103, 200, 195.5, 197.5, 203]);
  near(evaluateCatalogFormula('f - g', [f, same], [], f), [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.throws(() => evaluateCatalogFormula('f - p', [f, p], [], p), /"f" is a family of 2 runs/);
  assert.throws(() => evaluateCatalogFormula('f - h', [f, dataset('h', fam([[0, 3]].concat([[0, 1], [0, 2]])))], [], f), /"h" is a family of 3 runs/);
  // A new formula is evaluated on the family it reads, whichever file is first.
  assert.equal(familyBase('p - f', [p, f], [])?.id, 'f');
  assert.equal(familyBase('c1 + c2', [p, f], [])?.id, 'f');
  assert.equal(familyBase('2 * p', [p, f], []), undefined);
  assert.equal(familyBase('"My run" * 2', [p, f], [{ label: 'my run', datasetId: 'f' }])?.id, 'f');
});

test('delay() moves each run on its own', () => {
  const f = dataset('f', fam([[0, 1, 2, 3], [0, 1, 2, 3]]));
  // A run holds its first value before its start, as every record does.
  assert.deepEqual([...evaluateCatalogFormula('delay(f, 1)', [f], [], f)], [100, 100, 101, 102, 200, 200, 201, 202]);
});

test('the search and the comparisons', () => {
  const xs = [0, 1, 1, 2, 5, 9, 9, 12];
  const at = (i: number) => xs[i];
  for (let from = 0; from < 7; from++) {
    for (const x of [0.5, 1, 1.5, 2, 4, 9, 11, 12, 40]) {
      let want = from;
      while (want < 6 && xs[want + 1] < x) want++;
      assert.equal(seekFrom(at, from, 6, x), want, `from ${from}, x ${x}`);
    }
  }
  // Any order of X asked for gives the value there, seeded so that a failure repeats.
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const scale of [1e-15, 1, 1e9]) {
    const sx = Float64Array.from({ length: 200 }, () => rnd() * scale).sort();
    const tx = Float64Array.from({ length: 500 }, () => rnd() * scale);
    const out = new Float64Array(500);
    alignInto(sx, sx.map((v) => 3 * v), tx, out);
    tx.forEach((x, i) => assert.ok(Math.abs(out[i] - 3 * Math.min(sx[199], Math.max(sx[0], x))) <= 1e-12 * scale));
  }
  const s = fam([[0, 1], [0, 1]]).sweep!;
  assert.ok(runsMatch(s, fam([[0, 9, 10], [0, 1]]).sweep));
  assert.ok(!runsMatch(s, fam([[0, 1], [0, 1]], [1, 3]).sweep) && !runsMatch(s, undefined));
  const four = { n: 4, at: (i: number) => [0, 1, 0, 1][i] };
  assert.ok(sameRows(four, four, s, s) && !sameRows(four, four, s, undefined) && sameRows(four, four));
});
