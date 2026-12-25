// Step L1 of docs/inl-dnl/milestones.md: files → parts → logs. Names into stems and numbers; HMC8012 text through the
// site's reader into parts with absolute times across midnight and flags; grouping by D5 (A0, A1, B0; out-of-order
// names; a gap of more than a day; an overlap; no date; a name without a number); a synthetic log split into three
// files read through streamWaveform and joined back sample for sample across midnight; grouping edits; gaps; clocks.
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseHmcLog } from '../waveforms/hmcLog';
import type { GroupEdit } from './worker/protocol';
import { alignedTimes, applyEdits, clockTime, groupHeld, groupParts, isPcClockPart, joinLog, joinLogs, logGaps, movePart, nameParts, partFromDataset, readPart, removeParts, splitLog, utcOffsetMinutes, viewSummary } from './logs';
import { hmcText, ownerPairSpec, synthLog, synthPair, type SynthLogSpec } from './synth';
import type { Part } from './types';

const partOf = (name: string, text: string): Part => partFromDataset(parseHmcLog(text, name), { fileName: name, bytes: text.length, lastModified: null });

/** A short HMC8012 text from given stamps. */
function hmc(startMs: number, count: number, opts: { v0?: number; noDate?: boolean; stepMs?: number; flagAt?: number[] } = {}): string {
  const values = Float64Array.from({ length: count }, (_, k) => (opts.v0 ?? -1) + k * 1e-3);
  const timesMs = Float64Array.from({ length: count }, (_, k) => startMs + k * (opts.stepMs ?? 1000));
  const flags = new Uint8Array(count);
  for (const k of opts.flagAt ?? []) flags[k] = 1;
  return hmcText({ values, timesMs, flags, flagNames: ['Overrange'], noDate: opts.noDate });
}

const at = (d: number, h: number, m: number, s = 0, ms = 0) => new Date(2026, 11, d, h, m, s, ms).getTime();

test('file names give a stem and a trailing number (D5)', () => {
  assert.deepEqual(nameParts('A0.CSV'), { base: 'A0', stem: 'A', index: 0 });
  assert.deepEqual(nameParts('C:\\logs\\B12.csv'), { base: 'B12', stem: 'B', index: 12 });
  assert.deepEqual(nameParts('log_003.txt'), { base: 'log_003', stem: 'log_', index: 3 });
  assert.deepEqual(nameParts('A.csv'), { base: 'A', stem: 'A', index: null });
});

test('an HMC8012 text becomes a part: absolute times across midnight, flags, counts', () => {
  const t0 = at(6, 23, 59, 57, 997);
  const p = partOf('A0.CSV', hmc(t0, 6, { flagAt: [1, 4] }));
  assert.equal(p.values.length, 6);
  assert.equal(p.channel, 'DCV');
  assert.equal(p.unit, 'V');
  assert.ok(p.tAbsMs);
  for (let k = 0; k < 6; k++) assert.equal(p.tAbsMs[k], t0 + k * 1000, `time ${k}`);
  assert.equal(p.startMs, t0);
  assert.equal(p.endMs, t0 + 5000);
  assert.equal(new Date(p.endMs as number).getDate(), 7, 'the last reading is on the next day');
  assert.deepEqual(p.flagNames, ['Overrange']);
  assert.deepEqual([...p.flags], [0, 1, 0, 0, 1, 0]);
  assert.equal(p.flagged, 2);
  assert.equal(p.intervalS, 1);
  assert.equal(p.values[3], -0.997);
  assert.equal(p.stem, 'A');
  assert.equal(p.index, 0);
  assert.match(p.source.instrument ?? '', /HMC8012/);
  assert.equal(p.source.header['Actual Count'], '6');
  assert.throws(() => partFromDataset(parseHmcLog(hmc(t0, 3), 'x.csv'), { fileName: 'x.csv', bytes: 1, lastModified: null }, 'ACV'), /ACV/);
});

test('A0, A1 and B0 group into logs A and B; the reasons are kept', () => {
  const { p, n } = synthPair(ownerPairSpec({ codes: 16, dwell: 20, runs: 2 }));
  const files = [...p.files, n.files[0]];
  const parts = files.map((f) => partOf(f.name, f.text)).reverse();
  const logs = groupParts(parts);
  assert.deepEqual(logs.map((l) => l.name), ['A', 'B']);
  const a = logs[0];
  assert.deepEqual(a.parts.map((id) => id.split(':')[0]), ['A0.CSV', 'A1.CSV']);
  assert.equal(a.reasons[0].kind, 'first');
  const r1 = a.reasons[1];
  assert.ok(r1.kind === 'continues' && !r1.outOfNameOrder && r1.gapMs > 0 && r1.gapMs < 2000);
  assert.deepEqual(logs[1].parts.map((id) => id.split(':')[0]), ['B0.CSV']);
  const view = joinLog(a, parts);
  assert.equal(view.n, p.truth.n);
  assert.equal(viewSummary(view).flagged, Array.from(p.truth.flags).filter((f) => f).length);
});

