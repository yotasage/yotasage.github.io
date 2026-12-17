import test from 'node:test';
import assert from 'node:assert/strict';

import { MemDir } from '../../serial/logger/fakefs';
import { parseHmcLog } from '../../waveforms/hmcLog';
import { FakeClock } from '../clock';
import { HMC8012_POLICY } from '../drivers/hmc8012';
import { HMC8042_POLICY } from '../drivers/hmc8042';
import { dataRows, DEC, eventLines, ZONE } from '../log/testrig';
import { parts, refusal } from '../scpi/policy';
import { SimBench, SimPort } from '../sim/bench';
import { BenchClient, benchSupport, type WorkerLike } from './client';
import { BenchCore, meterPowerCycled } from './core';
import type { PortHandle } from './ports';
import { PROTOCOL, type FileView, type Snapshot, type WorkerMessage } from './protocol';

// Every test drives the core as the page does: commands through the client, the state from its messages. The
// instruments are E1's simulators on a fake clock; the storage is the serial monitor's fake OPFS.

import { BENCHES, connected, count, kinds, M1, M2, makeRig, S1, S2, SERIALS, values } from './testrig';

test('connect all: four instruments by serial, logging into four files and an events file, stop, release, download', async () => {
  const r = makeRig();
  assert.equal(r.client.view.state, null);
  await r.run(r.client.start());
  assert.deepEqual([r.state().boot, r.state().serial, r.state().logging, r.state().ports.length, r.state().files.length], ['ready', true, false, 0, 0]);
  assert.equal(r.sim.commands().length, 0, 'nothing is sent before the visitor connects');
  const busy = new Set<string>();
  const stop = r.client.subscribe((v) => v.state?.busy.forEach((b) => busy.add(`${b.what}:${b.done}/${b.total}`)));
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  assert.ok(busy.has('connecting:0/4') && [...busy].some((b) => /^connecting:[1-4]\/4$/.test(b)) && [...busy].some((b) => b.startsWith('reading-state')), `the waits are shown: ${[...busy].join(' ')}`);
  stop();
  assert.deepEqual(r.state().instruments.map((i) => `${i.key} ${i.status} ${i.driver}`).sort(), [`${M1} connected hmc8012`, `${M2} connected hmc8012`, `${S1} connected hmc8042`, `${S2} connected hmc8042`]);
  assert.deepEqual(r.state().ports.map((p) => p.status), ['bound', 'bound', 'bound', 'bound']);
  assert.equal(r.inst(M1).meter?.settingsKey, 'VOLT|40|SLOW');
  assert.equal(r.inst(S1).supply?.master, true);
  assert.ok(r.inst(M1).estimateBytesPerHour > 500_000, 'the size of an hour before a start');
  assert.equal(r.files('data').length, 0, 'no data file before logging starts');
  assert.equal(r.client.logging, false);

  await r.run(r.client.startLog());
  assert.equal(r.client.logging, true);
  await r.clock.advance(20_000);
  const live = r.client.view.live;
  for (const key of [M1, M2, S1, S2]) {
    const l = live.get(key);
    assert.ok(l && l.rows > 10 && l.fileRows === l.rows && l.bytes > 0 && l.bytesPerHour > 0 && l.t > 0 && l.latencyMs > 0 && l.latencyMaxMs >= l.latencyMs, `${key} has live numbers`);
  }
  assert.ok(Math.abs((live.get(M1)?.perSecond ?? 0) - 5) < 0.6, `a meter at SLOW gives 5 readings a second: ${live.get(M1)?.perSecond}`);
  assert.ok(r.sim.meters[0].convText.slice(-3).includes(live.get(M1)?.text ?? ''), 'the latest value is at most 100 ms old');
  assert.equal(live.get(S1)?.anyLive, true);
  assert.deepEqual(r.files('data').map((f) => `${f.name} ${f.state}`).sort(), [
    `HMC8012_${SERIALS[0]}_1.CSV writing`, `HMC8012_${SERIALS[1]}_1.CSV writing`, `HMC8042_${SERIALS[2]}_1.CSV writing`, `HMC8042_${SERIALS[3]}_1.CSV writing`,
  ]);
  await assert.rejects(r.run(r.client.download(r.files('data')[0].session, r.files('data')[0].id)), /still being written/);

  await r.run(r.client.stopLog());
  assert.equal(r.client.logging, false);
  const rows = new Map([M1, M2, S1, S2].map((k) => [k, r.client.view.live.get(k)?.rows ?? -1]));
  await r.clock.advance(1500);
  const data = r.files('data');
  assert.deepEqual(data.map((f) => f.state), ['ready', 'ready', 'ready', 'ready'], 'released after the flush');
  for (const f of data) {
    const got = await r.run(r.client.download(f.session, f.id));
    assert.equal(got.name, f.name);
    const text = await got.blob.text();
    assert.equal(text, r.text(f), 'the download is the stored file');
    assert.equal(dataRows(text).length, rows.get(`${f.model}:${f.serial}`), `${f.name}: the rows the live numbers said`);
    assert.equal(f.rows, dataRows(text).length);
    const ds = parseHmcLog(text, f.name);
    assert.equal(ds.x.length, f.rows);
    if (f.model === 'HMC8012') assert.deepEqual([ds.warnings, ds.channels[0].name, ds.sourceInfo?.instrument?.serial], [[], 'DCV', f.serial]);
  }
  // Each meter's file holds that meter's readings, one row per conversion.
  const m1 = values(r.text(data.find((f) => f.serial === SERIALS[0]) as FileView));
  const at = r.sim.meters[0].convText.indexOf(m1[0]);
  assert.deepEqual(m1, r.sim.meters[0].convText.slice(at, at + m1.length));
  const ev = r.events();
  assert.deepEqual(count(ev.map((f) => f[2]), 'connect'), 4);
  assert.deepEqual(count(ev.map((f) => f[2]), 'file'), 4);
  assert.deepEqual(count(ev.map((f) => f[2]), 'file-closed'), 4);
  // The last log stopped: the events file is closed with it and downloads at once; a note opens the next one.
  assert.deepEqual(r.files('events').map((f) => f.state), ['ready']);
  const evGot = await r.run(r.client.download(r.files('events')[0].session, r.files('events')[0].id));
  assert.match(await evGot.blob.text(), /\tstop\tlines=\d+\n$/);
  await r.run(r.client.note('ramp 2 from here'));
  assert.deepEqual(r.files('events').map((f) => f.state), ['ready', 'writing']);
  assert.deepEqual(eventLines(r.text(r.files('events')[1])).filter((f) => f[2] === 'note').map((f) => f[3]), ['ramp 2 from here']);
  // A file can be deleted once released, and only then.
  await r.run(r.client.remove(data[3].session, data[3].id));
  assert.equal(r.files('data').length, 3);
  await assert.rejects(r.run(r.client.remove(r.files('events')[1].session, r.files('events')[1].id)), /still being written/);
  // Logging again after a stop: a new file with the next number (D40).
  await r.run(r.client.startLog([M1]));
  await r.clock.advance(2000);
  assert.equal(r.inst(M1).file, `HMC8012_${SERIALS[0]}_2.CSV`);
  assert.deepEqual([r.inst(M1).logging, r.inst(M2).logging], [true, false]);
  await assert.rejects(r.run(r.client.startLog(['HMC8012:nobody'])), /No instrument/);
  await r.end();
  assert.equal(r.state().boot, 'ended');
  await assert.rejects(r.client.connect(), /ended/);
});

