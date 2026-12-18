// Step K5 of docs/inl-dnl/backlog-sweep.md (BL270): the normalised combination of runs (D9) alternates the fits and
// the pool until it settles, so a partial run's offset and gain no longer bend the pooled levels.
import assert from 'node:assert/strict';
import test from 'node:test';
import { linearityOfRecords, type RunMeta } from './linearity';
import { NORM_MAX_PASSES } from './linearityNorm';
import type { LinearityRecord } from './linearityTypes';

/** A 32-code DAC with a 0.3 LSB bow; runs differ by offset and gain only; run 2 holds codes 12…31 alone. */
const truth = (c: number) => c * 1e-3 + 0.3e-3 * 4 * (c / 31) * (1 - c / 31);
function bowRecords(noiseV = 2e-8): { records: LinearityRecord[]; metas: RunMeta[] } {
  let seed = 7;
  const noise = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5) * noiseV;
  const runs = [
    { a: 0, b: 1, from: 0 },
    { a: 0.5e-3, b: 1.002, from: 0 },
    { a: -0.8e-3, b: 0.997, from: 12 },
  ];
  const records: LinearityRecord[] = [];
  let visit = 0;
  runs.forEach((r, run) => {
    for (let c = r.from; c < 32; c++) records.push({ row: c, code: c, visit: visit++, run, n: 100, mean: r.a + r.b * truth(c) + noise(), se: 1e-8 });
  });
  const metas: RunMeta[] = runs.map((r, k) => ({ dwellClass: 0, dominant: true, full: r.from === 0, startMs: k * 1000 }));
  return { records, metas };
}

/** The largest |INL − the truth's INL| on the terminal line, in LSB. */
function bend(inl: ArrayLike<number>, codes: number[]): number {
  const lsb = (truth(31) - truth(0)) / 31;
  let worst = 0;
  codes.forEach((c, i) => {
    worst = Math.max(worst, Math.abs(inl[i] - (truth(c) - truth(0) - c * lsb) / lsb));
  });
  return worst;
}

test('BL270: a partial run 0.8 mV off with 0.3 % less gain no longer bends the normalised pool (0.05 → < 0.005 LSB)', () => {
  const { records, metas } = bowRecords();
  const lin = linearityOfRecords(records, metas, { combine: 'normalised' });
  const t = lin.table;
  const b = bend(t.terminal!.inl, t.levels.map((l) => l.code));
  assert.ok(b < 0.005, `bend ${b} LSB`);
  assert.ok(!lin.notes.some((n) => /did not settle/.test(n)), lin.notes.join(' | '));
  // Each run's fit recovers its offset and gain against the first full run's frame (the pool keeps the raw pool's
  // offset and gain, so compare the ratios).
  const [f0, f1, f2] = lin.runs.map((r) => r.fit);
  assert.ok(f0.fitted && f1.fitted && f2.fitted);
  assert.ok(Math.abs(f2.b / f0.b - 0.997) < 1e-5 && Math.abs(f1.b / f0.b - 1.002) < 1e-5, `gains ${f0.b} ${f1.b} ${f2.b}`);
  assert.ok(Math.abs((f2.a - f0.a * f2.b / f0.b) + 0.8e-3) < 1e-6, `offset of run 2 ${f2.a}`);
});

test('BL270: without noise the normalised pool is the truth up to its frame, and the pooled combination\'s levels do not move', () => {
  const { records, metas } = bowRecords(0);
  const lin = linearityOfRecords(records, metas, { combine: 'normalised' });
  assert.ok(bend(lin.table.terminal!.inl, lin.table.levels.map((l) => l.code)) < 1e-6);
  // Pooled (the default) still pools the raw visits: its levels are the weighted means as before.
  const pooled = linearityOfRecords(records, metas, {});
  for (const l of pooled.table.levels) {
    const at = records.filter((r) => r.code === l.code);
    const mean = at.reduce((s, r) => s + r.mean, 0) / at.length;
    assert.ok(Math.abs(l.value - mean) < 1e-15, `code ${l.code}`);
  }
});

test('BL270: full runs that differ by offset and gain only settle in a few passes; a single run is its own pool', () => {
  const { records, metas } = bowRecords();
  const full = records.filter((r) => r.run < 2);
  const lin = linearityOfRecords(full, metas.slice(0, 2), { combine: 'normalised' });
  assert.ok(bend(lin.table.terminal!.inl, lin.table.levels.map((l) => l.code)) < 1e-4);
  const one = linearityOfRecords(full.filter((r) => r.run === 0), metas.slice(0, 1), { combine: 'normalised' });
  assert.ok(Math.abs(one.runs[0].fit.a) < 1e-15 && Math.abs(one.runs[0].fit.b - 1) < 1e-12, JSON.stringify(one.runs[0].fit));
  assert.ok(NORM_MAX_PASSES >= 50);
});