test('out-of-order names join in time order and say so', () => {
  const t0 = at(5, 10, 0);
  const early = partOf('A1.CSV', hmc(t0, 10));
  const late = partOf('A0.CSV', hmc(t0 + 10_000, 10));
  const [log] = groupParts([late, early]);
  assert.deepEqual(log.parts, [early.id, late.id]);
  const r = log.reasons[1];
  assert.ok(r.kind === 'continues' && r.outOfNameOrder && r.gapMs === 1000);
  const view = joinLog(log, [late, early]);
  for (let i = 1; i < view.n; i++) assert.equal(view.tMs[i] - view.tMs[i - 1], 1000);
});

test('a gap of more than a day or an overlap starts a new log; a name without a number is its own log', () => {
  const t0 = at(1, 12, 0);
  const a0 = partOf('A0.CSV', hmc(t0, 10));
  const a1 = partOf('A1.CSV', hmc(t0 + 2 * 86_400_000, 10));
  const a2 = partOf('A2.CSV', hmc(t0 + 2 * 86_400_000 + 5000, 10));
  const solo = partOf('A.csv', hmc(t0 + 3 * 86_400_000, 10));
  const logs = groupParts([a2, solo, a1, a0]);
  assert.deepEqual(logs.map((l) => l.name), ['A', 'A (2)', 'A (3)', 'A (4)']);
  const byPart = new Map(logs.flatMap((l) => l.parts.map((id) => [id, l] as const)));
  assert.equal(byPart.get(a0.id), logs[0]);
  assert.equal(byPart.get(a1.id)?.reasons[0].kind, 'gap');
  assert.equal(byPart.get(a2.id)?.reasons[0].kind, 'overlap');
  assert.equal(byPart.get(solo.id)?.parts.length, 1);
  assert.equal(byPart.get(solo.id)?.reasons[0].kind, 'first');
});

test('parts without a date join end to end in the order of their numbers', () => {
  const t0 = at(5, 10, 0);
  const p1 = partOf('A1.CSV', hmc(t0, 5, { noDate: true }));
  const p0 = partOf('A0.CSV', hmc(t0 + 3_600_000, 4, { noDate: true }));
  assert.equal(p0.tAbsMs, null);
  const [log] = groupParts([p1, p0]);
  assert.deepEqual(log.parts, [p0.id, p1.id]);
  assert.deepEqual(log.reasons.map((r) => r.kind), ['no-time', 'no-time']);
  const view = joinLog(log, [p0, p1]);
  assert.equal(view.timed, false);
  assert.deepEqual([...view.tMs], [0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000]);
  assert.deepEqual([...view.partStarts], [0, 4]);
  assert.equal(view.values[4], -1);
});

test('a synthetic log split into three files joins back sample for sample across midnight (streamed read)', async () => {
  const spec: SynthLogSpec = {
    name: 'A', seed: 11, startMs: at(6, 23, 50, 0, 250), intervalMs: 1000, files: 3,
    dac: { codes: 8, zeroV: -1, lsbV: 0.25, randomLsb: 0.01, seed: 3 },
    noise: { whiteV: 1e-6, ppm: 50, flickerV: 1e-6 }, transitional: 0.2, edgeFlag: { prob: 0.3, text: 'Clipped' },
    steps: [{ kind: 'hold', v: -0.5, readings: 30, flag: 'Overrange' }, { kind: 'run', dir: 1, dwell: 100 }, { kind: 'run', dir: -1, dwell: 100 }],
  };
  const s = synthLog(spec);
  assert.equal(s.files.length, 3);
  const enc = new TextEncoder();
  const parts = await Promise.all(s.files.map((f) => readPart({ name: f.name, data: enc.encode(f.text), lastModified: 1 })));
  const logs = groupParts(parts);
  assert.equal(logs.length, 1);
  const view = joinLog(logs[0], parts);
  const t = s.truth;
  assert.equal(view.n, t.n);
  assert.deepEqual([...view.partStarts], t.files.map((f) => f.from));
  for (let i = 0; i < t.n; i++) {
    if (view.values[i] !== t.values[i] || view.tMs[i] !== t.tMeterMs[i]) assert.fail(`sample ${i}: ${view.values[i]} at ${view.tMs[i]}, expected ${t.values[i]} at ${t.tMeterMs[i]}`);
    const want = t.flags[i] ? t.flagNames.filter((_, b) => t.flags[i] & (1 << b)) : [];
    const got = view.flags[i] ? view.flagNames.filter((_, b) => view.flags[i] & (1 << b)) : [];
    if (want.join() !== got.join()) assert.fail(`flags of sample ${i}: ${got} against ${want}`);
  }
  assert.ok(new Date(view.tMs[view.n - 1]).getDate() !== new Date(view.tMs[0]).getDate(), 'the log crosses midnight');
  const gaps = logGaps(view);
  assert.deepEqual(gaps.map((g) => [g.at, g.kind]), [[t.files[1].from, 'part'], [t.files[2].from, 'part']]);
});