test('D47: two alike meters drop mid-log and come back on swapped ports: each file keeps its own meter, same files, a gap each', async () => {
  const r = await connected();
  await r.run(r.client.startLog());
  await r.clock.advance(5000);
  const [p1, p2] = r.sim.ports;
  assert.deepEqual([r.inst(M1).port, r.inst(M2).port], [p1.label, p2.label]);
  p1.transport?.drop();
  p2.transport?.drop();
  [p1.device, p2.device] = [p2.device, p1.device];
  // Past the page's 100 ms between messages, whatever its phase.
  await r.clock.advance(150);
  assert.deepEqual([r.inst(M1).status, r.inst(M2).status, r.inst(S1).status], ['lost', 'lost', 'connected']);
  assert.deepEqual(r.state().ports.slice(0, 2).map((p) => p.status), ['free', 'free']);
  await r.clock.advance(3000);
  assert.deepEqual([r.inst(M1).status, r.inst(M2).status], ['connected', 'connected'], 'they come back without a click');
  assert.deepEqual([r.inst(M1).port, r.inst(M2).port], [p2.label, p1.label], 'bound by serial number, not by port');
  assert.deepEqual([r.inst(M1).losses, r.inst(M2).losses, r.inst(S1).losses], [1, 1, 0]);
  await r.clock.advance(5000);
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  const data = r.files('data');
  assert.deepEqual(data.map((f) => f.name).sort(), [`HMC8012_${SERIALS[0]}_1.CSV`, `HMC8012_${SERIALS[1]}_1.CSV`, `HMC8042_${SERIALS[2]}_1.CSV`, `HMC8042_${SERIALS[3]}_1.CSV`], 'the same files go on (D26)');
  for (const k of [0, 1]) {
    const own = new Set(r.sim.meters[k].convText);
    const other = new Set(r.sim.meters[1 - k].convText);
    const v = values(r.text(data.find((f) => f.serial === SERIALS[k]) as FileView));
    assert.ok(v.length > 40, `rows before and after the loss: ${v.length}`);
    assert.equal(v.filter((x) => own.has(x)).length, v.length, 'every row is a reading of its own meter');
    assert.equal(v.filter((x) => other.has(x)).length, 0, 'and none of the other meter');
    const key = k === 0 ? M1 : M2;
    const kk = kinds(r, key);
    assert.deepEqual([count(kk, 'connect'), count(kk, 'disconnect'), count(kk, 'power-cycle'), count(kk, 'file')], [2, 1, 0, 1], kk.join(' '));
    assert.ok(count(kk, 'gap') >= 1, 'a gap in the events file');
    // The gap is in the file's times, too: no row while the meter was away.
    const ds = parseHmcLog(r.text(data.find((f) => f.serial === SERIALS[k]) as FileView), 'x.CSV');
    let widest = 0;
    for (let n = 1; n < ds.x.length; n++) widest = Math.max(widest, (ds.x[n] as number) - (ds.x[n - 1] as number));
    assert.ok(widest > 0.5 && widest < 3, `one gap of ${widest} s`);
  }
  assert.equal(count(kinds(r, S1), 'disconnect'), 0);
  await r.end();
});

