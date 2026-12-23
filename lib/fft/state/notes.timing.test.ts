// U8d-1: the time limit of the FFT tool's notes check (./notesCheck.ts), run by `npm run test:timing` on a quiet PC
// and never by `npm test` or CI (T2, docs/testing/guide.md): a list of 100 000 notes is sanitised within 50 ms. That
// the loop reads only NOTES_MAX good entries, or 4 × NOTES_MAX bad ones, is counted in notes.test.ts.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { NOTES_MAX } from './notes';
import { sanitizeNotes } from './notesCheck';

describe('sanitizeNotes (U8d-1): time', () => {
  it('100 000 notes within 50 ms', () => {
    const raw = Array.from({ length: 100_000 }, (_, i) => ({ id: `n${i + 1}`, kind: 'textbox', tab: 'time', x: i + 1, y: 0, text: `t${i + 1}` }));
    const t0 = performance.now();
    const out = sanitizeNotes(raw, [])!;
    const ms = performance.now() - t0;
    assert.equal(out.length, NOTES_MAX);
    assert.ok(ms < 50, `${ms.toFixed(2)} ms`);
    console.log(`sanitizeNotes over 100 000 notes: ${ms.toFixed(2)} ms`);
  });
});
