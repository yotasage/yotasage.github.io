import assert from 'node:assert/strict';
import test from 'node:test';
import { fixtureSpec, ownerPairSpec, synthLog, synthPair, synthPart } from '../synth';
import { InlCancelled, InlCore, InlError, stageKey, stableJson } from './core';
import { checkReply, checkRequest, checkSettings, type AnalysePayload, type GroupEdit, type InlSettingsV1, type LogsPayload, type StageName } from './protocol';
import { serveCore } from './serve';

/** The owner-like pair as files (bytes), small enough for a test. */
function pairFiles() {
  const { p, n } = synthPair(ownerPairSpec({ codes: 16, dwell: 120, runs: 3, filesPerLog: 1 }));
  return [...p.files, ...n.files].map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text), lastModified: 1_700_000_000_000 }));
}

/** A copy without the timings (`ms`, `timings`, `stats`), which differ from run to run. */
function withoutTimes(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(withoutTimes);
  if (v === null || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) if (k !== 'ms' && k !== 'timings' && k !== 'stats') out[k] = withoutTimes(x);
  return out;
}

async function opened(budgetMs: number): Promise<{ core: InlCore; logs: LogsPayload; settings: InlSettingsV1 }> {
  const core = new InlCore({ budgetMs });
  const logs = await core.open(pairFiles());
  assert.equal(logs.logs.length, 2, 'two logs');
  assert.equal(logs.failed.length, 0);
  const [a, b] = logs.logs;
  return { core, logs, settings: { v: 1, pairs: [{ p: a.id, n: b.id }] } };
}

const runsOf = (p: AnalysePayload): Record<StageName, number> =>
  Object.fromEntries(Object.entries(p.stats.stages).map(([k, s]) => [k, s.runs])) as Record<StageName, number>;

test('keys: equal settings give equal keys whatever their order, a changed setting another key', () => {
  assert.equal(stableJson({ b: 1, a: [Infinity, -Infinity, null] }), '{"a":["Infinity","-Infinity",null],"b":1}');
  assert.equal(stageKey('steps', ['x'], { k: 8, w: 'auto' }), stageKey('steps', ['x'], { w: 'auto', k: 8 }));
  assert.notEqual(stageKey('steps', ['x'], { k: 8 }), stageKey('steps', ['x'], { k: 9 }));
  assert.notEqual(stageKey('steps', ['x'], { k: 8 }), stageKey('steps', ['y'], { k: 8 }));
  assert.match(stageKey('levels', [], {}), /^levels\.[0-9a-f]{28}$/);
});

test('sliced: the same results run in one go and in slices of one step', async () => {
  const whole = await opened(Infinity);
  const sliced = await opened(0);
  const progress: number[] = [];
  const r1 = await whole.core.analyse(whole.settings);
  const r2 = await sliced.core.analyse(sliced.settings, { onProgress: (p) => progress.push(p.share) });
  assert.deepStrictEqual(withoutTimes(r2), withoutTimes(r1));
  assert.equal(r1.stats.slices, 1, 'one slice without a budget');
  assert.ok(r2.stats.slices > 20, `many slices (${r2.stats.slices})`);
  assert.ok(progress.length > 5, 'progress reported');
  for (let i = 1; i < progress.length; i++) assert.ok(progress[i] >= progress[i - 1], 'the share never goes back');
  assert.equal(r1.logs.length, 2);
  assert.equal(r1.pairs.length, 1);
  assert.ok(r1.logs[0].levels.value!.levels.length === 16, '16 levels');
  assert.ok(r1.pairs[0].linearity.value!.linearity.matched !== null, 'the matched differential');
  assert.ok(r1.logs[0].linearity.value!.bitWeights.combined !== null, 'bit weights');
  // L13a: the architecture view comes with the linearity stage (Allan curves for logs, none for the differential).
  const arch = r1.logs[0].linearity.value!.arch;
  assert.ok(arch.carries.groups.length > 0 && arch.allan !== null && arch.allan.codes.length > 0 && arch.hints.length > 0, 'architecture view');
  assert.equal(r1.pairs[0].linearity.value!.arch!.allan, null);
  assert.ok(r1.pairs[0].linearity.value!.arch!.poly.fits.length === 2, 'polynomial INL of the differential');
});