test('a meter that comes back after a power cycle: a power-cycle event and a new file with a new header', async () => {
  const r = makeRig();
  r.sim.meters[0].set({ auto: false, nullOn: true, nullValue: 3.93e-4 });
  await r.run(r.client.start());
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  await r.run(r.client.startLog([M1, M2]));
  await r.clock.advance(4000);
  // Meter 1 is switched off and on; meter 2 only loses its cable.
  r.sim.ports[0].transport?.drop();
  r.sim.ports[1].transport?.drop();
  r.sim.meters[0].powerCycle();
  await r.clock.advance(6000);
  assert.deepEqual([r.inst(M1).status, r.inst(M2).status], ['connected', 'connected']);
  assert.equal(r.inst(M1).meter?.autoRange, true, 'the state was read again (D39)');
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  assert.deepEqual(r.files('data').map((f) => f.name).sort(), [`HMC8012_${SERIALS[0]}_1.CSV`, `HMC8012_${SERIALS[0]}_2.CSV`, `HMC8012_${SERIALS[1]}_1.CSV`]);
  const second = r.text(r.files('data').find((f) => f.name.endsWith(`${SERIALS[0]}_2.CSV`)) as FileView);
  assert.match(second, /Timestamp/);
  assert.ok(dataRows(second).length > 5);
  assert.deepEqual([count(kinds(r, M1), 'power-cycle'), count(kinds(r, M2), 'power-cycle')], [1, 0]);
  assert.ok(r.events().some((f) => f[1] === M1 && f[2] === 'file' && /power cycle/.test(f[3])), 'the new file says why');
  // The rule itself: back at the power-on state from another one.
  const was = r.inst(M2).meter!;
  const on = { ...was, func: 'VOLT', autoRange: true, nullOn: false, nullValue: 0, rate: 'SLOW', trigMode: 'AUTO' };
  assert.equal(meterPowerCycled({ ...on, autoRange: false }, on), true);
  assert.equal(meterPowerCycled(on, on), false, 'a meter that already was at the power-on state cannot be told');
  assert.equal(meterPowerCycled(on, { ...on, rate: 'MED' }), false);
  await r.end();
});

