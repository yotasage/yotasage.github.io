// U4a (R20, D440–D442): a source's Pause and Resume. The gate on its own (what is left out and what is taken), then
// the worker core on a stand-in port with a known stream (every line before Pause, none sent while paused, the cut
// line left out, every line sent after Resume, in the terminal's store and in a text logger's file, with the notes),
// and on the fire hose (lines counted before, during and after, in the store and a CSV logger's records).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';

import { fireHoseLine } from '../devices/fireHose';
import { MemDir } from '../../logging/fakefs';
import type { JournalEntry } from '../../logging/journal';
import type { InputSignals, OutputSignals, SerialPortLike } from '../port';
import type { SerialLike } from '../ports';
import type { PortIds } from '../portRules';
import { GAP, NOTE, type LineStore } from '../store';
import { SerialCore } from './core';
import { PauseGate, SKIP_MAX } from './pause';
import type { Command, SourceEvent, StorageEvent, WorkerEvent } from './protocol';

const enc = new TextEncoder();
const dec = new TextDecoder();
const b = (s: string) => enc.encode(s);
const str = (x: Uint8Array | null) => (x === null ? null : dec.decode(x));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cleanups: (() => unknown)[] = [];
after(async () => {
  for (const f of cleanups.splice(0)) await Promise.resolve(f()).catch(() => {});
});

