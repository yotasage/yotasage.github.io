// N10 (docs/plotter/milestones-2.md): the packet table over UART, SPI, I2C and CAN lines made by this file's own
// encoders (CAN with bit stuffing and CRC-15 written here independently of decoders.ts), its order, filter, pages,
// the row under a ribbon click and the request check of the core's `packets` message.
import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeCan } from './decoders';
import { PacketTable, packetRibbonAt, packetZoomRange } from './packets';
import type { ProtocolDecoderConfig, ResolvedTrace } from './types';
import { checkRequest } from './worker/checkRequest';
import { PROTOCOL_VERSION as v } from './worker/protocol';
import { timedMessage, timedRetry } from './worker/timingTest';

/** A logic line: level changes at times; `values` holds '0'/'1' from t = 0. */
class Line {
  times: number[] = [0];
  values: string[];
  constructor(idle: 0 | 1) {
    this.values = [String(idle)];
  }
  set(t: number, b: number): void {
    const s = String(b & 1);
    if (this.values[this.values.length - 1] === s) return;
    if (t <= this.times[this.times.length - 1]) throw new Error('times must rise');
    this.times.push(t);
    this.values.push(s);
  }
  track(): { times: Float64Array; values: string[] } {
    return { times: Float64Array.from(this.times), values: this.values.slice() };
  }
}

function uart(line: Line, t: number, byte: number, bt: number, stop = 1): number {
  line.set(t, 0);
  for (let b = 0; b < 8; b++) line.set(t + (1 + b) * bt, (byte >> b) & 1);
  line.set(t + 9 * bt, stop);
  if (stop === 0) line.set(t + 10 * bt, 1);
  return t + 10 * bt;
}

function canBits(id: number, data: number[], ext = false, rtr = false): number[] {
  const bits: number[] = [0];
  const put = (val: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push(Math.floor(val / 2 ** i) & 1); };
  if (ext) {
    put(Math.floor(id / 2 ** 18), 11);
    bits.push(1, 1); // SRR, IDE
    put(id % 2 ** 18, 18);
    bits.push(rtr ? 1 : 0, 0, 0);
  } else {
    put(id, 11);
    bits.push(rtr ? 1 : 0, 0, 0);
  }
  put(data.length, 4);
  if (!rtr) for (const d of data) put(d, 8);
  let crc = 0;
  for (const b of bits) {
    const nxt = b ^ ((crc >> 14) & 1);
    crc = (crc << 1) & 0x7fff;
    if (nxt) crc ^= 0x4599;
  }
  put(crc, 15);
  return bits;
}

/** Writes a CAN frame from `t`; returns its end (after the end of frame). */
function can(line: Line, t: number, bt: number, id: number, data: number[], o: { ext?: boolean; rtr?: boolean; ack?: boolean; flip?: number } = {}): number {
  const bits = canBits(id, data, o.ext, o.rtr);
  if (o.flip !== undefined) bits[o.flip] ^= 1;
  const out: number[] = [];
  let run = 0;
  let last = -1;
  for (const b of bits) {
    out.push(b);
    if (b === last) run++;
    else { last = b; run = 1; }
    if (run === 5) {
      const s = 1 - b;
      out.push(s);
      last = s;
      run = 1;
    }
  }
  out.push(1, o.ack === false ? 1 : 0, 1, 1, 1, 1, 1, 1, 1, 1);
  out.forEach((b, k) => line.set(t + k * bt, b));
  return t + (out.length + 3) * bt;
}

function trace(id: string, l: Line): ResolvedTrace {
  return { config: { id, label: id }, digital: { ...l.track(), width: 1, radix: 'bin', scope: '' }, x: new Float64Array(0), y: new Float64Array(0) } as unknown as ResolvedTrace;
}

const dec = (id: string, protocol: ProtocolDecoderConfig['protocol'], channels: Record<string, string>, baudRate?: number): ProtocolDecoderConfig => ({
  id, protocol, label: id.toUpperCase(), enabled: true, channels, subplot: 0, ...(baudRate ? { baudRate } : {}),
});

test('decodeCan reads standard, extended and remote frames with stuffing, CRC and ACK', () => {
  const bt = 1 / 500_000;
  const l = new Line(1);
  let t = 10 * bt;
  t = can(l, t, bt, 0x123, [0x01, 0x02, 0xff, 0x00, 0x00]) + 5 * bt;
  t = can(l, t, bt, 0x1abcdef0, [0x41, 0x42], { ext: true }) + 5 * bt;
  t = can(l, t, bt, 0x7ff, [0, 0, 0], { rtr: true }) + 5 * bt;
  t = can(l, t, bt, 0x055, [0xaa], { flip: 20 }) + 5 * bt;
  t = can(l, t, bt, 0x100, [0x10], { ack: false }) + 5 * bt;
  l.set(t + 30 * bt, 1);
  const { times, values } = l.track();
  const f = decodeCan(times, values, 500_000);
  assert.equal(f.length, 5, f.map((x) => x.label).join(' | '));
  assert.deepEqual([f[0].id, f[0].ext, f[0].dlc, f[0].data, f[0].flags], [0x123, false, 5, [1, 2, 0xff, 0, 0], undefined]);
  assert.equal(f[0].label, 'ID 0x123 [5] 01 02 FF 00 00');
  assert.deepEqual([f[1].id, f[1].ext, f[1].data], [0x1abcdef0, true, [0x41, 0x42]]);
  assert.deepEqual([f[2].id, f[2].rtr, f[2].dlc, f[2].data], [0x7ff, true, 3, []]);
  assert.ok(f[3].flags?.includes('CRC') && f[3].kind === 'error', `a flipped bit is a CRC error: ${f[3].label}`);
  assert.deepEqual(f[4].flags, ['NOACK']);
});