test('cancel: stops at the next pause, keeps nothing half done, and the next request completes', async () => {
  const { core, settings } = await opened(0);
  const signal = { aborted: false };
  let after = 0;
  await assert.rejects(
    core.analyse(settings, {
      signal,
      onProgress: (p) => {
        if (signal.aborted) after++;
        if (p.stage === 'steps') signal.aborted = true;
      },
    }),
    InlCancelled,
  );
  assert.ok(after <= 1, `at most one report after the cancel (${after})`);
  assert.equal(core.runs.steps, 0, 'no steps result kept');
  const r = await core.analyse(settings);
  assert.equal(r.stats.stages.steps.runs, 2);
  assert.equal(r.pairs.length, 1);
});

test('K4 (BL248): a cancel during the linearity stage stops at its next pause, keeps no linearity result, and the next request reruns only that stage', async () => {
  const { core, settings } = await opened(0);
  const signal = { aborted: false };
  let after = 0;
  let seen = 0;
  await assert.rejects(
    core.analyse(settings, {
      signal,
      onProgress: (p) => {
        if (signal.aborted) after++;
        if (p.stage === 'linearity' && ++seen === 1) signal.aborted = true;
      },
    }),
    InlCancelled,
  );
  assert.ok(after <= 1, `at most one report after the cancel (${after})`);
  assert.equal(core.runs.linearity, 0, 'no linearity result kept');
  assert.equal(core.runs.levels, 1, 'the first log\'s stages before it are kept');
  const r = await core.analyse(settings);
  assert.deepEqual([r.stats.stages.steps.hits, r.stats.stages.levels.runs, r.stats.stages.pairs.runs, r.stats.stages.linearity.runs], [1, 1, 1, 3]);
  // The stage is sliced throughout: many steps, none of them the old one-call kind.
  assert.ok(r.stats.stages.linearity.steps >= 40, `linearity in many steps (${r.stats.stages.linearity.steps})`);
});

test('cache: a later stage change reruns only that stage and those after it', async () => {
  const { core, settings, logs } = await opened(Infinity);
  const [a, b] = logs.logs.map((l) => l.id);
  const first = await core.analyse(settings);
  assert.deepStrictEqual(runsOf(first), { read: 0, group: 2, select: 2, reference: 0, steps: 2, visits: 0, levels: 2, pairs: 1, linearity: 3 });
  const same = await core.analyse({ ...settings });
  assert.deepStrictEqual(runsOf(same), { read: 0, group: 0, select: 0, reference: 0, steps: 0, visits: 0, levels: 0, pairs: 0, linearity: 0 });
  assert.equal(same.logs[0].steps.value, first.logs[0].steps.value, 'the kept result itself');
  const line = await core.analyse({ ...settings, linearity: { line: 'best' } });
  assert.deepStrictEqual(runsOf(line), { read: 0, group: 0, select: 0, reference: 0, steps: 0, visits: 0, levels: 0, pairs: 0, linearity: 3 });
  assert.equal(line.logs[0].linearity.value!.linearity.settings.line, 'best');
  const lv = await core.analyse({ ...settings, linearity: { line: 'best' }, logs: { [a]: { levels: { allClasses: true } } } });
  assert.deepStrictEqual(runsOf(lv), { read: 0, group: 0, select: 0, reference: 0, steps: 0, visits: 0, levels: 1, pairs: 1, linearity: 2 });
  const st = await core.analyse({ ...settings, linearity: { line: 'best' }, logs: { [a]: { levels: { allClasses: true } }, [b]: { steps: { k: 9 } } } });
  assert.deepStrictEqual(runsOf(st), { read: 0, group: 0, select: 0, reference: 0, steps: 1, visits: 0, levels: 1, pairs: 1, linearity: 2 });
  const def = await core.analyse({ ...settings, defaults: { selection: { flagMask: 0 } }, linearity: { line: 'best' }, logs: { [a]: { levels: { allClasses: true } }, [b]: { steps: { k: 9 } } } });
  assert.deepStrictEqual(runsOf(def), { read: 0, group: 0, select: 2, reference: 0, steps: 2, visits: 0, levels: 2, pairs: 1, linearity: 3 });
  // The same files again are not read again.
  const again = await core.open(pairFiles());
  assert.equal(again.stats.stages.read.runs, 0);
  assert.equal(again.stats.stages.read.hits, 2);
});

