import test from 'node:test';
import assert from 'node:assert/strict';

import { stamp, type InputSignals, type OutputSignals, type SerialPortLike } from '../../serial/port';
import type { PortIds } from '../../serial/portRules';
import { realClock } from '../clock';
import { connect } from '../drivers/identify';
import { SimHmc8012 } from '../sim/hmc8012';
import type { CloseInfo } from './transport';
import type { RxError } from '../worker/ports';
import { INSTRUMENT_VENDOR, SerialPorts, SIGNAL_POLL_MS, type SerialApi } from './webserial';

// `SerialLink` runs under Node on a small stand-in port (streams, open, close, getInfo, getSignals), so the adapter
// is tested here on the real clock, with a simulated meter answering what is written. What only a browser can
// show (a real HMC8042 in Edge, `getPorts()` in a worker, a close that hangs on a frozen supply) is for the real
// run and the browser harness (notes-E3.md).

const enc = new TextEncoder();
const dec = new TextDecoder();
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

class FakePort extends EventTarget implements SerialPortLike {
  connected = true;
  isOpen = false;
  opens = 0;
  closes = 0;
  hangClose = false;
  options: unknown = null;
  written: string[] = [];
  signalReads = 0;
  private rc: ReadableStreamDefaultController<Uint8Array> | null = null;
  private rs: ReadableStream<Uint8Array> | null = null;
  private ws: WritableStream<Uint8Array> | null = null;
  private lost = false;
  private rx = '';

  constructor(
    private readonly ids: PortIds,
    private readonly device: { command(line: string, t: number): string | null } | null,
  ) {
    super();
  }
  getInfo(): PortIds {
    return { ...this.ids };
  }
  async open(o: unknown): Promise<void> {
    if (this.isOpen) throw new DOMException('open', 'InvalidStateError');
    if (!this.connected) throw new DOMException('Failed to open serial port.', 'NetworkError');
    this.isOpen = true;
    this.lost = false;
    this.opens++;
    this.options = o;
  }
  get readable(): ReadableStream<Uint8Array> | null {
    if (!this.isOpen || this.lost) return null;
    if (!this.rs) this.rs = new ReadableStream<Uint8Array>({ start: (c) => void (this.rc = c), cancel: () => void ((this.rs = null), (this.rc = null)) });
    return this.rs;
  }
  get writable(): WritableStream<Uint8Array> | null {
    if (!this.isOpen || this.lost) return null;
    if (!this.ws) {
      this.ws = new WritableStream<Uint8Array>({
        write: (b) => {
          this.rx += dec.decode(b);
          for (let at = this.rx.indexOf('\n'); at >= 0; at = this.rx.indexOf('\n')) {
            const line = this.rx.slice(0, at);
            this.rx = this.rx.slice(at + 1);
            this.written.push(line);
            const reply = this.device ? this.device.command(line, stamp()) : null;
            // The reply's LF comes in a chunk of its own, as the instruments can send it.
            if (reply !== null) setTimeout(() => (this.push(reply), this.push('\n')), 2);
          }
        },
      });
    }
    return this.ws;
  }
  push(text: string): void {
    this.rc?.enqueue(enc.encode(text));
  }
  /** The device goes away while open. */
  fail(): void {
    const rc = this.rc;
    this.rs = null;
    this.rc = null;
    this.lost = true;
    rc?.error(new DOMException('The device has been lost.', 'NetworkError'));
  }
  /** A receive error (BL556): the stream errors with it, and the next `readable` is a new one, as Chromium does. */
  rxError(name: string): void {
    const rc = this.rc;
    this.rs = null;
    this.rc = null;
    rc?.error(new DOMException(`A ${name} was detected.`, name));
  }
  async setSignals(_s: OutputSignals): Promise<void> {}
  async getSignals(): Promise<InputSignals> {
    this.signalReads++;
    return { dataCarrierDetect: false, clearToSend: false, ringIndicator: false, dataSetReady: false };
  }
  close(): Promise<void> {
    this.closes++;
    if (this.hangClose) return new Promise<void>(() => {});
    this.isOpen = false;
    this.rs = null;
    this.rc = null;
    this.ws = null;
    return Promise.resolve();
  }
}

class FakeSerial extends EventTarget implements SerialApi {
  constructor(public ports: FakePort[]) {
    super();
  }
  getPorts(): Promise<SerialPortLike[]> {
    return Promise.resolve(this.ports);
  }
  fire(type: 'connect' | 'disconnect', port: FakePort): void {
    const e = new Event(type);
    Object.defineProperty(e, 'target', { value: port });
    this.dispatchEvent(e);
  }
}