test('D48: a frozen supply is marked within the race time, the others keep logging, its port is never opened again, and a stop does not hang', async () => {
  const r = await connected();
  await r.run(r.client.startLog());
  await r.clock.advance(3000);
  const port = r.sim.ports[2];
  port.transport?.hang();
  const t0 = r.clock.now();
  while (r.inst(S1).status !== 'frozen' && r.clock.now() - t0 < 10_000) await r.clock.advance(100);
  assert.ok(r.clock.now() - t0 <= 4000, `frozen after ${r.clock.now() - t0} ms`);
  assert.deepEqual([r.inst(S1).status, r.state().ports[2].status], ['frozen', 'frozen']);
  // X2 (F4): the status word says it all; why and the raw text are fields of their own, and its port is still listed.
  assert.deepEqual([r.inst(S1).message, r.inst(S1).reason], ['', 'stuck']);
  assert.match(r.state().ports[2].message, /switch the instrument off and on/);
  assert.equal(r.sim.ports[2].present, true);
  const before = [M1, M2, S2].map((k) => r.client.view.live.get(k)?.rows ?? 0);
  await r.clock.advance(10_000);
  const after = [M1, M2, S2].map((k) => r.client.view.live.get(k)?.rows ?? 0);
  assert.ok(after[0] - before[0] >= 49 && after[1] - before[1] >= 49 && after[2] - before[2] >= 9, `the other three keep logging: ${before} -> ${after}`);
  await r.run(r.client.connect());
  await r.clock.advance(8000);
  assert.equal(port.opens, 1, 'the frozen port is never opened again');
  assert.equal(r.inst(S1).status, 'frozen');
  assert.ok(r.events().some((f) => f[1] === S1 && f[2] === 'disconnect' && /frozen=yes/.test(f[3]) && !/port=gone/.test(f[3])));
  const d = (await r.run(r.client.diagnostics({ key: S1 }))).instruments[0];
  assert.deepEqual([d.counts.frozen, d.counts.lost, d.entries.at(-1)?.kind, d.entries.at(-1)?.warning], [1, 0, 'frozen', true]);
  // The second supply freezes at the very moment everything is stopped: its restore and its close get their time
  // and no more; the meters are given back all the same.
  r.sim.ports[3].transport?.hang();
  const t1 = r.clock.now();
  await r.run(r.client.stopAll());
  assert.ok(r.clock.now() - t1 <= 4500, `the stop took ${r.clock.now() - t1} ms`);
  assert.deepEqual([r.inst(M1).status, r.inst(M2).status, r.inst(S2).status], ['disconnected', 'disconnected', 'frozen']);
  assert.deepEqual([r.sim.meters[0].log.at(-1), r.sim.meters[1].log.at(-1), r.sim.meters[0].remote, r.sim.meters[1].remote], ['SYST:LOC', 'SYST:LOC', false, false]);
  assert.equal(r.state().logging, false);
  await r.clock.advance(1500);
  assert.ok(r.files('data').every((f) => f.state === 'ready'), 'every file is closed and released');
  await r.end();
  assert.deepEqual([port.opens, r.sim.ports[3].opens], [1, 1]);
});

test('D41: the front-panel pause on one meter stops its polling, sends SYST:LOC, marks a gap and goes on in the same file', async () => {
  const r = await connected();
  await r.run(r.client.startLog());
  await r.clock.advance(3000);
  await r.run(r.client.panel(M1, true));
  assert.deepEqual([r.inst(M1).status, r.inst(M2).status], ['paused', 'connected']);
  const sim = r.sim.meters[0];
  assert.deepEqual([sim.log.at(-1), sim.remote], ['SYST:LOC', false]);
  const sent = sim.log.length;
  const rows = r.client.view.live.get(M1)?.rows;
  const other = r.client.view.live.get(M2)?.rows ?? 0;
  await r.clock.advance(5000);
  assert.equal(sim.log.length, sent, 'nothing is sent while paused');
  assert.equal(r.client.view.live.get(M1)?.rows, rows);
  assert.ok((r.client.view.live.get(M2)?.rows ?? 0) - other >= 24, 'the other meter goes on');
  assert.equal(r.inst(M1).logging, true);
  await r.run(r.client.panel(M1, false));
  assert.equal(r.inst(M1).status, 'connected');
  await r.clock.advance(3000);
  assert.ok((r.client.view.live.get(M1)?.rows ?? 0) > (rows ?? 0) + 10);
  assert.equal(r.inst(M1).file, `HMC8012_${SERIALS[0]}_1.CSV`);
  const kk = kinds(r, M1);
  assert.deepEqual([count(kk, 'panel-pause'), count(kk, 'panel-resume'), count(kk, 'file')], [1, 1, 1]);
  await assert.rejects(r.run(r.client.panel('HMC8012:nobody', true)), /No instrument/);
  await r.end();
});

