import test from 'node:test';
import assert from 'node:assert/strict';

import { MARK } from './ansi';
import { createRandom } from './devices/random';
import { BLOCK_LINES, BOOKMARK, GAP, LineStore, MARKS, NOTE, SENT, WIDE } from './store';

/** Adds an ASCII line fast (the splitter's path) with one style run from `styleAt` when given. */
function addAscii(store: LineStore, text: string, time: number, flags = 0, style = 0, styleAt = -1): number {
  const cps = new Uint32Array(text.length);
  const sty = new Uint16Array(text.length);
  for (let k = 0; k < text.length; k++) {
    cps[k] = text.charCodeAt(k);
    sty[k] = styleAt >= 0 && k >= styleAt ? style : 0;
  }
  return store.appendCodes(cps, sty, text.length, time, time + 0.5, flags);
}

const line80 = (n: number) => `${String(n).padStart(10, '0')} ${'x'.repeat(69)}`;

test('store: lines read back with their times, flags and style runs', () => {
  const s = new LineStore();
  const red = s.styles.intern(2, 0, 0);
  assert.equal(addAscii(s, 'hello world', 1000.25, GAP, red, 6), 0);
  assert.equal(s.appendText('sent: ab\tc\r\n', 2000, SENT), 1);
  assert.equal(s.appendText('T1 23.4 °C 😀', 3000, NOTE, red), 2);
  assert.deepEqual([0, 1, 2].map((n) => s.text(n)), ['hello world', 'sent: ab\tc␍␊', 'T1 23.4 °C 😀']);
  assert.equal(s.time(0), 1000.25);
  assert.equal(s.endTime(0), 1000.75);
  assert.equal(s.flags(0), GAP);
  assert.equal(s.flags(1), SENT | MARKS | WIDE);
  assert.equal(s.flags(2), NOTE | WIDE);
  assert.deepEqual(Array.from(s.runs(0).at), [6]);
  assert.deepEqual(Array.from(s.runs(0).style), [red]);
  const r1 = s.runs(1);
  assert.deepEqual(Array.from(r1.at), [10]);
  assert.equal(s.styles.attrs[r1.style[0]], MARK);
  assert.deepEqual(Array.from(s.runs(2).at), [0]);
  assert.equal(s.byteLength(2), new TextEncoder().encode('T1 23.4 °C 😀').length);
  assert.equal(s.textRange(0, 3), 'hello world\nsent: ab\tc␍␊\nT1 23.4 °C 😀');
  assert.ok(Number.isNaN(s.deviceTime(1)));
  s.setDeviceTime(1, 12.5);
  assert.equal(s.deviceTime(1), 12.5);
  s.setFlags(1, BOOKMARK, true);
  assert.equal(s.findFlag(0, BOOKMARK, 1), 1);
  assert.equal(s.findFlag(2, BOOKMARK, -1), 1);
  s.setFlags(1, BOOKMARK, false);
  assert.equal(s.findFlag(0, BOOKMARK, 1), -1);
});

test('store: 1 M lines against the line limit drop the oldest; numbers, times and text stay right', () => {
  const s = new LineStore({ lines: 1_000_000 });
  const total = 1_100_000;
  for (let n = 0; n < total; n++) addAscii(s, line80(n), n * 0.1);
  assert.equal(s.size, 1_000_000);
  assert.equal(s.first, 100_000);
  assert.equal(s.end, total);
  assert.equal(s.dropped, 100_000);
  assert.equal(s.text(s.first), line80(100_000));
  assert.equal(s.text(total - 1), line80(total - 1));
  assert.equal(s.text(543_210), line80(543_210));
  assert.equal(s.oldestTime(), 100_000 * 0.1);
  assert.equal(s.bytes, 1_000_000 * 81);
  // Blocks before the oldest line are given back: about 81 B of text + 22 B a line.
  assert.ok(s.memory() < 1_000_000 * 110 + 2 * BLOCK_LINES * 120, `memory ${s.memory()}`);
  assert.equal(s.has(99_999), false);
  assert.equal(s.has(100_000), true);
  s.setLimits({ lines: 10 });
  assert.equal(s.size, 10);
  assert.equal(s.text(s.first), line80(total - 10));
  s.clear();
  assert.equal(s.size, 0);
  assert.ok(Number.isNaN(s.oldestTime()));
  assert.equal(addAscii(s, 'after clear', 0), total);
  assert.equal(s.text(total), 'after clear');
});

test('store: the byte limit keeps the text bytes at or under it', () => {
  const s = new LineStore({ bytes: 1 << 20 });
  for (let n = 0; n < 50_000; n++) addAscii(s, line80(n), n);
  assert.ok(s.bytes <= 1 << 20);
  assert.equal(s.size, Math.floor((1 << 20) / 81));
  assert.equal(s.text(s.first), line80(s.first));
  assert.equal(s.oldestTime(), s.first);
});

test('store: random lines, limits and clears against a plain array', () => {
  const rnd = createRandom(5);
  const words = ['a', 'bc', 'déf', '€', '😀', 'xyz123', ''];
  for (let round = 0; round < 6; round++) {
    const lim = { lines: 1 + rnd.int(0, 8999), bytes: 2000 + rnd.int(0, 399999) };
    const s = new LineStore(lim);
    const ref: { n: number; text: string; bytes: number; t: number }[] = [];
    let bytes = 0;
    const enc = new TextEncoder();
    for (let n = 0; n < 20_000; n++) {
      let text = '';
      for (let k = rnd.int(0, 11); k > 0; k--) text += rnd.pick(words);
      if (rnd.next() < 0.0005) {
        s.clear();
        ref.length = 0;
        bytes = 0;
      }
      s.appendText(text, n, 0);
      const b = enc.encode(text).length + 1;
      ref.push({ n, text, bytes: b, t: n });
      bytes += b;
      while (ref.length > lim.lines || bytes > lim.bytes) bytes -= ref.shift()!.bytes;
    }
    assert.equal(s.size, ref.length, `round ${round}`);
    assert.equal(s.bytes, bytes);
    if (ref.length > 0) assert.equal(s.first, ref[0].n);
    for (const r of ref) {
      assert.equal(s.text(r.n), r.text);
      assert.equal(s.time(r.n), r.t);
      assert.equal((s.flags(r.n) & WIDE) !== 0, /[^\x00-\x7f]/.test(r.text));
    }
    if (ref.length > 2) assert.equal(s.textRange(ref[1].n, ref[ref.length - 1].n + 1), ref.slice(1).map((r) => r.text).join('\n'));
  }
});
