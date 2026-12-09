import test from 'node:test';
import assert from 'node:assert/strict';

import { BAD, BAD_REPLAY, ByteDecoder, bytesOfMarkedText, MORE, writeByteMark, writeControlMark, type TextEncodingName } from './decode';
import { MARK } from './ansi';
import { createRandom } from './devices/random';
import { LineSplitter } from './lines';
import { LineStore, MARKS } from './store';

interface Piece {
  text: string;
  bad?: number[];
}

/** Decodes with ByteDecoder as the splitter does, keeping characters and bad subparts apart. */
function decodeAll(bytes: Uint8Array, cuts: number[], encoding: TextEncodingName = 'utf-8'): Piece[] {
  const d = new ByteDecoder(encoding);
  const out: Piece[] = [];
  const give = (b: number): void => {
    const r = d.step(b);
    if (r >= 0) out.push({ text: String.fromCodePoint(r) });
    else if (r === BAD || r === BAD_REPLAY) {
      out.push({ text: '', bad: Array.from(d.bytes.subarray(0, d.count)) });
      if (r === BAD_REPLAY) give(b);
    } else assert.equal(r, MORE);
  };
  let from = 0;
  for (const c of [...cuts, bytes.length]) {
    for (let i = from; i < c; i++) give(bytes[i]);
    from = c;
  }
  const n = d.flush();
  if (n > 0) out.push({ text: '', bad: Array.from(d.bytes.subarray(0, n)) });
  return out;
}

function randomBytes(seed: number, n: number): Uint8Array {
  const r = createRandom(seed);
  const enc = new TextEncoder();
  const parts: number[] = [];
  const valid = ['a', 'é', '€', '😀', '°', 'Ω', '\u0085', '￿', '\u{10ffff}'];
  const odd = [0xff, 0xfe, 0xc0, 0xc1, 0x80, 0xbf, 0xe0, 0xed, 0xf0, 0xf4, 0xf5, 0xa0, 0x90, 0x8f];
  while (parts.length < n) {
    const k = r.next();
    if (k < 0.4) parts.push(...enc.encode(r.pick(valid)));
    else if (k < 0.7) parts.push(r.pick(odd));
    else if (k < 0.85) parts.push(...enc.encode(r.pick(valid)).subarray(0, 1 + r.int(0, 2)));
    else parts.push(0x20 + r.int(0, 94));
  }
  return Uint8Array.from(parts);
}

test('decode: UTF-8 agrees with TextDecoder: the same characters, one mark per U+FFFD, every byte kept', () => {
  const td = new TextDecoder('utf-8');
  for (let seed = 1; seed <= 200; seed++) {
    const bytes = randomBytes(seed, 300);
    const ref = td.decode(bytes);
    const r = createRandom(seed + 1000);
    const cuts: number[] = [];
    for (let i = r.int(0, 4); i < bytes.length; i += 1 + r.int(0, 5)) cuts.push(i);
    const got = decodeAll(bytes, cuts);
    assert.deepEqual(got, decodeAll(bytes, []), `seed ${seed}: chunking changes nothing`);
    assert.equal(got.map((p) => (p.bad ? '�' : p.text)).join(''), ref, `seed ${seed}`);
    const back: number[] = [];
    const enc = new TextEncoder();
    for (const p of got) back.push(...(p.bad ?? enc.encode(p.text)));
    assert.deepEqual(Uint8Array.from(back), bytes, `seed ${seed}: bytes kept`);
  }
});

