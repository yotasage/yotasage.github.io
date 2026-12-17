import test from 'node:test';
import assert from 'node:assert/strict';

import type { PortHandle } from './ports';
import { RX_FOLD_MS } from './rxerrors';
import { connected, M1, type Rig } from './testrig';

// BL556: receive errors on a port reach the instrument's diagnostics, the events file and (folded) nothing floods.
// The rig's ports are simulated, but the scan gives every port the same `rxErrors` hook a Web Serial port calls from
// `SerialLink`'s `error` event (webserial.test.ts shows that call on a stand-in port).

const NAMES = ['BreakError', 'FramingError', 'BufferOverrunError', 'ParityError'];

function rx(r: Rig, name: string, message = `${name} on the line`): void {
  const hook = (r.sim.ports[0] as PortHandle).rxErrors;
  assert.equal(typeof hook, 'function', 'the scan set the hook on the port');
  (hook as NonNullable<typeof hook>)({ name, t: r.clock.now(), message });
}

const readings = (r: Rig): number => r.client.view.live.get(M1)?.readings ?? 0;
const rxLines = (r: Rig): string[][] => r.events().filter((f) => f[2] === 'rx-error');

async function counts(r: Rig): Promise<Record<string, number>> {
  const d = await r.run(r.client.diagnostics({ key: M1, limit: 0 }));
  return d.instruments[0].counts as Record<string, number>;
}

test('BL556 each receive error is a diagnostic count, a warning and one events line; the link stays bound and is read on', async () => {
  const r = await connected();
  await r.run(r.client.startLog());
  await r.clock.advance(1000);
  const n0 = readings(r);
  const w0 = r.inst(M1).diag.warnings;
  for (const name of NAMES) rx(r, name);
  await r.clock.advance(3000);
  const lines = rxLines(r);
  assert.deepEqual(lines.map((f) => f[1]), [M1, M1, M1, M1], 'one line each, under the meter\'s key');
  assert.deepEqual(lines.map((f) => /^error=(\w+); count=1; port=test HMC8012 \(1\); message=\w+ on the line$/.exec(f[3])?.[1]), NAMES);
  assert.equal((await counts(r)).rxError, 4);
  assert.equal(r.inst(M1).diag.warnings, w0 + 4, 'each is a warning');
  const d = await r.run(r.client.diagnostics({ key: M1 }));
  const entries = d.instruments[0].entries.filter((e) => e.kind === 'rxError');
  assert.deepEqual(entries.map((e) => [e.warning, e.raw]), NAMES.map((n) => [true, `${n} on the line`]));
  assert.match(entries[0].message, /^A receive error \(BreakError\) on its port: bytes may have been lost/);
  assert.equal(r.inst(M1).status, 'connected', 'still bound');
  assert.ok(readings(r) > n0 + 10, `and read on: ${n0} → ${readings(r)}`);
  await r.end();
});

test('BL556 a burst is folded: one line at once, then one per error name per 10 s with the count of the rest', async () => {
  const r = await connected();
  await r.run(r.client.startLog());
  await r.clock.advance(1000);
  // 200 framing errors and 30 overruns within 2 s, then quiet.
  for (let k = 0; k < 200; k++) {
    rx(r, 'FramingError', `framing ${k}`);
    if (k % 20 === 0) await r.clock.advance(200);
  }
  for (let k = 0; k < 30; k++) rx(r, 'BufferOverrunError');
  assert.equal(rxLines(r).length, 2, 'the first of each name at once');
  await r.clock.advance(RX_FOLD_MS + 500);
  let lines = rxLines(r);
  assert.equal(lines.length, 4);
  assert.match(lines[2][3], /^error=FramingError; count=199; folded=yes; port=test HMC8012 \(1\); message=framing 199$/);
  assert.match(lines[3][3], /^error=BufferOverrunError; count=29; folded=yes; /);
  // A steady stream: one line per 10 s; quiet: none.
  for (let s = 0; s < 25; s++) {
    for (let k = 0; k < 10; k++) rx(r, 'FramingError');
    await r.clock.advance(1000);
  }
  await r.clock.advance(3 * RX_FOLD_MS);
  lines = rxLines(r).slice(4);
  const folded = lines.map((f) => Number(/count=(\d+)/.exec(f[3])?.[1]));
  assert.ok(lines.length >= 2 && lines.length <= 4, `${lines.length} lines for 250 errors over 25 s`);
  assert.ok(lines.every((f) => f[3].startsWith('error=FramingError; ')));
  assert.equal(folded.reduce((a, b) => a + b, 0), 250, 'every error counted in some line');
  const c = await counts(r);
  assert.equal(c.rxError, 200 + 30 + 250, 'the count counts every error, not the lines');
  const d = await r.run(r.client.diagnostics({ key: M1 }));
  assert.equal(d.instruments[0].entries.filter((e) => e.kind === 'rxError').length, 4 + lines.length, 'an entry per line');
  assert.equal(r.inst(M1).status, 'connected');
  await r.end();
});

test('BL556 errors counted and not yet written are written at the shutdown, before the events file closes', async () => {
  const r = await connected();
  await r.run(r.client.startLog());
  await r.clock.advance(1000);
  for (let k = 0; k < 5; k++) rx(r, 'ParityError');
  const f = r.files('events').filter((x) => x.current)[0];
  await r.end();
  const lines = r.text(f).split('\n').filter((l) => l.split('\t')[2] === 'rx-error');
  assert.deepEqual(lines.map((l) => /count=(\d+)/.exec(l)?.[1]), ['1', '4']);
});
