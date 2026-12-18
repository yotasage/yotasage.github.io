// The rehearsal's feed: a log whose every byte is a pure function of (seed, offset), so the sender regenerates any
// range above the highest ACK without storing it, and the receiver recomputes each received range to count lost,
// duplicated and corrupt bytes. Plain ES module, no Node APIs: the browser worker of N3b imports it unchanged.
//
// A line is LINE (128) bytes: "<offset, 16 digits>,<seq, 10 digits>,<99 characters of text>\n". The text comes from
// a small PRNG seeded by (seed, seq). Line i starts at offset i * LINE, so whole lines are whole records.

export const LINE = 128;
const TEXT = LINE - 16 - 1 - 10 - 1 - 1; // 99
const CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .:;=+-_/()[]<>#%*!?@$&^~|';
const CODES = new Uint8Array(64);
for (let i = 0; i < 64; i++) CODES[i] = CHARS.charCodeAt(i);
const DIGITS = 48;

function writeDigits(out, at, value, width) {
  let v = value;
  for (let i = width - 1; i >= 0; i--) {
    out[at + i] = DIGITS + (v % 10);
    v = Math.floor(v / 10);
  }
}

// One line into out[at, at + LINE).
export function writeLine(seed, seq, out, at) {
  writeDigits(out, at, seq * LINE, 16);
  out[at + 16] = 44; // ,
  writeDigits(out, at + 17, seq, 10);
  out[at + 27] = 44;
  // splitmix32 over (seed, seq): seq can exceed 2^32 in theory; mix its high part in too.
  let s = (seed ^ Math.imul(seq >>> 0, 0x9e3779b9) ^ Math.imul(Math.floor(seq / 4294967296), 0x85ebca6b)) >>> 0;
  let p = at + 28;
  for (let i = 0; i < TEXT; ) {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    z = (z ^ (z >>> 16)) >>> 0;
    for (let k = 0; k < 5 && i < TEXT; k++, i++) {
      out[p++] = CODES[z & 63];
      z >>>= 6;
    }
  }
  out[at + LINE - 1] = 10; // \n
}

// The bytes [offset, offset + length) of the feed with this seed.
export function bytesAt(seed, offset, length) {
  const out = new Uint8Array(length);
  if (length === 0) return out;
  const first = Math.floor(offset / LINE);
  const last = Math.floor((offset + length - 1) / LINE);
  const line = new Uint8Array(LINE);
  let w = 0;
  for (let q = first; q <= last; q++) {
    const lineStart = q * LINE;
    const from = Math.max(offset, lineStart) - lineStart;
    const to = Math.min(offset + length, lineStart + LINE) - lineStart;
    if (from === 0 && to === LINE) {
      writeLine(seed, q, out, w);
    } else {
      writeLine(seed, q, line, 0);
      out.set(line.subarray(from, to), w);
    }
    w += to - from;
  }
  return out;
}

// Compares received bytes with the feed: the number of bytes that differ (0 = all correct).
export function countWrong(seed, offset, bytes) {
  const want = bytesAt(seed, offset, bytes.length);
  let bad = 0;
  for (let i = 0; i < bytes.length; i++) if (bytes[i] !== want[i]) bad++;
  return bad;
}

// The schedule: how many bytes exist (whole lines only) `ms` after the feed's start. `rate` in bytes a second;
// optional bursts: every `burstEvery` ms the rate is `burstRate` for `burstLen` ms.
export function makeSchedule({ rate, burstRate = 0, burstEvery = 0, burstLen = 0 }) {
  const raw = (ms) => {
    let b = (rate * ms) / 1000;
    if (burstEvery > 0 && burstLen > 0 && burstRate > rate) {
      const cycles = Math.floor(ms / burstEvery);
      const inCycle = Math.min(ms - cycles * burstEvery, burstLen);
      b += ((burstRate - rate) * (cycles * burstLen + inCycle)) / 1000;
    }
    return b;
  };
  const bytesBy = (ms) => (ms <= 0 ? 0 : Math.floor(raw(ms) / LINE) * LINE);
  // The time at which byte `offset` was generated (ms after start): the inverse of bytesBy, by bisection.
  const timeOf = (offset) => {
    let lo = 0;
    let hi = Math.max(1, ((offset + LINE) / Math.max(1, rate)) * 1000);
    while (bytesBy(hi) <= offset) hi *= 2;
    for (let i = 0; i < 40 && hi - lo > 0.5; i++) {
      const mid = (lo + hi) / 2;
      if (bytesBy(mid) > offset) hi = mid;
      else lo = mid;
    }
    return hi;
  };
  return { bytesBy, timeOf, rate };
}

// The file name that carries the seed, so the receiver knows what to recompute: "feed-<seed as 8 hex>".
export function feedName(seed, label = '') {
  return `feed-${(seed >>> 0).toString(16).padStart(8, '0')}${label ? '-' + label : ''}`;
}
export function seedOfName(name) {
  const m = /^feed-([0-9a-f]{8})(?:-|$)/.exec(String(name));
  return m ? parseInt(m[1], 16) >>> 0 : null;
}
