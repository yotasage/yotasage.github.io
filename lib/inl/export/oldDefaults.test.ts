// Step K31 (oldDefaults.ts): a session or a settings link made before the defaults changed keeps the old ones, one made
// now follows the new ones, a choice that is named is kept either way, and the settings a browser keeps get the new ones.
import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_EDIT } from '../../../components/Inl/useInlSession';
import { EMPTY_STAGES, type DriftEdit } from '../../../components/Inl/stageEdit';
import { linkHash, parseLinkHash, parseSession, parseStoredSettings, sessionText } from './session';

const drift = (runChange?: DriftEdit['runChange']): DriftEdit => ({ use: true, offsetDegree: null, gainDegree: null, ...(runChange ? { runChange } : {}) });
const text = (d?: DriftEdit): string =>
  sessionText({ saved: '', files: [], logs: [], edit: { ...EMPTY_EDIT, stages: { ...EMPTY_STAGES, ...(d ? { drift: d } : {}) } }, view: { source: null, pick: null } });
/** The same file as the page wrote it before K31. */
const old = (s: string): string => {
  const { defaults, ...rest } = JSON.parse(s);
  assert.equal(defaults, 2);
  return JSON.stringify(rest);
};
const session = (s: string) => {
  const r = parseSession(s);
  if (!r.ok) throw new Error('why' in r ? r.why : '');
  return r.value.edit;
};
const oldLink = (hash: string): string => {
  const { d, ...rest } = JSON.parse(Buffer.from(hash.slice(5), 'base64url').toString('utf8'));
  assert.equal(d, 2);
  return `#inl=${Buffer.from(JSON.stringify(rest)).toString('base64url')}`;
};
const link = (hash: string) => {
  const r = parseLinkHash(hash);
  if (!r?.ok) throw new Error('refused');
  return r.value;
};

test('K31: a session keeps the change per run it was made with', () => {
  assert.equal(session(text()).stages.drift?.runChange, undefined, 'today: automatic');
  assert.equal(session(text(drift('none'))).stages.drift?.runChange, 'none');
  assert.equal(session(old(text())).stages.drift?.runChange, 'none', 'before, without a drift entry');
  assert.deepEqual(session(old(text(drift()))).stages.drift, drift('none'), 'before, with one');
  assert.equal(session(old(text(drift('bits')))).stages.drift?.runChange, 'bits', 'a choice named is kept');
  const auto = old(text(drift())).replace('"gainDegree":null', '"gainDegree":null,"runChange":"auto"');
  assert.equal(session(auto).stages.drift?.runChange, undefined, 'automatic named before is the default now');
  assert.equal(session(text(session(old(text())).stages.drift)).stages.drift?.runChange, 'none', 'and saved again it stays');
});

test('K31: so does a settings link, and the settings kept in the browser follow the new default', () => {
  const hash = (d?: DriftEdit) => linkHash({ stages: { ...EMPTY_STAGES, ...(d ? { drift: d } : {}) }, flagsIn: false })!;
  assert.equal(link(hash()).stages.drift?.runChange, undefined);
  assert.equal(link(oldLink(hash())).stages.drift?.runChange, 'none');
  assert.equal(link(oldLink(hash(drift('bits')))).stages.drift?.runChange, 'bits');
  const kept = parseStoredSettings(JSON.stringify({ v: 1, stages: { ...EMPTY_STAGES, drift: drift() }, flagsIn: false }));
  assert.ok(kept?.ok && kept.value.stages.drift?.runChange === undefined);
});

test('K31: a broken file is refused as before', () => {
  for (const edit of [{ stages: 3 }, { stages: { drift: 'x' } }, 7]) assert.equal(parseSession(JSON.stringify({ kind: 'inl-dnl-session', v: 1, edit })).ok, false);
});
