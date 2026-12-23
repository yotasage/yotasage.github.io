/** K24b (BL293): linked logs' clocks fitted in the core's stages, reported, kept, and shared through `defaults`. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkedFixtureParts, plainPart } from '../synth';
import { rng } from '../synthBase';
import type { Part } from '../types';
import { InlCore } from './core';
import { checkReply, type InlSettingsV1 } from './protocol';

const HOUR = 3_600_000;
/** The part with its clock `ms` behind. */
const behind = (p: Part, ms: number): Part => plainPart(p.channel === 'Code' ? 'C' : p.channel === 'Temp' ? 'T' : 'R', p.tAbsMs!.map((t) => t - ms), p.values, p.channel, p.unit);

test('a code log an hour off is placed by its changes; the fitted clock is in the report and the codes are right', async () => {
  const [d, , c, , temp] = linkedFixtureParts();
  const core = new InlCore({ budgetMs: Infinity });
  const { logs } = core.addParts([d, behind(c, HOUR), temp]);
  assert.ok(logs.find((l) => l.name === 'C')!.codes && !logs.find((l) => l.name === 'D')!.codes);
  assert.equal(checkReply({ v: 1, type: 'result', id: 1, stage: 'open', payload: core.addParts([]) }).ok, true);
  const s = (codeLog: object, offsetMs = 0): InlSettingsV1 => ({ v: 1, only: ['log:D'], logs: { 'log:D': { codeLog: { log: 'log:C', clock: offsetMs ? { offsetMs, ratePpm: 0, refMs: null, auto: false } : null, ...codeLog } } } });
  const typed = (await core.analyse(s({}, HOUR))).logs[0].levels.value!;
  assert.equal(typed.codeLog!.clock, undefined);
  const fit = (await core.analyse(s({ fit: true }))).logs[0].levels.value!;
  const k = fit.codeLog!.clock!;
  // Four alternating runs of the same codes line up a double run apart too, but with fewer steps.
  assert.equal(k.method, 'steps', JSON.stringify(k));
  assert.ok(Math.abs(k.clock!.offsetMs - HOUR) < 1500, String(k.clock!.offsetMs));
  assert.deepEqual(fit.levels.map((l) => l.code), typed.levels.map((l) => l.code));
  assert.equal(fit.codeLog!.conflicts.length, 0);
  assert.equal(fit.runs[0].firstCode, 100);
});

test("a reference's clock: fitted by what the levels share with it, a steady one keeps the typed offset and says why", async () => {
  const [d, , , , temp] = linkedFixtureParts();
  const r = rng(4);
  const g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const t = d.tAbsMs!;
  // The reference starts and ends ten minutes outside the log.
  const n = t.length + 1200;
  let w = 0;
  const v = Float64Array.from({ length: n }, () => 2 * (1 + 3e-4 * (w = 0.95 * w + 0.31 * g())));
  const D = { ...d, values: d.values.map((x, i) => (x * v[i + 600]) / 2) };
  const at = Float64Array.from({ length: n }, (_, i) => t[0] + (i - 600) * 1000 - HOUR);
  const core = new InlCore({ budgetMs: Infinity });
  core.addParts([D, plainPart('R', at, v, 'DCV', 'V'), plainPart('S', at.map((x) => x + HOUR), v.map(() => 2 + 1e-7 * g()), 'DCV', 'V'), behind(temp, 0)]);
  const s = (log: string, more: object = {}): InlSettingsV1 => ({ v: 1, only: ['log:D'], logs: { 'log:D': { reference: { log, mode: 'ratio', match: 'interpolate', clock: null, maxGapS: 'auto', fit: true }, ...more } } });
  const a = await core.analyse(s('log:R'));
  const c = a.logs[0].reference!.clock!;
  assert.equal(c.method, 'wander', JSON.stringify(c));
  assert.ok(Math.abs(c.clock!.offsetMs - HOUR) < 600, String(c.clock!.offsetMs));
  assert.equal(a.stats.stages.steps.runs, 1, "the ratio's own steps; the volts' are part of the reference stage");
  assert.equal((await core.analyse(s('log:R'))).stats.stages.reference.runs, 0, 'kept');
  const b = (await core.analyse(s('log:S'))).logs[0].reference!.clock!;
  assert.equal(b.method, 'typed');
  assert.ok(b.why === 'steady' || b.why === 'nothing', String(b.why));
  // An auxiliary log's fit is kept when only a linearity setting changes.
  const aux: InlSettingsV1 = { v: 1, only: ['log:D'], logs: { 'log:D': { auxiliary: { log: 'log:T', clock: null, fit: true } } } };
  const x = await core.analyse(aux);
  assert.ok(x.logs[0].linearity.value!.aux!.clock);
  assert.equal((await core.analyse({ ...aux, linearity: { line: 'best' } })).stats.stages.linearity.runs, 1);
});

test('defaults give a reference to every log but itself, and null takes it away', async () => {
  const [d, ref] = linkedFixtureParts();
  const core = new InlCore({ budgetMs: Infinity });
  core.addParts([d, plainPart('E', d.tAbsMs!, d.values, 'DCV', 'V'), ref]);
  const reference = { log: 'log:R', mode: 'ratio' as const, match: 'interpolate' as const, clock: null, maxGapS: 'auto' as const };
  const all = await core.analyse({ v: 1, defaults: { reference } });
  assert.deepEqual(all.logs.map((l) => [l.name, l.reference?.log ?? null]).sort(), [['D', 'log:R'], ['E', 'log:R'], ['R', null]]);
  const own = await core.analyse({ v: 1, defaults: { reference }, logs: { 'log:E': { reference: null } } });
  assert.equal(own.logs.find((l) => l.name === 'E')!.reference, null);
});
