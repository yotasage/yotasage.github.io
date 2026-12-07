// O1b: Send to FFT across tabs. The receiver's checks (hostile sizes, NaN, wrong types), and the plotter's sender with
// the FFT tool's listener on a fake BroadcastChannel bus: an open tab gets the data (no new tab), none opens one in
// the named target, the opened tab's `hello` is answered, a blocked tab is reported, no channel falls back to storage.
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkChannelMsg, checkHandoffPayload, consumeCheckedHandoff, FFT_TARGET, FFT_URL, FftSender, listenFftHandoff, type ChannelCtor, type ChannelLike, type CheckedHandoff } from './fftChannel';
import { FFT_HANDOFF_STORAGE_KEY, MAX_HANDOFF_SAMPLES, type FftHandoffPayload } from './handoff';

const good = (n = 16): FftHandoffPayload & Record<string, unknown> => ({
  version: 1,
  createdAt: 1,
  sourceLabel: 'CH1',
  unit: 'V',
  sampleRateHz: 1e6,
  samples: Array.from({ length: n }, (_, i) => Math.sin(i)),
});

test('checkHandoffPayload: good payloads pass, hostile ones are refused', () => {
  const ok = checkHandoffPayload(good())!;
  assert.ok(ok && ok.samples instanceof Float64Array && ok.samples.length === 16 && ok.sourceLabel === 'CH1');
  assert.ok(checkHandoffPayload({ ...good(), samples: new Float64Array(MAX_HANDOFF_SAMPLES) }));
  const info = { trace: 'CH1', range: 'view', from: 0, to: 1e-3, xUnit: 's', inRange: 100 };
  assert.deepEqual(checkHandoffPayload({ ...good(), sendId: 'abc_1', info })!.info, info);
  // Long labels are cut, control characters dropped.
  assert.equal(checkHandoffPayload({ ...good(), sourceLabel: 'a\u0000b'.repeat(100) })!.sourceLabel.length, 200);
  const bad: unknown[] = [
    null, 42, 'x', [], {},
    { ...good(), version: 2 },
    { ...good(), samples: Array(7).fill(0) },
    { ...good(), samples: new Float64Array(MAX_HANDOFF_SAMPLES + 1) },
    { ...good(), samples: Array(MAX_HANDOFF_SAMPLES + 1).fill(0) },
    { ...good(), samples: [...Array(15).fill(0), Number.NaN] },
    { ...good(), samples: [...Array(15).fill(0), Infinity] },
    { ...good(), samples: [...Array(15).fill(0), '1'] },
    { ...good(), samples: new Array(16) },
    { ...good(), samples: new Float32Array(16) },
    { ...good(), samples: { length: 16 } },
    { ...good(), sampleRateHz: 0 },
    { ...good(), sampleRateHz: -1 },
    { ...good(), sampleRateHz: Number.NaN },
    { ...good(), sampleRateHz: 1e16 },
    { ...good(), sampleRateHz: '1e6' },
    { ...good(), sourceLabel: 5 },
    { ...good(), sourceLabel: 'x'.repeat(10_000) },
    { ...good(), unit: {} },
    { ...good(), sendId: '../x' },
    { ...good(), sendId: 'a'.repeat(65) },
    { ...good(), info: { ...info, range: 'other' } },
    { ...good(), info: { ...info, from: Number.NaN } },
    { ...good(), info: { ...info, inRange: -1 } },
    { ...good(), info: 'x' },
  ];
  bad.forEach((b, i) => assert.equal(checkHandoffPayload(b), null, `case ${i}`));
});

test('checkChannelMsg: kinds and ids checked, unknown kinds ignored', () => {
  assert.deepEqual(checkChannelMsg({ v: 1, kind: 'ping', id: 'p1' }), { v: 1, kind: 'ping', id: 'p1' });
  assert.ok(checkChannelMsg({ v: 1, kind: 'data', to: 't1', payload: {} }));
  for (const m of [null, { v: 2, kind: 'ping', id: 'p' }, { v: 1, kind: 'eval', id: 'p' }, { v: 1, kind: 'ping', id: 'a b' }, { v: 1, kind: 'pong', id: 'p' }, { v: 1, kind: 'data', to: 't', payload: [1] }, { v: 1, kind: 'hello', tab: 7 }]) {
    assert.equal(checkChannelMsg(m), null, JSON.stringify(m));
  }
});

test('consumeCheckedHandoff reads once and checks', () => {
  const m = new Map<string, string>();
  const store = { getItem: (k: string) => m.get(k) ?? null, removeItem: (k: string) => void m.delete(k) };
  m.set(FFT_HANDOFF_STORAGE_KEY, JSON.stringify({ ...good(), sendId: 's1' }));
  assert.equal(consumeCheckedHandoff(store)!.sendId, 's1');
  assert.equal(consumeCheckedHandoff(store), null);
  m.set(FFT_HANDOFF_STORAGE_KEY, '{not json');
  assert.equal(consumeCheckedHandoff(store), null);
  m.set(FFT_HANDOFF_STORAGE_KEY, JSON.stringify({ ...good(), samples: [1, 2, 3] }));
  assert.equal(consumeCheckedHandoff(store), null);
  assert.equal(consumeCheckedHandoff(null), null);
});