test('the packet table merges decoders by time, filters, pages and finds rows', () => {
  const bt = 1 / 1_000_000;
  const tx = new Line(1);
  let t = 5e-6;
  const text = 'Hello, packets!';
  const uStarts: number[] = [];
  for (const ch of text) {
    uStarts.push(t);
    t = uart(tx, t, ch.charCodeAt(0), bt) + 3 * bt;
  }
  uart(tx, t, 0x7e, bt, 0); // framing error
  // I2C: write 0x41 0x42 to 0x50, then a read from 0x51 refused.
  const scl = new Line(1);
  const sda = new Line(1);
  const q = 2e-6;
  let ti = 20e-6;
  const i2cByte = (b: number, ack: boolean) => {
    for (let k = 7; k >= -1; k--) {
      const bit = k >= 0 ? (b >> k) & 1 : ack ? 0 : 1;
      scl.set(ti, 0);
      sda.set(ti + q / 2, bit);
      scl.set(ti + q, 1);
      ti += 2 * q;
    }
  };
  const i2cStart = () => { sda.set(ti, 0); ti += q; };
  const i2cStop = () => { scl.set(ti, 0); sda.set(ti + q / 2, 0); scl.set(ti + q, 1); sda.set(ti + 1.5 * q, 1); ti += 3 * q; };
  i2cStart(); i2cByte(0x50 << 1, true); i2cByte(0x41, true); i2cByte(0x42, true); i2cStop();
  i2cStart(); i2cByte((0x51 << 1) | 1, false); i2cStop();
  const traces = [trace('tx', tx), trace('scl', scl), trace('sda', sda)];
  const decoders = [dec('u', 'uart', { rx: 'tx' }, 1_000_000), dec('i', 'i2c', { rx: 'sda', clk: 'scl' }), { ...dec('off', 'spi', { rx: 'tx', clk: 'scl' }), enabled: false }];
  const table = new PacketTable();
  table.update(decoders, traces);
  const rows = table.all();
  const uRows = rows.filter((r) => r.protocol === 'uart');
  const iRows = rows.filter((r) => r.protocol === 'i2c');
  assert.equal(uRows.length, text.length + 1);
  assert.equal(uRows.map((r) => r.ascii).join(''), `${text}~`);
  assert.deepEqual([uRows[0].hex, uRows[0].t0, uRows[0].flags], ['48', uStarts[0], '']);
  assert.deepEqual([uRows[text.length].hex, uRows[text.length].flags, uRows[text.length].error], ['7E', 'FE', true]);
  assert.deepEqual(iRows.map((r) => [r.addr, r.hex, r.flags]), [['0x50 W', '', 'ACK'], ['0x50 W', '41', 'ACK'], ['0x50 W', '42', 'ACK'], ['0x51 R', '', 'NACK']]);
  assert.ok(rows.every((r, i) => r.n === i && (i === 0 || rows[i - 1].t0 <= r.t0)), 'rows are numbered in start order');
  assert.equal(table.query({ offset: 0, limit: 10, text: '', protocols: [] }).decoders, 2);

  // The same inputs keep the rows; a changed setting rebuilds them.
  table.update(decoders, traces);
  assert.equal(table.all(), rows);
  table.update([{ ...decoders[0], baudRate: 500_000 }, decoders[1]], traces);
  assert.notEqual(table.all(), rows);
  table.update(decoders, traces);

  const p = table.query({ offset: 4, limit: 3, text: '', protocols: [] });
  assert.deepEqual([p.total, p.all, p.offset, p.rows.map((r) => r.n)], [rows.length, rows.length, 4, [4, 5, 6]]);
  const i2c = table.query({ offset: 0, limit: 100, text: '', protocols: ['i2c'] });
  assert.equal(i2c.total, 4);
  const nack = table.query({ offset: 0, limit: 100, text: 'nack', protocols: [] });
  assert.deepEqual(nack.rows.map((r) => r.addr), ['0x51 R']);
  const both = table.query({ offset: 0, limit: 100, text: '0x50 41', protocols: ['i2c', 'uart'] });
  assert.deepEqual(both.rows.map((r) => r.hex), ['41']);
  assert.equal(table.query({ offset: 0, limit: 100, text: 'fe', protocols: ['uart'] }).rows.length, 1);

  // A click on the ribbon at the middle of the 5th UART frame finds it; filtered out it is found but not shown.
  const fifth = uRows[4];
  const found = table.query({ offset: 0, limit: 4, text: '', protocols: [], find: { decoderId: 'u', t: (fifth.t0 + fifth.t1) / 2, tol: bt } });
  assert.deepEqual([found.hit, found.at, found.offset], [fifth.n, fifth.n, Math.floor(fifth.n / 4) * 4]);
  assert.ok(found.rows.some((r) => r.n === fifth.n));
  const hidden = table.query({ offset: 0, limit: 4, text: '', protocols: ['i2c'], find: { decoderId: 'u', t: fifth.t0 + bt, tol: bt } });
  assert.deepEqual([hidden.hit, hidden.at], [fifth.n, -1]);
  const byRow = table.query({ offset: 0, limit: 2, text: '', protocols: [], row: fifth.n });
  assert.equal(byRow.at, fifth.n);
  assert.equal(table.query({ offset: 0, limit: 4, text: '', protocols: [], find: { decoderId: 'u', t: 1, tol: bt } }).hit, -1);

  const [a, b] = packetZoomRange(fifth);
  assert.ok(a < fifth.t0 && b > fifth.t1 && Math.abs((a + b) / 2 - (fifth.t0 + fifth.t1) / 2) < 1e-12);
});

