import assert from 'node:assert/strict';
import test from 'node:test';
import { WaitRegistry } from '../../waits/registry';
import { ownerPairSpec, synthPair } from '../synth';
import { INL_WAIT_KINDS } from '../waits';
import { InlCancelledError, InlClient, InlRequestError, type InlHost } from './client';
import { localHost } from './local';
import { serveCore, type Port } from './serve';

function withoutTimes(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(withoutTimes);
  if (v === null || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) if (k !== 'ms' && k !== 'timings' && k !== 'stats') out[k] = withoutTimes(x);
  return out;
}

/** A worker as Node can make one in a test: the core on a port whose messages are structured clones (buffers transferred). */
function clonedHost(budgetMs = 0): InlHost {
  let toPage: ((d: unknown) => void) | null = null;
  const port: Port = {
    onmessage: null,
    postMessage: (msg, transfer) => setImmediate(() => toPage?.(structuredClone(msg, { transfer: transfer ?? [] }))),
  };
  serveCore(port, { budgetMs });
  return {
    kind: 'worker',
    post: (msg, transfer) => {
      const copy = structuredClone(msg, { transfer });
      setImmediate(() => port.onmessage?.({ data: copy }));
    },
    listen: (fn) => {
      toPage = fn;
    },
    dispose: () => {},
  };
}

function files() {
  const { p, n } = synthPair(ownerPairSpec({ codes: 16, dwell: 120, runs: 2, filesPerLog: 1 }));
  return [...p.files, ...n.files].map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text), lastModified: 1_700_000_000_000 }));
}

test('client: the same results through a worker (cloned messages) and on the page, values filled in after a late change', async () => {
  const waits = new WaitRegistry();
  const kinds = new Set<string>();
  waits.subscribe(() => {
    for (const w of waits.list()) kinds.add(w.what.kind);
  });
  const worker = new InlClient(clonedHost(), { waits });
  const page = new InlClient(localHost({ budgetMs: 0 }));
  await worker.ready;
  await page.ready;
  assert.equal(page.kind, 'page');
  const input = files();
  assert.ok(input[0].data.buffer.byteLength > 0);
  const opened = await worker.open(input).result;
  assert.equal(input[0].data.buffer.byteLength, 0, 'the bytes were transferred');
  const openedPage = await page.open(files()).result;
  assert.deepStrictEqual(withoutTimes(opened), withoutTimes(openedPage));
  const [a, b] = opened.logs.map((l) => l.id);
  const settings = { v: 1 as const, pairs: [{ p: a, n: b }] };
  let reports = 0;
  const r1 = await worker.analyse(settings, { onProgress: () => reports++ }).result;
  const r1p = await page.analyse(settings).result;
  assert.ok(reports > 3, `progress (${reports})`);
  assert.deepStrictEqual(withoutTimes(r1), withoutTimes(r1p));
  assert.ok(kinds.has('steps') && kinds.has('read') && [...kinds].every((k) => (INL_WAIT_KINDS as readonly string[]).includes(k)), [...kinds].join());
  assert.equal(waits.list().length, 0, 'every wait ended');
  // A later stage's change: the core sends only the linearity results; the client fills in the rest.
  const r2 = await worker.analyse({ ...settings, linearity: { line: 'best' } }).result;
  assert.equal(r2.stats.stages.steps.runs, 0);
  assert.deepStrictEqual(withoutTimes(r2.logs[0].steps.value), withoutTimes(r1.logs[0].steps.value));
  assert.ok(r2.logs[0].mask.value!.starts instanceof Int32Array);
  assert.equal(r2.logs[0].linearity.value!.linearity.settings.line, 'best');
  assert.equal(worker.refused, 0);
});

test('client: cancel, errors and refused replies', async () => {
  const waits = new WaitRegistry();
  const client = new InlClient(localHost({ budgetMs: 0 }), { waits });
  await client.ready;
  const opened = await client.open(files()).result;
  const job = client.analyse({ v: 1, pairs: [{ p: opened.logs[0].id, n: opened.logs[1].id }] }, {
    onProgress: (p) => {
      if (p.stage === 'steps') job.cancel();
    },
  });
  await assert.rejects(job.result, InlCancelledError);
  assert.equal(waits.list().length, 0);
  // Cancelling from the status line.
  const job2 = client.analyse({ v: 1 }, {
    onProgress: () => {
      const w = waits.list()[0];
      if (w) waits.cancel(w.id);
    },
  });
  await assert.rejects(job2.result, InlCancelledError);
  await assert.rejects(client.analyse({ v: 1, only: ['log:nope'] }).result, (e: unknown) => e instanceof InlRequestError && e.code === 'unknown-log');
  const done = await client.analyse({ v: 1 }).result;
  assert.equal(done.logs.length, 2);
  // A host that answers with something else.
  let fn: ((d: unknown) => void) | null = null;
  const odd = new InlClient({ kind: 'worker', post: (m) => setImmediate(() => fn?.({ v: 1, type: 'result', id: m.id, stage: 'analyse', payload: { logs: 'x' } })), listen: (f) => (fn = f), dispose: () => {} });
  await assert.rejects(odd.analyse({ v: 1 }).result, (e: unknown) => e instanceof InlRequestError && e.code === 'malformed');
  assert.equal(odd.refused, 1);
  client.dispose();
  await assert.rejects(client.analyse({ v: 1 }).result, InlCancelledError);
});

test('K30: the logs a reference cannot serve come through the worker, also when the rest is not sent again', async () => {
  const client = new InlClient(clonedHost());
  await client.ready;
  const [a, b] = (await client.open(files()).result).logs.map((l) => l.id);
  // Its own twin a year later as reference of the first: nothing covered.
  const reference = { log: b, mode: 'ratio' as const, match: 'interpolate' as const, clock: { offsetMs: 365 * 86_400_000, ratePpm: 0, refMs: null, auto: false }, maxGapS: 'auto' as const };
  const settings = { v: 1 as const, logs: { [a]: { reference } }, pairs: [{ p: a, n: b }] };
  for (const more of [{}, { linearity: { line: 'best' as const } }]) {
    const r = await client.analyse({ ...settings, ...more }).result;
    assert.deepEqual([r.logs.map((l) => l.log), r.pairs.length, r.leftOut?.map((q) => [q.log, q.ref, q.why])], [[b], 0, [[a, b, 'uncovered']]]);
  }
  client.dispose();
});
