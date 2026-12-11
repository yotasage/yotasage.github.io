import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BOLD, DIM, INVERSE, ITALIC, MARK, MAX_STYLES, Pen, StyleTable, STRIKE, TRUE_COLOUR, UNDERLINE, xterm256,
} from './ansi';
import { LineSplitter, type LineOptions } from './lines';
import { CLEAR, LineStore } from './store';

const enc = new TextEncoder();

interface Run {
  at: number;
  fg: number;
  bg: number;
  attrs: number;
}

function feed(chunks: string[], options: Partial<LineOptions> = {}) {
  const store = new LineStore();
  const s = new LineSplitter(store, options);
  let t = 0;
  for (const c of chunks) s.push(enc.encode(c), t++);
  s.flush();
  const lines = Array.from({ length: store.size }, (_, n) => store.text(n));
  const runs = (n: number): Run[] => {
    const r = store.runs(n);
    return Array.from(r.at, (at, k) => {
      const id = r.style[k];
      return { at, fg: store.styles.fg[id], bg: store.styles.bg[id], attrs: store.styles.attrs[id] };
    });
  };
  return { store, s, lines, runs };
}

/** The same text cut at every byte gives the same lines and runs. */
function invariant(text: string, options: Partial<LineOptions> = {}) {
  const whole = feed([text], options);
  const all = whole.lines.map((_, n) => whole.runs(n));
  const bytes = enc.encode(text);
  const dec = new TextDecoder();
  for (let cut = 1; cut < bytes.length; cut++) {
    // Cut on bytes, so a cut may fall inside an escape sequence (all ASCII here).
    const r = feed([dec.decode(bytes.subarray(0, cut)), dec.decode(bytes.subarray(cut))], options);
    assert.deepEqual(r.lines, whole.lines, `cut ${cut}`);
    assert.deepEqual(r.lines.map((_, n) => r.runs(n)), all, `cut ${cut}`);
  }
  return whole;
}

const P = (i: number) => i + 1; // palette colour value

test('ansi: 16 colours, bright colours and resets become style runs', () => {
  const r = invariant('x\x1b[31mred\x1b[0m y\x1b[92;44mB\x1b[39mD\x1b[49mE\x1b[103mF\x1b[m\n');
  assert.deepEqual(r.lines, ['xred yBDEF']);
  assert.deepEqual(r.runs(0), [
    { at: 1, fg: P(1), bg: 0, attrs: 0 },
    { at: 4, fg: 0, bg: 0, attrs: 0 },
    { at: 6, fg: P(10), bg: P(4), attrs: 0 },
    { at: 7, fg: 0, bg: P(4), attrs: 0 },
    { at: 8, fg: 0, bg: 0, attrs: 0 },
    { at: 9, fg: 0, bg: P(11), attrs: 0 },
  ]);
});

test('ansi: 256 colours and truecolour in the ; and : forms', () => {
  const r = invariant('\x1b[38;5;208ma\x1b[48;2;10;20;30mb\x1b[0;38:2::1:2:3mc\x1b[38:2:4:5:6md\x1b[48:5:17me\x1b[0m\n');
  assert.deepEqual(r.runs(0), [
    { at: 0, fg: P(208), bg: 0, attrs: 0 },
    { at: 1, fg: P(208), bg: TRUE_COLOUR + 0x0a141e, attrs: 0 },
    { at: 2, fg: TRUE_COLOUR + 0x010203, bg: 0, attrs: 0 },
    { at: 3, fg: TRUE_COLOUR + 0x040506, bg: 0, attrs: 0 },
    { at: 4, fg: TRUE_COLOUR + 0x040506, bg: P(17), attrs: 0 },
  ]);
});