test('a meter left streaming is reported and nothing is sent to it; the other three connect', async () => {
  const r = makeRig();
  r.sim.meters[1].startStream();
  await r.run(r.client.start());
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  const p = r.state().ports[1];
  assert.equal(p.status, 'streaming');
  assert.match(p.message, /streaming/);
  assert.deepEqual(r.sim.meters[1].log, [], 'not one command reached the streaming meter');
  assert.deepEqual(r.state().instruments.map((i) => i.key).sort(), [M1, S1, S2]);
  assert.ok(r.events().some((f) => f[2] === 'error' && /status=streaming/.test(f[3])));
  // It is not tried again by itself, only by "Connect all"; once it stops streaming it is found.
  await r.clock.advance(20_000);
  assert.equal(r.sim.ports[1].opens, 1);
  r.sim.meters[1].stopStream();
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  assert.equal(r.inst(M2).status, 'connected');
  await r.end();
});

test('stop-all and shutdown: every supply gets its selected channel back, every instrument SYST:LOC, and the files are closed', async () => {
  const r = makeRig();
  r.sim.supplies[0].selected = 2;
  await r.run(r.client.start());
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  await r.run(r.client.startLog());
  await r.clock.advance(5000);
  assert.ok(r.sim.supplies[0].log.includes('INST:NSEL 1') || r.sim.supplies[0].log.some((l) => /INST:NSEL 1/.test(l)), 'polling selects the other channel');
  // One instrument alone first (D25, disconnect per instrument).
  await r.run(r.client.disconnect(M2));
  assert.deepEqual([r.inst(M2).status, r.inst(M2).logging, r.sim.meters[1].remote, r.state().ports[1].status], ['disconnected', false, false, 'released']);
  await r.clock.advance(8000);
  assert.equal(r.sim.ports[1].opens, 1, 'an instrument the visitor disconnected is not opened again by itself');
  assert.equal(r.state().logging, true);
  await r.run(r.client.shutdown());
  await r.clock.advance(6000);
  assert.equal(r.clock.live, 0);
  assert.deepEqual([r.sim.supplies[0].selected, r.sim.supplies[1].selected], [2, 1], 'the selection found on connect is back');
  for (const d of [...r.sim.meters, ...r.sim.supplies]) assert.deepEqual([d.log.at(-1), d.remote], ['SYST:LOC', false]);
  assert.match(r.sim.supplies[0].log.at(-2) ?? '', /INST:NSEL 2/);
  assert.deepEqual(r.state().instruments.map((i) => i.status), ['disconnected', 'disconnected', 'disconnected', 'disconnected']);
  // The session folder: every entry closed in the manifest, so the next load finds nothing interrupted.
  const next = makeRig({ root: r.root, start: 9_000_000 });
  await next.run(next.client.start());
  assert.equal(next.files().length, 5);
  assert.ok(next.files().every((f) => !f.current && f.state === 'ready'), 'nothing interrupted after a clean shutdown');
  assert.match(next.text(next.files('events')[0]), /\tsession\tstop\t/);
  await next.end();
});

test('throttling: two meters at 50 readings a second each, at most ten messages a second to the page, exact final counts', async () => {
  const r = await connected({ sim: { rate: 'FAST', periodMs: { FAST: 20 } } });
  await r.run(r.client.startLog([M1, M2]));
  await r.clock.advance(2000);
  const from = r.messages.length;
  const t0 = r.clock.now();
  await r.clock.advance(30_000);
  const span = (r.clock.now() - t0) / 1000;
  const sent = r.messages.slice(from);
  assert.ok(sent.every((x) => x.m.type === 'live' || x.m.type === 'state'));
  assert.ok(sent.length <= span * 10 + 1, `${sent.length} messages in ${span} s`);
  assert.ok(sent.length >= span * 9, `the page still gets fresh numbers: ${sent.length}`);
  for (let i = 1; i < sent.length; i++) assert.ok(sent[i].t - sent[i - 1].t >= 100 - 1e-6, 'never two within 100 ms');
  const per = r.client.view.live.get(M1)?.perSecond ?? 0;
  assert.ok(per > 45 && per < 55, `readings a second: ${per}`);
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  for (const [k, key] of [M1, M2].entries()) {
    const f = r.files('data').find((x) => x.serial === SERIALS[k]) as FileView;
    const n = dataRows(r.text(f)).length;
    const l = r.client.view.live.get(key);
    assert.ok(n > 1500, `${n} rows`);
    assert.deepEqual([l?.rows, f.rows, l?.skipped], [n, n, 0], 'the counts the page has are the file\'s');
    assert.ok((l?.readings ?? 0) >= n);
  }
  await r.end();
});

