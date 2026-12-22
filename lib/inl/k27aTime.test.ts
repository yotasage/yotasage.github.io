// Step K27a, BL581: a typed time correction (lib/inl/timeCorrection.ts). Stamps made wrong by a known factor and offset
// and then corrected give the reference's visits, dwell, rates, drift, Allan axis and pair; what the page keeps on the
// log's clock moves along; settings, session and link carry it and read as before without it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_EDIT, type InlEditState } from '../../components/Inl/useInlSession';
import { linkHash, logKey, parseLinkHash, parseSession, parseStoredSettings, sessionText, timesFromLink } from './export/session';
import { settingsText } from './memory/prefs';
import { withoutRemoved } from './removed';
import { synthPair, synthPart, linkedFixtureParts, type SynthLogSpec } from './synth';
import { correctTime, sameTimes, stampedTime, typedTimes, withTime, type TimeCorrection } from './timeCorrection';
import type { Part } from './types';
import { InlCore } from './worker/core';
import { checkReply, checkRequest } from './worker/protocol';

const F = 1.002342;
const OFF = 5_000;
const FIX: TimeCorrection = { factor: F, offsetMs: OFF };

/** The part as a clock running 1/F as fast and 5 s behind would have stamped it (whole ms with `ms`). */
function wrong(p: Part, ms = false): Part {
  const t = p.tAbsMs as Float64Array;
  const s = Float64Array.from(t, (v) => {
    const raw = t[0] - OFF + (v - t[0]) / F;
    return ms ? Math.round(raw) : raw;
  });
  return { ...p, tAbsMs: s, tRelS: Float64Array.from(s, (v) => (v - s[0]) / 1000), startMs: s[0], endMs: s[s.length - 1], intervalS: p.intervalS / F };
}

function pairParts(): [Part, Part] {
  const p: SynthLogSpec = {
    name: 'P', seed: 3, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 1000, noise: { whiteV: 2e-5, ppm: 0, flickerV: 0 }, settleTauS: 0.2, transitional: 0,
    drift: { codePoly: { offsetV: [2e-3, -6e-4], gainV: [8e-6], c0: 7.5 } },
    dac: { codes: 16, zeroV: 0, lsbV: 0.05, randomLsb: 0.1, seed: 4 },
    steps: ([1, -1, 1, -1] as const).map((dir) => ({ kind: 'run' as const, dir, dwell: 60 })),
  };
  const { p: P, n: N } = synthPair({ p, n: { name: 'Q', seed: 9, dac: { codes: 16, zeroV: 0, lsbV: 0.05, randomLsb: 0.1, seed: 8 }, runShifts: [] }, cmV: 0.4, corr: 0 });
  return [synthPart(P.truth), synthPart(N.truth)];
}

async function run(parts: Part[], times?: Record<string, TimeCorrection>) {
  const core = new InlCore({ budgetMs: Infinity });
  core.addParts(parts);
  const logs = core.group([], times);
  const [p, n] = logs.logs;
  const r = await core.analyse({ v: 1, ...(n ? { pairs: [{ p: p.id, n: n.id }] } : {}) });
  return { core, logs, r };
}

