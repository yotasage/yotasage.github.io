// K29 (BL823): a session opened on other logs: what is missing, what still opens, what is asked, and the chosen links.
import assert from 'node:assert/strict';
import test from 'node:test';
import { EVERY, NO_LINKS, type LogLinks } from '../../../components/Inl/links';
import { EMPTY_EDIT, type InlEditState } from '../../../components/Inl/useInlSession';
import { en } from '../../ui/i18n/inlLater4';
import { nb } from '../../ui/i18n/inlLater4Nb';
import { missingFiles, type SessionV1 } from './session';
import { hostNow, linkKey, linksChosen, ownChosen, sessionLinksLost, takeOvers } from './sessionLinks';

const part = (n: string) => ({ id: `${n}.csv:9:0`, fileName: `${n}.csv`, bytes: 9 });
const REF = { log: 'log:R', mode: 'difference' as const, offsetMs: 5000, fit: true, match: 'nearest' as const, maxGapS: 7 };
const LINKS: Record<string, LogLinks> = { 'log:D': { reference: REF, codeLog: 'log:C', auxiliary: 'log:T', codeClock: { offsetMs: 9 }, auxClock: { offsetMs: 4, fit: true } } };
const session = (names: string[], edit: Partial<InlEditState>): SessionV1 => ({
  kind: 'inl-dnl-session', v: 1, saved: '', files: names.map((n) => ({ name: `${n}.csv`, bytes: 9 })),
  logs: names.map((n) => ({ id: `log:${n}`, name: n, parts: [`${n}.csv:9:0`] })), edit: { ...EMPTY_EDIT, ...edit } as InlEditState, view: { source: 'log:D', pick: 3 },
} as unknown as SessionV1);
const on = (s: SessionV1, names: string[]) => {
  const parts = names.map(part);
  return sessionLinksLost(s, missingFiles(s, parts as never), names.map((n) => ({ id: `log:${n}`, name: n })), parts);
};

test('BL823: every file open: the session as it is, no question', () => {
  const s = session(['D', 'R', 'C', 'T'], { links: LINKS });
  const f = on(s, ['D', 'R', 'C', 'T']);
  assert.equal(f.session, s);
  assert.deepEqual(f.ask, { hosts: [], links: [], own: [] });
});

test('BL823: only linked logs missing: the rest opens, each lost link is asked and none is made', () => {
  const s = session(['D', 'R', 'C', 'T'], { links: LINKS, names: { 'log:R': 'Vref' }, edits: [{ kind: 'remove', parts: ['R.csv:9:0'] }, { kind: 'split', log: 'log:D', at: 'D.csv:9:0' }, { kind: 'join', logs: ['log:D', 'log:R'] }] as never });
  const f = on(s, ['D', 'T', 'X']);
  assert.ok(f.onlyLinks);
  assert.deepEqual(f.files, ['R.csv', 'C.csv']);
  assert.deepEqual(f.ask.links.map((l) => [l.of.name, l.kind, l.was.name, l.open]), [['D', 'reference', 'Vref', false], ['D', 'codeLog', 'C', false]]);
  assert.deepEqual(f.session.edit.links, { 'log:D': { reference: null, codeLog: null, auxiliary: 'log:T', auxClock: { offsetMs: 4, fit: true } } });
  assert.deepEqual(f.session.edit.edits, [{ kind: 'split', log: 'log:D', at: 'D.csv:9:0' }]);
  assert.deepEqual(f.session.view, { source: 'log:D', pick: 3 });
  const open = new Set(['log:D', 'log:T', 'log:X']);
  assert.equal(linksChosen(f.session.edit.links, f.ask, { hosts: {}, links: {} }, open), null, 'nothing chosen');
  const [r, c] = f.ask.links.map(linkKey);
  // Its use stays, the typed offset was the other log's; a log is not linked to itself.
  assert.deepEqual(linksChosen(f.session.edit.links, f.ask, { hosts: {}, links: { [r]: 'log:X', [c]: 'log:D' } }, open), {
    'log:D': { reference: { ...REF, log: 'log:X', offsetMs: 0 }, codeLog: null, auxiliary: 'log:T', auxClock: { offsetMs: 4, fit: true } },
  });
  assert.equal(linksChosen(undefined, f.ask, { hosts: {}, links: { [r]: 'log:gone' } }, open), null, 'closed since');
  // The log itself opened later: linked as it was.
  assert.deepEqual(linksChosen({}, f.ask, { hosts: {}, links: { [r]: 'log:R', [c]: 'log:C' } }, new Set([...open, 'log:R', 'log:C'])), { 'log:D': { ...NO_LINKS, reference: REF, codeLog: 'log:C', codeClock: { offsetMs: 9 } } });
});

