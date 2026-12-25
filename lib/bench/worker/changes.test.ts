// BL553 through the worker: a supply logged "only when it changes" (the simulated readback is steady) writes its
// first row, a keep-alive row a minute, the reading held back when the link ends, and the first reading after the
// link is back whatever it is, all in one file; the plan is said in the events file.

import test from 'node:test';
import assert from 'node:assert/strict';

import { dataRows } from '../log/testrig';
import { connected, S1 } from './testrig';

const tod = (row: string): number => {
  const [h, m, s, ms] = (row.split(';').at(-1) as string).split(':').map(Number);
  return ((h * 60 + m) * 60 + s) * 1000 + ms;
};

test('BL553 a steady supply logged on change through the worker: keep-alive rows, the held row when the link ends, a row when it is back', async () => {
  const r = await connected();
  await r.run(r.client.startLog([S1], { [S1]: { rate: { kind: 'every' }, format: 'hmc', changes: true } }));
  await r.clock.advance(130_500);
  const port = r.sim.ports[2];
  port.transport!.mute();
  const t0 = r.clock.now();
  while (r.inst(S1).status === 'connected' && r.clock.now() - t0 < 15_000) await r.clock.advance(50);
  assert.notEqual(r.inst(S1).status, 'connected', 'the link ended');
  const t1 = r.clock.now();
  while (r.inst(S1).status !== 'connected' && r.clock.now() - t1 < 20_000) await r.clock.advance(50);
  assert.equal(r.inst(S1).status, 'connected', 'back by itself');
  await r.clock.advance(5_000);
  const files = r.files('data').filter((f) => `${f.model}:${f.serial}` === S1);
  assert.equal(files.length, 1, 'one file all along');
  const rows = dataRows(r.text(files[0]));
  const at = rows.map((x) => tod(x) - tod(rows[0]));
  // 0, 60 s, 120 s, the last reading before the link ended (about 130.5 s), the first after it came back.
  assert.equal(rows.length, 5, `rows at ${at.join(', ')} ms`);
  assert.ok(Math.abs(at[1] - 60_000) <= 1500 && Math.abs(at[2] - 120_000) <= 3000, `keep-alive rows at ${at[1]} and ${at[2]} ms`);
  assert.ok(at[3] >= 129_000 && at[3] <= 131_500, `the held row at ${at[3]} ms`);
  assert.ok(at[4] > at[3] + 2000, `the row after the link at ${at[4]} ms`);
  assert.ok(r.events().some((f) => f[1] === S1 && f[2] === 'file' && /rate=every on change \(a row at least every 60 s\); format=hmc/.test(f[3])));
  await r.end();
});
