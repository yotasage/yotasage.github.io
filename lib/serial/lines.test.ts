import test from 'node:test';
import assert from 'node:assert/strict';

import { deviceById } from './devices/index';
import { fireHoseLine } from './devices/fireHose';
import { GADGET_PROMPT } from './devices/bootingGadget';
import { createRandom } from './devices/random';
import { simulate } from './devices/simulate';
import { LineSplitter, type LineOptions } from './lines';
import { CUT, GAP, LineStore, MARKS, PAUSED } from './store';

const enc = new TextEncoder();
type Piece = string | Uint8Array | [string | Uint8Array, number];

function feed(pieces: Piece[], options: Partial<LineOptions> = {}, close = false) {
  const store = new LineStore();
  const s = new LineSplitter(store, options);
  let t = 0;
  for (const p of pieces) {
    const [data, time] = Array.isArray(p) ? p : [p, (t += 1)];
    s.push(typeof data === 'string' ? enc.encode(data) : data, time);
  }
  if (close) s.flush();
  const lines: string[] = [];
  for (let n = store.first; n < store.end; n++) lines.push(store.text(n));
  return { store, s, lines };
}

/** Every way of cutting `text` in two, and 20 random chunkings, give the same lines as one chunk. */
function chunkInvariant(text: string, options: Partial<LineOptions> = {}) {
  const bytes = enc.encode(text);
  const whole = feed([bytes], options, true);
  const ref = whole.lines;
  const flags = Array.from({ length: whole.store.size }, (_, k) => whole.store.flags(k));
  for (let cut = 1; cut < bytes.length; cut++) {
    const r = feed([bytes.subarray(0, cut), bytes.subarray(cut)], options, true);
    assert.deepEqual(r.lines, ref, `cut at ${cut} of ${JSON.stringify(text)}`);
  }
  const rnd = createRandom(bytes.length);
  for (let k = 0; k < 20; k++) {
    const pieces: Uint8Array[] = [];
    for (let i = 0; i < bytes.length; ) {
      const n = 1 + rnd.int(0, 3);
      pieces.push(bytes.subarray(i, i + n));
      i += n;
    }
    const r = feed(pieces, options, true);
    assert.deepEqual(r.lines, ref);
    assert.deepEqual(Array.from({ length: r.store.size }, (_, j) => r.store.flags(j)), flags);
  }
  return whole;
}

test('lines: auto detects LF, CRLF, CR and LFCR, and shows it for the chip', () => {
  const cases: [string, string[], string][] = [
    ['a\nb\n', ['a', 'b'], 'lf'],
    ['a\r\nb\r\n', ['a', 'b'], 'crlf'],
    ['a\rb\r', ['a', 'b'], 'cr'],
    ['a\n\rb\n\r', ['a', 'b'], 'lfcr'],
    ['a\r\nb\nc\r\n', ['a', 'b', 'c'], 'crlf'],
    ['a\rb\r\nc\r\n', ['a', 'b', 'c'], 'crlf'],
    ['\n\n', ['', ''], 'lf'],
    ['\r\n\r\n', ['', ''], 'crlf'],
  ];
  for (const [text, lines, detected] of cases) {
    const r = chunkInvariant(text);
    assert.deepEqual(r.lines, lines, JSON.stringify(text));
    assert.equal(r.s.detected, detected, JSON.stringify(text));
  }
});

test('lines: a fixed line end ends lines only at its own end and marks a stray LF', () => {
  assert.deepEqual(feed(['a\r\nb\n', 'x\ry\n'], { lineEnd: 'lf' }).lines, ['a', 'b', 'y']);
  assert.deepEqual(feed(['a\nb\r\n'], { lineEnd: 'crlf' }).lines, ['a␊b']);
  assert.deepEqual(feed(['a\r\nb\r'], { lineEnd: 'cr' }).lines, ['a', '␊b']);
  assert.deepEqual(feed(['a\n\rb\n\r'], { lineEnd: 'lfcr' }).lines, ['a', 'b']);
  for (const lineEnd of ['lf', 'crlf', 'lfcr', 'cr'] as const) {
    chunkInvariant('one\r\ntwo\nthree\rfour\n\rfive\r\r\n', { lineEnd });
  }
  // Overwrite off: a lone CR is a mark, CRLF still one end.
  assert.deepEqual(feed(['x\nab\rc\r\nd\n'], { overwrite: false }).lines, ['x', 'ab␍c', 'd']);
  assert.deepEqual(feed(['ab\rc\r\nd\r\n'], { overwrite: false, lineEnd: 'crlf' }).lines, ['ab␍c', 'd']);
  chunkInvariant('x\nab\rc\r\nd\n', { overwrite: false });
  chunkInvariant('ab\rc\r\nd\n', { overwrite: false, lineEnd: 'lf' });
});

