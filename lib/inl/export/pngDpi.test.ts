// P6c-2 (D54): the PNG's pHYs chunk: CRC-32 against the standard's check value and a known chunk CRC, the chunk placed
// after IHDR with 300 dpi read back, a second call leaving the file alone, and files that are not PNGs untouched.
import assert from 'node:assert/strict';
import test from 'node:test';
import { crc32, pngDpi, withDpi } from './pngDpi';

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

/** A PNG's signature, IHDR (1 × 1, grey, 8 bit) and IEND: enough for the chunk walk. */
function tinyPng(): Uint8Array {
  const ihdr = new Uint8Array(25);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, 13);
  ihdr.set(ascii('IHDR'), 4);
  v.setUint32(8, 1);
  v.setUint32(12, 1);
  ihdr[16] = 8;
  v.setUint32(21, crc32(ihdr.subarray(4, 21)));
  const iend = new Uint8Array([0, 0, 0, 0, ...ascii('IEND'), 0xae, 0x42, 0x60, 0x82]);
  return Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...ihdr, ...iend]);
}

test('crc32: the check value of "123456789" and the IEND chunk CRC', () => {
  assert.equal(crc32(ascii('123456789')), 0xcbf43926);
  assert.equal(crc32(ascii('IEND')), 0xae426082);
});

test('withDpi: a pHYs after IHDR, 300 dpi read back, valid CRC, once only', () => {
  const png = tinyPng();
  const out = withDpi(png, 300);
  assert.equal(out.length, png.length + 21);
  const v = new DataView(out.buffer);
  assert.equal(String.fromCharCode(...out.subarray(37, 41)), 'pHYs');
  assert.equal(v.getUint32(33), 9);
  assert.equal(v.getUint32(41), 11811); // 300 / 0.0254 rounded
  assert.equal(v.getUint32(45), 11811);
  assert.equal(out[49], 1);
  assert.equal(v.getUint32(50), crc32(out.subarray(37, 50)));
  assert.ok(Math.abs((pngDpi(out) ?? 0) - 300) < 0.01);
  assert.equal(pngDpi(png), null);
  assert.equal(withDpi(out, 600), out, 'a file with a pHYs is left as it is');
  assert.deepEqual([...out.subarray(out.length - 12)], [...png.subarray(png.length - 12)], 'IEND kept at the end');
});

test('withDpi: not a PNG, or no DPI: unchanged', () => {
  const junk = ascii('not a png at all, just text bytes long enough');
  assert.equal(withDpi(junk, 300), junk);
  const png = tinyPng();
  assert.equal(withDpi(png, 0), png);
  assert.equal(withDpi(png, NaN), png);
});