const close = (a: number, b: number, tol: number, what: string) => assert.ok(Object.is(a, b) || Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const rel = (a: number, b: number, tol: number, what: string) => close(a, b, tol * Math.max(Math.abs(a), Math.abs(b)), what);

test('BL581: wrong stamps corrected give the reference: visits, dwell, rates, drift, Allan axis and the pair', async () => {
  const [p, n] = pairParts();
  const ref = await run([p, n]);
  // Stamps of whole ms are up to half a ms off, so its rates agree less closely (the last column).
  for (const [name, ms, tolMs, tolRel] of [['exact', false, 0.002, 1e-6], ['whole ms', true, 1.1, 1e-3]] as const) {
    const raw = await run([wrong(p, ms), wrong(n, ms)]);
    const [a, b] = raw.logs.logs;
    const got = await run([wrong(p, ms), wrong(n, ms)], { [a.id]: FIX, [b.id]: FIX });
    got.logs.logs.forEach((l, i) => {
      close(l.startMs!, ref.logs.logs[i].startMs!, tolMs, `${name}: first reading`);
      close(l.endMs!, ref.logs.logs[i].endMs!, tolMs, `${name}: last reading`);
      assert.deepEqual({ factor: l.time!.factor, offsetMs: l.time!.offsetMs }, FIX);
    });
    ref.r.logs.forEach((q, i) => {
      const g = got.r.logs[i];
      const vq = q.steps.value!.visits;
      const vg = g.steps.value!.visits;
      assert.equal(vg.length, vq.length);
      vq.forEach((v, k) => {
        close(vg[k].startMs, v.startMs, tolMs, `${name}: visit ${k} start`);
        close(vg[k].endMs - vg[k].startMs, v.endMs - v.startMs, 2 * tolMs, `${name}: visit ${k} dwell`);
        close(vg[k].slope, v.slope, tolRel * (Math.abs(v.slope) + v.sigmaSlope), `${name}: visit ${k} rate`);
      });
      const dq = q.linearity.value!.drift!;
      const dg = g.linearity.value!.drift!;
      assert.deepEqual([dg.offsetDegree, dg.gainDegree], [dq.offsetDegree, dq.gainDegree]);
      assert.ok(dq.offsetDegree > 0, 'the reference drifts');
      close(dg.tRefMs, dq.tRefMs, tolMs, `${name}: drift reference time`);
      rel(dg.halfSpanMs, dq.halfSpanMs, 1e-6, `${name}: drift span`);
      dq.coef.forEach((c, k) => close(dg.coef[k], c, tolRel * Math.sqrt(c * c + dq.cov[k * dq.coef.length + k]), `${name}: drift coefficient ${k}`));
      const aq = q.linearity.value!.arch.allan!.codes[0].curves[0];
      const ag = g.linearity.value!.arch.allan!.codes[0].curves[0];
      assert.equal(ag.tauS.length, aq.tauS.length);
      aq.tauS.forEach((v, k) => rel(ag.tauS[k], v, 2e-3, `${name}: Allan τ`));
    });
    const cq = ref.r.pairs[0].pair.value!;
    const cg = got.r.pairs[0].pair.value!;
    close(cg.clock.offsetMs, cq.clock.offsetMs, Math.max(0.01, 2 * tolMs), `${name}: pair clock`);
    assert.equal(cg.pairs.length, cq.pairs.length);
    // Without the correction the rates are off by the factor, so the check above can fail.
    const v0 = raw.r.logs[0].steps.value!.visits[1];
    const r0 = ref.r.logs[0].steps.value!.visits[1];
    rel((r0.endMs - r0.startMs) / (v0.endMs - v0.startMs), F, 2e-5, 'uncorrected dwell');
  }
});

test('BL581: one side corrected pairs with the other on true time, also between two PC-clock logs', async () => {
  const [p, n] = pairParts();
  const pc = (q: Part): Part => ({ ...q, source: { ...q.source, header: { 'Logged By': 'Instrument control, PC clock', 'UTC Offset': '+01:00' } } });
  const same = await run([pc(p), pc(n)]);
  assert.equal(same.r.pairs[0].pair.value!.clock.ratePpm, 0, 'two PC-clock logs keep that clock');
  for (const w of [(q: Part) => q, pc]) {
    const parts = [w(p), w(wrong(n))];
    const id = (await run(parts)).logs.logs.find((l) => l.startMs === parts[1].startMs || l.name.startsWith('Q'))!.id;
    const c = (await run(parts, { [id]: FIX })).r.pairs[0].pair.value!;
    const r = (await run([p, n])).r.pairs[0].pair.value!;
    close(c.clock.offsetMs, r.clock.offsetMs, 0.05, 'offset onto P');
    close(c.clock.ratePpm, r.clock.ratePpm, 0.5, 'rate');
    assert.equal(c.pairs.length, r.pairs.length);
  }
});

test('BL581: a linked log (reference, code, temperature) and the ADC test read corrected times too', async () => {
  const parts = linkedFixtureParts();
  const byName = (l: Array<{ id: string; name: string }>, k: string) => l.find((q) => q.name === k)!.id;
  const go = async (ps: Part[], times?: Record<string, TimeCorrection>) => {
    const core = new InlCore({ budgetMs: Infinity });
    core.addParts(ps);
    const l = core.group([], times).logs;
    const d = byName(l, 'D');
    const r = await core.analyse({ v: 1, only: [d], logs: { [d]: { reference: { log: byName(l, 'R'), mode: 'ratio', match: 'interpolate', clock: null, maxGapS: 'auto' }, auxiliary: { log: byName(l, 'T'), clock: null } } } });
    return { l, a: r.logs[0] };
  };
  const ref = await go(parts);
  const bad = parts.map((q) => (q.stem === 'R' || q.stem === 'T' ? wrong(q) : q));
  const times = { [byName(ref.l, 'R')]: FIX, [byName(ref.l, 'T')]: FIX };
  const got = await go(bad, times);
  rel(got.a.reference!.medianV, ref.a.reference!.medianV, 1e-9, 'reference');
  rel(got.a.linearity.value!.aux!.slope, ref.a.linearity.value!.aux!.slope, 1e-6, 'level against temperature');
});

test('BL581: no correction leaves keys and views as they are; a changed one makes new results and going back finds the old', async () => {
  const [p] = pairParts();
  const a = await run([p]);
  const id = a.logs.logs[0].id;
  const key = a.r.logs[0].steps.key;
  const again = await run([p], { [id]: { factor: 1, offsetMs: 0 } });
  assert.equal(again.r.logs[0].steps.key, key);
  assert.equal(again.logs.logs[0].time, undefined);
  const c = await run([p], { [id]: FIX });
  assert.notEqual(c.r.logs[0].steps.key, key);
  assert.equal((p.tAbsMs as Float64Array)[0], a.logs.logs[0].startMs, "the file's own stamps are left alone");
  // The levels do not depend on the clock.
  assert.deepEqual(c.r.logs[0].levels.value!.levels.map((l) => l.value), a.r.logs[0].levels.value!.levels.map((l) => l.value));
  assert.equal(c.core.close(null).logs.length, 0);
});

test('BL581: the range, left-out stretches, visit edits and a typed clock stay on the same readings, and undo is exact', async () => {
  const [p, n] = pairParts();
  const core = new InlCore({ budgetMs: Infinity });
  core.addParts([p, n]);
  const logs = core.group([]).logs;
  const [A, B] = logs.map((l) => l.id);
  const t = p.tAbsMs as Float64Array;
  const edit: InlEditState = {
    ...EMPTY_EDIT, selections: { [A]: { fromMs: t[70], toMs: t[900], exclusions: [[t[200], t[260]]] } }, visitEdits: { [A]: [{ kind: 'split', atMs: t[330] + 0.5 }] },
    clocks: { [`${B}|${A}`]: { offsetMs: 10, ratePpm: 3, refMs: t[0], auto: false } },
  };
  const on = withTime(edit, logs, A, FIX);
  const inside = (e: InlEditState, times: Float64Array | number[]) => {
    const s = e.selections[A];
    return Array.from(times, (v, i) => (v >= s.fromMs! && v <= s.toMs! && !s.exclusions.some(([q, w]) => v >= q && v <= w) ? i : -1)).filter((i) => i >= 0);
  };
  const corrected = Array.from(t, (v) => correctTime(v, FIX, t[0]));
  assert.deepEqual(inside(on, corrected), inside(edit, t));
  assert.equal(on.selections[A].fromMs, corrected[70]);
  assert.equal(on.clocks[`${B}|${A}`].refMs, corrected[0]);
  const at = on.visitEdits[A][0].atMs;
  assert.ok(at > corrected[330] && at < corrected[331]);
  // Another factor from there, and back to none, land on the first values; the edit before is untouched (undo restores it).
  const shown = core.group([], on.times).logs;
  const back = withTime(withTime(on, shown, A, { factor: 0.5, offsetMs: -1 }), shown, A, null);
  assert.deepEqual(back, edit);
  assert.equal(edit.selections[A].fromMs, t[70]);
  assert.equal(correctTime(stampedTime(corrected[5], FIX, t[0]), FIX, t[0]), corrected[5]);
  // A removed log's correction is out of view while the remove holds.
  assert.equal(withoutRemoved(on, [A]).times?.[A], undefined);
});

test('BL581: settings, session and link keep the correction; older ones read as before; a bad one is refused', () => {
  const times = { 'log:A': FIX, 'log:B': { factor: 1, offsetMs: 0 } };
  assert.deepEqual(typedTimes(times), { 'log:A': FIX });
  assert.ok(sameTimes({ x: { factor: 1, offsetMs: 0 } }, undefined));
  const st = EMPTY_EDIT.stages;
  assert.equal(settingsText(st, false), JSON.stringify({ v: 1, stages: st, flagsIn: false }));
  const kept = parseStoredSettings(settingsText(st, false, undefined, times))!;
  assert.ok(kept.ok && sameTimes(kept.value.times, times));
  const old = parseStoredSettings(settingsText(st, false))!;
  assert.ok(old.ok && !('times' in old.value));

  const file = (e: InlEditState) => sessionText({ saved: '', files: [], logs: [], edit: e, view: { source: null, pick: null } });
  const s = parseSession(file({ ...EMPTY_EDIT, times: { 'log:A': FIX } }));
  assert.ok(s.ok && sameTimes(s.value.edit.times, times));
  assert.ok(!file(EMPTY_EDIT).includes('times'));
  assert.equal(parseSession(file({ ...EMPTY_EDIT, times: { 'log:A': { factor: 0, offsetMs: 0 } } })).ok, false);
  assert.equal(parseSession(file({ ...EMPTY_EDIT, times: { 'log:A': { factor: 'x', offsetMs: 0 } } as never })).ok, false);

  assert.equal(linkHash({ stages: st, flagsIn: false }), linkHash({ stages: st, flagsIn: false, times: { a: { factor: 1, offsetMs: 0 } } }));
  const l = parseLinkHash(linkHash({ stages: st, flagsIn: false, times })!)!;
  assert.ok(l.ok);
  if (l.ok) {
    assert.deepEqual(Object.keys(l.value.times!), [logKey('log:A')], 'the link names no log');
    assert.deepEqual(timesFromLink(l.value, ['log:A', 'log:C'], { 'log:C': { factor: 2, offsetMs: 0 } }), { 'log:A': FIX, 'log:C': { factor: 2, offsetMs: 0 } });
    assert.equal(timesFromLink({ logs: { [logKey('log:C')]: { visits: [] } } }, ['log:C'], { 'log:C': FIX }), undefined);
  }
});

test('BL581: the messages carry the corrections, checked, and stay as they were without', () => {
  assert.equal(checkRequest({ v: 1, id: 1, type: 'group', edits: [] }).ok, true);
  assert.equal(checkRequest({ v: 1, id: 1, type: 'group', edits: [], times: { a: FIX } }).ok, true);
  assert.equal(checkRequest({ v: 1, id: 1, type: 'open', files: [], times: { a: FIX } }).ok, true);
  assert.equal(checkRequest({ v: 1, id: 1, type: 'group', edits: [], times: { a: { factor: 1000, offsetMs: 0 } } }).ok, false);
  assert.equal(checkRequest({ v: 1, id: 1, type: 'group', edits: [], times: { a: { factor: 1 } } }).ok, false);
  const core = new InlCore({ budgetMs: Infinity });
  const id = core.addParts([pairParts()[0]]).logs[0].id;
  const payload = core.group([], { [id]: FIX });
  const reply = checkReply({ v: 1, type: 'result', id: 1, stage: 'group', payload });
  assert.equal(reply.ok, true, 'why' in reply ? reply.why : '');
});