test('lines: a CRLF and a UTF-8 character split across chunks', () => {
  chunkInvariant('T1 23.45 °C\r\nT2 −4 Ω ✓ 😀\r\nend\r\n');
  const r = feed(['caf', new Uint8Array([0xc3]), new Uint8Array([0xa9, 0x0d]), '\n']);
  assert.deepEqual(r.lines, ['café']);
  const emoji = enc.encode('😀\n');
  for (let k = 1; k < 4; k++) assert.deepEqual(feed([emoji.subarray(0, k), emoji.subarray(k)]).lines, ['😀']);
});

test('lines: a line in 4 chunks within 3 ms takes the time of its first chunk (the Pico 2)', async () => {
  const lab = deviceById('lab-board')!;
  const sim = await simulate(lab.program, { seconds: 3, seed: lab.seed, lineEnd: lab.lineEnd });
  const text = sim.text;
  const last = text.lastIndexOf('\r\n', text.length - 3) + 2;
  const line = enc.encode(text.slice(last));
  assert.ok(line.length > 20);
  const q = Math.ceil(line.length / 4);
  const store = new LineStore();
  const s = new LineSplitter(store);
  s.push(enc.encode(text.slice(0, last)), 1000);
  for (let k = 0; k < 4; k++) s.push(line.subarray(k * q, (k + 1) * q), 2000 + k);
  const n = store.end - 1;
  assert.equal(store.text(n), text.slice(last, -2));
  assert.equal(store.time(n), 2000);
  assert.equal(store.endTime(n), 2003);
});

test('lines: a line\'s time is its first byte\'s chunk; escape codes and an LFCR\'s CR do not start a line', () => {
  let r = feed([['a\n', 0], ['\r', 1], ['b\n\r', 1000]]);
  assert.deepEqual(r.lines, ['a', 'b']);
  assert.equal(r.store.time(1), 1000);
  r = feed([['a\n\x1b[0m', 0], ['b\n', 500]]);
  assert.equal(r.store.time(1), 500);
  r = feed([['x', 10], ['y', 20], ['\n', 30]]);
  assert.equal(r.store.time(0), 10);
  assert.equal(r.store.endTime(0), 30);
  r = feed([['\n', 7]]);
  assert.equal(r.store.time(0), 7);
});

test('lines: a partial line shows at once and the pause closes it; the next bytes start a new line', () => {
  const store = new LineStore();
  const s = new LineSplitter(store, { pauseMs: 250 });
  s.push(enc.encode(GADGET_PROMPT), 1000);
  assert.equal(store.size, 0);
  assert.equal(s.partial()!.text, GADGET_PROMPT);
  assert.equal(s.partial()!.time, 1000);
  assert.equal(s.pauseDue(), 1250);
  assert.equal(s.idle(1249), false);
  assert.equal(s.idle(1250), true);
  assert.equal(store.text(0), GADGET_PROMPT);
  assert.equal(store.flags(0) & PAUSED, PAUSED);
  assert.equal(s.partial(), null);
  assert.equal(s.pauseDue(), Infinity);
  s.push(enc.encode('help\n'), 5000);
  assert.equal(store.text(1), 'help');
  assert.equal(store.time(1), 5000);
  // Pause off: the line waits for its end.
  const s2 = new LineSplitter(new LineStore(), { pauseMs: 0 });
  s2.push(enc.encode('> '), 0);
  assert.equal(s2.idle(1e9), false);
  // Only an escape code before the pause: the line starts with the next text.
  const st3 = new LineStore();
  const s3 = new LineSplitter(st3);
  s3.push(enc.encode('\x1b[32m'), 0);
  s3.idle(300);
  s3.push(enc.encode('ok\n'), 900);
  assert.equal(st3.time(0), 900);
});

test('lines: \\r overwrites as a terminal does; progress bars end as their last frame', async () => {
  assert.deepEqual(feed(['x\n', 'abcdef\rXY\n']).lines, ['x', 'XYcdef']);
  assert.deepEqual(feed(['x\n', 'abcdef\rXY\x1b[K\n']).lines, ['x', 'XY']);
  assert.deepEqual(feed(['x\n', 'abcdef\x1b[2KXY\n']).lines, ['x', 'XY']);
  assert.deepEqual(feed(['x\n', 'abcdef\b\b\x1b[1K!\n']).lines, ['x', '    !f']);
  assert.deepEqual(feed(['abc\b\bX\n']).lines, ['aXc']);
  assert.deepEqual(feed(['a\tb\n']).lines, ['a\tb']);
  const gadget = deviceById('booting-gadget')!;
  const sim = await simulate(gadget.program, { seconds: 30, seed: gadget.seed, lineEnd: gadget.lineEnd });
  const store = new LineStore();
  const s = new LineSplitter(store);
  for (const c of sim.chunks) s.push(c.bytes, c.at * 1000);
  const lines = Array.from({ length: store.size }, (_, n) => store.text(n));
  const bar = lines.filter((l) => l.startsWith('Loading firmware'));
  assert.deepEqual(bar, [`Loading firmware [${'#'.repeat(20)}] 100 %`]);
  assert.ok(lines.some((l) => /Starting radio \.\.\. ERROR/.test(l)));
  assert.ok(lines.every((l) => !l.includes('\x1b') && !l.includes('⟨')));
  assert.equal(s.partial()?.text, GADGET_PROMPT);
  assert.equal(s.detected, 'crlf');
  // Bars after LF lines: a CR right after an LF does not make the stream LFCR.
  const lf = feed(['boot\n', '\rLoading 1 %\rLoading 99 %\n', 'ready\n', '\rbar\n']);
  assert.deepEqual(lf.lines, ['boot', 'Loading 99 %', 'ready', 'bar']);
  assert.equal(lf.s.detected, 'lf');
});

