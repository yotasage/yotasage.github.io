// K1 (D46, D64): the console through the worker. A refused line is not sent; a query goes ahead of the polls while
// the meter is logged and costs no row; a timeout gives the error queue; each query sent is a `console` line in the
// events file and a `console` diagnostic entry that is not a warning.

import test from 'node:test';
import assert from 'node:assert/strict';

import { HMC8012_POLICY } from '../drivers/hmc8012';
import { HMC8042_POLICY } from '../drivers/hmc8042';
import { parts } from '../scpi/policy';
import type { FileView } from './protocol';
import { BENCHES, connected, M1, M2, S1, SERIALS, values } from './testrig';

/** Lines a driver sends (its allow-list), or a query the console may send. */
const sendable = (line: string, policy: typeof HMC8012_POLICY): boolean => parts(line).every((p) => policy.allow.has(p)) || policy.console.has(line);

test('K1 the console refuses every D46 case without sending it', async () => {
  const r = await connected();
  const meter = r.sim.meters[0];
  const supply = r.sim.supplies[0];
  const mark = [meter.log.length, supply.log.length];
  const cases: [string, string, RegExp][] = [
    [M1, '*RST;*IDN?', /One query per line/],
    [M1, '*IDN?;*IDN?', /One query per line/],
    [M1, '*IDN?\n', /line break/],
    [M1, '*IDN?\r', /line break/],
    [M1, '*IDN?\t', /line break or a character/],
    [M1, '', /empty/],
    [M1, '   ', /empty/],
    [M1, 'SYST:LOC', /not a query/],
    [M1, '*RST', /not a query/],
    [M1, 'DATA:STREAM 0', /not a query/],
    [M1, 'SYST:TIME 12,0,0', /not a query/],
    [M1, 'MEAS:VOLT?', /MEAS queries are not sent/],
    [M1, 'READ?', /READ queries are not sent/],
    [M1, 'DATA:LOG:STAT?', /DATA queries are not sent/],
    [M1, 'DATA:LIST? EXT', /not a query|DATA queries/],
    [M1, 'HCOP:DATA?', /HCOP queries are not sent/],
    [M1, 'VOLT:DC:RANG? MAX', /not a query|not on the list/],
    [M1, 'SYST:BEEP?', /not on the list of read-only queries/],
    [S1, 'LOG?', /LOG queries are not sent/],
    [S1, 'LOG:STAT?', /LOG queries are not sent/],
    [S1, 'DATA:POIN? "B3.CSV",EXT', /not a query|DATA queries/],
    [S1, 'OUTP ON', /not a query/],
    [S1, 'INST:NSEL 2', /not a query/],
    [S1, 'VOLT 5', /not a query/],
  ];
  for (const [key, line, reason] of cases) {
    await assert.rejects(r.run(r.client.console(key, line)), reason, JSON.stringify(line));
  }
  await assert.rejects(r.run(r.client.console('HMC8012:nobody', '*IDN?')), /No instrument/);
  await r.clock.advance(500);
  const sent = [...meter.log.slice(mark[0]), ...supply.log.slice(mark[1])];
  for (const [, line] of cases) if (line.trim() !== '') assert.ok(!sent.includes(line) && !sent.includes(line.trim()), `${JSON.stringify(line)} was not sent`);
  for (const l of meter.log.slice(mark[0])) assert.ok(sendable(l, HMC8012_POLICY), l);
  for (const l of supply.log.slice(mark[1])) assert.ok(sendable(l, HMC8042_POLICY), l);
  assert.ok(!r.events().some((f) => f[2] === 'console'), 'a refused line writes no console line');
  assert.equal(r.inst(M1).diag.warnings, 0);
  // Paused for its front panel: the console waits (proposed, K1).
  await r.run(r.client.panel(M1, true));
  await assert.rejects(r.run(r.client.console(M1, '*IDN?')), /paused for its front panel/);
  await r.run(r.client.panel(M1, false));
  await r.clock.advance(1500);
  await r.run(r.client.disconnect(M2));
  await assert.rejects(r.run(r.client.console(M2, '*IDN?')), /not connected/);
  await r.end();
});