test('ansi: bold, dim, italic, underline, inverse, strike and their resets', () => {
  const pen = new Pen();
  const apply = (...p: number[]) => pen.apply(Int32Array.from(p), new Uint8Array(p.length), p.length);
  apply(1, 2, 3, 4, 7, 9);
  assert.equal(pen.attrs, BOLD | DIM | ITALIC | UNDERLINE | INVERSE | STRIKE);
  apply(22);
  assert.equal(pen.attrs, ITALIC | UNDERLINE | INVERSE | STRIKE);
  apply(23, 24, 27, 29);
  assert.equal(pen.attrs, 0);
  apply(4);
  pen.apply(Int32Array.from([4, 0]), Uint8Array.from([0, 1]), 2); // 4:0 underline off
  assert.equal(pen.attrs, 0);
  apply(31, 1);
  apply(-1); // an empty parameter is 0
  assert.deepEqual([pen.fg, pen.attrs], [0, 0]);
  apply(38, 5, 300, 1); // out of range: ignored, the rest still read
  assert.deepEqual([pen.fg, pen.attrs], [0, BOLD]);
  const r = invariant('\x1b[1;4;7mX\x1b[22mY\x1b[24;27mZ\n');
  assert.deepEqual(r.runs(0).map((x) => x.attrs), [BOLD | UNDERLINE | INVERSE, UNDERLINE | INVERSE, 0]);
});

test('ansi: styles carry across lines and chunks', () => {
  const r = invariant('\x1b[32mA\nB\n\x1b[0mC\n');
  assert.deepEqual(r.lines, ['A', 'B', 'C']);
  assert.equal(r.runs(1)[0].fg, P(2));
  assert.deepEqual(r.runs(2), []);
  const c = feed(['\x1b[3', '3mwarn', ' more\x1b', '[0m\n']);
  assert.deepEqual(c.lines, ['warn more']);
  assert.deepEqual(c.runs(0), [{ at: 0, fg: P(3), bg: 0, attrs: 0 }, { at: 9, fg: 0, bg: 0, attrs: 0 }].slice(0, 1));
});

test('ansi: clear codes are a separator when on (D32) and otherwise a mark or dropped', () => {
  let r = feed(['a\x0cb\n\x1b[2Jc\n']);
  assert.deepEqual(r.lines, ['a␌b', 'c']);
  assert.equal(r.s.dropped, 1);
  r = invariant('a\x0cb\n\x1b[2Jc\x1b[3J\n', { clearSeparator: true });
  assert.deepEqual(r.lines, ['a', '', 'b', '', 'c', '', '']);
  assert.deepEqual(r.lines.map((_, n) => (r.store.flags(n) & CLEAR) !== 0), [false, true, false, true, false, true, false]);
  assert.equal(r.s.clears, 3);
  assert.equal(r.s.dropped, 0);
});

test('ansi: other sequences are dropped from the text and counted', () => {
  const r = invariant('\x1b[?25l\x1b[H\x1b]0;title\x07\x1b(B\x1b]8;;http://x\x1b\\ok\x1b[5;10H\x1bc\x1b[1 q\n');
  assert.deepEqual(r.lines, ['ok']);
  assert.equal(r.s.dropped, 8);
  // An unended OSC gives the text back at the line end; CAN aborts a CSI.
  const u = feed(['\x1b]0;never ended\nnext\n', 'a\x1b[1\x18b\n']);
  assert.deepEqual(u.lines, ['', 'next', 'ab']);
  // A control inside a CSI is carried out, the sequence goes on.
  assert.deepEqual(feed(['\x1b[3\b1mR\n']).runs(0)[0].fg, P(1));
  // With ANSI off the escape is a mark and the rest text.
  assert.deepEqual(feed(['\x1b[31mA\n'], { ansi: false }).lines, ['⟨1B⟩[31mA']);
});

test('ansi: marks carry the MARK attribute over the current style', () => {
  const r = feed(['\x1b[31ma\x00b\n']);
  assert.deepEqual(r.runs(0).map((x) => [x.at, x.fg, x.attrs]), [[0, P(1), 0], [1, P(1), MARK], [2, P(1), 0]]);
});

test('ansi: the style table holds at most 65 536 styles, quantising 24-bit colours after that', () => {
  const t = new StyleTable();
  const red = t.intern(P(196), 0, BOLD);
  for (let k = 0; k < 70_000; k++) t.intern(TRUE_COLOUR + k * 239, 0, 0);
  assert.equal(t.size, MAX_STYLES);
  assert.equal(t.intern(TRUE_COLOUR + 0xff0000, 0, BOLD), red);
  assert.equal(t.intern(TRUE_COLOUR + 0x123456, 0, 0), 0);
  assert.equal(xterm256(196), 0xff0000);
  assert.equal(xterm256(232), 0x080808);
  assert.equal(xterm256(16), 0);
});