test('logs: synthetic parts, one log alone, grouping edits and closing', async () => {
  const core = new InlCore({ budgetMs: Infinity });
  const { truth } = synthLog({ ...fixtureSpec('nonmono'), noText: true });
  const logs = core.addParts([synthPart(truth)]);
  assert.equal(logs.logs.length, 1);
  const id = logs.logs[0].id;
  const r = await core.analyse({ v: 1, only: [id], levels: undefined } as InlSettingsV1);
  assert.equal(r.logs.length, 1);
  assert.ok(r.logs[0].levels.value!.levels.length >= 60);
  assert.throws(() => core.group([{ kind: 'join', logs: ['log:nope', id] }]), (e: unknown) => e instanceof InlError && e.code === 'unknown-log');
  assert.equal(core.currentLogs().length, 1, 'a failed edit changes nothing');
  await assert.rejects(core.analyse({ v: 1, only: ['log:nope'] }), (e: unknown) => e instanceof InlError && e.code === 'unknown-log');
  const closed = core.close(null);
  assert.equal(closed.logs.length, 0);
  await assert.rejects(core.analyse({ v: 1 }), (e: unknown) => e instanceof InlError && e.code === 'no-data');
});

test('W3 (D59): remove edits take parts out after the other edits, keep them held until close, and undo byte for byte', async () => {
  const { p, n } = synthPair(ownerPairSpec({ codes: 8, dwell: 60, runs: 1, filesPerLog: 3 }));
  const files = [...p.files, ...n.files].map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text), lastModified: 1_700_000_000_000 }));
  const core = new InlCore({ budgetMs: Infinity, now: () => 0 });
  const opened = await core.open(files);
  assert.equal(opened.logs.length, 2);
  assert.deepEqual(opened.removed, []);
  const [a, b] = opened.logs;
  assert.equal(a.parts.length, 3);
  const ok = (x: LogsPayload) => assert.ok(!('why' in checkReply({ v: 1, type: 'result', id: 1, stage: 'group', payload: x })), 'the reply passes the check');
  // A split and a join first: the remove goes after them, whatever its place in the list.
  const edits = (): GroupEdit[] => [{ kind: 'split', log: a.id, at: a.parts[1] }, { kind: 'join', logs: [a.id, `${a.id} (2)`] }];
  const before = core.group(edits());
  assert.deepEqual(before.logs.map((l) => l.parts), opened.logs.map((l) => l.parts));
  // A joined log's middle part.
  const mid = core.group([{ kind: 'remove', parts: [a.parts[1]] }, ...edits()]);
  ok(mid);
  assert.deepEqual(mid.logs.map((l) => [l.id, l.parts]), [[a.id, [a.parts[0], a.parts[2]]], [b.id, b.parts]]);
  assert.equal(mid.logs[0].n, a.n - opened.parts.find((q) => q.id === a.parts[1])!.n);
  assert.equal(mid.parts.length, 6, 'the removed part stays held');
  assert.deepEqual(mid.removed, []);
  // Undo (the list without the remove) gives the same payload byte for byte.
  const undone = core.group(edits());
  assert.equal(JSON.stringify(undone), JSON.stringify(before));
  // One part, then a whole log: B is gone, A analyses alone, and a pair naming B is refused until it is left out.
  const one = core.group([{ kind: 'remove', parts: [b.parts[0]] }]);
  assert.deepEqual(one.logs.map((l) => l.parts.length), [3, 2]);
  const whole = core.group([{ kind: 'remove', parts: b.parts.slice() }]);
  ok(whole);
  assert.deepEqual(whole.logs.map((l) => l.id), [a.id]);
  assert.deepEqual(whole.removed, [b.id]);
  await assert.rejects(core.analyse({ v: 1, pairs: [{ p: a.id, n: b.id }] }), (e: unknown) => e instanceof InlError && e.code === 'unknown-log');
  const alone = await core.analyse({ v: 1 });
  assert.deepEqual([alone.logs.map((l) => l.log), alone.pairs.length], [[a.id], 0], 'unpaired');
  const paired = core.group([]);
  assert.equal(JSON.stringify(paired), JSON.stringify(core.group([])), 'undo again');
  assert.deepEqual(paired.logs.map((l) => l.id), [a.id, b.id]);
  assert.equal((await core.analyse({ v: 1, pairs: [{ p: a.id, n: b.id }] })).pairs.length, 1, 'paired again at once');
  // A remove naming a part that is not open fails the request and changes nothing.
  core.group([{ kind: 'remove', parts: [b.parts[0]] }]);
  assert.throws(() => core.group([{ kind: 'remove', parts: ['nope:1:'] }]), (e: unknown) => e instanceof InlError && e.code === 'unknown-part');
  assert.deepEqual(core.currentLogs().map((l) => l.parts.length), [3, 2], 'a failed edit changes nothing');
  // K4 (BL463): closing a removed log's parts frees them at once; its remove edit goes with them (the page drops it from
  // its base when no undo entry can bring the log back) and the kept log's results stay.
  const gone = core.group([{ kind: 'remove', parts: b.parts.slice() }]);
  assert.deepEqual([gone.parts.length, gone.removed], [6, [b.id]]);
  await core.analyse({ v: 1 });
  const freed = core.close(b.parts);
  ok(freed);
  assert.deepEqual([freed.parts.length, freed.logs.map((l) => l.id), freed.removed], [3, [a.id], []]);
  const again = await core.analyse({ v: 1 });
  assert.deepEqual([again.stats.stages.steps.runs, again.stats.stages.linearity.runs], [0, 0], 'A is not analysed again');
  assert.throws(() => core.group([{ kind: 'remove', parts: b.parts.slice() }]), (e: unknown) => e instanceof InlError && e.code === 'unknown-part');
  // Close all frees the removed parts too.
  const closed = core.close(null);
  assert.deepEqual([closed.parts.length, closed.logs.length, closed.removed], [0, 0, []]);
});

