// O1b, O1d-1: Send to FFT across tabs. The receiver's checks (hostile sizes and buffers, NaN, wrong types, the sliced
// scan), and the plotter's sender with the FFT tool's listener on a fake BroadcastChannel bus: an open tab gets every
// sample (no new tab), none stores the send and opens the named target with its id, without a store the opened tab's
// `hello` is answered, a blocked tab is reported.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ackTaken, checkChannelMsg, checkHandoffFull, checkHandoffPayload, FFT_TARGET, fftUrl, FftSender, listenFftHandoff, scanHandoffSteps, type ChannelCtor, type ChannelLike, type CheckedHandoff, type WirePayload } from './fftChannel';
import { MAX_HANDOFF_SAMPLES, type FftHandoffPayload } from './handoff';
import { RelayCore, relayCarrier, type RelayPort } from './handoffRelay';

const good = (n = 16): FftHandoffPayload & Record<string, unknown> => ({
  version: 2,
  createdAt: 1,
  sourceLabel: 'CH1',
  unit: 'V',
  sampleRateHz: 1e6,
  samples: Float64Array.from({ length: n }, (_, i) => Math.sin(i)),
  reduction: { kind: 'none' },
  filled: 0,
});

/** A typed array that claims a length without its memory (the check must refuse it by length alone). */
const fakeLength = (n: number) => {
  const a = new Float64Array(16);
  Object.defineProperty(a, 'length', { value: n });
  return a;
};

test('checkHandoffPayload: good payloads pass, hostile ones are refused', () => {
  const ok = checkHandoffPayload(good())!;
  assert.ok(ok && ok.samples instanceof Float64Array && ok.samples.length === 16 && ok.sourceLabel === 'CH1');
  assert.ok(checkHandoffPayload({ ...good(), samples: new Float32Array(16) })!.samples instanceof Float32Array);
  assert.equal(MAX_HANDOFF_SAMPLES, 201_326_592);
  const info = { trace: 'CH1', range: 'view', from: 0, to: 1e-3, xUnit: 's', inRange: 100 };
  assert.deepEqual(checkHandoffPayload({ ...good(), sendId: 'abc_1', info })!.info, info);
  assert.deepEqual(checkHandoffPayload({ ...good(), reduction: { kind: 'decimated', factor: 160 } })!.reduction, { kind: 'decimated', factor: 160 });
  assert.deepEqual(checkHandoffPayload({ ...good(), reduction: { kind: 'resampled', factor: 1 } })!.reduction, { kind: 'resampled', factor: 1 });
  // Long labels are cut, control characters dropped.
  assert.equal(checkHandoffPayload({ ...good(), sourceLabel: 'a\u0000b'.repeat(100) })!.sourceLabel.length, 200);
  const bad: unknown[] = [
    null, 42, 'x', [], {},
    { ...good(), version: 1 },
    { ...good(), samples: new Float64Array(7) },
    { ...good(), samples: fakeLength(MAX_HANDOFF_SAMPLES + 1) },
    // A small view on a large buffer (a clone would carry the whole buffer).
    { ...good(), samples: new Float64Array(new ArrayBuffer(8 * 4096), 0, 16) },
    { ...good(), samples: Array(16).fill(0) },
    { ...good(), samples: new Int16Array(16) },
    { ...good(), samples: new Uint8Array(128) },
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
    { ...good(), reduction: undefined },
    { ...good(), reduction: { kind: 'decimated', factor: 1 } },
    { ...good(), reduction: { kind: 'decimated', factor: 2.5 } },
    { ...good(), reduction: { kind: 'eval' } },
    { ...good(), filled: -1 },
    { ...good(), filled: 17 },
    { ...good(), info: { ...info, range: 'other' } },
    { ...good(), info: { ...info, from: Number.NaN } },
    { ...good(), info: { ...info, inRange: -1 } },
    { ...good(), info: 'x' },
  ];
  bad.forEach((b, i) => assert.equal(checkHandoffPayload(b), null, `case ${i}`));
});