const METER: PortIds = { usbVendorId: INSTRUMENT_VENDOR, usbProductId: 0x00ff };
const IDENTIFY = { quietMs: 30, maxMs: 300, timeoutMs: 300 };

test('Web Serial ports: only the instruments\' vendor is listed, opening sends nothing, replies carry SerialLink\'s stamps', async () => {
  const clock = realClock();
  const meter = new SimHmc8012(clock, { serial: '029645241' });
  const port = new FakePort(METER, meter);
  const pico = new FakePort({ usbVendorId: 0x2e8a, usbProductId: 0x000a }, null);
  const unplugged = new FakePort(METER, null);
  unplugged.connected = false;
  const serial = new FakeSerial([pico, port, unplugged]);
  const source = new SerialPorts(serial, { clock, signalPollMs: 0 });
  const list = await source.list();
  assert.deepEqual(list.map((h) => [h.id, h.label, h.usb, h.simulated, h.frozen]), [['usb1', 'USB 0aad:00ff (1)', '0aad:00ff', false, false]]);
  assert.equal((await source.list())[0], list[0], 'the same port is the same handle');
  assert.ok(SIGNAL_POLL_MS >= 1000);

  const transport = await list[0].open();
  assert.deepEqual(port.options, { baudRate: 115200, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none', bufferSize: 65536 });
  await sleep(20);
  assert.deepEqual(port.written, [], 'opening sends nothing (no connect commands)');
  await assert.rejects(list[0].open(), /already open/);
  const t0 = stamp();
  const { session, identity } = await connect(transport, { clock, identify: IDENTIFY });
  assert.deepEqual([identity.kind, identity.kind === 'instrument' && identity.serial], ['instrument', '029645241']);
  assert.equal(port.written[0], '*IDN?');
  const reply = await session.ask('FETC?');
  assert.ok(reply.tSent >= t0 && reply.t >= reply.tSent && reply.t <= stamp(), 'the stamps are on the scale of stamp()');
  assert.equal(pico.opens + unplugged.opens, 0, 'no other port is touched');
  await session.close();
  assert.deepEqual([port.isOpen, port.closes, session.frozen, list[0].frozen], [false, 1, false, false]);
  assert.equal(port.signalReads, 1, 'the signals are read once at the open, then no faster than once a second (D53: never 0, which would mean never)');
});

test('Web Serial: a lost link ends its transport, is not resumed by SerialLink, and a new life is identified again', async () => {
  const clock = realClock();
  const meter = new SimHmc8012(clock, { serial: '029970603' });
  const port = new FakePort(METER, meter);
  const serial = new FakeSerial([port]);
  const source = new SerialPorts(serial, { clock });
  let changes = 0;
  const unwatch = source.watch(() => changes++);
  const [handle] = await source.list();
  const first = await handle.open();
  const ended: CloseInfo[] = [];
  const { session } = await connect(first, { clock, identify: IDENTIFY, onEnded: (info) => ended.push(info) });
  port.fail();
  await sleep(450); // past SerialLink's own retry of the same port (250 ms)
  assert.deepEqual(ended.map((e) => e.lost), [true]);
  assert.deepEqual([session.open, first.open, port.opens, port.isOpen], [false, false, 1, false], 'the port was closed and not opened again by itself');
  await assert.rejects(first.send(enc.encode('*IDN?\n')), /closed/);
  const second = await handle.open();
  assert.notEqual(second, first);
  const again = await connect(second, { clock, identify: IDENTIFY });
  assert.equal(again.identity.kind === 'instrument' && again.identity.serial, '029970603');
  // The `disconnect` event ends the link at once.
  port.connected = false;
  serial.fire('disconnect', port);
  for (let n = 0; n < 100 && again.session.open; n++) await sleep(5);
  assert.equal(again.session.open, false);
  assert.equal(changes, 1);
  assert.deepEqual(await source.list(), [], 'an unplugged port is not listed');
  await sleep(50);
  await assert.rejects(handle.open(), /NetworkError|Failed to open/);
  port.connected = true;
  serial.fire('connect', port);
  assert.equal(changes, 2);
  unwatch();
  serial.fire('connect', port);
  assert.equal(changes, 2);
  const fourth = await handle.open();
  await fourth.close();
  assert.equal(port.isOpen, false);
});

test('Web Serial D48: a close that does not return marks the port frozen within the race time and it is never opened again', async () => {
  const clock = realClock();
  const port = new FakePort(METER, new SimHmc8012(clock, {}));
  const source = new SerialPorts(new FakeSerial([port]), { clock, closeRaceMs: 60 });
  const [handle] = await source.list();
  const transport = await handle.open();
  const { session } = await connect(transport, { clock, identify: IDENTIFY, closeTimeoutMs: 80 });
  port.hangClose = true;
  const t0 = performance.now();
  await session.close();
  assert.ok(performance.now() - t0 < 500, 'the session gave the close up');
  assert.equal(session.frozen, true);
  await sleep(30);
  assert.equal(handle.frozen, true);
  port.hangClose = false;
  await assert.rejects(handle.open(), /did not close/);
  assert.equal(port.opens, 1, 'the port object is never opened again');
});

test('Web Serial X2 (F4): a port that went away is not frozen though its close never returns, and opens again when it is back', async () => {
  const clock = realClock();
  const port = new FakePort(METER, new SimHmc8012(clock, {}));
  const serial = new FakeSerial([port]);
  const source = new SerialPorts(serial, { clock, closeRaceMs: 60 });
  const stop = source.watch(() => {});
  const [handle] = await source.list();
  const transport = await handle.open();
  const { session } = await connect(transport, { clock, identify: IDENTIFY, closeTimeoutMs: 80 });
  // The hub is pulled: the read fails, the browser says the port left, and its close hangs as on a frozen one.
  port.hangClose = true;
  port.connected = false;
  port.fail();
  serial.fire('disconnect', port);
  await session.close();
  await sleep(100);
  assert.deepEqual([handle.left, handle.frozen], [true, false]);
  assert.deepEqual(await source.list(), [], 'not listed while away');
  // Back (the same port object, as a test can have it): listed, no longer "left", and it opens.
  port.hangClose = false;
  port.connected = true;
  port.isOpen = false; // the close that hung went with the device
  assert.deepEqual(await source.list(), [handle]);
  assert.equal(handle.left, false);
  const again = await handle.open();
  await again.close();
  stop();
});

test('Web Serial C6: forget() gives up the port\'s permission once and the port leaves the list; a browser without it keeps the permission', async () => {
  const clock = realClock();
  const port = new FakePort(METER, null);
  const old = new FakePort(METER, null);
  const serial = new FakeSerial([port, old]);
  let forgets = 0;
  (port as unknown as { forget(): Promise<void> }).forget = () => {
    forgets++;
    serial.ports = serial.ports.filter((p) => p !== port);
    return Promise.resolve();
  };
  const source = new SerialPorts(serial, { clock, signalPollMs: 0 });
  const [h, h2] = await source.list();
  assert.equal(await h.forget(), true);
  assert.deepEqual([forgets, h.left], [1, true]);
  assert.deepEqual((await source.list()).map((x) => x.id), [h2.id], 'the port is listed no more');
  assert.equal(await h2.forget(), false, 'no forget() in this browser: nothing happens');
  assert.deepEqual([old.opens, port.opens], [0, 0], 'neither port was opened');
});

test('Web Serial BL556: Break, Framing, Buffer overrun and Parity errors are told through rxErrors and the link goes on', async () => {
  const clock = realClock();
  const port = new FakePort(METER, new SimHmc8012(clock, { serial: '029645241' }));
  const source = new SerialPorts(new FakeSerial([port]), { clock });
  const [handle] = await source.list();
  const told: RxError[] = [];
  handle.rxErrors = (e) => told.push(e);
  const ended: CloseInfo[] = [];
  const { session } = await connect(await handle.open(), { clock, identify: IDENTIFY, onEnded: (info) => ended.push(info) });
  const names = ['BreakError', 'FramingError', 'BufferOverrunError', 'ParityError'];
  for (const name of names) {
    const before = stamp();
    port.rxError(name);
    await sleep(20);
    assert.equal(told.at(-1)?.name, name);
    assert.ok((told.at(-1)?.t ?? 0) >= before - 1, 'stamped on the bench clock');
    assert.match((await session.ask('FETC?')).text, /\d/, `read on after a ${name}`);
  }
  assert.deepEqual(told.map((e) => [e.name, e.message]), names.map((n) => [n, `A ${n} was detected.`]));
  assert.deepEqual([ended.length, session.open, port.opens], [0, true, 1], 'the link was neither lost nor opened again');
  await session.close();
});
