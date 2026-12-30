// V2b (D572, D573, D574): the examples open with captures made of steps (the presets' `captures`, V5a's D623) in place
// of their rules. Each example's loggers write byte for byte the files they wrote through the rule (exampleSetup, then
// migrate, as before V2b) over the device's own seeded output, including the lab board's "T1 not ready" lines, the
// flaky sensor's "sensor ready" and the GPS receiver's sentences before its fix; the examples opened one after another
// share or rename their values with the CSV headers kept; deleting a capture removes its tiles and unpicks its values.
import test from 'node:test';
import assert from 'node:assert/strict';

import '../../logging/mods';
import { DEVICES, deviceById, type DeviceEntry, type DeviceId } from '../devices/index';
import { simulate, type SimStep } from '../devices/simulate';
import type { LoggerSpec } from '../../logging/logger';
import { compilePattern, compileSteps } from '../../logging/stepsCompile';
import { BASE } from '../../logging/testbase';
import { Rig } from '../logger/testkit';
import { checkCaptureList } from '../../logging/page/captureCheck';
import { valueMap, type ListCapture } from '../../logging/page/captureList';
import type { LoggerEntry } from '../../logging/page/loggers';
import { migrate } from './captureMigrate';
import { planCaptures } from './modelPlan';
import { exampleSetup } from './exampleSeed';
import { deleteCapture, exampleParts, plan } from './model';
import type { StripTileSpec } from './tiles';

const PALETTE = ['#0072b2', '#d55e00', '#009e73', '#cc79a7'];
const empty = () => ({ captures: { list: [] as ListCapture[] }, loggers: { list: [] as LoggerEntry[] }, tiles: { list: [] as StripTileSpec[], collapsed: false } });

/** What a spec writes over a device's own lines (every file of it, joined). */
async function bytes(spec: LoggerSpec, e: DeviceEntry, seconds: number, steps: SimStep[] = []): Promise<string> {
  const sim = await simulate(e.program, { seconds, seed: e.seed, lineEnd: e.lineEnd, steps });
  const rig = new Rig();
  rig.now = BASE;
  rig.set.add(spec);
  rig.feed(sim, BASE);
  rig.set.stopAll();
  return rig.sink.of(spec.name).map((f) => rig.sink.text(f)).join('\n--\n');
}

/** The planned specs of an example opened through its rules (before V2b: exampleSetup, then migrate). */
function ruleSpecs(d: DeviceEntry): Map<string, LoggerSpec> {
  const r = exampleSetup(d, { key: `device:${d.id}`, name: d.name }, [], [], PALETTE);
  const m = migrate({ captures: [], loggers: r?.loggers ?? [], tiles: r?.tiles ?? [] });
  const p = planCaptures(m.captures, m.loggers, m.tiles, compileSteps);
  return new Map(p.entries.map((e) => [e.id, e.spec]));
}

const RUNS: Partial<Record<DeviceId, { seconds: number; steps?: SimStep[] }>> = {
  'lab-board': { seconds: 600, steps: [{ at: 40, input: 'help\r' }, { at: 60, input: 'stair 3\r' }, { at: 300, input: 'freq 50\r' }, { at: 400, input: 'bogus\r' }, { at: 500, input: 'dc 7\r' }] },
  'weather-station': { seconds: 400 },
  'flaky-sensor': { seconds: 400 },
  'gps-receiver': { seconds: 70 },
};

test('examples: each device opens with captures made of steps, and its loggers write the same bytes as through its rule (D572)', async () => {
  let compared = 0;
  for (const d of DEVICES) {
    const port = { key: `device:${d.id}`, name: d.name };
    const r = exampleParts(d, port, empty(), PALETTE);
    if (!r) continue;
    const ruled = d.loggers.filter((p) => p.rule);
    // every value is a capture made of steps; no regex is left where the preset has step captures
    assert.equal(r.captures.list.length, ruled.reduce((n, p) => n + (p.captures?.length ?? 0), 0), `${d.id}: one capture per value`);
    assert.ok(r.captures.list.every((c) => c.kind === 'steps'), `${d.id}: steps only`);
    assert.deepEqual(checkCaptureList(r.captures.list, compilePattern).problems, [], `${d.id}: the list passes its check`);
    const p = plan(r);
    assert.deepEqual(p.blocked, [], `${d.id}: nothing waits`);
    assert.deepEqual(p.unfed, [], `${d.id}: every tile fed`);
    for (const t of r.tiles.list) if (t.kind === 'value') assert.equal(t.port, port.key, `${d.id}: ${t.id} is a tile of its port`);
    const before = ruleSpecs(d);
    const run = RUNS[d.id];
    for (const e of r.loggers.list) {
      const now = p.entries.find((x) => x.id === e.id)?.spec;
      const old = before.get(e.id);
      assert.ok(now && old, `${d.id}/${e.spec.name}: planned both ways`);
      if (!run) continue;
      const a = await bytes(old, d, run.seconds, run.steps);
      const b = await bytes(now, d, run.seconds, run.steps);
      assert.equal(b, a, `${d.id}/${e.spec.name}: the same bytes`);
      if (e.values?.length) {
        assert.ok(a.split('\n').length > 50, `${d.id}/${e.spec.name}: wrote rows`);
        compared++;
      }
    }
  }
  assert.equal(compared, 4, 'lab board, weather station, flaky sensor and GPS');
});