test('W5d (D65, BL472): the files opened again after every log was removed group as two logs; Undo before and after', async () => {
  const { p, n } = synthPair(ownerPairSpec({ codes: 8, dwell: 60, runs: 1, filesPerLog: 3 }));
  const files = (lastModified: number) => [...p.files, ...n.files].map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text), lastModified }));
  const core = new InlCore({ budgetMs: Infinity, now: () => 0 });
  const opened = await core.open(files(1_700_000_000_000));
  const [a, b] = opened.logs;
  const ok = (x: LogsPayload) => assert.ok(!('why' in checkReply({ v: 1, type: 'result', id: 1, stage: 'group', payload: x })), 'the reply passes the check');
  const held = () => core.currentLogs().flatMap((l) => l.parts);
  // As the page makes them: each remove names the other parts held then (the removed ones stay held).
  const removeA: GroupEdit = { kind: 'remove', parts: a.parts.slice(), open: b.parts.slice() };
  const removeB: GroupEdit = { kind: 'remove', parts: b.parts.slice(), open: a.parts.slice() };
  assert.ok(!('why' in checkRequest({ v: 1, id: 1, type: 'group', edits: [removeA, removeB] })), 'the request with `open` passes the check');
  assert.ok('why' in checkRequest({ v: 1, id: 1, type: 'group', edits: [{ ...removeA, open: [1] } as unknown as GroupEdit] }), 'a wrong `open` is refused');
  // Remove then Undo with nothing opened between: the same payload byte for byte.
  const before = core.group([]);
  assert.deepEqual(core.group([removeA]).logs.map((l) => l.id), [b.id]);
  assert.equal(JSON.stringify(core.group([])), JSON.stringify(before));
  const none = core.group([removeA, removeB]);
  assert.deepEqual([none.logs.length, none.removed], [0, [a.id, b.id]]);
  // The same files again (new ids): two logs of three files, named next to the removed ones, with the same numbers.
  const again = await core.open(files(1_700_000_000_001));
  ok(again);
  assert.deepEqual(again.logs.map((l) => [l.name, l.parts.length]), [[`${a.name} (2)`, 3], [`${b.name} (2)`, 3]]);
  assert.deepEqual(again.logs.map((l) => [l.n, l.startMs, l.endMs]), opened.logs.map((l) => [l.n, l.startMs, l.endMs]));
  assert.deepEqual(again.removed, [a.id, b.id]);
  assert.deepEqual(held().filter((id) => opened.parts.some((q) => q.id === id)), [], 'no removed part in a log shown');
  const shown = (x: LogsPayload) => JSON.stringify([x.parts, x.logs, x.removed]);
  assert.equal(shown(core.group([removeA, removeB])), shown(again), 'the same edits sent again (strict) change nothing');
  // Undo of a remove after the reopening: every part back, grouped as if all were opened together; no throw.
  const undoB = core.group([removeA]);
  ok(undoB);
  assert.deepEqual(undoB.removed, [a.id]);
  assert.deepEqual(undoB.logs.filter((l) => l.parts.some((id) => b.parts.includes(id))).length > 0, true, "B's files are back");
  const undoAll = core.group([]);
  ok(undoAll);
  assert.deepEqual([undoAll.removed, undoAll.logs.flatMap((l) => l.parts).length], [[], 12]);
  // Redo brings the reopened grouping back exactly.
  assert.equal(shown(core.group([removeA, removeB])), shown(again));
});

