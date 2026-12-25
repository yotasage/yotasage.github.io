import test from 'node:test';
import assert from 'node:assert/strict';

import { checkPacing, paceSchedule, waitUntil } from './pacing';
import { SerialLink, TouchGuardError, type InputSignals, type LinkEvent, type OutputSignals, type SerialPortLike } from './port';
import { PortManager, type SerialLike } from './ports';
import { PortSource } from './worker/sources';
import {
  assignSaved, bufferSizeFor, checkSettings, classifyReadError, idsKey, isBootselTouch, pickReconnect, pickRequested, requestFilter, settingsLabel,
  type Candidate, type LineSettings, type PortIds,
} from './portRules';

const enc = new TextEncoder();
const S = (baudRate: number, more: Partial<LineSettings> = {}): LineSettings => ({ baudRate, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none', ...more });
const pieces = (bytes: Uint8Array, s: ReturnType<typeof paceSchedule>) => {
  const out: [string, number][] = [];
  let from = 0;
  s.ends.forEach((e, k) => {
    out.push([new TextDecoder().decode(bytes.subarray(from, e)), s.at[k]]);
    from = e;
  });
  return out;
};

test('port: pacing schedule by character and by line', () => {
  const b = enc.encode('ab\r\ncd\rx\n');
  assert.deepEqual(pieces(b, paceSchedule(b, { charDelay: 0, lineDelay: 0 })), [['ab\r\ncd\rx\n', 0]]);
  const lines = paceSchedule(b, { charDelay: 0, lineDelay: 10 });
  assert.deepEqual(pieces(b, lines), [['ab\r\n', 0], ['cd\r', 10], ['x\n', 20]]);
  assert.equal(lines.after, 30);
  const tail = enc.encode('a\nbc');
  const t2 = paceSchedule(tail, { charDelay: 0, lineDelay: 5 });
  assert.deepEqual(pieces(tail, t2), [['a\n', 0], ['bc', 5]]);
  assert.equal(t2.after, 5);
  const chars = paceSchedule(enc.encode('a\nb'), { charDelay: 2, lineDelay: 7 });
  assert.deepEqual([...chars.at], [0, 2, 11]);
  assert.equal(chars.after, 13);
  assert.equal(paceSchedule(new Uint8Array(0), { charDelay: 1, lineDelay: 1 }).ends.length, 0);
  assert.deepEqual(checkPacing({ charDelay: -1, lineDelay: 1e9 }), { charDelay: 0, lineDelay: 10_000 });
  assert.deepEqual(checkPacing('x'), { charDelay: 0, lineDelay: 0 });
});

test('port: waitUntil is never early and alive() ends it', async () => {
  // Node's timers and message ports on Windows run late by up to about 15 ms under load, so only the order is checked
  // here; Edge's worker is timed by the harness (ports: pacing, budget 2 ms).
  const errs: number[] = [];
  let due = performance.now();
  for (let i = 0; i < 40; i++) {
    due += 1;
    await waitUntil(due);
    errs.push(performance.now() - due);
  }
  assert.ok(Math.min(...errs) >= 0, 'never early');
  // Ended by alive(), not by the clock: it comes back stopped and before the time it was to wait for (T2: no limit
  // on how soon; were alive() ignored, it would return only at `far`).
  let stopped = false;
  const far = performance.now() + 10_000;
  setTimeout(() => (stopped = true), 5);
  await waitUntil(far, undefined, () => !stopped);
  assert.ok(stopped && performance.now() < far, 'alive() ends the wait');
});

test('port: buffer size, settings and the 1200 guard', () => {
  assert.equal(bufferSizeFor(S(115200)), 65536);
  assert.equal(bufferSizeFor(S(3_000_000)), 1_200_000);
  assert.equal(bufferSizeFor(S(1_000_000, { parity: 'even', stopBits: 2 })), Math.ceil(4e6 / 12));
  assert.equal(bufferSizeFor(S(4_000_000_000)), 16 * 1024 * 1024);
  assert.deepEqual(checkSettings({ baudRate: 9600.5, dataBits: 6, parity: 'mark', flowControl: 'hardware' }), S(115200, { flowControl: 'hardware' }));
  assert.equal(settingsLabel(S(9600, { dataBits: 7, parity: 'even', stopBits: 2 })), '9600 7E2');
  assert.equal(isBootselTouch({ usbVendorId: 0x2e8a, usbProductId: 9 }, 1200), true);
  assert.equal(isBootselTouch({ usbVendorId: 0x2e8a, usbProductId: 9 }, 115200), false);
  assert.equal(isBootselTouch({ usbVendorId: 0x0403, usbProductId: 0x6001 }, 1200), false);
  assert.equal(idsKey({ usbVendorId: 0x2e8a, usbProductId: 9 }), 'usb:2e8a:0009');
  assert.deepEqual(requestFilter({ usbVendorId: 1, usbProductId: 2 }), [{ usbVendorId: 1, usbProductId: 2 }]);
  assert.equal(classifyReadError(new DOMException('x', 'FramingError')), 'FramingError');
  assert.equal(classifyReadError(new DOMException('x', 'NetworkError')), 'lost');
});

const LAB: PortIds = { usbVendorId: 0x1209, usbProductId: 0x5e01 };
const OTHER: PortIds = { usbVendorId: 0x0403, usbProductId: 0x6001 };
const cand = (port: string, ids: PortIds, busy = false, seen = true): Candidate<string> => ({ port, ids, busy, seen });

test('port: which port a request and a reconnect mean (architecture §1, D16)', () => {
  assert.deepEqual(pickRequested([cand('a', LAB), cand('b', LAB, false, false)], LAB), { kind: 'one', port: 'b' });
  assert.deepEqual(pickRequested([cand('a', LAB), cand('b', LAB)], LAB), { kind: 'ask', ports: ['a', 'b'] });
  assert.deepEqual(pickRequested([cand('a', LAB, true), cand('b', LAB)], LAB), { kind: 'one', port: 'b' });
  assert.deepEqual(pickRequested([cand('a', OTHER)], LAB), { kind: 'none' });
  // reconnect
  assert.deepEqual(pickReconnect([cand('n', LAB, false, false), cand('x', LAB, true)], LAB, 1), { kind: 'one', port: 'n' });
  assert.deepEqual(pickReconnect([cand('n', LAB, false, false), cand('x', LAB)], LAB, 1), { kind: 'ask', ports: ['n', 'x'] });
  assert.deepEqual(pickReconnect([cand('n', LAB, false, false), cand('x', LAB)], LAB, 1, true), { kind: 'one', port: 'n' });
  assert.deepEqual(pickReconnect([cand('n', LAB)], LAB, 2), { kind: 'ask', ports: ['n'] });
  assert.deepEqual(pickReconnect([cand('o', OTHER)], LAB, 1), { kind: 'none' });
  assert.deepEqual(pickReconnect([cand('o', {})], {}, 1), { kind: 'none' });
});

test('port: saved ports after a reload (D27)', () => {
  const A = { ids: LAB, sameAs: 'a' };
  const B = { ids: LAB, sameAs: 'b' };
  const F = { ids: OTHER, sameAs: 'f' };
  assert.deepEqual(assignSaved([A, F], [cand('l1', LAB), cand('f1', OTHER)]), [{ kind: 'one', port: 'l1' }, { kind: 'one', port: 'f1' }]);
  assert.deepEqual(assignSaved([A], [cand('l1', LAB), cand('l2', LAB)]), [{ kind: 'ask', ports: ['l1', 'l2'] }]);
  assert.deepEqual(assignSaved([A, A], [cand('l1', LAB), cand('l2', LAB)]), [{ kind: 'one', port: 'l1' }, { kind: 'one', port: 'l2' }]);
  assert.deepEqual(assignSaved([A, A], [cand('l1', LAB)]), [{ kind: 'one', port: 'l1' }, { kind: 'none' }]);
  assert.deepEqual(assignSaved([A, B], [cand('l1', LAB), cand('l2', LAB)]), [{ kind: 'ask', ports: ['l1', 'l2'] }, { kind: 'ask', ports: ['l1', 'l2'] }]);
  assert.deepEqual(assignSaved([F], [cand('l1', LAB), cand('f1', OTHER, true)]), [{ kind: 'none' }]);
});

// --- SerialLink on a small stand-in port ---------------------------------------------------------------------------

class StubPort extends EventTarget implements SerialPortLike {
  connected = true;
  isOpen = false;
  options: unknown = null;
  rc: ReadableStreamDefaultController<Uint8Array> | null = null;
  private rs: ReadableStream<Uint8Array> | null = null;
  private ws: WritableStream<Uint8Array> | null = null;
  lost = false;
  written: { t: number; text: string }[] = [];
  signalsSet: OutputSignals[] = [];
  inputs: InputSignals | null = { dataCarrierDetect: false, clearToSend: false, ringIndicator: false, dataSetReady: false };
  constructor(private ids: PortIds = LAB) {
    super();
  }
  getInfo() {
    return { ...this.ids };
  }
  async open(o: unknown) {
    if (this.isOpen) throw new DOMException('open', 'InvalidStateError');
    if (!this.connected) throw new DOMException('Failed to open serial port.', 'NetworkError');
    this.isOpen = true;
    this.lost = false;
    this.options = o;
  }
  get readable() {
    if (!this.isOpen || this.lost) return null;
    if (!this.rs) this.rs = new ReadableStream<Uint8Array>({ start: (c) => void (this.rc = c), cancel: () => void ((this.rs = null), (this.rc = null)) });
    return this.rs;
  }
  get writable() {
    if (!this.isOpen || this.lost) return null;
    if (!this.ws) this.ws = new WritableStream<Uint8Array>({ write: (b) => void this.written.push({ t: performance.now(), text: new TextDecoder().decode(b) }) });
    return this.ws;
  }
  push(text: string) {
    this.rc!.enqueue(enc.encode(text));
  }
  fail(name: string) {
    const rc = this.rc;
    this.rs = null;
    this.rc = null;
    if (name === 'NetworkError') this.lost = true;
    rc!.error(new DOMException(name, name));
  }
  async setSignals(s: OutputSignals) {
    this.signalsSet.push(s);
  }
  async getSignals() {
    if (!this.inputs) throw new DOMException('no', 'NotSupportedError');
    return { ...this.inputs };
  }
  async close() {
    if (this.rs?.locked) throw new TypeError('Cannot cancel a locked stream');
    if (this.ws?.locked) throw new TypeError('Cannot abort a locked stream');
    this.isOpen = false;
    this.rs = this.ws = null;
  }
}

class StubSerial extends EventTarget implements SerialLike {
  ports: StubPort[] = [];
  async getPorts() {
    return this.ports.filter((p) => p.connected);
  }
}

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(pred: () => boolean, ms = 2000) {
  const end = performance.now() + ms;
  while (!pred()) {
    if (performance.now() > end) throw new Error('timed out');
    await tick(5);
  }
}

test('port: reading, recoverable errors, loss and the same port again, close', async () => {
  const port = new StubPort();
  const got: string[] = [];
  const events: LinkEvent[] = [];
  const link = await SerialLink.open(port, { settings: S(115200), dtr: false, onChunk: (b, t) => (assert.ok(t > 1e12), got.push(new TextDecoder().decode(b))), onEvent: (e) => events.push(e), signalPollMs: 20 });
  assert.equal((port.options as { bufferSize: number }).bufferSize, 65536);
  assert.deepEqual(port.signalsSet[0], { dataTerminalReady: false, requestToSend: true });
  port.push('a');
  await until(() => got.length === 1);
  for (const kind of ['BreakError', 'FramingError', 'ParityError', 'BufferOverrunError', 'UnknownError']) {
    port.fail(kind);
    await tick(5);
    port.push(kind);
    await until(() => got.includes(kind));
  }
  const c = link.counters;
  assert.deepEqual([c.breaks, c.framing, c.parity, c.overruns, c.unknown, c.rxChunks], [1, 1, 1, 1, 1, 6]);
  await until(() => events.some((e) => e.type === 'signals'));
  assert.equal(link.inputs, null, 'all four false: not reported');
  port.fail('NetworkError');
  await until(() => link.state.kind === 'waiting');
  await until(() => link.state.kind === 'open', 2000); // the same port, still connected, after 250 ms
  assert.ok(events.some((e) => e.type === 'gap' && e.to - e.from >= 200));
  port.push('back');
  await until(() => got.includes('back'));
  await link.close();
  assert.equal(port.isOpen, false, 'closed after the reader was cancelled');
  assert.equal(link.state.kind, 'closed');
  await assert.rejects(SerialLink.open(new StubPort({ usbVendorId: 0x2e8a, usbProductId: 9 }), { settings: S(1200), onChunk: () => {} }), TouchGuardError);
  const ok = await SerialLink.open(new StubPort({ usbVendorId: 0x2e8a, usbProductId: 9 }), { settings: S(1200), onChunk: () => {} }, null, true);
  await ok.close();
});

test('port: the write queue keeps senders apart and paces; commands on connect', async () => {
  const port = new StubPort();
  const t0 = performance.now();
  const link = await SerialLink.open(port, { settings: S(9600), onChunk: () => {}, connectCommands: [enc.encode('hello\n')], pacing: { charDelay: 0, lineDelay: 15 } });
  const a = link.send(enc.encode('one\ntwo\n'));
  const b = link.send(enc.encode('x\n'), { charDelay: 0, lineDelay: 0 });
  await Promise.all([a, b]);
  assert.deepEqual(port.written.map((w) => w.text), ['hello\n', 'one\n', 'two\n', 'x\n']);
  // The schedule is absolute (a late piece shortens the next gap), and Node's timers on Windows run late by up to
  // ~15 ms under load: check each piece's time against its lower bound only, from a time before the schedule began
  // (D266: measured from the first piece, a late first piece made the next gap 10.6 ms once; the harness times
  // pacing in Edge). Without pacing the four pieces would all come within a few ms of t0.
  port.written.forEach((w, k) => assert.ok(w.t - t0 >= 15 * k - 0.5, `piece ${k} at ${(w.t - t0).toFixed(2)} ms after open`));
  assert.equal(link.counters.txBytes, 16);
  await link.close();
  await assert.rejects(link.send(enc.encode('late')));
});

test('port: reconnect by D16 through the manager (one match, two match, Reconnect)', async () => {
  const serial = new StubSerial();
  const p1 = new StubPort();
  const p2 = new StubPort();
  serial.ports.push(p1, p2);
  const m = new PortManager(serial);
  await m.prime();
  const pick = await m.pick(LAB);
  assert.equal(pick.kind, 'ask');
  const events: LinkEvent[] = [];
  const a = await m.open(p1, { settings: S(57600, { parity: 'even' }), onChunk: () => {}, onEvent: (e) => events.push(e), reconnectHintMs: 50 });
  const b = await m.open(p2, { settings: S(9600), onChunk: () => {} });
  // unplug p1
  p1.connected = false;
  p1.fail('NetworkError');
  serial.dispatchEvent(Object.assign(new Event('disconnect'), { port: p1 }));
  await until(() => a.state.kind === 'waiting' && (a.state as { reconnect: boolean }).reconnect);
  const p1b = new StubPort();
  serial.ports.push(p1b);
  serial.dispatchEvent(Object.assign(new Event('connect'), { port: p1b }));
  await until(() => a.state.kind === 'open');
  assert.equal(a.port, p1b);
  assert.deepEqual(p1b.options, { ...S(57600, { parity: 'even' }), bufferSize: 65536 });
  // two free matches: ask
  await b.close();
  p1b.connected = false;
  p1b.fail('NetworkError');
  await until(() => a.state.kind === 'waiting');
  const p1c = new StubPort();
  serial.ports.push(p1c);
  serial.dispatchEvent(Object.assign(new Event('connect'), { port: p1c }));
  await until(() => a.state.kind === 'ask');
  assert.equal((a.state as { choices: number }).choices, 2);
  await a.choose(1);
  assert.equal(a.port, p1c);
  // nothing comes back, then Reconnect grants a new one: rescan takes the one new to the set
  p1c.connected = false;
  p1c.fail('NetworkError');
  await until(() => a.state.kind === 'waiting');
  const p1d = new StubPort();
  serial.ports.push(p1d);
  await a.rescan();
  assert.equal(a.port, p1d);
  assert.equal(a.counters.reconnects, 3);
  await m.dispose();
  assert.equal(m.links.size, 0);
});

// BL669 (D726): a profile changed while its port waits for the device is what the port opens with when it is back.
test('port: settings changed while the link waits are what it opens with (BL669)', async () => {
  const serial = new StubSerial();
  const p1 = new StubPort();
  serial.ports.push(p1);
  const m = new PortManager(serial);
  await m.prime();
  const a = await m.open(p1, { settings: S(115200), onChunk: () => {}, connectCommands: [enc.encode('old\n')], reconnectHintMs: 50 });
  assert.equal(a.retune({ settings: S(9600) }), false, 'an open port keeps its settings');
  assert.equal(a.settings.baudRate, 115200);
  p1.connected = false;
  p1.fail('NetworkError');
  serial.dispatchEvent(Object.assign(new Event('disconnect'), { port: p1 }));
  await until(() => a.state.kind === 'waiting');
  assert.equal(a.retune({ settings: S(9600, { parity: 'even', dataBits: 7 }), dtr: false, connectCommands: [enc.encode('new\n')], connectDelay: 0, pacing: { charDelay: 0, lineDelay: 0 } }), true);
  const p1b = new StubPort();
  serial.ports.push(p1b);
  serial.dispatchEvent(Object.assign(new Event('connect'), { port: p1b }));
  await until(() => a.state.kind === 'open');
  assert.deepEqual(p1b.options, { ...S(9600, { parity: 'even', dataBits: 7 }), bufferSize: bufferSizeFor(S(9600)) }, 'opened once, with the new settings');
  assert.deepEqual(p1b.signalsSet[0], { dataTerminalReady: false, requestToSend: true }, 'DTR as the new profile says');
  await until(() => p1b.written.length === 1);
  assert.deepEqual(p1b.written.map((w) => w.text), ['new\n'], 'the new command on connect, at the new baud rate');
  // two free ports: the link asks, and a change made then is used by the port chosen
  p1b.connected = false;
  p1b.fail('NetworkError');
  await until(() => a.state.kind === 'waiting');
  const p1c = new StubPort();
  const p1d = new StubPort();
  serial.ports.push(p1c, p1d);
  serial.dispatchEvent(Object.assign(new Event('connect'), { port: p1c }));
  await until(() => a.state.kind === 'ask');
  assert.equal(a.retune({ settings: S(57600) }), true);
  await a.choose(1);
  assert.equal(a.port, p1d);
  assert.equal((p1d.options as LineSettings).baudRate, 57600);
  assert.equal((p1d.options as LineSettings).parity, 'none');
  assert.equal(p1c.options, null, 'the other port was never opened');
  await m.dispose();
  // a Raspberry Pi board is never opened at 1200 baud by a changed profile (D17)
  const pico = new StubPort({ usbVendorId: 0x2e8a, usbProductId: 9 });
  const link = await SerialLink.open(pico, { settings: S(115200), onChunk: () => {} });
  pico.connected = false;
  pico.fail('NetworkError');
  await until(() => link.state.kind === 'waiting');
  assert.throws(() => link.retune({ settings: S(1200) }), TouchGuardError);
  assert.equal(link.settings.baudRate, 115200);
  await link.close();
  assert.equal(link.retune({ settings: S(9600) }), false, 'a closed link takes nothing');
});

test('port: a waiting source takes another spec, an open one refuses it (BL669)', async () => {
  const serial = new StubSerial();
  const p1 = new StubPort();
  serial.ports.push(p1);
  const m = new PortManager(serial);
  const states: string[] = [];
  const host = { chunk: () => {}, event: () => {}, state: (s: { kind: string }) => void states.push(s.kind) };
  const spec = (baudRate: number) => ({ kind: 'port' as const, ...LAB, settings: { baudRate }, pacing: { char: 0, line: 0 } });
  const src = new PortSource(spec(115200), m, host);
  assert.equal(src.retune(spec(9600)), false, 'not opened yet');
  await src.start();
  assert.equal(src.retune(spec(9600)), false, 'open: the page closes and opens it');
  assert.equal(src.retune({ ...spec(1200), confirmTouch: true }), false);
  p1.connected = false;
  p1.fail('NetworkError');
  await until(() => states.at(-1) === 'waiting');
  assert.equal(src.retune(spec(9600)), true);
  const p1b = new StubPort();
  serial.ports.push(p1b);
  serial.dispatchEvent(Object.assign(new Event('connect'), { port: p1b }));
  await until(() => states.at(-1) === 'open');
  assert.equal((p1b.options as LineSettings).baudRate, 9600);
  await src.close();
  await m.dispose();
});