test('K1 a console query each second while the meter is logged: every reply comes, and no row is lost over 60 s', async () => {
  const r = await connected();
  const meter = r.sim.meters[0];
  await r.run(r.client.startLog([M1]));
  await r.clock.advance(2000);
  const queries = ['*IDN?', 'SYST:ERR?', 'CONF?', 'FETC?', 'SYST:VERS?', 'ADCR?'];
  const replies: { line: string; text: string; ms: number | null; timeout: boolean }[] = [];
  for (let k = 0; k < 60; k++) {
    const line = queries[k % queries.length];
    const at = r.clock.now();
    const got = await r.run(r.client.console(M1, k % 7 === 3 ? ` ${line} ` : line));
    assert.equal(got.sent, line);
    replies.push({ line, text: got.text, ms: got.ms, timeout: got.timeout });
    await r.clock.advanceTo(at + 1000);
  }
  await r.run(r.client.stopLog([M1]));
  await r.clock.advance(1500);
  for (const q of replies) {
    assert.equal(q.timeout, false, q.line);
    assert.ok(q.ms !== null && q.ms >= 0 && q.ms < 100, `${q.line}: ${q.ms} ms`);
  }
  assert.ok(replies.filter((q) => q.line === '*IDN?').every((q) => q.text === `HAMEG,HMC8012,${SERIALS[0]},01.207`), replies[0].text);
  assert.ok(replies.filter((q) => q.line === 'SYST:ERR?').every((q) => /^0,/.test(q.text)));
  // The meter's rows: one per conversion, none missing or doubled, over the whole minute.
  const file = r.files('data').find((f) => f.serial === SERIALS[0]) as FileView;
  const rows = values(r.text(file));
  const at = meter.convText.indexOf(rows[0]);
  assert.ok(at >= 0);
  assert.deepEqual(rows, meter.convText.slice(at, at + rows.length));
  assert.ok(rows.length >= 305, `${rows.length} rows in about 62 s at 200 ms`);
  // Each query in the events file and in the diagnostics; none a warning.
  const lines = r.events().filter((f) => f[1] === M1 && f[2] === 'console');
  assert.equal(lines.length, 60);
  assert.match(lines[0][3], /^query=\*IDN\?; ms=\d+(\.\d)?; reply=HAMEG,HMC8012,/);
  const diag = await r.run(r.client.diagnostics({ key: M1 }));
  assert.equal(diag.instruments[0].counts.console, 60);
  assert.ok(diag.instruments[0].entries.filter((e) => e.kind === 'console').every((e) => !e.warning && e.command !== null));
  assert.equal(r.inst(M1).diag.warnings, 0);
  assert.equal(r.inst(M1).status, 'connected');
  await r.end();
});

test('K1 a console query that gets no reply: a timeout with the error queue, and the link goes on', async () => {
  const r = await connected();
  const meter = r.sim.meters[1];
  // A query on the console's list this meter does not answer (as an older firmware would not).
  const own = meter.command.bind(meter);
  meter.command = (line: string, t: number) => {
    if (line !== 'SYST:VERS?') return own(line, t);
    meter.log.push(line);
    meter.errors.push('-113,"Undefined header"');
    return null;
  };
  const mark = meter.log.length;
  const got = await r.run(r.client.console(M2, 'SYST:VERS?'));
  assert.deepEqual([got.timeout, got.text, got.ms, got.errors], [true, '', null, ['-113,"Undefined header"']]);
  const sent = meter.log.slice(mark);
  assert.equal(sent.filter((l) => l === 'SYST:VERS?').length, 1, 'sent once');
  assert.ok(sent.indexOf('SYST:ERR?') > sent.indexOf('SYST:VERS?'), 'the error queue read after it');
  const line = r.events().find((f) => f[1] === M2 && f[2] === 'console');
  assert.equal(line?.[3], 'query=SYST:VERS?; timeout=yes; errors=-113,"Undefined header"');
  await r.clock.advance(2000);
  assert.equal(r.inst(M2).status, 'connected');
  const after = await r.run(r.client.console(M2, '*IDN?'));
  assert.equal(after.text, `HAMEG,HMC8012,${SERIALS[1]},01.207`);
  const diag = await r.run(r.client.diagnostics({ key: M2 }));
  const entry = diag.instruments[0].entries.find((e) => e.kind === 'console' && e.command === 'SYST:VERS?');
  assert.ok(entry && !entry.warning && entry.raw === '-113,"Undefined header"');
  await r.end();
});

test('BL526 each view carries its driver\'s console list, and the worker sends every query on it', async () => {
  const r = await connected();
  assert.deepEqual(r.inst(M1).queries, [...HMC8012_POLICY.console]);
  assert.deepEqual(r.inst(S1).queries, [...HMC8042_POLICY.console]);
  assert.equal(r.inst(M1).queries, r.inst(M2).queries, 'one list per driver, not one per view');
  for (const [key, list] of [[M1, HMC8012_POLICY.console], [S1, HMC8042_POLICY.console]] as const) {
    for (const q of list) {
      const got = await r.run(r.client.console(key, q));
      assert.equal(got.sent, q);
    }
  }
  await r.clock.advance(2000);
  assert.equal(r.inst(M1).status, 'connected');
  assert.equal(r.inst(S1).status, 'connected');
  await r.end();
});

test('K1 nothing outside the allow-lists and the console lists reached a simulated instrument in this file', () => {
  let lines = 0;
  for (const b of BENCHES) {
    for (const m of b.meters) for (const l of m.log) assert.ok(sendable(l, HMC8012_POLICY), l), lines++;
    for (const s of b.supplies) for (const l of s.log) assert.ok(sendable(l, HMC8042_POLICY), l), lines++;
  }
  assert.ok(lines > 1000, `${lines} lines`);
});
