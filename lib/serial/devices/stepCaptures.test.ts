import test from 'node:test';
import assert from 'node:assert/strict';

import { createCapture } from '../../logging/capture';
import '../../logging/mods';
import { checkSteps } from '../../logging/steps';
import { compilePattern, compileSteps } from '../../logging/stepsCompile';
import { runSteps } from '../../logging/stepsRun';
import { checkCaptureList } from '../../logging/page/captureCheck';
import { DEVICES, deviceById, type DeviceEntry, type LoggerPreset } from './index';
import { simulate, type SimStep } from './simulate';

// V5a (D623, D624): each simulated device's logger presets carry their rule's values as captures made of steps; on the
// device's own lines (a fixed seed) every step capture gives the same text and number as the rule's named group,
// through the compiled capture the worker runs and through the steps one by one, also on the lines that give nothing.

/** Lines the device writes in `seconds`, split at its line end (the last, unended part dropped). */
async function linesOf(e: DeviceEntry, seconds: number, steps: SimStep[] = []): Promise<string[]> {
  const r = await simulate(e.program, { seconds, seed: e.seed, lineEnd: e.lineEnd, steps });
  return r.text.split(e.lineEnd).slice(0, -1);
}

const same = (a: number, b: number): boolean => (Number.isNaN(a) && Number.isNaN(b)) || a === b;

interface Tally {
  lines: number;
  /** Lines where the rule matched. */
  matched: number;
  /** Lines where neither gave anything. */
  none: number;
}

/** Compares a preset's rule with its step captures on `lines`; values a line lacks are '' and NaN on both sides. */
function compare(p: LoggerPreset, lines: readonly string[]): Tally {
  const caps = p.captures ?? [];
  const rule = createCapture({ kind: 'regex', pattern: p.rule as string });
  const names = rule.columns.map((c) => c.name);
  assert.deepEqual(caps.map((c) => c.name), names, `${p.name}: one step capture per group, in order`);
  const compiled = caps.map((c) => createCapture(compileSteps(c)));
  const tally: Tally = { lines: lines.length, matched: 0, none: 0 };
  for (const line of lines) {
    const hit = rule.exec(line);
    if (hit) tally.matched++;
    let any = false;
    caps.forEach((c, i) => {
      const want = hit ? rule.texts[i] : '';
      const wantNum = hit ? rule.nums[i] : NaN;
      const cc = compiled[i];
      const got = cc.exec(line);
      const text = got ? cc.texts[0] : '';
      const num = got ? cc.nums[0] : NaN;
      if (got) any = true;
      // a rule's empty group (a GPS sentence without a fix) and a step that finds no number both leave the column empty
      assert.equal(text, want, `${p.name}.${c.name} on ${JSON.stringify(line)}`);
      assert.ok(same(num, wantNum), `${p.name}.${c.name} number on ${JSON.stringify(line)}: ${num} vs ${wantNum}`);
      const r = runSteps(c, line);
      assert.equal(r.value ?? '', got ? new RegExp(compilePattern(c)).exec(line)?.groups?.[c.name] : '', `${p.name}.${c.name}: steps = regex`);
    });
    if (!hit && !any) tally.none++;
  }
  return tally;
}

test('devices: every logger preset with a rule has its values as captures made of steps, each passing the checks (D623)', () => {
  let count = 0;
  for (const d of DEVICES) {
    const all = d.loggers.flatMap((p) => p.captures ?? []);
    for (const p of d.loggers) {
      if (!p.rule) {
        assert.equal(p.captures, undefined, `${d.id}/${p.name}: no rule, no captures`);
        continue;
      }
      assert.ok(p.captures && p.captures.length > 0, `${d.id}/${p.name}: step captures beside the rule`);
      const cols = (p.columns ?? []).filter((c) => c !== 'time' && c !== 'deviceTime');
      assert.deepEqual(p.captures.map((c) => c.name), cols, `${d.id}/${p.name}: the logger's value columns`);
      for (const c of p.captures) {
        const r = checkSteps(JSON.parse(JSON.stringify(c)), compilePattern);
        assert.equal(r.problem, undefined, `${d.id}/${c.name}: ${r.problem?.key}`);
        // the unit the device's tiles give the value (exampleSeed's rule, D281)
        const tile = d.tiles.find((t) => t.kind === 'value' && t.logger === p.name && t.capture === c.name);
        assert.equal(c.unit, tile && tile.kind === 'value' ? tile.unit : undefined, `${d.id}/${c.name}: unit`);
        count++;
      }
    }
    const list = checkCaptureList(all.map((c, i) => ({ id: `c${i + 1}`, ...c })), compilePattern);
    assert.deepEqual(list.problems, [], `${d.id}: a list of its captures is valid`);
  }
  assert.equal(count, 1 + 3 + 6 + 3, 'lab 1, weather 3, GPS 6, flaky 3');
  assert.equal(compilePattern(deviceById('lab-board')!.loggers[0].captures![0]), deviceById('lab-board')!.loggers[0].rule, "the lab board's steps compile to its rule");
});

test("devices: the lab board's step capture gives the rule's values on 600 s of its lines, T1 not ready giving none (D624)", async () => {
  const e = deviceById('lab-board')!;
  const input = (at: number, text: string): SimStep => ({ at, input: `${text}\r` });
  const lines = await linesOf(e, 600, [input(40, 'help'), input(60, 'stair 3'), input(300, 'freq 50'), input(400, 'bogus'), input(500, 'dc 7')]);
  const notReady = lines.filter((l) => l.endsWith('T1 not ready')).length;
  assert.ok(notReady >= 2, `lines with T1 not ready: ${notReady}`);
  const t = compare(e.loggers[0], [...lines, 'T1 -- C, T1 31.25 C', '', 'T1 31.25 F']);
  assert.ok(t.lines > 600 && t.matched > 580 && t.none >= notReady + 3, JSON.stringify(t));
});

test('devices: the weather station and the flaky sensor give the same values from steps on 800 s of lines (D624)', async () => {
  for (const id of ['weather-station', 'flaky-sensor'] as const) {
    const e = deviceById(id)!;
    const lines = await linesOf(e, 800);
    const t = compare(e.loggers[0], [...lines, 'sensor ready', 'temp=x']);
    assert.ok(t.lines > 300 && t.matched > 300, `${id}: ${JSON.stringify(t)}`);
    if (id === 'flaky-sensor') assert.ok(t.none >= 2 && lines.includes('sensor ready'), `${id}: lines that give nothing: ${JSON.stringify(t)}`);
  }
});

test('devices: the GPS receiver gives the same position values from steps, before and after its fix (D624)', async () => {
  const e = deviceById('gps-receiver')!;
  const lines = await linesOf(e, 70);
  const p = e.loggers[0];
  const t = compare(p, lines);
  const gga = lines.filter((l) => l.startsWith('$GPGGA,'));
  assert.ok(t.lines > 400 && t.matched === gga.length && gga.length >= 65, JSON.stringify(t));
  assert.ok(t.none === t.lines - gga.length, 'every other sentence gives nothing');
  // before the fix the position fields are empty and fix is 0
  const lat = createCapture(compileSteps(p.captures![0]));
  const fix = createCapture(compileSteps(p.captures![4]));
  assert.equal(lat.exec(gga[0]), false);
  assert.ok(fix.exec(gga[0]) && fix.texts[0] === '0');
  assert.ok(lat.exec(gga[gga.length - 1]) && lat.nums[0] > 0);
});