test('grouping edits: move a part out and back, split, join', () => {
  const t0 = at(5, 8, 0);
  const ps = [0, 1, 2].map((k) => partOf(`A${k}.CSV`, hmc(t0 + k * 20_000, 10)));
  const b = partOf('B0.CSV', hmc(t0, 10));
  let logs = groupParts([...ps, b]);
  assert.deepEqual(logs.map((l) => l.parts.length), [3, 1]);
  logs = movePart(logs, ps[1].id, null, [...ps, b]);
  assert.deepEqual(logs.map((l) => l.name), ['A', 'B', 'A (2)']);
  assert.deepEqual(logs[0].parts, [ps[0].id, ps[2].id]);
  logs = movePart(logs, ps[1].id, 'log:A', [...ps, b]);
  assert.deepEqual(logs.map((l) => l.name), ['A', 'B']);
  assert.deepEqual(logs[0].parts, ps.map((p) => p.id), 'back in time order');
  assert.ok(logs[0].reasons.some((r) => r.kind === 'edited' && r.part === ps[1].id));
  logs = splitLog(logs, 'log:A', ps[2].id);
  assert.deepEqual(logs.map((l) => [l.name, l.parts.length]), [['A', 2], ['A (2)', 1], ['B', 1]]);
  logs = joinLogs(logs, ['log:A', 'log:A (2)'], [...ps, b]);
  assert.deepEqual(logs.map((l) => [l.name, l.parts.length]), [['A', 3], ['B', 1]]);
  const view = joinLog(logs[0], [...ps, b]);
  assert.equal(view.n, 30);
  assert.deepEqual(logGaps(view).map((g) => g.kind), ['part', 'part']);
});

test("W3 (D59): removing one part, a whole log and a joined log's middle part; removes go after the other edits", () => {
  const t0 = at(5, 8, 0);
  const ps = [0, 1, 2].map((k) => partOf(`A${k}.CSV`, hmc(t0 + k * 20_000, 10)));
  const b = partOf('B0.CSV', hmc(t0, 10));
  const all = [...ps, b];
  const map = new Map(all.map((p) => [p.id, p]));
  const base = groupParts(all);
  // One part of a log: the log keeps its id, name and clock and is joined again from the rest.
  let logs = removeParts(base, [ps[1].id]);
  assert.deepEqual(logs.map((l) => [l.id, l.parts]), [['log:A', [ps[0].id, ps[2].id]], ['log:B', [b.id]]]);
  assert.deepEqual(logs[0].reasons.map((r) => r.kind), ['first', 'edited'], 'the part that continued the removed one is marked edited');
  const view = joinLog(logs[0], all);
  assert.equal(view.n, 20);
  assert.deepEqual(logGaps(view).map((g) => g.kind), ['part']);
  // A whole log is gone; untouched logs are the same objects.
  logs = removeParts(base, [b.id]);
  assert.deepEqual(logs.map((l) => l.id), ['log:A']);
  assert.equal(logs[0], base[0]);
  // A joined log's middle part: A split at A1 and A2, then joined back, then A1 removed (removes go last whatever their place).
  const r = applyEdits(base, [{ kind: 'remove', parts: [ps[1].id] }, { kind: 'split', log: 'log:A', at: ps[1].id }, { kind: 'join', logs: ['log:A', 'log:A (2)'] }], map);
  assert.equal(r.bad, null);
  assert.equal(r.kept.length, 3);
  assert.deepEqual(r.logs.map((l) => [l.id, l.parts]), [['log:A', [ps[0].id, ps[2].id]], ['log:B', [b.id]]]);
  assert.deepEqual(r.removed, []);
  const whole = applyEdits(base, [{ kind: 'remove', parts: [b.id] }, { kind: 'remove', parts: ps.map((p) => p.id) }], map);
  assert.deepEqual(whole.logs, []);
  assert.deepEqual(whole.removed, ['log:A', 'log:B']);
  // Without the remove the grouping is the automatic one again.
  assert.deepEqual(applyEdits(base, [], map).logs, base);
  // A remove naming a part that is not held is skipped and reported (the core refuses it), the other edits stay.
  const bad = applyEdits(base, [{ kind: 'split', log: 'log:A', at: ps[2].id }, { kind: 'remove', parts: ['nope:1:'] }, { kind: 'join', logs: ['log:nope', 'log:A'] }], map);
  assert.deepEqual(bad.bad, { code: 'unknown-part', why: 'No part nope:1: is open.' }, "the first problem in the list's order");
  assert.equal(bad.kept.length, 1);
  assert.deepEqual(bad.logs.map((l) => l.name), ['A', 'A (2)', 'B']);
});