test('recovery on load after a cut-off session: its files are listed and download whole lines, remembered instruments wait, new files get the next number', async () => {
  const first = await connected();
  await first.run(first.client.startLog());
  await first.clock.advance(5300);
  // The tab dies: no stop, no shutdown. Its locks are gone with it.
  first.root.crash();
  const r = makeRig({ root: first.root, start: 50_000_000, iso: '2026-12-15T11:00:00.000+01:00', slowMs: 300 });
  const seen = new Set<string>();
  r.client.subscribe((v) => v.state?.busy.forEach((b) => seen.add(b.what)));
  await r.run(r.client.start());
  assert.ok(seen.has('storage') && seen.has('recovering'), 'the boot shows what it waits for');
  assert.equal(r.sim.commands().length, 0, 'after a reload nothing is sent until the visitor connects');
  assert.deepEqual(r.state().instruments.map((i) => `${i.key} ${i.status}`).sort(), [`${M1} absent`, `${M2} absent`, `${S1} absent`, `${S2} absent`], 'the instruments are remembered (D14)');
  const old = r.files();
  assert.equal(old.length, 5);
  assert.ok(old.every((f) => !f.current && f.state === 'interrupted'));
  const f = old.find((x) => x.name === `HMC8012_${SERIALS[0]}_1.CSV`) as FileView;
  const got = await r.run(r.client.download(f.session, f.id));
  const text = await got.blob.text();
  assert.ok(text.endsWith('\r\n'));
  const ds = parseHmcLog(text, got.name);
  assert.ok(ds.x.length >= 24 && ds.x.length <= 27, `${ds.x.length} rows kept`);
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  await r.run(r.client.startLog());
  await r.clock.advance(3000);
  assert.equal(r.inst(M1).file, `HMC8012_${SERIALS[0]}_2.CSV`, 'a new file after a reload (D40)');
  assert.equal(r.inst(S1).file, `HMC8042_${SERIALS[2]}_2.CSV`);
  await r.run(r.client.remove(f.session, f.id));
  assert.equal(r.files().filter((x) => !x.current).length, 4);
  await assert.rejects(r.run(r.client.download(f.session, f.id)), /No such file/);
  await assert.rejects(r.run(r.client.forget(M1)), /disconnect it first/);
  await r.run(r.client.disconnect(M1));
  await r.run(r.client.forget(M1));
  assert.ok(!r.state().instruments.some((i) => i.key === M1));
  await r.end();
});

test('"Try with simulated instruments": four labelled instruments in real use of the same store, no Web Serial needed', async () => {
  const clock = new FakeClock(2_000_000);
  const root = new MemDir('bench');
  let trial: SimBench | null = null;
  const worker: WorkerLike = { postMessage: (c) => core.handle(c), onmessage: null, onerror: null, terminate: () => {} };
  const core = new BenchCore({
    clock, post: (m) => worker.onmessage?.({ data: m }), root: async () => root, pair: () => ({ stamp: clock.now(), wall: Date.parse('2026-12-15T09:30:00Z') + clock.now() - 2_000_000 }),
    zone: ZONE, lock: false, ports: null,
    sim: (c) => {
      trial = new SimBench(c);
      BENCHES.push(trial);
      return trial;
    },
  });
  const client = new BenchClient(worker);
  await clock.run(client.start());
  assert.equal(client.view.state?.serial, false);
  await assert.rejects(clock.run(client.connect()), /only the simulated instruments/);
  await clock.run(client.simulate(true));
  await clock.advance(1500);
  const s = (): Snapshot => client.view.state as Snapshot;
  assert.deepEqual(s().instruments.map((i) => `${i.key} ${i.status} ${i.simulated}`).sort(), [
    'HMC8012:SIM0001 connected true', 'HMC8012:SIM0002 connected true', 'HMC8042:SIM0003 connected true', 'HMC8042:SIM0004 connected true',
  ]);
  assert.ok(s().simulated && s().ports.every((p) => p.simulated && /^simulated /.test(p.label)));
  await clock.run(client.startLog());
  await clock.advance(5000);
  // The second simulated supply has its master off, as the owner leaves his: no rows, no file (D52).
  assert.deepEqual(s().files.filter((f) => f.kind === 'data').map((f) => f.name).sort(), ['HMC8012_SIM0001_1.CSV', 'HMC8012_SIM0002_1.CSV', 'HMC8042_SIM0003_1.CSV']);
  const dir = root.items.get(s().session as string) as MemDir;
  const events = DEC.decode(dir.file(s().files.find((f) => f.kind === 'events')!.id).bytes());
  assert.match(events, /\tsession\tnote\tsimulated instruments added/);
  assert.match(events, /port=simulated HMC8012 \(1\)/);
  await clock.run(client.simulate(false));
  assert.deepEqual([s().simulated, s().ports.length, s().logging], [false, 0, false]);
  assert.ok(s().instruments.every((i) => i.status === 'disconnected'));
  assert.equal((trial as unknown as SimBench).meters[0].log.at(-1), 'SYST:LOC');
  await clock.run(client.shutdown());
  await clock.advance(6000);
  assert.equal(clock.live, 0);
  // Simulated instruments are not remembered.
  const again = makeRig({ root, start: 60_000_000 });
  await again.run(again.client.start());
  assert.deepEqual(again.state().instruments, []);
  await again.end();
});