test("examples: the GPS receiver's sentences without a fix give the same rows from steps as from its rule (D573)", async () => {
  const d = deviceById('gps-receiver')!;
  const r = exampleParts(d, { key: 'device:gps-receiver', name: 'GPS' }, empty(), PALETTE)!;
  const spec = plan(r).entries.find((e) => e.spec.name === 'position')!.spec;
  const text = await bytes(spec, d, 70);
  const rows = text.split(/\r?\n/).filter((l) => l !== '');
  // before its fix a sentence gives empty position fields, fix 0 and its satellites; after it every field
  const noFix = rows.filter((l) => /,,,,,0,\d+$/.test(l));
  const fixed = rows.filter((l) => /,\d+\.\d+,[NS],\d+\.\d+,[EW],1,\d+$/.test(l));
  assert.ok(noFix.length > 0 && fixed.length > 0, `rows without and with a fix: ${noFix.length}, ${fixed.length}`);
  assert.equal(text, await bytes(ruleSpecs(d).get('l1')!, d, 70));
});

test('examples: opened one after another, they share a capture with the same steps and rename a clashing value, the header kept', async () => {
  let s = empty();
  for (const id of ['lab-board', 'weather-station', 'flaky-sensor', 'gps-receiver'] as const) {
    const d = deviceById(id)!;
    s = { ...s, ...exampleParts(d, { key: `device:${id}`, name: d.name }, s, PALETTE)! };
  }
  const vm = valueMap(s.captures.list);
  assert.equal(s.captures.list.length, 1 + 3 + 6, 'the flaky sensor shares the weather station’s captures');
  assert.ok(vm.has('temp') && vm.has('temp_2'), 'the weather’s temp is another capture than the lab board’s');
  const weather = s.loggers.list.filter((e) => e.spec.name.startsWith('weather'));
  assert.equal(weather.length, 2);
  for (const e of weather) {
    assert.deepEqual(e.values, ['temp_2', 'hum', 'press']);
    assert.deepEqual(e.headers, { temp_2: 'temp' });
    assert.deepEqual(e.spec.columns, ['time', 'temp_2', 'hum', 'press']);
  }
  assert.deepEqual(plan(s).blocked, []);
  // the weather logger's file starts with the same header as through its rule
  const d = deviceById('weather-station')!;
  const now = plan(s).entries.find((e) => e.id === weather[0].id)!.spec;
  assert.equal((await bytes(now, d, 60)).split('\n')[0], (await bytes(ruleSpecs(d).get('l1')!, d, 60)).split('\n')[0]);
  // a second open of the same example finds its captures in the list
  const again = exampleParts(deviceById('lab-board')!, { key: 'device:lab-board', name: 'Lab' }, s, PALETTE)!;
  assert.equal(again.captures.list.length, s.captures.list.length);
});

test('delete a capture: its tiles go, loggers stop picking its values, one that picks nothing else waits (D574)', () => {
  let s = empty();
  for (const id of ['lab-board', 'weather-station'] as const) {
    const d = deviceById(id)!;
    s = { ...s, ...exampleParts(d, { key: `device:${id}`, name: d.name }, s, PALETTE)! };
  }
  const lab = valueMap(s.captures.list).get('temp')!.captureId;
  const r = deleteCapture(s, lab)!;
  assert.ok(!r.captures.list.some((c) => c.id === lab));
  assert.deepEqual(r.gone.tiles, ['t1'], "the lab board's T1");
  assert.deepEqual(r.gone.loggers, ['l1'], 'the temperature logger');
  assert.ok(!r.tiles.list.some((t) => t.kind === 'value' && t.value === 'temp'));
  // the temperature logger picks nothing else: it keeps its pick and waits for the value
  assert.deepEqual(r.loggers.list[0], s.loggers.list[0]);
  assert.deepEqual(plan(r).blocked, [{ id: 'l1', missing: ['temp'] }]);
  // the weather's hum: the logger keeps temp_2 and press, its columns lose hum
  const hum = valueMap(r.captures.list).get('hum')!.captureId;
  const r2 = deleteCapture(r, hum)!;
  const w = r2.loggers.list.find((e) => e.spec.name === 'weather')!;
  assert.deepEqual([w.values, w.spec.columns, w.headers], [['temp_2', 'press'], ['time', 'temp_2', 'press'], { temp_2: 'temp' }]);
  assert.deepEqual(plan(r2).blocked, [{ id: 'l1', missing: ['temp'] }]);
  assert.deepEqual(r2.gone.tiles.length, 1);
  // a header of a value deleted goes with it
  const t2 = valueMap(r2.captures.list).get('temp_2')!.captureId;
  const r3 = deleteCapture(r2, t2)!;
  assert.equal(r3.loggers.list.find((e) => e.spec.name === 'weather')!.headers, undefined);
  assert.equal(deleteCapture(r3, 'c99'), null);
});
