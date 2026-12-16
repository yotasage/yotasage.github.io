// Step E4b of docs/inl-dnl/milestones-7.md (D88): a JPG's density in its JFIF APP0 segment, written and read back.
import assert from 'node:assert/strict';
import test from 'node:test';
import { jpgDpi, withJpgDpi } from './jpgDpi';

const seg = (marker: number, body: number[]): number[] => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body];
/** A JPEG's frame of segments (no image data is needed for the header). */
const jpeg = (...segs: number[][]): Uint8Array => new Uint8Array([0xff, 0xd8, ...segs.flat(), ...seg(0xda, [1, 1, 0, 0, 0x3f, 0]), 0x12, 0x34, 0xff, 0xd9]);
// As a canvas writes it: JFIF 1.01, units 0, aspect 1:1.
const JFIF0 = seg(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const DQT = seg(0xdb, [0, ...new Array(64).fill(1)]);
const EXIF = seg(0xe1, [0x45, 0x78, 0x69, 0x66, 0, 0, 1, 2, 3]);

test('the density is written into the canvas JFIF header and read back', () => {
  const src = jpeg(JFIF0, DQT);
  assert.equal(jpgDpi(src), null, 'units 0: no density');
  for (const dpi of [72, 96, 300, 600, 1200]) {
    const out = withJpgDpi(src, dpi);
    assert.equal(out.length, src.length);
    assert.equal(jpgDpi(out), dpi);
    // Nothing else changed.
    assert.deepEqual([...out.subarray(20)], [...src.subarray(20)]);
  }
  assert.equal(jpgDpi(src), null, 'the source is not changed');
  assert.equal(jpgDpi(withJpgDpi(src, 299.6)), 300);
  assert.equal(jpgDpi(withJpgDpi(src, 1e9)), 65535);
});

test('a JPEG without JFIF (Exif first) gets one right after SOI; dots per cm are read as dpi', () => {
  const src = jpeg(EXIF, DQT);
  const out = withJpgDpi(src, 300);
  assert.equal(out.length, src.length + 18);
  assert.deepEqual([...out.subarray(0, 4)], [0xff, 0xd8, 0xff, 0xe0]);
  assert.equal(jpgDpi(out), 300);
  assert.deepEqual([...out.subarray(20)], [...src.subarray(2)]);
  const cm = jpeg(seg(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 2, 0, 118, 0, 118, 0, 0]));
  assert.equal(jpgDpi(cm), 300);
  assert.throws(() => withJpgDpi(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), 300));
  assert.equal(jpgDpi(new Uint8Array([1, 2, 3])), null);
});