test('the client: protocol version, a storage that cannot be opened, an error nobody caught, a dead worker, what the browser lacks', async () => {
  const clock = new FakeClock(0);
  const posted: WorkerMessage[] = [];
  const worker: WorkerLike = { postMessage: (c) => core.handle(c), onmessage: null, onerror: null, terminate: () => {} };
  const core = new BenchCore({
    clock, post: (m) => (posted.push(m), worker.onmessage?.({ data: m })), root: () => Promise.reject(new Error('no createSyncAccessHandle')), pair: () => ({ stamp: 0, wall: 1e12 }),
    zone: ZONE, lock: false, ports: null, sim: (c) => new SimBench(c),
  });
  core.handle({ type: 'hello', req: 7, version: PROTOCOL + 1 });
  await clock.advance(10);
  assert.deepEqual(posted.filter((m) => m.type === 'done').map((m) => [m.req, m.ok]), [[7, false]]);
  const client = new BenchClient(worker);
  await assert.rejects(clock.run(client.start()), /createSyncAccessHandle/);
  assert.equal(client.view.state?.boot, 'failed');
  assert.match(client.view.state?.problems.join(' ') ?? '', /storage for logs could not be opened/);
  await assert.rejects(clock.run(client.connect()), /storage could not be opened/);
  core.fail('boom');
  assert.equal(client.view.error, 'boom');
  await clock.advance(200);
  assert.ok(client.view.state?.problems.includes('boom'));
  const pending = client.simulate(true);
  worker.onerror?.({ message: 'script failed to load' });
  await assert.rejects(pending, /worker stopped: script failed to load/);
  await assert.rejects(client.connect(), /worker stopped/);
  assert.equal(clock.live, 0);

  assert.deepEqual(benchSupport({}), { worker: false, storage: false, serial: false, message: 'This browser cannot run the tool: it has no web workers.' });
  assert.match(benchSupport({ Worker: function () {}, navigator: {} }).message ?? '', /private file storage/);
  assert.deepEqual(benchSupport({ Worker: function () {}, navigator: { storage: { getDirectory: () => {} } } }), { worker: true, storage: true, serial: false, message: null });
  assert.equal(benchSupport({ Worker: function () {}, navigator: { serial: {}, storage: { getDirectory: () => {} } } }).serial, true);
});

