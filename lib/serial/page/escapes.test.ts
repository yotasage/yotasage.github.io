import test from 'node:test';
import assert from 'node:assert/strict';

import { defaultSendEnd, encodeSend, escapeBytes, escapeText } from './escapes';
import { keyBytes } from './keys';

const enc = new TextEncoder();
const bytesOf = (t: string, esc = true, end: Parameters<typeof encodeSend>[2] = 'none') => {
  const r = encodeSend(t, esc, end);
  assert.ok(r.bytes, `no error for ${JSON.stringify(t)}`);
  return [...r.bytes!];
};

/** A small seeded generator (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('escapes: text to bytes', () => {
  assert.deepEqual(bytesOf('abc'), [97, 98, 99]);
  assert.deepEqual(bytesOf('\\r\\n\\t\\\\\\0\\e'), [13, 10, 9, 92, 0, 27]);
  assert.deepEqual(bytesOf('\\xFF\\x00\\x7f'), [0xff, 0, 0x7f]);
  assert.deepEqual(bytesOf('\\u00e9'), [0xc3, 0xa9]);
  assert.deepEqual(bytesOf('\\u{1F600}'), [0xf0, 0x9f, 0x98, 0x80]);
  assert.deepEqual(bytesOf('\\uD83D\\uDE00'), [0xf0, 0x9f, 0x98, 0x80]);
  assert.deepEqual(bytesOf('é😀'), [...enc.encode('é😀')]);
  assert.deepEqual(bytesOf('a\uD800b'), [97, 0xef, 0xbf, 0xbd, 98]);
  assert.deepEqual(bytesOf('get all', true, 'crlf'), [...enc.encode('get all\r\n')]);
  assert.deepEqual(bytesOf('x', true, 'cr'), [120, 13]);
  assert.deepEqual(bytesOf('\\n', false, 'lf'), [92, 110, 10]);
  assert.deepEqual(bytesOf('C:\\temp', false), [...enc.encode('C:\\temp')]);
  assert.deepEqual(bytesOf(''), []);
});

test('escapes: errors name the escape', () => {
  const err = (t: string) => {
    const r = encodeSend(t);
    assert.ok(r.error, `an error for ${JSON.stringify(t)}`);
    return [r.error!.code, r.error!.at, r.error!.end];
  };
  assert.deepEqual(err('C:\\qemp'), ['unknown', 2, 4]);
  assert.deepEqual(err('ab\\😀'), ['unknown', 2, 5]);
  assert.deepEqual(err('\\x4'), ['hex', 0, 3]);
  assert.deepEqual(err('\\xG1zz'), ['hex', 0, 4]);
  assert.deepEqual(err('ab\\'), ['trailing', 2, 3]);
  assert.deepEqual(err('\\u12'), ['unicode', 0, 4]);
  assert.deepEqual(err('\\u{}'), ['unicode', 0, 4]);
  assert.deepEqual(err('\\u{12'), ['unicode', 0, 5]);
  assert.deepEqual(err('\\u{110000}'), ['range', 0, 10]);
  assert.deepEqual(err('\\uD800x'), ['surrogate', 0, 6]);
  assert.deepEqual(err('\\uDC00'), ['surrogate', 0, 6]);
});

test('escapes: bytes to text, exact cases', () => {
  const b = Uint8Array.of(0x41, 0x0d, 0x0a, 0x5c, 0xc3, 0xa9, 0xff, 0xe2, 0x80, 0x8b, 0x07, 0x1b, 0x00, 0x7f);
  assert.equal(escapeBytes(b), 'A\\r\\n\\\\é\\xFF\\u200B\\x07\\e\\0\\x7F');
  assert.equal(escapeBytes(Uint8Array.of(0xc0, 0x80)), '\\xC0\\x80'); // overlong
  assert.equal(escapeBytes(Uint8Array.of(0xed, 0xa0, 0x80)), '\\xED\\xA0\\x80'); // a surrogate
  assert.equal(escapeBytes(Uint8Array.of(0xe2, 0x82)), '\\xE2\\x82'); // cut short
  assert.equal(escapeBytes(Uint8Array.of(0xf4, 0x90, 0x80, 0x80)), '\\xF4\\x90\\x80\\x80'); // past U+10FFFF
  assert.equal(escapeBytes(Uint8Array.of(0xc2, 0x85)), '\\u0085'); // C1 control
  assert.equal(escapeBytes(enc.encode('T1 31.25 C 😀')), 'T1 31.25 C 😀');
  assert.equal(escapeBytes(enc.encode('\u{F0000}')), '\\u{F0000}'); // private use
  const long = 'x'.repeat(100_000);
  assert.equal(escapeBytes(enc.encode(long)), long);
});

test('escapes: any bytes round-trip through escapeBytes and encodeSend', () => {
  const r = rng(7);
  const pieces = [[0xc3, 0xa9], [0xe2, 0x82, 0xac], [0xf0, 0x9f, 0x98, 0x80], [0x5c], [0x0d, 0x0a], [0xed, 0xa0, 0x80], [0xc2, 0x85], [0xef, 0xbb, 0xbf]];
  for (let k = 0; k < 3000; k++) {
    const out: number[] = [];
    const n = Math.floor(r() * 48);
    for (let i = 0; i < n; i++) {
      const p = r();
      if (p < 0.4) out.push(Math.floor(r() * 256));
      else if (p < 0.7) out.push(...pieces[Math.floor(r() * pieces.length)]);
      else out.push(32 + Math.floor(r() * 95));
    }
    const b = Uint8Array.from(out);
    const text = escapeBytes(b);
    const back = encodeSend(text);
    assert.ok(back.bytes, text);
    assert.deepEqual([...back.bytes!], out, text);
  }
});

test('escapes: escapeText sends what TextEncoder would', () => {
  const r = rng(11);
  const chars = ['a', '\\', '\t', '\r', '\n', '\u0000', '\u001b', 'é', '😀', '\uD800', '\uDC00', '\u200B', '\uFFFD', ' ', 'Z', '\u0085'];
  for (let k = 0; k < 2000; k++) {
    let s = '';
    const n = Math.floor(r() * 24);
    for (let i = 0; i < n; i++) s += chars[Math.floor(r() * chars.length)];
    const back = encodeSend(escapeText(s));
    assert.ok(back.bytes, JSON.stringify(s));
    assert.deepEqual([...back.bytes!], [...enc.encode(s)], JSON.stringify(s));
  }
  assert.equal(escapeText('plain'), 'plain');
  assert.equal(escapeText('a\tb\u0007'), 'a\\tb\\x07');
  assert.equal(escapeText('\uD800'), '\\uFFFD');
});

test('escapes: the default line end', () => {
  assert.equal(defaultSendEnd('crlf', 'lf'), 'crlf');
  assert.equal(defaultSendEnd('lfcr', 'lf'), 'crlf');
  assert.equal(defaultSendEnd('cr', 'lf'), 'cr');
  assert.equal(defaultSendEnd('lf', 'crlf'), 'lf');
  assert.equal(defaultSendEnd(null, 'cr'), 'cr');
  assert.equal(defaultSendEnd('lf', 'lf', 0x2e8a), 'crlf');
});

test('keys: type in terminal', () => {
  const k = (key: string, mods: { ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean; metaKey?: boolean } = {}, o = {}) => {
    const b = keyBytes({ key, ...mods }, o);
    return b ? [...b] : null;
  };
  assert.deepEqual(k('a'), [97]);
  assert.deepEqual(k('Ø'), [0xc3, 0x98]);
  assert.deepEqual(k('😀'), [0xf0, 0x9f, 0x98, 0x80]);
  assert.deepEqual(k('c', { ctrlKey: true }), [3]);
  assert.deepEqual(k('C', { ctrlKey: true, shiftKey: true }), null);
  assert.deepEqual(k('v', { ctrlKey: true, shiftKey: true }), null);
  assert.deepEqual(k('[', { ctrlKey: true }), [0x1b]);
  assert.deepEqual(k(' ', { ctrlKey: true }), [0]);
  assert.deepEqual(k('@', { ctrlKey: true, altKey: true }), [64]); // AltGr+2 on a Norwegian keyboard
  assert.deepEqual(k('x', { altKey: true }), [0x1b, 120]);
  assert.deepEqual(k('Enter'), [13]);
  assert.deepEqual(k('Enter', {}, { enter: 'crlf' }), [13, 10]);
  assert.deepEqual(k('Backspace'), [0x7f]);
  assert.deepEqual(k('Backspace', {}, { backspace: 'bs' }), [8]);
  assert.deepEqual(k('Backspace', { ctrlKey: true }), [8]);
  assert.deepEqual(k('Tab', { shiftKey: true }), [...enc.encode('\x1b[Z')]);
  assert.deepEqual(k('ArrowUp'), [...enc.encode('\x1b[A')]);
  assert.deepEqual(k('ArrowUp', {}, { appCursor: true }), [...enc.encode('\x1bOA')]);
  assert.deepEqual(k('ArrowLeft', { ctrlKey: true }), [...enc.encode('\x1b[1;5D')]);
  assert.deepEqual(k('Delete'), [...enc.encode('\x1b[3~')]);
  assert.deepEqual(k('PageDown', { shiftKey: true }), [...enc.encode('\x1b[6;2~')]);
  assert.equal(k('F5'), null);
  assert.equal(k('Shift'), null);
  assert.equal(k('Dead'), null);
  assert.equal(k('a', { metaKey: true }), null);
  assert.equal(k('é', { ctrlKey: true }), null);
});