test('lines: control characters and bad bytes are marks (D3), with the MARKS flag', () => {
  let r = feed(['a\x00b\x07c\x7fd\x1b\n'], { ansi: false });
  assert.deepEqual(r.lines, ['a␀b␇c␡d⟨1B⟩']);
  assert.equal(r.store.flags(0) & MARKS, MARKS);
  r = feed([new Uint8Array([0x61, 0xff, 0x62, 0xe2, 0x82, 0x63, 0x0a])]);
  assert.deepEqual(r.lines, ['a⟨FF⟩b⟨E2 82⟩c']);
  assert.equal(r.s.badBytes, 3);
  r = feed([new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x85, 0x0a])], { encoding: 'latin1' });
  assert.deepEqual(r.lines, ['café⟨85⟩']);
  r = feed([new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x0a])], { encoding: 'ascii' });
  assert.deepEqual(r.lines, ['caf⟨E9⟩']);
  r = feed([new Uint8Array([0xc2, 0x85, 0x0a])]);
  assert.deepEqual(r.lines, ['⟨C2 85⟩']);
  assert.equal(r.store.flags(0) & MARKS, MARKS);
  assert.equal(feed(['plain\n']).store.flags(0) & MARKS, 0);
  // A sequence open at the end of the stream is marked when the port closes.
  r = feed([new Uint8Array([0x61, 0xe2, 0x82])], {}, true);
  assert.deepEqual(r.lines, ['a⟨E2 82⟩']);
});

test('lines: a line longer than maxLine is cut and goes on in the next line', () => {
  const r = chunkInvariant(`${'x'.repeat(40)}\n${'y'.repeat(16)}\n`, { maxLine: 16 });
  assert.deepEqual(r.lines, ['x'.repeat(16), 'x'.repeat(16), 'x'.repeat(8), 'y'.repeat(16)]);
  assert.deepEqual([0, 1, 2, 3].map((n) => r.store.flags(n) & CUT), [CUT, CUT, 0, 0]);
});

test('lines: GAP marks the next line; counters count bytes', () => {
  const store = new LineStore();
  const s = new LineSplitter(store);
  s.push(enc.encode('a\n'), 0);
  s.markGap();
  s.push(enc.encode('b\nc\n'), 1);
  assert.deepEqual([0, 1, 2].map((n) => store.flags(n) & GAP), [0, GAP, 0]);
  assert.equal(s.bytes, 6);
});

test('lines: the lab board\'s 10 minutes in random chunks are its CRLF lines exactly', async () => {
  const lab = deviceById('lab-board')!;
  const sim = await simulate(lab.program, { seconds: 600, seed: lab.seed, lineEnd: lab.lineEnd });
  const ref = sim.text.split('\r\n').slice(0, -1);
  const bytes = sim.bytes;
  const rnd = createRandom(7);
  const store = new LineStore();
  const s = new LineSplitter(store);
  for (let i = 0, t = 0; i < bytes.length; ) {
    const n = 1 + rnd.int(0, 126);
    s.push(bytes.subarray(i, i + n), (t += 0.7));
    i += n;
  }
  assert.equal(s.detected, 'crlf');
  assert.equal(store.size, ref.length);
  for (let n = 0; n < ref.length; n++) assert.equal(store.text(n), ref[n]);
});

test('lines: the fire hose\'s 2 s are 30 000 numbered lines without a gap', async () => {
  const hose = deviceById('fire-hose')!;
  const sim = await simulate(hose.program, { seconds: 2, seed: hose.seed, lineEnd: hose.lineEnd });
  const store = new LineStore();
  const s = new LineSplitter(store);
  for (const c of sim.chunks) s.push(c.bytes, c.at * 1000);
  assert.equal(store.size, 30_000);
  for (let n = 0; n < store.size; n++) assert.equal(store.text(n), fireHoseLine(n));
  assert.equal(store.time(14_999) <= 1000, true);
});