// Step X7, review 3 finding 9: a meter whose port leaves while the browser has not yet said so (`left` false) and
// the port list hangs, or fails, once when its link ends is taken for frozen ("switch it off and on, then reload");
// the next look finds its port gone and makes it unplugged, so it comes back on the port object it gets when
// plugged in again. The stuck port object itself is never opened again (D48).
for (const mode of ['hang', 'reject'] as const) {
  test(`X7 finding 9: a frozen meter whose port has left the list (the list ${mode === 'hang' ? 'hung' : 'failed'} once) is unplugged and comes back on a new port`, async () => {
    const r = await connected();
    const old = r.sim.ports[0];
    Object.defineProperty(old, 'left', { get: () => false, configurable: true }); // the browser has not said so yet
    const list = r.sim.list.bind(r.sim);
    let once = true;
    r.sim.list = (): Promise<PortHandle[]> => {
      if (!once) return list();
      once = false;
      return mode === 'hang' ? new Promise<PortHandle[]>(() => {}) : Promise.reject(new Error('getPorts failed'));
    };
    old.transport!.hang();
    old.present = false;
    const t0 = r.clock.now();
    while (r.inst(M1).status !== 'lost' && r.clock.now() - t0 < 15_000) await r.clock.advance(100);
    assert.equal(once, false, 'the list was asked when the link ended');
    assert.deepEqual([r.inst(M1).status, r.inst(M1).reason], ['lost', 'unplugged'], 'unplugged, not frozen');
    assert.ok(!r.state().ports.some((p) => p.label === old.label), 'its port record is gone with the port');
    const d = (await r.run(r.client.diagnostics({ key: M1 }))).instruments[0];
    assert.deepEqual([d.counts.frozen, d.counts.portGone], [1, 1], 'taken for frozen first, then found gone');
    // Plugged in again: the browser gives a new port object. The instrument's own Connect takes it.
    const fresh = new SimPort(r.clock, 'sim1-again', 'test HMC8012 (1) again', r.sim.meters[0], false, 71);
    r.sim.ports[0] = fresh;
    await r.run(r.client.connect(M1));
    await r.clock.advance(1500);
    assert.deepEqual([r.inst(M1).status, r.inst(M1).reason, r.inst(M1).raw, r.inst(M1).port], ['connected', null, '', fresh.label]);
    assert.equal(r.inst(M1).losses, 1);
    // The stuck port object listed again is marked frozen and never opened (D48).
    old.present = true;
    r.sim.ports.push(old);
    r.sim.changed();
    await r.clock.advance(3000);
    assert.equal(old.opens, 1, 'the stuck port object is never opened again');
    assert.equal(r.state().ports.find((p) => p.label === old.label)?.status, 'frozen');
    assert.equal(r.inst(M1).status, 'connected');
    await r.end();
  });
}

// Step X7, review 3 finding 10: a meter stops answering, its link is closed, and while the port list is asked
// whether its port is still there (a list that hangs: 1 s), the meter is bound again on a new port object. The new
// life keeps its own status, reason and raw text, and the old end is judged by the old life's flags (it stopped
// answering), not by the new life's.
test('X7 finding 10: bound again on a new port within the second its old end is settled: no stale reason or text, the end judged by its own life', async () => {
  const r = await connected();
  const old = r.sim.ports[0];
  const fresh = new SimPort(r.clock, 'sim1-again', 'test HMC8012 (1) again', r.sim.meters[0], false, 73);
  const list = r.sim.list.bind(r.sim);
  let asked = 0;
  r.sim.list = (): Promise<PortHandle[]> => {
    if (asked++ > 0) return list();
    // Asked when the old link ended: the meter appears on a new port object at once, and this list hangs.
    old.present = false;
    r.sim.ports[0] = fresh;
    r.clock.timer(0, () => r.sim.changed());
    return new Promise<PortHandle[]>(() => {});
  };
  old.transport!.mute();
  const t0 = r.clock.now();
  while (asked === 0 && r.clock.now() - t0 < 10_000) await r.clock.advance(50);
  assert.ok(asked > 0, 'the list was asked when the link ended');
  await r.clock.advance(500);
  assert.equal(r.inst(M1).port, fresh.label, 'bound again before the old end is settled');
  await r.clock.advance(2500);
  const v = r.inst(M1);
  assert.deepEqual([v.status, v.reason, v.raw, v.message], ['connected', null, '', ''], 'the new life shows nothing of the old end');
  assert.equal(v.losses, 1, 'the old link was lost and found again: it counts once');
  const d = (await r.run(r.client.diagnostics({ key: M1 }))).instruments[0];
  assert.deepEqual([d.counts.notAnswering, d.counts.lost, d.counts.back], [1, 0, 1], 'the old end is "stopped answering", by its own flags');
  const end = d.entries.find((e) => e.kind === 'notAnswering')!;
  assert.ok(end.raw !== '' && end.raw !== 'The instrument stopped answering.', `the driver's own text: ${end.raw}`);
  assert.ok(r.events().some((f) => f[1] === M1 && f[2] === 'disconnect'));
  await r.end();
});

test('nothing outside the allow-lists reached any simulated instrument in this file', () => {
  let lines = 0;
  assert.ok(BENCHES.length >= 12);
  for (const b of BENCHES) {
    for (const m of b.meters) for (const l of m.log) assert.equal(refusal(l, HMC8012_POLICY), null, l), lines++;
    for (const s of b.supplies) for (const l of s.log) assert.equal(refusal(l, HMC8042_POLICY), null, l), lines++;
    for (const l of b.commands()) for (const part of parts(l)) assert.ok(!/^(\*RST|\*CLS|DATA:STREAM|DATA:DEL|HCOP|OUTP\S* |VOLT |CURR |APPL)/i.test(part), l);
  }
  assert.ok(lines > 10_000, `${lines} command lines checked`);
});
