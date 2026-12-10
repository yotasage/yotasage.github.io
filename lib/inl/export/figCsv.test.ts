// Step E4b of docs/inl-dnl/milestones-7.md (D88): the CSV of the plotted data. Every golden case's CSV, wide and
// long, read back by the plotter's own reader (parseWaveformText) equals the spec's arrays; a hidden trace is left out;
// the shapes, names and escapes.
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseWaveformText } from '../../waveforms/loaders';
import { goldenCases } from '../plot/goldenCases';
import { csvBlocks, figureCsv } from './figCsv';
import { figureSpec } from './pyspec/index';
import type { PyFigure } from './pyspec/types';

const same = (a: ArrayLike<number>, b: ArrayLike<number>, what: string): void => {
  assert.equal(a.length, b.length, `${what}: length ${a.length}, expected ${b.length}`);
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = Number.isFinite(b[i]) ? b[i] : NaN;
    if (!(x === y || (Number.isNaN(x) && Number.isNaN(y)))) assert.fail(`${what}[${i}]: ${x}, expected ${y}`);
  }
};
const cat = (parts: ArrayLike<number>[]): number[] => parts.flatMap((p) => Array.from(p));

test('every golden case: the CSV, wide and long, read by parseWaveformText equals the spec', () => {
  let wide = 0;
  let long = 0;
  let values = 0;
  for (const g of goldenCases()) {
    if (!g.input) continue;
    const spec = figureSpec(g.input());
    const blocks = csvBlocks(spec);
    if (!blocks.length) continue;
    for (const shape of ['wide', 'long'] as const) {
      const c = figureCsv(spec, shape);
      const ds = parseWaveformText(c.text, `${g.name}.csv`);
      if (c.shape === 'wide') {
        wide++;
        same(ds.x, blocks[0].x, `${g.name} wide x`);
        const cols = blocks.flatMap((b) => b.values.map(([, v]) => v));
        assert.equal(ds.channels.length, cols.length, `${g.name} wide columns`);
        cols.forEach((v, i) => same(ds.channels[i].values, v, `${g.name} wide ${c.columns[i + 1]}`));
        values += cols.reduce((n, v) => n + v.length, 0);
      } else {
        long++;
        const xs: ArrayLike<number>[] = [];
        const vs: ArrayLike<number>[] = [];
        for (const b of blocks) for (const [, v] of b.values) {
          xs.push(b.x);
          vs.push(v);
        }
        same(ds.x, cat(xs), `${g.name} long x`);
        same(ds.channels[0].values, cat(vs), `${g.name} long value`);
        assert.equal(c.rows, ds.x.length);
        values += ds.x.length;
      }
    }
  }
  assert.ok(wide >= 10 && long >= 29, `${wide} wide and ${long} long tables`);
  assert.ok(values > 20_000, `${values} values`);
});

test('wide when every series shares its x, else long; the long rows name the series, quantity and panel', () => {
  const spec = (name: string): PyFigure => figureSpec(goldenCases().find((g) => g.name === name)!.input!());
  const inl = figureCsv(spec('compare-runs-overlay'));
  assert.equal(inl.shape, 'wide');
  assert.equal(inl.text.split('\r\n')[0].split(',')[0], 'Code');
  // A fit line over two points beside the codes: long, even when wide is asked.
  assert.equal(figureCsv(spec('transfer-owner'), 'wide').shape, 'long');
  const runs = figureCsv(spec('compare-runs-overlay'), 'long');
  assert.equal(runs.shape, 'long');
  assert.deepEqual(runs.columns, ['x', 'value', 'series', 'quantity', 'panel']);
  const row = runs.text.split('\r\n')[1].split(',');
  assert.equal(row.length, 5);
  // TSV: the same table with tabs.
  const tsv = figureCsv(spec('compare-runs-overlay'), 'wide', '\t');
  assert.equal(tsv.text.split('\r\n')[1].split('\t').length, inl.columns.length);
});

test('a hidden trace is left out; names are escaped and kept unique', () => {
  const g = goldenCases().find((q) => q.name === 'inl-owner-all')!;
  const spec0 = figureSpec(g.input!());
  const inlLabel = spec0.panels.flatMap((p) => p.series).find((s) => s.trace === 'inl' && s.label)!.label!;
  const all = csvBlocks(spec0);
  const hidden = csvBlocks(figureSpec(g.input!({ style: { traces: { inl: { hidden: true } } } as never })));
  assert.ok(all.some((b) => b.series === inlLabel));
  assert.ok(!hidden.some((b) => b.series === inlLabel) && hidden.length < all.length);
  const named = figureCsv(figureSpec(g.input!({ style: { traces: { inl: { label: '=cmd, "q"' } } } as never })));
  assert.ok(named.text.includes(`,"'=cmd, ""q""",`), named.text.slice(0, 300));
  assert.equal(new Set(named.columns).size, named.columns.length);
});
