// K29 (BL825): a reference that holds for every log: which logs follow it, what goes to the core, one log that differs,
// and the edit kept by a session file and by a log taken out.
import assert from 'node:assert/strict';
import test from 'node:test';
import { applyLinks, EVERY, linkedLogs, linksOf, NO_LINKS, type LogLinks } from '../../components/Inl/links';
import { EMPTY_EDIT, settingsFor, type InlEditState } from '../../components/Inl/useInlSession';
import { parseSession, sessionText } from './export/session';
import { withoutRemoved } from './removed';
import { linkedFixtureParts, plainPart } from './synth';
import { InlCore } from './worker/core';
import type { InlSettingsV1 } from './worker/protocol';

const ids = new Set(['log:A', 'log:B', 'log:R', 'log:S']);
const ref = (log: string) => ({ log, mode: 'ratio' as const, offsetMs: 0 });
const every = { [EVERY]: { ...NO_LINKS, reference: ref('log:R') } };
const spec = (log: string) => ({ log, mode: 'ratio', match: 'interpolate', maxGapS: 'auto', clock: null });
const settings = (links: Record<string, LogLinks>, of: ReadonlySet<string> = ids) => {
  const s: InlSettingsV1 = { v: 1 };
  applyLinks(s, links, of);
  return s;
};

test('BL825: every log follows it but the reference itself, which is not analysed', () => {
  assert.deepEqual(settings(every), { v: 1, defaults: { reference: spec('log:R') }, only: ['log:A', 'log:B', 'log:S'] });
  assert.equal(linksOf(every, 'log:A').reference!.log, 'log:R');
  assert.equal(linksOf(every, 'log:R').reference, null);
  assert.deepEqual([...linkedLogs(every, ids)], [['log:R', { kind: 'reference', by: EVERY }]]);
  assert.deepEqual(settings(every, new Set(['log:A'])), { v: 1 }, 'its log is not open');
});

test('BL825: one log takes another reference, one takes none; the reference is analysed when no log follows it', () => {
  const links = { ...every, 'log:A': { ...NO_LINKS, reference: ref('log:S') }, 'log:B': { ...NO_LINKS, noRef: true as const } };
  const s = settings(links);
  assert.deepEqual(s.logs, { 'log:A': { reference: spec('log:S') }, 'log:B': { reference: null } });
  assert.deepEqual(s.only, ['log:A', 'log:B', 'log:R'], 'S is used by A; no log is left to use R');
  assert.equal(linksOf(links, 'log:B').reference, null);
  // A link to a log that is not open is not replaced by the shared one.
  assert.deepEqual(settings({ ...every, 'log:A': { ...NO_LINKS, reference: ref('log:gone') } }).logs, { 'log:A': { reference: null } });
  // A code log's own place holds, and it follows nothing.
  const codes = settings({ ...every, 'log:A': { ...NO_LINKS, codeLog: 'log:S' } });
  assert.deepEqual(codes.only, ['log:A', 'log:B']);
});

test('BL825: links without it give the settings they gave before', () => {
  const links = { 'log:A': { ...NO_LINKS, reference: ref('log:R') } };
  assert.deepEqual(settings(links), { v: 1, logs: { 'log:A': { reference: spec('log:R') } }, only: ['log:A', 'log:B', 'log:S'] });
});

test('BL825: kept by a session file and when another log is taken out; gone with its own log', () => {
  const edit = { ...EMPTY_EDIT, links: { ...every, 'log:B': { ...NO_LINKS, codeLog: 'log:S', noRef: true as const } } } as InlEditState;
  const back = parseSession(sessionText({ saved: '', files: [], logs: [], edit, view: { source: null, pick: null } }));
  assert.ok(back.ok);
  assert.deepEqual(back.value.edit.links, edit.links);
  const s = withoutRemoved(edit, ['log:S']).links!;
  assert.deepEqual(s, { ...every, 'log:B': { ...NO_LINKS, noRef: true } });
  assert.equal(withoutRemoved(edit, ['log:R']).links![EVERY].reference, null);
  assert.deepEqual(settings(withoutRemoved(edit, ['log:R']).links!, new Set(['log:A', 'log:B', 'log:S'])).defaults, undefined);
});

test('BL825: in the core each following log is on the reference, the one that takes none stays in volts', async () => {
  const [d, r] = linkedFixtureParts();
  const core = new InlCore({ budgetMs: Infinity });
  const logs = core.addParts([d, r, plainPart('E', d.tAbsMs!, d.values, 'DCV', 'V'), plainPart('F', d.tAbsMs!, d.values, 'DCV', 'V')]);
  const edit = { ...EMPTY_EDIT, dismissed: [], links: { ...every, 'log:F': { ...NO_LINKS, noRef: true as const } } } as InlEditState;
  const a = await core.analyse(settingsFor(edit, logs.logs).settings);
  assert.deepEqual(a.logs.map((l) => [l.log, !!l.reference]), [['log:D', true], ['log:E', true], ['log:F', false]]);
});
