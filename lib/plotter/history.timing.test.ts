// The time limit of the plotter's undo stack (B2a), run by `npm run test:timing` on a quiet PC and never by
// `npm test` or CI (T2, docs/testing/guide.md): 3000 seeded random sessions of up to 30 actions, each replayed, undone
// to the start and redone to the end, within 10 s (a reducer that copies the document at every step, or a stack that
// grows with the session, would take far longer). What each action may do to the stack is in history.test.ts.
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomSteps, rng, startFigure } from './historyTestKit';
import { activeFigure, createSession, reduceSession } from './session';
import { timedMessage, timedRetry } from './worker/timingTest';

test('3000 random sessions replayed, undone and redone within 10 s', async (t) => {
  // Judged on up to three runs (F55, worker/timingTest.ts).
  const res = await timedRetry(
    () => {
      const t0 = Date.now();
      const r = rng(20261204);
      let entries = 0;
      for (let run = 0; run < 3000; run++) {
        let s = createSession(startFigure());
        for (const a of randomSteps(r, 1 + Math.floor(r() * 30)).actions) s = reduceSession(s, a);
        const count = activeFigure(s).history.past.length;
        entries += count;
        for (let k = 0; k < count; k++) s = reduceSession(s, { type: 'undo' });
        assert.equal(activeFigure(s).history.past.length, 0, `run ${run}: every entry undone`);
        for (let k = 0; k < count; k++) s = reduceSession(s, { type: 'redo' });
        assert.equal(activeFigure(s).history.past.length, count, `run ${run}: every entry redone`);
      }
      return { ms: Date.now() - t0, entries };
    },
    ({ ms }) => [ms >= 10000 && `the sessions took ${ms} ms`]
  );
  assert.deepEqual(res.problems, [], timedMessage('session property', res));
  assert.ok(res.value.entries > 3000, `entries ${res.value.entries}`);
  t.diagnostic(`${res.value.entries} undo entries over 3000 sessions in ${res.value.ms} ms${res.runs > 1 ? ` (${res.report})` : ''}`);
});