async function until(what: string, ok: () => boolean, ms = 6000): Promise<void> {
  const t0 = Date.now();
  while (!ok()) {
    if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`);
    await sleep(5);
  }
}

// --- the gate ------------------------------------------------------------------------------------------------------

/** A D8 time (ms since 1970); 0 is "not paused". */
const T = 1.7e12;

test('gate: paused drops and counts; Resume after a line end takes the next chunk whole', () => {
  const g = new PauseGate();
  assert.equal(g.busy, false);
  assert.equal(g.resume(T + 10, 250), -1, 'not paused');
  assert.ok(g.pause(T + 1000));
  assert.equal(g.pause(T + 1001), false, 'already paused');
  assert.equal(g.take(b('abc\r\n'), T + 1010), null);
  assert.equal(g.take(b('def\r\n'), T + 1020), null);
  assert.equal(g.dropped, 10);
  assert.equal(g.resume(T + 1500, 250), 500);
  assert.equal(g.since, 0);
  // the dropped stream ended on LF: only a CR right after it would be the pair's other half (LF CR)
  assert.equal(str(g.take(b('ghi\r\n'), T + 1030)), 'ghi\r\n');
  assert.equal(g.busy, false);
  assert.equal(g.dropped, 10);
});

test('gate: a line the pause cut is left out up to and with its end, also across chunks and a split CR LF', () => {
  const g = new PauseGate();
  g.pause(T + 0);
  g.take(b('line one\r\nline tw'), T + 5);
  g.resume(T + 10, 250);
  assert.equal(g.busy, true);
  assert.equal(g.take(b('o, still'), T + 20), null, 'no end yet');
  assert.equal(str(g.take(b(' going\r'), T + 30)), '', 'the end, the LF may follow');
  assert.equal(str(g.take(b('\nnext\r\n'), T + 40)), 'next\r\n');
  assert.equal(g.busy, false);
  assert.equal(g.dropped, 17 + 8 + 7 + 1);
  // a cut CR LF: the pause ended on CR, so a leading LF is its other half
  const h = new PauseGate();
  h.pause(T + 0);
  h.take(b('abc\r'), T + 1);
  h.resume(T + 2, 250);
  assert.equal(str(h.take(b('\nxyz\n'), T + 3)), 'xyz\n');
  assert.equal(h.busy, false);
});

test('gate: the cut line closed by the idle time, a line too long, nothing dropped', () => {
  const g = new PauseGate();
  g.pause(T + 0);
  g.take(b('half a li'), T + 100);
  g.resume(T + 200, 250);
  assert.equal(str(g.take(b('ne\r\n'), T + 360)), 'ne\r\n', '260 ms after the last byte the splitter closed the line');
  const h = new PauseGate();
  h.pause(T + 0);
  h.take(b('x'), T + 0);
  h.resume(T + 1, 0);
  const big = new Uint8Array(SKIP_MAX).fill(65);
  assert.equal(h.take(big, T + 2), null);
  assert.equal(h.take(b('AAAA'), T + 3)?.length, 4, 'past SKIP_MAX the bytes are taken');
  const n = new PauseGate();
  n.pause(T + 0);
  n.resume(T + 5, 250);
  assert.equal(n.busy, false, 'nothing came while paused');
});

// --- the core on a stand-in port -------------------------------------------------------------------------------------

const IDS: PortIds = { usbVendorId: 0x2e8a, usbProductId: 0x0009 };

class StubPort extends EventTarget implements SerialPortLike {
  connected = true;
  isOpen = false;
  rc: ReadableStreamDefaultController<Uint8Array> | null = null;
  private rs: ReadableStream<Uint8Array> | null = null;
  private ws: WritableStream<Uint8Array> | null = null;
  /** Every chunk given to the reader, as the harness's `sentLog`. */
  readonly sent: { at: number; text: string }[] = [];
  getInfo() {
    return { ...IDS };
  }
  async open() {
    this.isOpen = true;
  }
  get readable() {
    if (!this.isOpen) return null;
    if (!this.rs) this.rs = new ReadableStream<Uint8Array>({ start: (c) => void (this.rc = c), cancel: () => void ((this.rs = null), (this.rc = null)) });
    return this.rs;
  }
  get writable() {
    if (!this.isOpen) return null;
    if (!this.ws) this.ws = new WritableStream<Uint8Array>({ write: () => undefined });
    return this.ws;
  }
  push(text: string) {
    this.sent.push({ at: performance.timeOrigin + performance.now(), text });
    this.rc!.enqueue(b(text));
  }
  async setSignals(_s: OutputSignals) {}
  async getSignals(): Promise<InputSignals> {
    throw new DOMException('no', 'NotSupportedError');
  }
  async close() {
    this.isOpen = false;
    this.rs = this.ws = null;
  }
}

class StubSerial extends EventTarget implements SerialLike {
  ports: StubPort[] = [];
  async getPorts() {
    return this.ports.slice();
  }
}

function rig(serial: SerialLike | null) {
  const root = new MemDir('serial');
  const storage: StorageEvent[] = [];
  const events: SourceEvent[] = [];
  const replies = new Map<number, { ok: boolean; message?: string }>();
  let ready = false;
  let req = 0;
  // eslint-disable-next-line prefer-const
  let core!: SerialCore;
  const post = (m: WorkerEvent) => {
    if (m.type === 'ready') ready = true;
    else if (m.type === 'reply') replies.set(m.req, m.ok === true ? { ok: true } : { ok: false, message: (m as { message: string }).message });
    else if (m.type === 'batch') {
      if (m.storage) storage.push(...m.storage);
      for (const sb of m.sources) if (sb.events) events.push(...sb.events);
      queueMicrotask(() => core.handle({ type: 'ack', seq: m.seq }));
    }
  };
  core = new SerialCore({ post, serial, local: false, root: async () => root });
  const call = async (cmd: Command & { req: number }): Promise<void> => {
    core.handle(cmd);
    await until(`reply ${cmd.type}`, () => replies.has(cmd.req));
    const r = replies.get(cmd.req)!;
    if (!r.ok) throw new Error(r.message);
  };
  cleanups.push(() => call({ type: 'dispose', req: ++req }).catch(() => undefined));
  const inner = core as unknown as { sources: Map<string, { store: LineStore; gate: PauseGate }>; loggers: Map<number, { records: number; pause: { kind: string } | null }> };
  const store = (id: string) => inner.sources.get(id)!.store;
  const texts = (id: string) => {
    const st = store(id);
    const out: { text: string; flags: number }[] = [];
    for (let n = st.first; n < st.end; n++) out.push({ text: st.text(n), flags: st.flags(n) });
    return out;
  };
  const fileText = (e: JournalEntry) => {
    const session = [...root.items.values()].find((x) => x instanceof MemDir) as MemDir;
    return dec.decode((session.items.get(e.id) as unknown as { bytes(): Uint8Array }).bytes());
  };
  return { core, call, next: () => ++req, isReady: () => ready, storage, events, inner, store, texts, fileText };
}

const PAUSE_NOTE = 'Paused here.';
const RESUME_NOTE = 'Resumed after {s} s, {bytes} bytes dropped.';

test('core: Pause on a port drops what it sends, Resume takes every line sent after it, in the store and a text log', { timeout: 30_000 }, async () => {
  const serial = new StubSerial();
  const r = rig(serial);
  r.core.handle({ type: 'init', journal: true });
  await until('ready', r.isReady);
  const port = new StubPort();
  serial.ports.push(port);
  await r.call({ type: 'open', req: r.next(), id: 'p', spec: { kind: 'port', ...IDS, settings: { baudRate: 115200 } } });
  await r.call({ type: 'logger', req: r.next(), op: 'add', key: 1, spec: { name: 'log', format: 'text', time: 'none' } });
  await until('the port is read', () => port.rc !== null);
  const ends = () => r.store('p').end;

  port.push('L1\r\n');
  port.push('L2 he');
  await until('L1', () => ends() === 1);
  await sleep(30);
  r.core.handle({ type: 'pause', id: 'p', on: true, note: PAUSE_NOTE });
  port.push('ad\r\n');
  port.push('P1\r\n');
  port.push('P2 pa');
  const gate = r.inner.sources.get('p')!.gate;
  await until('13 bytes dropped', () => gate.dropped === 13);
  const whilePaused = ends();
  r.core.handle({ type: 'pause', id: 'p', on: false, note: RESUME_NOTE });
  const resumedAt = performance.timeOrigin + performance.now();
  port.push('rt\r\n');
  port.push('A1\r\n');
  port.push('A2\r');
  port.push('\nA3\r\n');
  await until('A3', () => r.texts('p').some((x) => x.text === 'A3'));
  await r.call({ type: 'logger', req: r.next(), op: 'stop', key: 1 });
  await until('the log closes', () => r.storage.some((e) => e.type === 'close'));
  await r.call({ type: 'close', req: r.next(), id: 'p' });

  const got = r.texts('p');
  assert.deepEqual(got.map((x, i) => (i === 3 ? '' : x.text)), ['L1', 'L2 he', PAUSE_NOTE, '', 'A1', 'A2', 'A3']);
  assert.match(got[3].text, /^Resumed after \d+\.\d s, 13 bytes dropped\.$/);
  assert.equal(whilePaused, 3, 'nothing but the note while paused');
  assert.ok(got[2].flags & NOTE && !(got[2].flags & GAP));
  assert.ok(got[3].flags & NOTE && got[3].flags & GAP, 'the Resume note has the gap hairline');
  // Every line the port sent whole after Resume is there (the "sentLog" count): A1, A2 and A3.
  const after = port.sent.filter((x) => x.at >= resumedAt).map((x) => x.text).join('').split('\r\n').slice(1).filter(Boolean);
  assert.deepEqual(after, ['A1', 'A2', 'A3']);
  for (const line of after) assert.ok(got.some((x) => x.text === line), line);
  assert.equal(gate.dropped, 17, 'the cut line\'s rest counts as dropped');
  const pe = r.events.filter((e): e is Extract<SourceEvent, { type: 'pause' }> => e.type === 'pause');
  assert.deepEqual(pe.map((e) => [e.on, e.dropped]), [[true, 0], [false, 13]]);

  const file = r.storage.find((e): e is { type: 'close'; entry: JournalEntry } => e.type === 'close')!.entry;
  const lines = r.fileText(file).split('\n').filter((l) => /^(L\d|A\d|# )/.test(l) && !/^# (?!Paused|Resumed)/.test(l));
  assert.deepEqual(lines, ['L1', 'L2 he', `# ${PAUSE_NOTE}`, `# ${got[3].text}`, 'A1', 'A2', 'A3']);
});