test('decode: the WHATWG cases: overlong, surrogate, past U+10FFFF, truncated', () => {
  const cases: [number[], (string | number[])[]][] = [
    [[0xc0, 0xaf], [[0xc0], [0xaf]]],
    [[0xe0, 0x80, 0xaf], [[0xe0], [0x80], [0xaf]]],
    [[0xed, 0xa0, 0x80], [[0xed], [0xa0], [0x80]]],
    [[0xf4, 0x90, 0x80, 0x80], [[0xf4], [0x90], [0x80], [0x80]]],
    [[0xe2, 0x82, 0x41], [[0xe2, 0x82], 'A']],
    [[0xf0, 0x9f, 0x98], [[0xf0, 0x9f, 0x98]]],
    [[0xe2, 0x82, 0xac], ['€']],
  ];
  for (const [bytes, want] of cases) {
    const got = decodeAll(Uint8Array.from(bytes), []).map((p) => p.bad ?? p.text);
    assert.deepEqual(got, want, JSON.stringify(bytes));
  }
});

test('decode: Latin-1 and ASCII', () => {
  const bytes = Uint8Array.from([0x41, 0xe9, 0x85, 0xff]);
  assert.deepEqual(decodeAll(bytes, [], 'latin1').map((p) => p.bad ?? p.text), ['A', 'é', [0x85], 'ÿ']);
  assert.deepEqual(decodeAll(bytes, [], 'ascii').map((p) => p.bad ?? p.text), ['A', [0xe9], [0x85], [0xff]]);
});

test('decode: marks look as D3 says and give their bytes back', () => {
  const out = new Uint32Array(16);
  const str = (n: number) => String.fromCodePoint(...out.subarray(0, n));
  assert.equal(str(writeByteMark([0xff], 1, out, 0)), '⟨FF⟩');
  assert.equal(str(writeByteMark([0xf0, 0x9f, 0x98], 3, out, 0)), '⟨F0 9F 98⟩');
  assert.equal(str(writeControlMark(0, out, 0)), '␀');
  assert.equal(str(writeControlMark(0x0d, out, 0)), '␍');
  assert.equal(str(writeControlMark(0x1b, out, 0)), '⟨1B⟩');
  assert.equal(str(writeControlMark(0x7f, out, 0)), '␡');
  assert.equal(str(writeControlMark(0x85, out, 0)), '⟨C2 85⟩');
  assert.deepEqual(bytesOfMarkedText('a⟨FF⟩␀é'), Uint8Array.from([0x61, 0xff, 0x00, 0xc3, 0xa9]));
});

test('decode: through the splitter, random bytes keep every byte as text or a mark, in any chunking', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const bytes = randomBytes(seed, 400);
    const r = createRandom(seed);
    const run = (cut: boolean) => {
      const store = new LineStore();
      const s = new LineSplitter(store, { pauseMs: 0 });
      for (let i = 0; i < bytes.length; ) {
        const n = cut ? 1 + r.int(0, 8) : bytes.length;
        s.push(bytes.subarray(i, i + n), i);
        i += n;
      }
      s.flush();
      return store;
    };
    const a = run(false), b = run(true);
    assert.equal(a.size, 1);
    assert.equal(b.text(0), a.text(0));
    assert.deepEqual(Array.from(b.runs(0).at), Array.from(a.runs(0).at));
    assert.deepEqual(rawBytes(a, 0), bytes, `seed ${seed}`);
    const runs = a.runs(0);
    assert.equal((a.flags(0) & MARKS) !== 0, Array.from(runs.style).some((id) => (a.styles.attrs[id] & MARK) !== 0));
  }
});

/** The bytes a stored line stands for: marked stretches (by their style) read back as marks, the rest as UTF-8. */
function rawBytes(store: LineStore, n: number): Uint8Array {
  const text = store.text(n);
  const { at, style } = store.runs(n);
  const out: number[] = [];
  const cuts = [0, ...at, text.length];
  const marked = [false, ...Array.from(style, (id) => (store.styles.attrs[id] & MARK) !== 0)];
  const enc = new TextEncoder();
  for (let k = 0; k + 1 < cuts.length; k++) {
    const part = text.slice(cuts[k], cuts[k + 1]);
    for (const b of marked[k] ? bytesOfMarkedText(part) : enc.encode(part)) out.push(b);
  }
  return Uint8Array.from(out);
}