test('100 000 frames: built, filtered and paged fast enough for the table', async () => {
  const bt = 1e-6;
  const tx = new Line(1);
  let t = 2 * bt;
  for (let i = 0; i < 100_000; i++) t = uart(tx, t, (i * 37) & 0xff, bt) + bt;
  // Up to three runs, each on a new table (F55, worker/timingTest.ts).
  const r = await timedRetry(
    () => {
      const table = new PacketTable();
      const t0 = performance.now();
      table.update([dec('u', 'uart', { rx: 'tx' }, 1_000_000)], [trace('tx', tx)]);
      const built = performance.now() - t0;
      assert.equal(table.all().length, 100_000);
      const t1 = performance.now();
      const p = table.query({ offset: 99_990, limit: 50, text: '41', protocols: [] });
      const filtered = performance.now() - t1;
      assert.ok(p.total > 0 && p.rows.every((r) => r.hex === '41' || r.ascii.includes('41')));
      return { built, filtered };
    },
    ({ built, filtered }) => [built >= 3000 && `built in ${built.toFixed(0)} ms`, filtered >= 1000 && `filtered in ${filtered.toFixed(0)} ms`]
  );
  assert.deepEqual(r.problems, [], timedMessage('packet table', r));
});

test('packetRibbonAt finds the decoder row and time under the pointer', () => {
  const layout = {
    xDomain: { min: 0, max: 1, log: false, ticks: [], minorTicks: [] },
    subplots: [{ index: 0, x: 100, y: 50, width: 1000, height: 400, kind: 'analog' }],
  };
  const decs = [dec('a', 'uart', {}), { ...dec('x', 'spi', {}), enabled: false }, dec('b', 'can', {})];
  const at = packetRibbonAt(layout, decs, 600, 50 + 6 + 9);
  assert.ok(at && at.decoderId === 'a' && Math.abs(at.t - 0.5) < 1e-12 && Math.abs(at.tol - 0.008) < 1e-12, JSON.stringify(at));
  assert.equal(packetRibbonAt(layout, decs, 600, 50 + 6 + 22 + 9)?.decoderId, 'b');
  assert.equal(packetRibbonAt(layout, decs, 600, 50 + 6 + 19), null, 'between the rows');
  assert.equal(packetRibbonAt(layout, decs, 600, 50 + 6 + 44 + 9), null, 'below the last row');
  assert.equal(packetRibbonAt(layout, decs, 50, 60), null, 'outside the plot');
  assert.equal(packetRibbonAt(layout, [], 600, 65), null);
});

test('the core checks the packets request', () => {
  const ok = checkRequest({ v, type: 'packets', job: 1, offset: 0, limit: 200, text: 'ack', protocols: ['i2c'], find: { decoderId: 'dec_1', t: 1e-3, tol: 1e-6 } });
  assert.ok(ok.ok, ok.why);
  assert.deepEqual(ok.msg && 'find' in ok.msg ? ok.msg.find : null, { decoderId: 'dec_1', t: 1e-3, tol: 1e-6 });
  assert.ok(!checkRequest({ v, type: 'packets', job: 1, offset: 0, limit: 5000, text: '', protocols: [] }).ok, 'too many rows');
  assert.ok(!checkRequest({ v, type: 'packets', job: 1, offset: 0, limit: 10, text: '', protocols: ['usb'] }).ok, 'unknown protocol');
  assert.ok(!checkRequest({ v, type: 'packets', job: 1, offset: 0, limit: 10, text: 'x'.repeat(300), protocols: [] }).ok, 'text too long');
});