test('W5d (D65, BL472): files opened after a remove group as if the removed parts were not open', () => {
  const t0 = at(5, 8, 0);
  const open = (lastModified: number) => ['A0', 'A1', 'B0', 'B1'].map((n) => partFromDataset(parseHmcLog(hmc(t0 + Number(n[1]) * 20_000, 10), `${n}.CSV`), { fileName: `${n}.CSV`, bytes: 1, lastModified }));
  const old = open(1);
  const again = open(2);
  const ids = (ps: Part[]) => ps.map((p) => p.id);
  const [a0, a1, b0, b1] = ids(old);
  const all = [...old, ...again];
  const map = new Map(all.map((p) => [p.id, p]));
  const removeA: GroupEdit = { kind: 'remove', parts: [a0, a1], open: [b0, b1] };
  const removeB: GroupEdit = { kind: 'remove', parts: [b0, b1], open: [a0, a1] }; // the core still holds A's parts
  // Nothing opened since: exactly W3's grouping.
  const oldMap = new Map(old.map((p) => [p.id, p]));
  assert.deepEqual(groupHeld(old, [removeA, removeB], oldMap), applyEdits(groupParts(old), [removeA, removeB], oldMap));
  assert.deepEqual(groupHeld(old, [removeA], oldMap).logs.map((l) => l.id), ['log:B']);
  // Every log removed, then the example again: two logs of two files under the next free names, A and B listed removed.
  const r = groupHeld(all, [removeA, removeB], map);
  assert.deepEqual(r.logs.map((l) => [l.id, l.parts]), [['log:A (2)', ids(again).slice(0, 2)], ['log:B (2)', ids(again).slice(2)]]);
  assert.deepEqual(r.logs.map((l) => l.reasons.map((x) => x.kind)), [['first', 'continues'], ['first', 'continues']]);
  assert.deepEqual([r.removed, r.kept.length, r.bad], [['log:A', 'log:B'], 2, null]);
  // Before the fix: A (2), A (3), B (2), B (3) of one file each.
  assert.deepEqual(applyEdits(groupParts(all), [removeA, removeB], map).logs.map((l) => l.parts.length), [1, 1, 1, 1]);
  // Undo of the removes after the reopening: every part back, grouped as if all were opened together.
  assert.deepEqual(groupHeld(all, [], map).logs, groupParts(all));
  assert.deepEqual(groupHeld(all, [removeA], map).logs.map((l) => [l.name, l.parts.length]), [['A (2)', 2], ['B', 1], ['B (2)', 2], ['B (3)', 1]]);
  // Edits naming a removed log (a split before the remove) still apply: no problem reported.
  const split: GroupEdit = { kind: 'split', log: 'log:A', at: a1 };
  const s2 = groupHeld(all, [split, { kind: 'remove', parts: [a0, a1], open: [b0, b1] }, removeB], map);
  assert.deepEqual([s2.bad, s2.logs.map((l) => l.name), s2.removed], [null, ['A (3)', 'B (2)'], ['log:A', 'log:A (2)', 'log:B']]);
  // A file opened after a partial remove keeps W3's rule: the log keeps its id and takes the new file.
  const a2 = partFromDataset(parseHmcLog(hmc(t0 + 40_000, 10), 'A2.CSV'), { fileName: 'A2.CSV', bytes: 1, lastModified: 3 });
  const p3 = [...old, a2];
  const m3 = new Map(p3.map((p) => [p.id, p]));
  const partial = groupHeld(p3, [{ kind: 'remove', parts: [a1], open: [a0, b0, b1] }], m3);
  assert.deepEqual(partial.logs.map((l) => [l.id, l.parts]), [['log:A', [a0, a2.id]], ['log:B', [b0, b1]]]);
  // After a whole log's remove the file that continues it is a log of its own, never log:A (whose settings the edit keeps).
  const whole = groupHeld(p3, [removeA], m3);
  assert.deepEqual([whole.logs.map((l) => [l.id, l.parts]), whole.removed], [[['log:A (2)', [a2.id]], ['log:B', [b0, b1]]], ['log:A']]);
  // A remove without `open` (W3's, older sessions) groups as before.
  const plain: GroupEdit[] = [{ kind: 'remove', parts: [a0, a1] }, { kind: 'remove', parts: [b0, b1] }];
  assert.deepEqual(groupHeld(all, plain, map), applyEdits(groupParts(all), plain, map));
});

