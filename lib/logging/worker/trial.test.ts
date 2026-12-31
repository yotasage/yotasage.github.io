import test from 'node:test';
import assert from 'node:assert/strict';

import { runTrial, serveTrial, trialRegExp, type TrialReply, type TrialRequest } from './trial';
import { RegexTrial, type TrialWorkerLike } from './trialClient';

test('trial: the pattern as tried (g and y are the trial\'s own), a bad one throws SyntaxError', () => {
  assert.equal(trialRegExp('a', 'gimy', 'first').flags, 'im');
  assert.equal(trialRegExp('a', 'yi', 'all').flags, 'gi');
  assert.throws(() => trialRegExp('(a', '', 'first'), SyntaxError);
  assert.throws(() => trialRegExp('a', 'q', 'first'), SyntaxError);
});

test('trial: counts per line in both modes, empty matches advance, lines named in order', () => {
  const lines = ['abc', 'T=21.5 H=40', '', 'xx'];
  const seen: number[] = [];
  const first = runTrial(trialRegExp('\\d+', '', 'first'), lines, 'first', (i) => seen.push(i));
  assert.deepEqual([...first.counts], [0, 1, 0, 0]);
  assert.deepEqual(seen, [0, 1, 2, 3]);
  assert.ok(first.slowLine >= 0 && first.slowMs >= 0 && first.ms >= first.slowMs);
  assert.deepEqual([...runTrial(trialRegExp('\\d+', '', 'all'), lines, 'all').counts], [0, 3, 0, 0]);
  assert.deepEqual([...runTrial(trialRegExp('x*', '', 'all'), lines, 'all').counts], [4, 12, 1, 2]);
  const empty = runTrial(trialRegExp('a', '', 'first'), [], 'first');
  assert.equal(empty.slowLine, -1);
});

/** A worker stand-in that serves requests in this process; `hang` makes it stop (as a runaway exec) after line `hang`. */
function fakeWorker(o: { hang?: number; fail?: boolean } = {}): TrialWorkerLike & { terminated: boolean } {
  const w: TrialWorkerLike & { terminated: boolean } = {
    terminated: false,
    onmessage: null,
    onerror: null,
    postMessage(m) {
      const r = m as TrialRequest;
      setImmediate(() => {
        if (w.terminated) return;
        if (o.fail) {
          w.onerror?.({ message: 'it did not load', preventDefault() {} } as ErrorEvent);
          return;
        }
        const post = (x: TrialReply) => {
          if (!w.terminated) w.onmessage?.({ data: x } as MessageEvent);
        };
        if (o.hang === undefined) return serveTrial(r, post);
        post({ type: 'begin', id: r.id });
        for (let i = 0; i <= o.hang; i++) post(i);
      });
    },
    terminate() {
      w.terminated = true;
    },
  };
  setImmediate(() => w.onmessage?.({ data: { type: 'ready' } } as MessageEvent));
  return w;
}

/**
 * trialClient.ts unrefs its timeout timer (it must never hold a Node process open). With only that timer and a
 * pending promise left, Node 22's test runner ends the test as cancelled ("Promise resolution is still pending but the
 * event loop has already resolved"); Node 26 does not. A ref'd interval keeps the loop alive while a test waits.
 */
async function holdingLoop(f: () => Promise<void>): Promise<void> {
  const keep = setInterval(() => undefined, 1000);
  try {
    await f();
  } finally {
    clearInterval(keep);
  }
}

const LINES = Array.from({ length: 200 }, (_, i) => `t=${i} T=${(20 + (i % 7) / 10).toFixed(1)} H=${40 + (i % 5)}`);

test('trial: a normal pattern answers with its counts; a bad one without a worker', async () => {
  const workers: ReturnType<typeof fakeWorker>[] = [];
  const t = new RegexTrial(() => (workers.push(fakeWorker()), workers[workers.length - 1]));
  const bad = await t.run('(', '', LINES);
  assert.equal(bad.kind, 'error');
  assert.equal(t.made, 0);
  const r = await t.run('T=(?<t>\\d+\\.\\d)', '', LINES);
  assert.equal(r.kind, 'ok');
  if (r.kind === 'ok') assert.equal(r.counts.reduce((a, b) => a + b, 0), 200);
  const again = await t.run('H=4[34]', '', LINES, { mode: 'all' });
  assert.equal(again.kind, 'ok');
  if (again.kind === 'ok') assert.equal(again.counts.reduce((a, b) => a + b, 0), 80);
  assert.equal(t.made, 1, 'the worker stays warm between runs');
  t.dispose();
  assert.equal(workers[0].terminated, true);
});

test('trial: a runaway is stopped at the limit with the line it stalled on, and a fresh worker takes the next', () =>
  holdingLoop(async () => {
    let n = 0;
    const workers: ReturnType<typeof fakeWorker>[] = [];
    const t = new RegexTrial(() => {
      const w = fakeWorker(n++ === 0 ? { hang: 150 } : {});
      workers.push(w);
      return w;
    });
    // The worker never answers after line 150, so only the limit can end the run: it ends as a timeout, having waited
    // at least the limit (T2: that it does not wait much longer, in ms, is in trial.timing.test.ts).
    const r = await t.run('(a+)+$', '', LINES, { timeoutMs: 60 });
    assert.equal(r.kind, 'timeout');
    if (r.kind === 'timeout') {
      assert.equal(r.line, 150);
      assert.equal(r.text, LINES[150]);
      assert.ok(r.ms >= 59, `ms ${r.ms}`);
    }
    assert.equal(workers[0].terminated, true);
    assert.equal(t.made, 2, 'a fresh worker is started at once');
    const next = await t.run('T=', '', LINES);
    assert.equal(next.kind, 'ok');
    t.dispose();
  }));

test('trial: a later run supersedes one in flight; no worker or a failing one leaves it untried', () =>
  holdingLoop(async () => {
    const t = new RegexTrial(() => fakeWorker({ hang: 3 }));
    const first = t.run('a', '', LINES, { timeoutMs: 5000 });
    await new Promise((r) => setImmediate(r));
    const second = t.run('b', '', LINES, { timeoutMs: 20 });
    assert.deepEqual(await first, { kind: 'superseded' });
    assert.equal((await second).kind, 'timeout');
    t.dispose();
  
    const none = await new RegexTrial(null).run('a', '', LINES);
    assert.equal(none.kind, 'untried');
    const throws = new RegexTrial(() => {
      throw new Error('blocked');
    });
    const r = await throws.run('a', '', LINES);
    assert.ok(r.kind === 'untried' && /blocked/.test(r.reason));
    assert.equal((await throws.run('(', '', LINES)).kind, 'error', 'a bad pattern is still named without a worker');
    const failing = new RegexTrial(() => fakeWorker({ fail: true }));
    const f = await failing.run('a', '', LINES);
    assert.ok(f.kind === 'untried' && /did not load/.test(f.reason));
    assert.equal((await failing.run('a', '', LINES)).kind, 'untried');
  }));
