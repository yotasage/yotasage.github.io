import assert from 'node:assert/strict';
import test from 'node:test';
import { fixtureSpec, ownerPairSpec, synthLog, synthPair, synthPart } from '../synth';
import { InlCancelled, InlCore, InlError, stageKey, stableJson } from './core';
import type { AnalysePayload, InlSettingsV1, LogsPayload, StageName } from './protocol';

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