/** A BroadcastChannel bus in one process: a message reaches every other open channel of the name, asynchronously. */
function fakeBus(): ChannelCtor {
  const open = new Set<FakeChannel>();
  class FakeChannel implements ChannelLike {
    onmessage: ((ev: { data: unknown }) => void) | null = null;
    constructor(readonly name: string) {
      open.add(this);
    }
    postMessage(msg: unknown): void {
      const data = structuredClone(msg);
      for (const c of open) if (c !== this && c.name === this.name) queueMicrotask(() => open.has(c) && c.onmessage?.({ data }));
    }
    close(): void {
      open.delete(this);
    }
  }
  return FakeChannel;
}

function harness(Channel: ChannelCtor | null, blocked = false) {
  const opened: string[] = [];
  const store = new Map<string, string>();
  const sender = new FftSender({
    Channel,
    open: (url, target) => {
      opened.push(`${target} ${url}`);
      return blocked ? null : { closed: false, focus: () => {} };
    },
    storage: { setItem: (k, v) => void store.set(k, v) },
  });
  return { sender, opened, store };
}

test('FftSender + listenFftHandoff: an open tab gets the data, else a named tab opens and its hello is answered', async () => {
  const Bus = fakeBus();
  const got: CheckedHandoff[] = [];
  const stop = listenFftHandoff((p) => got.push(p), { hello: false }, { Channel: Bus });
  const { sender, opened, store } = harness(Bus);
  assert.equal(await sender.send({ ...good(), info: { trace: 'CH1', range: 'view', from: 0, to: 1, xUnit: 's', inRange: 16 } }, sender.probe()), 'tab');
  assert.equal(opened.length, 0);
  assert.equal(store.size, 0);
  assert.equal(got.length, 1);
  assert.ok(got[0].samples instanceof Float64Array && got[0].info?.range === 'view');
  // A second send reaches the same tab.
  assert.equal(await sender.send(good(32), sender.probe()), 'tab');
  assert.equal(got.length, 2);
  assert.equal(got[1].samples.length, 32);
  // The FFT tab closes: the next send opens one in the named target, with the payload in storage.
  stop();
  assert.equal(await sender.send(good(), sender.probe()), 'opened');
  assert.deepEqual(opened, [`${FFT_TARGET} ${FFT_URL}`]);
  const stored = JSON.parse(store.get(FFT_HANDOFF_STORAGE_KEY)!);
  // The new tab reads the storage copy, then says hello: the plotter's answer has the same send id, taken once.
  const late: CheckedHandoff[] = [];
  const first = checkHandoffPayload(stored)!;
  late.push(first);
  const stop2 = listenFftHandoff((p) => late.push(p), { hello: true, seen: first.sendId }, { Channel: Bus });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(late.length, 1);
  // A tab without the storage copy (a named tab navigated) gets it from the hello answer.
  const fresh: CheckedHandoff[] = [];
  const { sender: s2 } = harness(Bus);
  stop2();
  assert.equal(await s2.send(good(24), s2.probe()), 'opened');
  const stop3 = listenFftHandoff((p) => fresh.push(p), { hello: true }, { Channel: Bus });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(fresh.length, 1);
  assert.equal(fresh[0].samples.length, 24);
  stop3();
  sender.close();
  s2.close();
});

test('FftSender: a refused data message, a blocked tab and no BroadcastChannel', async () => {
  const Bus = fakeBus();
  // A tab that answers pings but never acks (a hostile or broken listener): the sender opens a tab instead.
  const rogue = new Bus('ys-fft-handoff');
  rogue.onmessage = (ev) => {
    const m = ev.data as { kind: string; id: string };
    if (m.kind === 'ping') rogue.postMessage({ v: 1, kind: 'pong', id: m.id, tab: 'rogue' });
  };
  const a = harness(Bus);
  assert.equal(await a.sender.send(good(), a.sender.probe()), 'opened');
  assert.equal(a.opened.length, 1);
  rogue.close();
  // The browser blocks the new tab.
  const b = harness(Bus, true);
  assert.equal(await b.sender.send(good(), b.sender.probe()), 'blocked');
  // No BroadcastChannel: storage and a named tab only.
  const c = harness(null);
  assert.equal(await c.sender.probe(), null);
  assert.equal(await c.sender.send(good(), c.sender.probe()), 'opened');
  assert.ok(c.store.has(FFT_HANDOFF_STORAGE_KEY));
  // A listener ignores data for another tab and payloads that fail the checks.
  const got: CheckedHandoff[] = [];
  const stop = listenFftHandoff((p) => got.push(p), { hello: false }, { Channel: Bus });
  const evil = new Bus('ys-fft-handoff');
  evil.postMessage({ v: 1, kind: 'data', to: 'someoneelse', payload: good() });
  evil.postMessage({ v: 1, kind: 'data', to: 'x', payload: { ...good(), samples: [Number.NaN] } });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(got.length, 0);
  stop();
  evil.close();
  a.sender.close();
  b.sender.close();
});
