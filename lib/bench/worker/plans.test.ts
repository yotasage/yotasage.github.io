// M1 (D70, D71): `log { plan }` through the worker: each instrument's rate and format, its files' names and shapes,
// the views (`plan`, `logPlan`, the size an hour of the plan), a change during a log taken at the next start, and a
// refused plan that starts nothing.

import test from 'node:test';
import assert from 'node:assert/strict';

import { parseDelimitedText } from '../../waveforms/loaders';
import type { LogPlan } from '../log/plan';
import type { Inst } from './state';
import { connected, M1, M2, makeRig, S1, S2, SERIALS } from './testrig';

const every = (format: 'hmc' | 'csv'): LogPlan => ({ rate: { kind: 'every' }, format });
const mean10: LogPlan = { rate: { kind: 'mean', intervalS: 10 }, format: 'csv' };

test('D70 D71 log { plan }: a meter averaged over 10 s and a supply as plain CSV, the others as before; the views and the events say so', async () => {
  const r = await connected();
  const before = r.inst(M1).estimateBytesPerHour;
  assert.deepEqual([r.inst(M1).plan, r.inst(M1).logPlan, r.inst(M1).stopAt], [every('hmc'), null, null]);
  await r.run(r.client.startLog(undefined, { [M1]: mean10, [S1]: every('csv') }));
  assert.deepEqual([r.inst(M1).plan, r.inst(M1).logPlan], [mean10, mean10]);
  assert.deepEqual([r.inst(S1).plan, r.inst(S1).logPlan], [every('csv'), every('csv')]);
  assert.deepEqual([r.inst(M2).plan, r.inst(M2).logPlan], [every('hmc'), every('hmc')]);
  await r.clock.advance(65_000);
  const est = r.inst(M1).estimateBytesPerHour;
  assert.ok(est > 20_000 && est < 40_000 && est < before / 15, `a mean over 10 s: ${est} B an hour against ${before}`);
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  assert.deepEqual(r.files('data').map((f) => f.name).sort(), [
    `HMC8012_${SERIALS[0]}_1_avg10s.csv`, `HMC8012_${SERIALS[1]}_1.CSV`, `HMC8042_${SERIALS[2]}_1.csv`, `HMC8042_${SERIALS[3]}_1.CSV`,
  ]);
  const m = r.files('data').find((f) => f.name.endsWith('avg10s.csv'))!;
  const ds = parseDelimitedText(r.text(m), m.name);
  assert.deepEqual(ds.channels.map((c) => c.name), ['DCV mean', 'DCV min', 'DCV max', 'count']);
  const counts = Array.from(ds.channels[3].values as ArrayLike<number>);
  assert.ok(counts.length >= 6 && counts.slice(1, -1).every((n) => n === 50), `5 readings a second: ${counts.join(' ')}`);
  const s = r.files('data').find((f) => f.name === `HMC8042_${SERIALS[2]}_1.csv`)!;
  assert.deepEqual(parseDelimitedText(r.text(s), s.name).channels.map((c) => `${c.name} [${c.unit}]`), ['U1 [V]', 'I1 [A]', 'U2 [V]', 'I2 [A]']);
  const plan = r.events().filter((f) => f[2] === 'plan').map((f) => `${f[1]} ${f[3]}`);
  assert.deepEqual(plan, [`${M1} rate=mean 10 s; format=csv; applies=now`, `${S1} rate=every; format=csv; applies=now`]);
  const file = r.events().filter((f) => f[2] === 'file').map((f) => f[3]);
  assert.ok(file.includes(`name=HMC8012_${SERIALS[0]}_1_avg10s.csv; reason=start; rate=mean 10 s; format=csv`));
  assert.ok(file.includes(`name=HMC8012_${SERIALS[1]}_1.CSV; reason=start`), 'an HMC file\'s line as before');
  await r.end();
});

test('D70 a plan changed during a log applies at the next start; a refused plan starts nothing; a plan given before a connect is the new log\'s', async () => {
  const r = await connected();
  await assert.rejects(r.run(r.client.startLog(undefined, { [M1]: { rate: { kind: 'mean', intervalS: 10 }, format: 'hmc' } })), /plain CSV/);
  await assert.rejects(r.run(r.client.startLog(undefined, { [M1]: mean10, 'HMC8012:nope': mean10 })), /No instrument HMC8012:nope/);
  assert.equal(r.state().logging, false, 'nothing started');
  assert.deepEqual(r.inst(M1).plan, every('hmc'), 'and no plan taken');
  await r.run(r.client.startLog([M1]));
  await r.clock.advance(5000);
  await r.run(r.client.startLog([M1], { [M1]: mean10 }));
  assert.deepEqual([r.inst(M1).plan, r.inst(M1).logPlan], [mean10, every('hmc')], 'the running log keeps its plan');
  assert.equal(r.events().filter((f) => f[2] === 'plan').pop()?.[3], 'rate=mean 10 s; format=csv; applies=next start');
  await r.clock.advance(5000);
  await r.run(r.client.stopLog([M1]));
  await r.run(r.client.startLog([M1]));
  assert.deepEqual(r.inst(M1).logPlan, mean10);
  await r.clock.advance(25_000);
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  assert.deepEqual(r.files('data').map((f) => f.name), [`HMC8012_${SERIALS[0]}_1.CSV`, `HMC8012_${SERIALS[0]}_2_avg10s.csv`]);
  await r.end();
  // The next visit: the instruments are remembered; a plan given before Connect is the one the new logs start with.
  const again = makeRig({ root: r.root });
  await again.run(again.client.start());
  assert.deepEqual(again.inst(M2).plan, every('hmc'), 'a reload starts with the defaults');
  await again.run(again.client.stopLog(undefined));
  await again.run(again.client.startLog([], { [M2]: every('csv'), [S2]: mean10 }));
  assert.deepEqual([again.inst(M2).plan, again.inst(M2).status], [every('csv'), 'absent']);
  await again.run(again.client.connect());
  await again.clock.advance(1500);
  await again.run(again.client.startLog([M2, S2]));
  await again.clock.advance(12_000);
  await again.run(again.client.stopLog());
  await again.clock.advance(1500);
  assert.deepEqual(again.files('data').filter((f) => f.current).map((f) => f.name).sort(), [`HMC8012_${SERIALS[1]}_1.csv`, `HMC8042_${SERIALS[3]}_1_avg10s.csv`]);
  await again.end();
});