test('overview (L6b): the view of the group stage, kept for the analysis; checked requests and replies; served during an analysis', async () => {
  const core = new InlCore({ budgetMs: Infinity });
  const { truth } = synthLog({ ...fixtureSpec('nonmono'), noText: true });
  const id = core.addParts([synthPart(truth)]).logs[0].id;
  const from = truth.tMeterMs[truth.loggedFrom];
  const to = truth.tMeterMs[truth.n - 1] + 1;
  const o = core.overview({ fromMs: from, toMs: to, width: 500, lanes: [{ log: id, clock: null }] });
  assert.equal(o.lanes[0].kind, 'envelope');
  assert.equal(o.lanes[0].readings, truth.n - truth.loggedFrom);
  const r = await core.analyse({ v: 1, only: [id] });
  assert.equal(r.stats.stages.group.hits, 1, 'the analysis found the view the overview joined');
  assert.throws(() => core.overview({ fromMs: 0, toMs: 1, width: 10, lanes: [{ log: 'log:nope', clock: null }] }), (e: unknown) => e instanceof InlError && e.code === 'unknown-log');
  const req = { v: 1, id: 3, type: 'overview', fromMs: from, toMs: to, width: 500, lanes: [{ log: id, clock: null }] };
  assert.equal(checkRequest(req).ok, true);
  assert.equal(checkRequest({ ...req, width: 0 }).ok, false);
  assert.equal(checkRequest({ ...req, lanes: [{ log: id }] }).ok, false);
  assert.equal(checkRequest({ v: 1, id: 4, type: 'fixture', name: '5M' }).ok, false);
  assert.equal(checkReply({ v: 1, type: 'result', id: 3, stage: 'overview', payload: o }).ok, true);
  assert.equal(checkReply({ v: 1, type: 'result', id: 3, stage: 'overview', payload: { lanes: [{ ...o.lanes[0], min: Array.from(o.lanes[0].min) }] } }).ok, false);
  // Through serve.ts: an overview asked while an analysis runs is answered before the analysis ends.
  const order: string[] = [];
  const port = { onmessage: null as ((ev: { data: unknown }) => void) | null, postMessage: (m: unknown) => {
    const x = m as { type: string; stage?: string };
    if (x.type === 'result') order.push(x.stage!);
  } };
  const served = serveCore(port, { budgetMs: 1 });
  served.addParts([synthPart(synthLog(fixtureSpec('1M')).truth)]);
  const big = served.currentLogs()[0].id;
  port.onmessage!({ data: { v: 1, id: 1, type: 'analyse', settings: { v: 1 } } });
  await new Promise((res) => setTimeout(res, 5));
  port.onmessage!({ data: { v: 1, id: 2, type: 'overview', fromMs: 0, toMs: 1e13, width: 300, lanes: [{ log: big, clock: null }] } });
  assert.deepEqual(order, ['overview'], 'answered at once');
  port.onmessage!({ data: { v: 1, id: 5, type: 'cancel', target: 1 } });
});

