// The time limit of the serial monitor's regex trial, run by `npm run test:timing` on a quiet PC and never by
// `npm test` or CI (T2, docs/testing/guide.md): a pattern that runs away is stopped within 1 s of a 60 ms limit. That
// it is stopped by the limit, with the line it stalled on and a fresh worker for the next run, is in trial.test.ts.
import test from 'node:test';
import assert from 'node:assert/strict';

import type { TrialRequest } from './trial';
import { RegexTrial, type TrialWorkerLike } from './trialClient';

/** A worker stand-in that answers `begin` and the lines up to `hang`, then nothing (a runaway exec). */
function hangingWorker(hang: number): TrialWorkerLike & { terminated: boolean } {
  const w: TrialWorkerLike & { terminated: boolean } = {
    terminated: false,
    onmessage: null,
    onerror: null,
    postMessage(m) {
      const r = m as TrialRequest;
      setImmediate(() => {
        if (w.terminated) return;
        w.onmessage?.({ data: { type: 'begin', id: r.id } } as MessageEvent);
        for (let i = 0; i <= hang && !w.terminated; i++) w.onmessage?.({ data: i } as MessageEvent);
      });
    },
    terminate() {
      w.terminated = true;
    },
  };
  setImmediate(() => w.onmessage?.({ data: { type: 'ready' } } as MessageEvent));
  return w;
}

const LINES = Array.from({ length: 200 }, (_, i) => `t=${i} T=${(20 + (i % 7) / 10).toFixed(1)} H=${40 + (i % 5)}`);

test('trial: a runaway is stopped within 1 s of its 60 ms limit', async () => {
  // trialClient.ts unrefs its timeout timer; a ref'd interval keeps Node 22's loop alive while the test waits.
  const keep = setInterval(() => undefined, 1000);
  try {
    const t = new RegexTrial(() => hangingWorker(150));
    const t0 = performance.now();
    const r = await t.run('(a+)+$', '', LINES, { timeoutMs: 60 });
    const took = performance.now() - t0;
    assert.equal(r.kind, 'timeout');
    if (r.kind === 'timeout') assert.ok(r.ms >= 59 && took < 1000, `ms ${r.ms}, took ${took}`);
    t.dispose();
  } finally {
    clearInterval(keep);
  }
});
