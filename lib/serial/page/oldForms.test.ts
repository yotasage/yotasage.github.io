// U2a (D360): sessions, links and the kept loggers written by HEAD f1a4ff0e (a single `capture` per logger) read the
// same as they did then, with the capture as a list of one; what is written now uses the list and reads back stable.
import test from 'node:test';
import assert from 'node:assert/strict';

import type { LegacyLoggerSpec, LoggerSpec } from '../../logging/logger';
import { readLoggers, writeLoggers } from '../../logging/page/loggers';
import { decodeLink, encodeLink, withLink } from './link';
import { OLD_FORMS } from './oldFormsFixture';
import { readSession, writeSession } from './session';

/** A spec as HEAD read it, in the list form. */
function asList(s: LegacyLoggerSpec): LoggerSpec {
  const { capture, ...rest } = s;
  return capture ? { ...rest, captures: [capture] } : rest;
}
const old = (list: readonly unknown[]) => (list as LegacyLoggerSpec[]).map(asList);
const noSingle = (text: string) => assert.ok(!text.includes('"capture"'), 'nothing is written with a single capture');

test('old forms: the kept loggers read the same, with each capture as a list of one', () => {
  assert.ok(OLD_FORMS.kept.includes('"capture"'), 'the fixture holds the old form');
  const read = readLoggers(OLD_FORMS.kept);
  assert.equal(read.length, 10);
  assert.deepEqual(read.map((e) => e.spec), old(OLD_FORMS.readKept));
  const single = (OLD_FORMS.readKept as readonly object[]).filter((x) => 'capture' in x).length;
  assert.ok(single >= 5, `${single} loggers with a capture`);
  assert.equal(read.filter((e) => e.spec.captures?.length === 1).length, single);
  const again = writeLoggers(read);
  noSingle(again);
  assert.deepEqual(readLoggers(again), read);
  assert.equal(writeLoggers(readLoggers(again)), again, 'the new form is stable');
});

test('old forms: a session file reads the same and its new form is stable', () => {
  const r = readSession(OLD_FORMS.session);
  assert.ok(r.session, r.error ?? '');
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.session.loggers.map((l) => l.spec), old(OLD_FORMS.readSess));
  const text = writeSession(r.session, 1765000000000);
  noSingle(text);
  const back = readSession(text).session!;
  assert.deepEqual(back, r.session);
  assert.equal(writeSession(back, 1765000000000), text);
});

test('old forms: links read the same and their new form is stable', async () => {
  for (const [value, want] of [[OLD_FORMS.link, OLD_FORMS.readLink], [OLD_FORMS.linkPico, OLD_FORMS.readLinkPico]] as const) {
    const d = await decodeLink(withLink('', value));
    assert.ok(d.setup, d.error ?? '');
    assert.deepEqual(d.problems, []);
    assert.deepEqual(d.setup.loggers, old(want));
    const enc = await encodeLink(d.setup);
    assert.ok(enc.value);
    const d2 = await decodeLink(withLink('', enc.value));
    assert.deepEqual(d2.setup, d.setup);
    assert.equal((await encodeLink(d2.setup!)).value, enc.value);
  }
});
