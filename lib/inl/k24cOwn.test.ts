// Step K24c, BL256: Steps and Levels settings of a log's own (components/Inl/stageEdit.ts `OwnStages`): what goes to the
// core, what the core runs again, and the session file, kept settings, link and removed logs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { stageOf, withOwn } from '../../components/Inl/stageOps';
import { EMPTY_EDIT, settingsFor, type InlEditState } from '../../components/Inl/useInlSession';
import { linkHash, logKey, ownFromLink, parseLinkHash, parseSession, parseStoredSettings, sessionText } from './export/session';
import { twoDacs } from './k24cFixture';
import { settingsText } from './memory/prefs';
import { withoutRemoved } from './removed';
import { InlCore } from './worker/core';
import { checkSettings } from './worker/protocol';

function open() {
  const core = new InlCore({ budgetMs: Infinity });
  const logs = core.addParts(twoDacs().parts).logs;
  return { core, logs, id: Object.fromEntries(logs.map((l) => [l.name, l.id])) };
}

const AB = (id: Record<string, string>): InlEditState => ({ ...EMPTY_EDIT, pairs: [{ p: id.A, n: id.B }] });

test('BL256: with no settings of its own the message is as before; an own stage replaces the shared one whole', () => {
  const { logs, id } = open();
  const e: InlEditState = { ...AB(id), stages: { ...EMPTY_EDIT.stages, steps: { k: 7, w: 5 }, levels: { firstCode: 1 } } };
  const base = settingsFor(e, logs).settings;
  assert.deepEqual([base.defaults, base.logs], [{ steps: { k: 7, w: 5 }, levels: { firstCode: 1 } }, undefined]);
  // B's own: k 9 and an automatic window, though the shared window is typed.
  const s = settingsFor(withOwn(e, id.B, 'steps', { k: 9 }), logs).settings;
  assert.equal(checkSettings(s), null);
  assert.deepEqual(s.defaults, { levels: { firstCode: 1 } });
  assert.deepEqual(s.logs![id.B], { steps: { k: 9 } });
  for (const n of ['A', 'C', 'D']) assert.deepEqual(s.logs![id[n]], { steps: { k: 7, w: 5 } });
  assert.deepEqual([stageOf(withOwn(e, id.B, 'steps', { k: 9 }), id.B, 'steps'), stageOf(e, id.B, 'steps')], [{ k: 9 }, { k: 7, w: 5 }]);
});

test('BL256: a change of one log\'s own setting reruns that log and its pair only; a copy of the shared ones reruns nothing', async () => {
  const { core, logs, id } = open();
  const e = AB(id);
  const run = async (x: InlEditState) => (await core.analyse(settingsFor(x, logs).settings));
  const first = await run(e);
  const copy = await run(withOwn(e, id.B, 'steps', { ...e.stages.steps }));
  assert.deepEqual(['steps', 'levels', 'pairs', 'linearity'].map((s) => copy.stats.stages[s as 'steps'].runs), [0, 0, 0, 0], 'the copy');
  const own = await run(withOwn(e, id.B, 'steps', { k: 9 }));
  const n = own.pairs.length;
  assert.deepEqual(['select', 'steps', 'levels', 'pairs', 'linearity'].map((s) => own.stats.stages[s as 'steps'].runs), [0, 1, 1, 1, 2], 'B and A − B');
  assert.ok(n >= 1);
  const c = await run(withOwn(withOwn(e, id.B, 'steps', { k: 9 }), id.C, 'levels', { firstCode: 3 }));
  assert.deepEqual([c.stats.stages.steps.runs, c.stats.stages.levels.runs], [0, 1], 'C\'s levels alone');
  assert.equal(c.logs.find((l) => l.log === id.C)!.levels.value!.levels[0].code, 3);
  const back = await run(e);
  for (const l of back.logs) assert.equal(l.linearity.key, first.logs.find((q) => q.log === l.log)!.linearity.key, 'the shared settings give the first results\' keys');
  assert.deepEqual(back.logs.map((l) => l.linearity.value!.linearity.table), first.logs.map((l) => l.linearity.value!.linearity.table));
});

test('BL256: session, kept settings and link carry them; older ones read without; a removed log\'s go and come back', () => {
  const { id } = open();
  const e = withOwn(withOwn(AB(id), id.B, 'steps', { k: 9 }), id.A, 'levels', {});
  const text = sessionText({ saved: '', files: [], logs: [], edit: e, view: { source: null, pick: null } });
  const s = parseSession(text);
  assert.ok(s.ok);
  assert.deepEqual(s.value.edit.own, { [id.B]: { steps: { k: 9 } }, [id.A]: { levels: {} } });
  const old = JSON.parse(text) as { edit: Record<string, unknown> };
  delete old.edit.own;
  const o = parseSession(JSON.stringify(old));
  assert.ok(o.ok && !('own' in o.value.edit));
  old.edit.own = { x: { steps: { k: -1 } } };
  const bad = parseSession(JSON.stringify(old));
  assert.ok(!bad.ok && /own\["x"\]\.steps\.k/.test((bad as { why: string }).why));
  const kept = parseStoredSettings(settingsText(e.stages, false, undefined, undefined, e.own));
  assert.ok(kept?.ok);
  assert.deepEqual(kept.value.own, e.own);
  const link = parseLinkHash(linkHash({ stages: e.stages, flagsIn: false, own: e.own })!);
  assert.ok(link?.ok);
  assert.deepEqual(Object.keys(link.value.own!).sort(), [id.A, id.B].map(logKey).sort());
  assert.deepEqual(ownFromLink(link.value.own, [id.B, id.C]), { [id.B]: { steps: { k: 9 } } });
  assert.equal(linkHash({ stages: e.stages, flagsIn: false }), linkHash({ stages: e.stages, flagsIn: false, own: {} }), 'without any the link is as before');
  assert.deepEqual(withoutRemoved(e, [id.B]).own, { [id.A]: { levels: {} } });
  assert.equal('own' in withOwn(withOwn(e, id.B, 'steps', null), id.A, 'levels', null), false, 'the last one taken back leaves nothing');
});
