// Step K5 of docs/inl-dnl/backlog-sweep.md through the core: a log's own typed ideal values (BL299, `LogSettings.typed`,
// a pair's N side as `nTyped`) and the ideal line left out (BL400, `linearity.assume: false`).
import assert from 'node:assert/strict';
import test from 'node:test';
import { ownerPairSpec, synthPair } from '../synth';
import { InlCore } from './core';
import { checkSettings } from './protocol';

function pairFiles() {
  const { p, n } = synthPair(ownerPairSpec({ codes: 16, dwell: 120, runs: 3, filesPerLog: 1 }));
  return [...p.files, ...n.files].map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text), lastModified: 1_700_000_000_000 }));
}

test('K5 (BL299): a log\'s own typed full scale is used for it alone and as the pair\'s N side; the settings are checked', async () => {
  const core = new InlCore({ budgetMs: Infinity });
  const logs = await core.open(pairFiles());
  const [a, b] = logs.logs.map((l) => l.id);
  const base = await core.analyse({ v: 1, pairs: [{ p: a, n: b }] });
  const fsA = base.logs[0].linearity.value!.linearity.idealUsed!.spec.fullScaleV;
  const fsB = base.logs[1].linearity.value!.linearity.idealUsed!.spec.fullScaleV;
  const r = await core.analyse({ v: 1, pairs: [{ p: a, n: b }], logs: { [b]: { typed: { fullScaleV: fsB * 1.01 } } } });
  assert.equal(r.logs[0].linearity.value!.linearity.idealUsed!.spec.fullScaleV, fsA, 'A keeps its assumed full scale');
  assert.equal(r.logs[1].linearity.value!.linearity.idealUsed!.spec.fullScaleV, fsB * 1.01, 'B its own typed one');
  const pl = r.pairs[0].linearity.value!.linearity;
  assert.equal(pl.p.idealUsed!.spec.fullScaleV, fsA);
  assert.equal(pl.n.idealUsed!.spec.fullScaleV, fsB * 1.01);
  assert.equal(pl.n.idealUsed!.from.fullScaleV, 'typed');
  assert.ok(pl.diffIdealSuggested && pl.pooledRuns.length >= 2);
  assert.equal(checkSettings({ v: 1, logs: { [b]: { typed: { fullScaleV: 0 } } } })?.includes('not 0'), true);
  assert.equal(checkSettings({ v: 1, linearity: { nTyped: { bits: 6 } } }), null);
});

test('K5 (BL400): assume off leaves the ideal line out everywhere; % FS from the measured span', async () => {
  const core = new InlCore({ budgetMs: Infinity });
  const logs = await core.open(pairFiles());
  const [a, b] = logs.logs.map((l) => l.id);
  const r = await core.analyse({ v: 1, pairs: [{ p: a, n: b }], linearity: { assume: false } });
  for (const l of r.logs) {
    const lin = l.linearity.value!.linearity;
    assert.equal(lin.idealUsed, null);
    assert.equal(lin.table.ideal, null);
    assert.equal(lin.table.fullScaleFrom, 'measured');
  }
  const pl = r.pairs[0].linearity.value!.linearity;
  assert.equal(pl.diffIdealUsed, null);
  assert.equal(pl.nOnP.ideal, null);
  assert.equal(pl.matched!.table.fullScaleFrom, 'measured');
});
