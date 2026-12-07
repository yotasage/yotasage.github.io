import assert from 'node:assert/strict';
import test from 'node:test';
import { fixtureSpec, ownerPairSpec, synthLog, synthPair, synthPart } from '../synth';
import { InlCancelled, InlCore, InlError, stageKey, stableJson } from './core';
import { checkReply, checkRequest, type AnalysePayload, type InlSettingsV1, type LogsPayload, type StageName } from './protocol';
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

test('cache: a later stage change reruns only that stage and those after it', async () => {
  const { core, settings, logs } = await opened(Infinity);
  const [a, b] = logs.logs.map((l) => l.id);
  const first = await core.analyse(settings);
  assert.deepStrictEqual(runsOf(first), { read: 0, group: 2, select: 2, steps: 2, levels: 2, pairs: 1, linearity: 3 });
  const same = await core.analyse({ ...settings });
  assert.deepStrictEqual(runsOf(same), { read: 0, group: 0, select: 0, steps: 0, levels: 0, pairs: 0, linearity: 0 });
  assert.equal(same.logs[0].steps.value, first.logs[0].steps.value, 'the kept result itself');
  const line = await core.analyse({ ...settings, linearity: { line: 'best' } });
  assert.deepStrictEqual(runsOf(line), { read: 0, group: 0, select: 0, steps: 0, levels: 0, pairs: 0, linearity: 3 });
  assert.equal(line.logs[0].linearity.value!.linearity.settings.line, 'best');
  const lv = await core.analyse({ ...settings, linearity: { line: 'best' }, logs: { [a]: { levels: { allClasses: true } } } });
  assert.deepStrictEqual(runsOf(lv), { read: 0, group: 0, select: 0, steps: 0, levels: 1, pairs: 1, linearity: 2 });
  const st = await core.analyse({ ...settings, linearity: { line: 'best' }, logs: { [a]: { levels: { allClasses: true } }, [b]: { steps: { k: 9 } } } });
  assert.deepStrictEqual(runsOf(st), { read: 0, group: 0, select: 0, steps: 1, levels: 1, pairs: 1, linearity: 2 });
  const def = await core.analyse({ ...settings, defaults: { selection: { flagMask: 0 } }, linearity: { line: 'best' }, logs: { [a]: { levels: { allClasses: true } }, [b]: { steps: { k: 9 } } } });
  assert.deepStrictEqual(runsOf(def), { read: 0, group: 0, select: 2, steps: 2, levels: 2, pairs: 1, linearity: 3 });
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