test('a time gap inside a part is found; clock corrections apply for display only (D19)', () => {
  const t0 = at(5, 8, 0);
  const text = hmc(t0, 10);
  const lines = text.split('\n');
  // Readings 5… stamped one minute later: a gap without a new file.
  const shifted = lines.map((l, k) => (k >= lines.length - 5 ? l.replace(/08:00:(\d\d)/, (_, s) => `08:01:${s}`) : l)).join('\n');
  const p = partOf('A0.CSV', shifted);
  const [log] = groupParts([p]);
  const view = joinLog(log, [p]);
  assert.deepEqual(logGaps(view).map((g) => [g.at, g.kind, g.toMs - g.fromMs]), [[5, 'time', 61_000]]);
  const clock = { offsetMs: -28_973_000, ratePpm: 2, refMs: null, auto: false };
  const al = alignedTimes(view, clock);
  assert.equal(al[0], view.tMs[0] - 28_973_000);
  assert.equal(al[9], clockTime(view.tMs[9], clock, view.tMs[0]));
  assert.ok(Math.abs(al[9] - (view.tMs[9] - 28_973_000 + 2e-6 * (view.tMs[9] - view.tMs[0]))) < 1e-6);
  assert.equal(view.tMs[0], t0, 'the view keeps its own times');
  assert.equal(alignedTimes(view, { offsetMs: 0, ratePpm: 0, refMs: null, auto: true }), view.tMs);
});

test('K3, BL877: Instrument control\'s own files are recognised by their header as stamped by the PC clock, with the UTC offset', () => {
  const pc = (text: string, by: string, off: string | null) =>
    text.replace('#Mode;Unlimited\r\n', `#Mode;Unlimited\r\n#Logged By;${by}\r\n${off === null ? '' : `#UTC Offset;${off}\r\n`}`);
  const t0 = at(17, 13, 25, 39, 351);
  const a = partOf('HMC8012_029970603_5.CSV', pc(hmc(t0, 10), 'Instrument control, FETC? polled, PC clock', '+01:00'));
  const b = partOf('HMC8012_029970603_6.CSV', pc(hmc(t0 + 10_000, 10), 'Instrument control, MEAS polled, PC clock', '+01:00'));
  const meter = partOf('A8.CSV', hmc(t0, 10));
  assert.equal(a.source.header['Logged By'], 'Instrument control, FETC? polled, PC clock');
  assert.ok(isPcClockPart(a) && isPcClockPart(b) && !isPcClockPart(meter));
  const view = (ps: Part[]) => joinLog(groupParts(ps)[0], ps);
  assert.deepEqual(view([a]).pcClock, { utcOffsetMin: 60 });
  assert.deepEqual(view([a, b]).pcClock, { utcOffsetMin: 60 }, 'two parts of one log');
  assert.equal(view([meter]).pcClock, null, 'a meter\'s own log keeps the vote');
  const summer = partOf('HMC8012_029970603_7.CSV', pc(hmc(t0 + 20_000, 10), 'Instrument control, FETC? polled, PC clock', '+02:00'));
  assert.deepEqual(view([a, summer]).pcClock, { utcOffsetMin: null }, 'parts that differ in offset: the offset is not known');
  assert.deepEqual(view([partOf('HMC8012_1_1.CSV', pc(hmc(t0, 10), 'Instrument control, FETC? polled, PC clock', null))]).pcClock, { utcOffsetMin: null });
  assert.deepEqual(['+01:00', '-05:30', '+0545', 'UTC+2', '−03:00', '+19:00', 'x', ''].map(utcOffsetMinutes), [60, -330, 345, 120, -180, null, null, null]);
});