test('visit edits (L7b): exclude, split and merge rerun from the visits stage, keyed by time so they survive a steps rerun', async () => {
  const { core, settings, logs } = await opened(Infinity);
  const [a] = logs.logs.map((l) => l.id);
  const first = await core.analyse(settings);
  const base = first.logs[0];
  const vs = base.steps.value!.visits;
  const lv = base.levels.value!;
  const i = lv.visits.findIndex((x, k) => x.role === 'run' && k > 4 && vs[k].n > 20);
  assert.ok(i > 0, 'a visit in a run');
  const v = vs[i];
  const mid = (v.startMs + v.endMs) / 2;
  const level = lv.visits[i].level;
  const usedBefore = lv.levels[level].used;
  const withEdits = (visits: Array<{ kind: 'exclude' | 'split' | 'merge'; atMs: number }>, extra: Record<string, unknown> = {}): InlSettingsV1 =>
    ({ ...settings, logs: { [a]: { visits, ...extra } } });

  const ex = await core.analyse(withEdits([{ kind: 'exclude', atMs: mid }]));
  assert.deepStrictEqual(runsOf(ex), { read: 0, group: 0, select: 0, reference: 0, steps: 0, visits: 1, levels: 1, pairs: 1, linearity: 2 });
  const exSteps = ex.logs[0].steps.value!;
  assert.equal(exSteps.visits.length, vs.length);
  assert.deepStrictEqual(exSteps.visitEdits, { applied: 1, missed: 0 });
  assert.notEqual(ex.logs[0].steps.key, base.steps.key, 'the edited result has its own key');
  const exLv = ex.logs[0].levels.value!;
  assert.equal(exLv.visits[i].role, 'excluded');
  const code = lv.levels[level].code;
  const after = exLv.levels.find((q) => q.code === code)!;
  assert.ok(!after.visits.includes(i) && after.used < usedBefore, `code ${code} used ${usedBefore} → ${after.used}`);
  assert.equal(base.steps.value!.visits[i].quality & 128, 0, 'the kept steps result is not changed');
  const pair = ex.pairs[0].pair.value!;
  assert.ok(!pair.pairs.some((q) => q.p === i), 'the excluded visit is not paired');

  const split = await core.analyse(withEdits([{ kind: 'split', atMs: mid }]));
  assert.deepStrictEqual(runsOf(split), { read: 0, group: 0, select: 0, reference: 0, steps: 0, visits: 1, levels: 1, pairs: 1, linearity: 2 });
  const sv = split.logs[0].steps.value!;
  assert.equal(sv.visits.length, vs.length + 1);
  assert.equal(sv.visits[i].start, v.start);
  assert.equal(sv.visits[i + 1].end, v.end);
  assert.ok(sv.visits[i].n > 0 && sv.visits[i + 1].n > 0);
  assert.equal(sv.segments.filter((s) => s.kind === 'visit').length, sv.visits.length);
  assert.ok(sv.segments.every((s) => s.visit < 0 || sv.visits[s.visit].start === s.start));

  const merged = await core.analyse(withEdits([{ kind: 'split', atMs: mid }, { kind: 'merge', atMs: (v.startMs + mid) / 2 }]));
  const mv = merged.logs[0].steps.value!;
  assert.equal(mv.visits.length, vs.length, 'split then merged: the visit count again');
  assert.equal(mv.visits[i].start, v.start);
  assert.equal(mv.visits[i].end, v.end);
  assert.ok(Math.abs(mv.visits[i].mean - v.mean) < 1e-12, 'the same readings, the same mean');
  const join = await core.analyse(withEdits([{ kind: 'merge', atMs: mid }]));
  assert.equal(join.logs[0].steps.value!.visits.length, vs.length - 1);

  // A steps rerun (another k) finds the same visits by time; an edit off every visit is counted as missed.
  const k9 = await core.analyse(withEdits([{ kind: 'exclude', atMs: mid }, { kind: 'exclude', atMs: -1e15 }], { steps: { k: 9 } }));
  assert.deepStrictEqual(runsOf(k9), { read: 0, group: 0, select: 0, reference: 0, steps: 1, visits: 1, levels: 1, pairs: 1, linearity: 2 });
  assert.deepStrictEqual(k9.logs[0].steps.value!.visitEdits, { applied: 1, missed: 1 });
  const j = k9.logs[0].steps.value!.visits.findIndex((q) => q.startMs <= mid && q.endMs >= mid);
  assert.equal(k9.logs[0].levels.value!.visits[j].role, 'excluded');

  // No edits: no visits stage, the steps key itself.
  const none = await core.analyse(settings);
  assert.equal(none.stats.stages.visits.runs, 0);
  assert.equal(none.logs[0].steps.key, base.steps.key);

  assert.equal(checkSettings(withEdits([{ kind: 'split', atMs: 1 }])), null);
  assert.match(checkSettings({ v: 1, logs: { [a]: { visits: [{ kind: 'cut', atMs: 1 }] } } }) ?? '', /kind/);
  assert.match(checkSettings({ v: 1, logs: { [a]: { visits: [{ kind: 'split', atMs: Infinity }] } } }) ?? '', /atMs/);
});

