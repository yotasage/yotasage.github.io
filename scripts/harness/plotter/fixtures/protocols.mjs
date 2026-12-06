// N10: VCD captures of UART, SPI, I2C and CAN lines made in memory (never written to fixtures/out), with the frames
// each one holds as the packet table should list them. The encoders here are the harness's own (CAN bit stuffing and
// CRC-15 written from the ISO 11898-1 frame layout), independent of lib/plotter/decoders.ts.
// The four-protocol capture is a CSV of 0/1 levels (analog traces, sliced by the decoders), the 100 000-frame UART
// flood a VCD (timescale 1 ns, a digital trace). Signals, in this order: uart_tx (115200 Bd), can_rx (500 kBd), spi_mosi, spi_sclk (mode 0, MSB
// first), i2c_sda, i2c_scl. Every line idles high except the SPI ones.

export const SIGNALS = ['uart_tx', 'can_rx', 'spi_mosi', 'spi_sclk', 'i2c_sda', 'i2c_scl'];
const IDS = ['!', '"', '#', '$', '%', '&'];
const UART_BT = 1e9 / 115200;
const CAN_BT = 2000;
const HEX = (b) => b.toString(16).toUpperCase().padStart(2, '0');
const ascii = (bytes) => bytes.map((b) => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.')).join('');

class Capture {
  constructor() {
    this.ev = [];
    this.level = [1, 1, 0, 0, 1, 1];
    this.frames = [];
  }
  set(t, sig, v) {
    const ns = Math.round(t);
    if (this.level[sig] === v) return;
    this.level[sig] = v;
    this.ev.push([ns, sig, v]);
  }
  frame(protocol, t0, fields) {
    this.frames.push({ protocol, t0: Math.round(t0) * 1e-9, ...fields });
  }
}

function uart(c, t, byte) {
  c.set(t, 0, 0);
  for (let b = 0; b < 8; b++) c.set(t + (1 + b) * UART_BT, 0, (byte >> b) & 1);
  c.set(t + 9 * UART_BT, 0, 1);
  c.frame('uart', t, { addr: '', hex: HEX(byte), ascii: ascii([byte]), flags: '' });
  return t + 10 * UART_BT;
}

function spi(c, t, byte, half = 500) {
  for (let k = 7; k >= 0; k--) {
    c.set(t, 2, (byte >> k) & 1);
    c.set(t + half, 3, 1);
    c.set(t + 2 * half, 3, 0);
    t += 2 * half;
  }
  return t;
}

function i2c(c, t, addr, rw, bytes, q = 2500) {
  c.set(t, 4, 0); // start: SDA falls while SCL is high
  t += q;
  const byte = (b, ack) => {
    const t0 = t;
    for (let k = 7; k >= -1; k--) {
      c.set(t, 5, 0);
      c.set(t + q / 2, 4, k >= 0 ? (b >> k) & 1 : ack ? 0 : 1);
      c.set(t + q, 5, 1);
      t += 2 * q;
    }
    return t0 + q; // the first rising SCL edge (where the decoder starts the byte)
  };
  const a = `0x${HEX(addr)} ${rw}`;
  const ta = byte((addr << 1) | (rw === 'R' ? 1 : 0), true);
  c.frame('i2c', ta, { addr: a, hex: '', ascii: '', flags: 'ACK' });
  for (const b of bytes) {
    const tb = byte(b, true);
    c.frame('i2c', tb, { addr: a, hex: HEX(b), ascii: ascii([b]), flags: 'ACK' });
  }
  c.set(t, 5, 0);
  c.set(t + q / 2, 4, 0);
  c.set(t + q, 5, 1);
  c.set(t + 1.5 * q, 4, 1); // stop: SDA rises while SCL is high
  return t + 3 * q;
}

function can(c, t, id, data, ext = false) {
  const bits = [0];
  const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push(Math.floor(v / 2 ** i) & 1); };
  if (ext) { put(Math.floor(id / 2 ** 18), 11); bits.push(1, 1); put(id % 2 ** 18, 18); bits.push(0, 0, 0); }
  else { put(id, 11); bits.push(0, 0, 0); }
  put(data.length, 4);
  for (const d of data) put(d, 8);
  let crc = 0;
  for (const b of bits) { const x = b ^ ((crc >> 14) & 1); crc = (crc << 1) & 0x7fff; if (x) crc ^= 0x4599; }
  put(crc, 15);
  const wire = [];
  let run = 0, last = -1;
  for (const b of bits) {
    wire.push(b);
    if (b === last) run++; else { last = b; run = 1; }
    if (run === 5) { wire.push(1 - b); last = 1 - b; run = 1; }
  }
  wire.push(1, 0, 1, 1, 1, 1, 1, 1, 1, 1); // CRC delimiter, ACK (a receiver pulls it low), ACK delimiter, end of frame
  wire.forEach((b, k) => c.set(t + k * CAN_BT, 1, b));
  const flags = ext ? 'EXT' : '';
  c.frame('can', t, { addr: `0x${id.toString(16).toUpperCase().padStart(ext ? 8 : 3, '0')}`, hex: data.map(HEX).join(' '), ascii: ascii(data), flags });
  return t + (wire.length + 3) * CAN_BT;
}