test('core: the fire hose paused and resumed, lines counted before, during and after, in the store and a CSV logger', { timeout: 30_000 }, async () => {
  const r = rig(null);
  r.core.handle({ type: 'init', journal: false });
  await until('ready', r.isReady);
  await r.call({ type: 'logger', req: r.next(), op: 'add', key: 1, spec: { name: 'seq', format: 'csv', captures: [{ kind: 'regex', pattern: String.raw`^(?<seq>\d+) ` }], columns: ['seq'] } });
  await r.call({ type: 'open', req: r.next(), id: 'h', spec: { kind: 'device', device: 'fire-hose' } });
  await sleep(300);
  r.core.handle({ type: 'pause', id: 'h', on: true });
  const atPause = r.store('h').end;
  await sleep(300);
  const during = r.store('h').end - atPause;
  r.core.handle({ type: 'pause', id: 'h', on: false });
  await sleep(300);
  await r.call({ type: 'close', req: r.next(), id: 'h' });
  const got = r.texts('h');
  const notes = got.map((x, i) => (x.flags & NOTE ? i : -1)).filter((i) => i >= 0);
  assert.equal(notes.length, 2);
  assert.equal(during, 0, 'no line while paused');
  const [p, q] = notes;
  assert.equal(q, p + 1, 'nothing between the notes');
  assert.match(got[q].text, /^Resumed after 0\.\d s; \d+ bytes sent while paused were dropped\.$/);
  const before = got.slice(0, p);
  const afterL = got.slice(q + 1);
  // before Pause: whole lines in order from 0, the last one cut by the Pause may be a prefix
  for (let n = 0; n < before.length - 1; n++) assert.equal(before[n].text, fireHoseLine(n), `line ${n}`);
  assert.ok(fireHoseLine(before.length - 1).startsWith(before[before.length - 1].text));
  // after Resume: whole lines in an unbroken run, the first one past every line the pause covered
  const first = Number(afterL[0].text.slice(0, 10));
  assert.ok(first > before.length + 10, `first after Resume ${first}, ${before.length} before`);
  for (let k = 0; k < afterL.length - 1; k++) assert.equal(afterL[k].text, fireHoseLine(first + k), `after ${k}`);
  assert.ok(fireHoseLine(first + afterL.length - 1).startsWith(afterL[afterL.length - 1].text));
  assert.ok(before.length > 100 && afterL.length > 100, `${before.length} before, ${afterL.length} after`);
  // the logger took every whole line before and after, and nothing while paused (a cut line still starts with its number)
  const lg = r.inner.loggers.get(1)!;
  const whole = [...before, ...afterL].filter((x) => /^\d+ /.test(x.text)).length;
  // On a loaded machine D45's wall-time check may hold the logger (a batch over 50 ms): what it then misses is D45's,
  // not the port's Pause, so the count is only bounded (D45 has its own tests).
  if (lg.pause && (lg.pause.kind === 'batch' || lg.pause.kind === 'share')) assert.ok(lg.records <= whole, `${lg.records} records, ${whole} lines`);
  else assert.equal(lg.records, whole);
});