test('BL823: an analysed log missing: not only links; its place is asked first, then its links', () => {
  const s = session(['D', 'R', 'C', 'T'], { links: LINKS, selections: { 'log:D': { fromMs: 1, toMs: 2, exclusions: [] } } });
  const f = on(s, ['E', 'R', 'Q']);
  assert.equal(f.onlyLinks, false);
  assert.deepEqual(f.ask.hosts, [{ id: 'log:D', name: 'D' }]);
  assert.deepEqual(f.ask.links.map((l) => [l.kind, l.open]), [['reference', true], ['codeLog', false], ['auxiliary', false]]);
  assert.deepEqual(f.session.edit.links, {});
  assert.deepEqual(f.session.edit.selections, {}, 'its range is of its own readings');
  assert.deepEqual(f.session.view, { source: null, pick: null });
  const open = new Set(['log:E', 'log:R', 'log:Q']);
  const [r, c, t] = f.ask.links.map(linkKey);
  assert.equal(hostNow(f.ask, f.ask.links[0], { hosts: {}, links: {} }), null);
  assert.equal(linksChosen({}, f.ask, { hosts: {}, links: { [r]: 'log:R' } }, open), null, 'no log in its place, no link');
  assert.deepEqual(linksChosen({}, f.ask, { hosts: { 'log:D': 'log:E' }, links: { [r]: 'log:R', [t]: 'log:Q' } }, open), {
    'log:E': { ...NO_LINKS, reference: REF, auxiliary: 'log:Q', auxClock: { offsetMs: 0, fit: true } },
  });
  assert.ok(c);
});

test('BL823: a log known by its content under another name goes by that name', () => {
  const f = on(session(['D', 'T'], { links: { 'log:D': { ...NO_LINKS, reference: { ...REF, log: 'log:Q' }, auxiliary: 'log:T' } } }), ['E', 'Q']);
  assert.deepEqual(f.ask.links.map((l) => [l.was.name, l.open]), [['Q', true], ['T', false]]);
});

test('BL823: a linked log that is also in a pair, and a file of no log, are needed; the reference of every log is asked once', () => {
  assert.equal(on(session(['D', 'N', 'R'], { links: { 'log:D': { ...NO_LINKS, auxiliary: 'log:N' } }, pairs: [{ p: 'log:D', n: 'log:N' }] as never }), ['D', 'R']).onlyLinks, false);
  const s = session(['D', 'R'], { links: { [EVERY]: { ...NO_LINKS, reference: REF } } });
  s.files.push({ name: 'other.csv', bytes: 1 } as never);
  assert.equal(on(s, ['D']).onlyLinks, false);
  s.files.pop();
  const f = on(s, ['D', 'E', 'S']);
  assert.ok(f.onlyLinks);
  assert.deepEqual(f.ask.links.map((l) => [l.of.id, l.kind]), [[EVERY, 'reference']]);
  const made = linksChosen(f.session.edit.links, f.ask, { hosts: {}, links: { [linkKey(f.ask.links[0])]: 'log:S' } }, new Set(['log:D', 'log:E', 'log:S']))!;
  assert.equal(made[EVERY].reference!.log, 'log:S');
  assert.deepEqual(Object.keys(en).filter((k) => k.startsWith('inl.ask.')), Object.keys(nb).filter((k) => k.startsWith('inl.ask.')));
});

test("K32: a log chosen in a missing log's place takes over its own Steps and Levels settings, not over its own", () => {
  const own = { 'log:D': { steps: { k: 9 }, levels: { firstCode: 3 } }, 'log:T': { steps: { k: 5 } }, 'log:E': { steps: { k: 7 } } } as InlEditState['own'];
  const f = on(session(['D', 'T', 'E'], { links: { 'log:D': { ...NO_LINKS, auxiliary: 'log:T' } }, own }), ['E', 'Q']);
  assert.deepEqual(f.ask.own.map((o) => o.of.name), ['D', 'T']);
  assert.deepEqual(f.session.edit.own, { 'log:E': own!['log:E'] }, 'nothing is taken over before it is chosen');
  const open = new Set(['log:E', 'log:Q']);
  const [t] = f.ask.links.map(linkKey);
  const e = f.session.edit;
  assert.equal(ownChosen(e, f.ask, { hosts: {}, links: { [t]: 'log:Q' } }, open), null, 'a link whose log has no place gives nothing');
  const a = { hosts: { 'log:D': 'log:E' }, links: { [t]: 'log:Q' } };
  assert.deepEqual(takeOvers(e.own, f.ask, a, open).map((q) => [q.from.name, q.to, q.stage, q.taken, q.on]), [
    ['D', 'log:E', 'steps', true, false], ['D', 'log:E', 'levels', false, true], ['T', 'log:Q', 'steps', false, true],
  ]);
  assert.deepEqual(ownChosen(e, f.ask, a, open)!.own, { 'log:E': { steps: { k: 7 }, levels: { firstCode: 3 } }, 'log:Q': { steps: { k: 5 } } });
  // Said otherwise by the visitor, each stage on its own.
  const said = { ...a, own: { 'log:D|log:E|steps': true, 'log:D|log:E|levels': false, 'log:T|log:Q|steps': false } };
  assert.deepEqual(ownChosen(e, f.ask, said, open)!.own, { 'log:E': { steps: { k: 9 } } });
  // The same log in both places: the first one's settings stay.
  const both = ownChosen(e, f.ask, { hosts: { 'log:D': 'log:Q' }, links: {} }, open)!;
  assert.deepEqual(both.own!['log:Q'], own!['log:D']);
});

test('K32: a missing log with settings of its own and no link is asked for; one with neither is not', () => {
  const own = { 'log:D': { levels: { firstCode: 3 } } } as InlEditState['own'];
  const f = on(session(['D', 'F'], { own }), ['E', 'Q']);
  assert.deepEqual(f.ask, { hosts: [{ id: 'log:D', name: 'D' }], links: [], own: [{ of: { id: 'log:D', name: 'D' }, stages: own!['log:D'] }] });
  assert.deepEqual(ownChosen(f.session.edit, f.ask, { hosts: { 'log:D': 'log:D' }, links: {} }, new Set(['log:D']))!.own, own, 'opened later: its own settings again');
});