test('scanHandoffSteps: every sample finite, Float32 converted, min and max, sliced', () => {
  assert.equal(checkHandoffFull({ ...good(), samples: Float64Array.from([...Array(15).fill(0), Number.NaN]) }), null);
  assert.equal(checkHandoffFull({ ...good(), samples: Float32Array.from([...Array(15).fill(0), Infinity]) }), null);
  const f = checkHandoffFull({ ...good(), samples: Float32Array.from({ length: 16 }, (_, i) => i - 4) })!;
  assert.ok(f.values instanceof Float64Array && f.values[15] === 11);
  // 3 M samples take three slices; a NaN in the last one is still found.
  const big = new Float64Array(3_000_000).fill(0.5);
  let slices = 0;
  const g = scanHandoffSteps(big);
  let r = g.next();
  while (!r.done) {
    slices++;
    r = g.next();
  }
  assert.equal(slices, 2);
  assert.ok(r.value && r.value.values === big && r.value.min === 0.5 && r.value.max === 0.5);
  big[2_999_999] = Number.NaN;
  assert.equal(checkHandoffFull({ ...good(), samples: big }), null);
});

test('checkChannelMsg: kinds and ids checked, unknown kinds ignored', () => {
  assert.deepEqual(checkChannelMsg({ v: 1, kind: 'ping', id: 'p1' }), { v: 1, kind: 'ping', id: 'p1' });
  assert.ok(checkChannelMsg({ v: 1, kind: 'data', to: 't1', payload: {} }));
  for (const m of [null, { v: 2, kind: 'ping', id: 'p' }, { v: 1, kind: 'eval', id: 'p' }, { v: 1, kind: 'ping', id: 'a b' }, { v: 1, kind: 'pong', id: 'p' }, { v: 1, kind: 'data', to: 't', payload: [1] }, { v: 1, kind: 'hello', tab: 7 }]) {
    assert.equal(checkChannelMsg(m), null, JSON.stringify(m));
  }
  assert.equal(fftUrl('abc'), '/fft/main?handoff=abc');
  assert.equal(fftUrl(null), '/fft/main?handoff=1');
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

function harness(Channel: ChannelCtor | null, opts: { blocked?: boolean; store?: boolean } = {}) {
  const opened: string[] = [];
  const db = new Map<string, WirePayload>();
  const sender = new FftSender({
    Channel,
    open: (url, target) => {
      opened.push(`${target} ${url}`);
      return opts.blocked ? null : { closed: false, focus: () => {} };
    },
    store: opts.store === false ? null : async (id, p) => (db.set(id, structuredClone(p)), true),
  });
  return { sender, opened, db };
}

test('FftSender + listenFftHandoff: an open tab gets every sample, else the send is stored and a named tab opens with its id', async () => {
  const Bus = fakeBus();
  const got: CheckedHandoff[] = [];
  const stop = listenFftHandoff((p) => got.push(p), { hello: false }, { Channel: Bus });
  const { sender, opened, db } = harness(Bus);
  // 200 000 samples (over the old 65 536 cap) as Float32: they arrive whole and of the same type.
  const big = { ...good(), samples: Float32Array.from({ length: 200_000 }, (_, i) => i % 7) };
  assert.equal(await sender.send({ ...big, info: { trace: 'CH1', range: 'view', from: 0, to: 1, xUnit: 's', inRange: 200_000 } }, sender.probe()), 'tab');
  assert.equal(opened.length, 0);
  assert.equal(db.size, 0);
  assert.equal(got.length, 1);
  assert.ok(got[0].samples instanceof Float32Array && got[0].samples.length === 200_000 && got[0].info?.range === 'view');
  // A second send reaches the same tab.
  assert.equal(await sender.send(good(32), sender.probe()), 'tab');
  assert.equal(got.length, 2);
  assert.equal(got[1].samples.length, 32);
  // The FFT tab closes: the next send is stored under its id and the named target opens with that id.
  stop();
  assert.equal(await sender.send(good(), sender.probe()), 'opened');
  const [id] = [...db.keys()];
  assert.deepEqual(opened, [`${FFT_TARGET} ${fftUrl(id)}`]);
  const first = checkHandoffPayload(db.get(id))!;
  assert.equal(first.sendId, id);
  // The new tab says hello: the plotter keeps nothing pending when the store took the send, so nothing comes twice.
  const late: CheckedHandoff[] = [first];
  const stop2 = listenFftHandoff((p) => late.push(p), { hello: true, seen: id }, { Channel: Bus });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(late.length, 1);
  stop2();
  // Without a store (no IndexedDB), the tab opened with no id gets the send from the hello answer.
  const fresh: CheckedHandoff[] = [];
  const s2 = harness(Bus, { store: false });
  assert.equal(await s2.sender.send(good(24), s2.sender.probe()), 'opened');
  assert.deepEqual(s2.opened, [`${FFT_TARGET} ${fftUrl(null)}`]);
  const stop3 = listenFftHandoff((p) => fresh.push(p), { hello: true }, { Channel: Bus });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(fresh.length, 1);
  assert.equal(fresh[0].samples.length, 24);
  stop3();
  sender.close();
  s2.sender.close();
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
  const b = harness(Bus, { blocked: true });
  assert.equal(await b.sender.send(good(), b.sender.probe()), 'blocked');
  // No BroadcastChannel: the store and a named tab only.
  const c = harness(null);
  assert.equal(await c.sender.probe(), null);
  assert.equal(await c.sender.send(good(), c.sender.probe()), 'opened');
  assert.equal(c.db.size, 1);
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

test('the relay (handoffRelay.ts): the same three paths with the payload moved by RelayCore', async () => {
  const Bus = fakeBus();
  const db = new Map<string, WirePayload>();
  let storeOk = true;
  const core = new RelayCore({ Channel: Bus, store: async (id, w) => storeOk && (db.set(id, structuredClone(w)), true) });
  const port: RelayPort = {
    onmessage: null,
    postMessage(msg) {
      const m = structuredClone(msg);
      void core.handle(m).then((r) => r && queueMicrotask(() => port.onmessage?.({ data: r })));
    },
  };
  const carrier = relayCarrier(port);
  const opened: string[] = [];
  const sender = new FftSender({ Channel: Bus, carrier, open: (url, target) => (opened.push(`${target} ${url}`), { closed: false }) });
  const got: CheckedHandoff[] = [];
  const stop = listenFftHandoff((p) => got.push(p), { hello: false }, { Channel: Bus });
  assert.equal(await sender.send(good(100_000), sender.probe()), 'tab');
  assert.equal(got.length, 1);
  assert.equal(got[0].samples.length, 100_000);
  stop();
  assert.equal(await sender.send(good(64), sender.probe()), 'opened');
  const [id] = [...db.keys()];
  assert.deepEqual(opened, [`${FFT_TARGET} ${fftUrl(id)}`]);
  // IndexedDB refuses: the relay keeps the send for the new tab's hello.
  storeOk = false;
  assert.equal(await sender.send(good(48), sender.probe()), 'opened');
  assert.equal(opened[1], `${FFT_TARGET} ${fftUrl(null)}`);
  const fresh: CheckedHandoff[] = [];
  const stop2 = listenFftHandoff((p) => fresh.push(p), { hello: true }, { Channel: Bus });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(fresh.length, 1);
  assert.equal(fresh[0].samples.length, 48);
  stop2();
  sender.close();
  carrier.close();
  core.close();
});

test('O3c: FftSender.taken ends when the tab it opened took the stored send (ackTaken), null when blocked or closed', async () => {
  const Bus = fakeBus();
  const { sender, db } = harness(Bus);
  // No FFT tab answers: the send is stored and a tab opens; it takes the send from IndexedDB and acks it.
  assert.equal(await sender.send(good(64), sender.probe()), 'opened');
  const [id] = [...db.keys()];
  const seen: { tab?: string | null } = {};
  const taken = sender.taken().then((t) => (seen.tab = t));
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(!('tab' in seen), 'still opening');
  ackTaken(id, { Channel: Bus });
  await taken;
  assert.ok(typeof seen.tab === 'string' && seen.tab.length > 0, `the new tab acked (${seen.tab})`);
  // A hostile id is not posted; a blocked tab has nothing to wait for.
  ackTaken('bad id!', { Channel: Bus });
  const blocked = harness(Bus, { blocked: true });
  assert.equal(await blocked.sender.send(good(64), blocked.sender.probe()), 'blocked');
  assert.equal(await blocked.sender.taken(), null);
  // Closing the sender ends an open wait at once (no 30 s timer left behind).
  const s3 = harness(Bus);
  assert.equal(await s3.sender.send(good(64), s3.sender.probe()), 'opened');
  const w3 = s3.sender.taken();
  s3.sender.close();
  assert.equal(await w3, null);
  sender.close();
  blocked.sender.close();
});