test('BL530 plans: the page\'s levels (instrument, model, tool) reach the worker without a Start, so an instrument first seen during a "Start all" run joins with its plan; a change during a log applies at its next start; a refused one changes nothing', async () => {
  const r = makeRig();
  await r.run(r.client.start());
  r.sim.ports[1].present = false; // M2 is not plugged in when the visit starts
  r.sim.changed();
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  assert.ok(!r.state().instruments.some((i) => i.key === M2), 'M2 is not known to the worker yet');
  await r.run(r.client.plans({ tool: every('hmc'), models: { HMC8012: mean10 }, keys: { [S2]: every('csv') } }));
  assert.deepEqual([r.inst(M1).plan, r.inst(S1).plan, r.inst(S2).plan], [mean10, every('hmc'), every('csv')]);
  await assert.rejects(r.run(r.client.plans({ tool: every('hmc'), models: { HMC8012: { rate: { kind: 'mean', intervalS: 10 }, format: 'hmc' } }, keys: {} })), /HMC8012: .*plain CSV/);
  assert.deepEqual(r.inst(M1).plan, mean10, 'a refused one changes nothing');
  await r.run(r.client.startLog()); // Start all, as an old page would send it: no plan
  assert.equal(r.state().runAll, true);
  await r.clock.advance(2000);
  r.sim.ports[1].present = true;
  r.sim.changed();
  await r.clock.advance(3000);
  assert.deepEqual([r.inst(M2).status, r.inst(M2).logging], ['connected', true], 'M2 joins the run');
  assert.deepEqual([r.inst(M2).plan, r.inst(M2).logPlan], [mean10, mean10], 'with its model\'s plan, not the default');
  await r.run(r.client.plans({ tool: every('csv'), models: {}, keys: {} }));
  assert.deepEqual([r.inst(M2).plan, r.inst(M2).logPlan], [every('csv'), mean10], 'a running log keeps its plan');
  assert.ok(r.events().some((f) => f[1] === M2 && f[2] === 'plan' && f[3] === 'rate=every; format=csv; applies=next start'));
  await r.clock.advance(12_000);
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  const names = r.files('data').map((f) => f.name).sort();
  assert.deepEqual(names, [`HMC8012_${SERIALS[0]}_1_avg10s.csv`, `HMC8012_${SERIALS[1]}_1_avg10s.csv`, `HMC8042_${SERIALS[2]}_1.CSV`, `HMC8042_${SERIALS[3]}_1.csv`]);
  await r.end();
});

test('L1 an interval plan through the levels: while it logs, the meter and the supply are read once every 10 s (and the cards update as often); a stop reads them as fast as before', async (t) => {
  const r = await connected();
  const iv = (format: 'hmc' | 'csv'): LogPlan => ({ rate: { kind: 'interval', intervalS: 10 }, format });
  await r.run(r.client.plans({ tool: every('hmc'), models: {}, keys: { [M1]: iv('hmc'), [S1]: iv('csv') } }));
  assert.deepEqual([r.inst(M1).plan, r.inst(S1).plan, r.inst(M2).plan], [iv('hmc'), iv('csv'), every('hmc')]);
  const m = r.sim.meters[0].log;
  const s = r.sim.supplies[0].log;
  const m2 = r.sim.meters[1].log;
  const minute = async (): Promise<[number, number, number]> => {
    const at: [number, number, number] = [m.length, s.length, m2.length];
    await r.clock.advance(60_000);
    return [m.length - at[0], s.length - at[1], m2.length - at[2]];
  };
  const free = await minute();
  await r.run(r.client.startLog());
  assert.deepEqual([r.inst(M1).logPlan, r.inst(S1).logPlan], [iv('hmc'), iv('csv')]);
  await r.clock.advance(5000);
  const inst = (r.core as unknown as { insts: Map<string, Inst> }).insts.get(M1) as Inst;
  const n0 = inst.n;
  const paced = await minute();
  assert.ok(inst.n - n0 >= 6 && inst.n - n0 <= 7, `the card's value every 10 s: ${inst.n - n0} readings a minute`);
  await r.run(r.client.stopLog());
  await r.clock.advance(5000);
  const again = await minute();
  t.diagnostic(`lines a minute (meter 1, supply 1, meter 2 logging every reading): before ${free.join(', ')}; logging every 10 s ${paced.join(', ')}; after the stop ${again.join(', ')}`);
  assert.ok(paced[0] <= 45 && free[0] > 2000 && again[0] > 2000, 'the meter');
  assert.ok(paced[1] <= 20 && free[1] > 100 && again[1] > 100, 'the supply');
  assert.ok(paced[2] > 2000, 'an instrument with a plan of every reading is read as before');
  const names = r.files('data').map((f) => f.name);
  assert.ok(names.some((n) => /^HMC8042_\d+_\d+_every10s\.csv$/.test(n)) && names.includes(`HMC8012_${SERIALS[0]}_1.CSV`), names.join(' '));
  assert.ok(r.events().some((f) => f[1] === M1 && f[2] === 'file' && /rate=every 10 s; format=hmc$/.test(f[3])));
  await r.end();
});