test('L9b: every part read from a file carries the SHA-256 of its bytes (as Node computes it), and the reply passes the check', async () => {
  const { createHash } = await import('node:crypto');
  const files = pairFiles();
  const core = new InlCore({ budgetMs: 50 });
  const logs = await core.open(files);
  assert.equal(logs.parts.length, files.length);
  for (const f of files) {
    const part = logs.parts.find((p) => p.fileName === f.name);
    const bytes = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data as ArrayBuffer);
    assert.equal(part?.sha256, createHash('sha256').update(bytes).digest('hex'), f.name);
  }
  assert.equal(checkReply({ v: 1, type: 'result', id: 1, stage: 'open', payload: logs }).ok, true);
});

test('L12a: the drift model runs in the linearity stage; a reference log turns a log into V − Vref and must cover it', async () => {
  const { p, n } = synthPair(ownerPairSpec({ codes: 16, dwell: 120, runs: 3, filesPerLog: 1 }));
  const hold = (startMs: number, readings: number) => synthLog({
    name: 'R', seed: 5, startMs, intervalMs: 1000, dac: { codes: 2, zeroV: 0, lsbV: 1 }, steps: [{ kind: 'hold', v: 2, readings }], noise: { whiteV: 0, ppm: 0, flickerV: 0 },
  });
  const files = (r: ReturnType<typeof hold>) => [...p.files, ...n.files, ...r.files].map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text), lastModified: 1_700_000_000_000 }));
  const core = new InlCore({ budgetMs: Infinity });
  const logs = (await core.open(files(hold(p.truth.startMs - 60_000, p.truth.n + 120)))).logs;
  assert.equal(logs.length, 3);
  const [a, b, r] = logs.map((l) => l.id);
  const plain = await core.analyse({ v: 1, only: [a, b], pairs: [{ p: a, n: b }] });
  const d = plain.logs[0].linearity.value!.drift!;
  assert.ok(d && d.records > 0 && d.linearity.table.levels.length === 16, 'a drift model per log');
  assert.ok(plain.pairs[0].linearity.value!.drift, 'and on the matched differential');
  assert.equal(plain.logs[0].reference, null);
  const ref = { log: r, mode: 'difference' as const, match: 'interpolate' as const, clock: null, maxGapS: 'auto' as const };
  const withRef = await core.analyse({ v: 1, only: [a], logs: { [a]: { reference: ref } } });
  assert.ok(withRef.logs[0].reference!.matched > 0);
  assert.equal(withRef.stats.stages.reference.runs, 1);
  const lv = (x: AnalysePayload) => x.logs[0].linearity.value!.linearity.table.levels;
  lv(withRef).forEach((l, i) => assert.ok(Math.abs(l.value - (lv(plain)[i].value - 2)) < 1e-9, `code ${l.code}`));
  // A reference that starts an hour late does not cover the log: no results, and why (K30; k30Reference.test.ts).
  const core2 = new InlCore({ budgetMs: Infinity });
  const logs2 = (await core2.open(files(hold(p.truth.startMs + 3_600_000, p.truth.n)))).logs;
  const late = await core2.analyse({ v: 1, only: [logs2[0].id], logs: { [logs2[0].id]: { reference: { ...ref, log: logs2[2].id } } } });
  assert.equal(late.logs.length, 0);
  assert.deepEqual(late.leftOut!.map((q) => [q.log, q.ref, q.why]), [[logs2[0].id, logs2[2].id, 'uncovered']]);
});