function vcd(c, endNs) {
  const head = ['$date Sun Dec  6 12:00:00 2026 $end', '$version plotter harness N10 $end', '$timescale 1ns $end', '$scope module bus $end'];
  SIGNALS.forEach((n, k) => head.push(`$var wire 1 ${IDS[k]} ${n} $end`));
  head.push('$upscope $end', '$enddefinitions $end', '#0', '$dumpvars', ...[1, 1, 0, 0, 1, 1].map((v, k) => `${v}${IDS[k]}`), '$end');
  const ev = c.ev.slice().sort((a, b) => a[0] - b[0]);
  const out = [head.join('\n')];
  let lastT = -1;
  let chunk = [];
  for (const [t, sig, v] of ev) {
    if (t !== lastT) { chunk.push(`#${t}`); lastT = t; }
    chunk.push(`${v}${IDS[sig]}`);
  }
  chunk.push(`#${endNs}`);
  out.push(chunk.join('\n'));
  return `${out.join('\n')}\n`;
}

/**
 * The same capture as a CSV of 0/1 levels (analog columns the decoders slice at their middle, so the decoder ribbon
 * is drawn over an analog plot): at each change a row 1 ns before it with the old levels and one at it.
 */
function csv(c, endNs) {
  const ev = c.ev.slice().sort((a, b) => a[0] - b[0]);
  const lv = [1, 1, 0, 0, 1, 1];
  const rows = [`time,${SIGNALS.join(',')}`, `0,${lv.join(',')}`];
  let last = 0;
  for (let i = 0; i < ev.length; ) {
    const t = ev[i][0];
    if (t - 1 > last) rows.push(`${t - 1}e-9,${lv.join(',')}`);
    while (i < ev.length && ev[i][0] === t) { lv[ev[i][1]] = ev[i][2]; i++; }
    rows.push(`${t}e-9,${lv.join(',')}`);
    last = t;
  }
  rows.push(`${endNs}e-9,${lv.join(',')}`);
  return `${rows.join('\n')}\n`;
}

/** The four-protocol capture: 7 UART bytes, 4 SPI bytes, an I2C write of 2 bytes, two CAN frames. */
export function protocolCapture() {
  const c = new Capture();
  let t = 10_000;
  for (const ch of 'Hi N10!') t = uart(c, t, ch.charCodeAt(0)) + 2 * UART_BT;
  t = 750_000;
  for (const b of [0x9f, 0x00, 0xef, 0x40]) {
    const t0 = t;
    t = spi(c, t, b);
    c.frame('spi', t0 + 500, { addr: '', hex: HEX(b), ascii: ascii([b]), flags: '' });
    t += 2000;
  }
  i2c(c, 800_000, 0x50, 'W', [0x00, 0x2a]);
  t = can(c, 900_000, 0x123, [0x11, 0x22, 0x33]) + 10 * CAN_BT;
  can(c, t, 0x18daf110, [0x02, 0x10, 0x03], true);
  const frames = c.frames.slice().sort((a, b) => a.t0 - b.t0);
  return { name: 'gen-protocols.csv', text: csv(c, 1_600_000), frames };
}

/** `n` UART bytes back to back (one idle bit between), printable ASCII: the 100 000-frame scroll fixture. */
export function uartFlood(n = 100_000) {
  const c = new Capture();
  let t = 20_000;
  for (let i = 0; i < n; i++) t = uart(c, t, 0x20 + ((i * 7) % 95)) + UART_BT;
  return { name: 'gen-uart-100k.vcd', text: vcd(c, Math.round(t + 20 * UART_BT)), frames: c.frames, first: c.frames[0], last: c.frames[n - 1] };
}
