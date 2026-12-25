// Step K27a, BL891: the settling chart's other data: the profile of each band of visit lengths, kept with the steps
// result, and one visit's own edges, asked of the core.
import assert from 'node:assert/strict';
import test from 'node:test';
import { settlingProfile, type SettlingSpan } from './settling';
import { visitSettling } from './settlingBands';
import { synthLog, synthPart, type SynthLogSpec } from './synth';
import type { StepsResult } from './types';
import { InlCore } from './worker/core';
import { checkReply, checkRequest } from './worker/protocol';

const TAU = 2;
const spec = (o: Partial<SynthLogSpec> = {}): SynthLogSpec => ({
  name: 'S', seed: 11, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 1000, noise: { whiteV: 2e-6, ppm: 0, flickerV: 0 }, settleTauS: TAU, edgePhase: 0.5, transitional: 0,
  dac: { codes: 16, zeroV: 0, lsbV: 0.05, randomLsb: 0.05, seed: 12 }, steps: [{ kind: 'run', dir: 1, dwell: 60 }, { kind: 'run', dir: -1, dwell: 60 }], ...o,
});

async function analyse(s: SynthLogSpec) {
  const core = new InlCore({ budgetMs: Infinity });
  const part = synthPart(synthLog(s).truth);
  const id = core.addParts([part]).logs[0].id;
  const r = (await core.analyse({ v: 1 })).logs[0];
  return { core, id, key: r.steps.key, x: part.values, sr: r.steps.value as StepsResult };
}

test('BL891: a log of two dwells keeps a profile per band, each the one of its own visits alone', async () => {
  const { x, sr } = await analyse(spec({
    settleTauS: 0.6, steps: [...[1, -1, 1, -1].map((dir) => ({ kind: 'run' as const, dir: dir as 1 | -1, dwell: 10 })), ...[1, -1, 1].map((dir) => ({ kind: 'run' as const, dir: dir as 1 | -1, dwell: 120 }))],
  }));
  const bands = sr.resolved.bands!;
  assert.ok(bands?.length >= 2, `bands: ${bands?.length}`);
  assert.equal(sr.settlingBands!.length, bands.length);
  assert.ok(sr.settlingBands!.includes(sr.settling), 'the one shown first is one of them');
  const at = new Map(sr.edges.map((e) => [e.at, e.stepV]));
  bands.forEach((b, k) => {
    const to = bands[k + 1]?.from ?? Infinity;
    const spans: SettlingSpan[] = sr.segments.filter((s) => s.kind === 'visit' && s.end - s.start >= b.from && s.end - s.start < to).map((s) => ({ start: s.start, end: s.end, stepIn: at.get(s.start) ?? NaN, stepOut: at.get(s.end) ?? NaN }));
    assert.equal(spans.length, b.visits);
    const p = settlingProfile(x, spans, { tolLsb: 0.1, sigmaFloor: 0, intervalMs: 1000 });
    assert.deepEqual(Array.from(sr.settlingBands![k].lead.median), Array.from(p.lead.median));
    assert.equal(sr.settlingBands![k].lead.visits, p.lead.visits);
  });
  assert.notEqual(sr.settlingBands![0].J, sr.settlingBands![1].J);
});

test('BL891: a log of one dwell keeps its steps result as before', async () => {
  const { sr } = await analyse(spec());
  assert.equal(sr.resolved.bands, undefined);
  assert.ok(!('settlingBands' in sr));
});

test('BL891: one step falls as the DAC settled, and its trims leave out what is unsettled', async () => {
  const { sr, x, core, id, key } = await analyse(spec());
  for (const i of [3, 20]) {
    const { profile: p, visit } = core.settling({ log: id, key, visit: i });
    assert.equal(visit, i);
    const v = sr.visits[i];
    assert.equal(p!.J, Math.floor((v.end - v.start) / 2));
    assert.deepEqual([p!.lead.visits, p!.trail.visits], [1, 1]);
    // e^(−1/τ) from one reading to the next, by the readings and by the profile, until the noise shows.
    for (let j = 0; j < 6; j++) {
      const q = p!.lead.median[j + 1] / p!.lead.median[j];
      assert.ok(Math.abs(q - Math.exp(-1 / TAU)) < 0.01, `visit ${i}, reading ${j}: ${q}`);
      assert.equal(p!.lead.median[j], p!.lead.p10[j]);
    }
    // By hand: the level from the visit's second half, where e^(−30/2) of the step is left.
    const half = x.slice(v.start + 30, v.end);
    const level = half.reduce((a, b) => a + b, 0) / half.length;
    assert.ok(Math.abs(p!.lead.median[0] - (x[v.start] - level) / -v.stepIn) < 2e-3);
    assert.ok(Math.abs(p!.trail.median[0]) < 1e-3, 'settled before the next edge');
    assert.ok(p!.leadTrim >= 6 && p!.leadTrim <= 24, `lead trim ${p!.leadTrim}`);
    assert.equal(p!.tauReadings, null);
  }
  // The first visit has no edge before it, the last none after it.
  assert.equal(core.settling({ log: id, key, visit: 0 }).profile!.lead.visits, 0);
  assert.equal(core.settling({ log: id, key, visit: sr.visits.length - 1 }).profile!.trail.visits, 0);
  assert.equal(core.settling({ log: id, key, visit: 10_000 }).profile, null);
  assert.equal(visitSettling(x, { ...sr, visits: [{ ...sr.visits[1], end: sr.visits[1].start + 3 }] }, 0, 1000), null);
});

test('BL891: a question about an older result is refused, and the messages are checked', async () => {
  const { core, id, key } = await analyse(spec());
  await core.analyse({ v: 1, defaults: { steps: { k: 9 } } });
  assert.throws(() => core.settling({ log: id, key, visit: 1 }), /analysed again/);
  const now = await core.analyse({ v: 1 });
  const payload = core.settling({ log: id, key: now.logs[0].steps.key, visit: 1 });
  assert.equal(checkReply({ v: 1, type: 'result', id: 1, stage: 'settling', payload }).ok, true);
  assert.equal(checkReply({ v: 1, type: 'result', id: 1, stage: 'settling', payload: { ...payload, profile: {} } }).ok, false);
  assert.equal(checkRequest({ v: 1, id: 1, type: 'settling', log: id, key, visit: 1 }).ok, true);
  assert.equal(checkRequest({ v: 1, id: 1, type: 'settling', log: id, key, visit: -1 }).ok, false);
});
