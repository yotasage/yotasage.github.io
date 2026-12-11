import test from 'node:test';
import assert from 'node:assert/strict';

import { BOLD, INVERSE, MARK, TRUE_COLOUR, UNDERLINE } from '../ansi';
import { compileQuery } from '../find';
import { BOOKMARK, CLEAR, CUT, ERROR, GAP, LineStore, NOTE, PAUSED, SENT } from '../store';
import { buildRow, buildRows, newRow, ROW_CLEAR, ROW_PLACEHOLDER, ROW_TEXT, StyleKeys, styleKey, type RowModel } from './rows';
import { Selection } from './select';
import type { RowSource } from './source';
import { TimeFormatter } from './time';

/** Adds a line whose characters take styles from `styleOf(k)`. */
function addStyled(store: LineStore, text: string, time: number, styleOf: (k: number) => number, flags = 0): number {
  const cps = new Uint32Array(text.length);
  const sty = new Uint16Array(text.length);
  for (let k = 0; k < text.length; k++) {
    cps[k] = text.charCodeAt(k);
    sty[k] = styleOf(k);
  }
  return store.appendCodes(cps, sty, text.length, time, time + 0.5, flags);
}

function spansOf(m: RowModel): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; i < m.spans; i++) out.push([m.spanStart[i], m.spanEnd[i], m.spanStyle[i]]);
  return out;
}

test('every flag gives its row token, direction mark, gap time and kind', () => {
  const s = new LineStore();
  s.appendText('plain', 1000);
  s.appendText('mark me', 1100, BOOKMARK);
  s.appendText('back again', 4300, GAP);
  s.appendText('> hello', 4400, SENT);
  s.appendText('connected', 4500, NOTE);
  s.appendText('framing', 4600, ERROR);
  s.appendText('long', 4700, CUT);
  s.appendText('prompt>', 4800, PAUSED);
  s.appendText('', 4900, CLEAR);
  s.appendText('a\x01b', 5000);
  s.appendText('漢字', 5100);
  const m = newRow();
  const ctx = { time: new TimeFormatter({ form: 'delta' }), current: 5 };
  const want: [string, string, number][] = [
    ['', '', ROW_TEXT], ['bm', '', ROW_TEXT], ['gap', '', ROW_TEXT], ['sent', '▸', ROW_TEXT], ['note', '·', ROW_TEXT],
    ['err cur', '', ROW_TEXT], ['cut', '', ROW_TEXT], ['paused', '', ROW_TEXT], ['clear', '', ROW_CLEAR],
    ['marks wide', '', ROW_TEXT], ['wide', '', ROW_TEXT],
  ];
  for (let n = 0; n < want.length; n++) {
    buildRow(s, n, n - 1, ctx, m);
    assert.deepEqual([m.cls, m.dir, m.kind], want[n], `line ${n}`);
  }
  buildRow(s, 2, 1, ctx, m);
  assert.equal(m.gapMs, 4300 - 1100);
  assert.equal(m.time, '+3.200');
  buildRow(s, 0, -1, ctx, m);
  assert.equal(m.time, '');
  // The control mark is a span with the MARK style.
  buildRow(s, 9, 8, {}, m);
  assert.deepEqual(spansOf(m).map(([a, b]) => [a, b]), [[0, 1], [1, 2], [2, 3]]);
  assert.ok(s.styles.attrs[m.spanStyle[1]] & MARK);
  assert.equal(new StyleKeys(s.styles).get(m.spanStyle[1]).cls, 'm');
  // Keys: equal for the same drawing, different when a flag changes.
  buildRow(s, 0, -1, {}, m);
  const k0 = m.key;
  s.setFlags(0, BOOKMARK, true);
  buildRow(s, 0, -1, {}, m);
  assert.notEqual(m.key, k0);
});

test('spans cover the text exactly as the style runs say (brute force over random styles)', () => {
  const s = new LineStore();
  const ids = [0, s.styles.intern(2, 0, BOLD), s.styles.intern(0, 5, 0), s.styles.intern(TRUE_COLOUR + 0x123456, 0, UNDERLINE)];
  let seed = 3;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const styles: number[][] = [];
  for (let i = 0; i < 500; i++) {
    const len = Math.floor(rnd() * 60);
    const per: number[] = [];
    let cur = ids[Math.floor(rnd() * 4)];
    for (let k = 0; k < len; k++) {
      if (rnd() < 0.15) cur = ids[Math.floor(rnd() * 4)];
      per.push(cur);
    }
    styles.push(per);
    addStyled(s, 'x'.repeat(len), i, (k) => per[k]);
  }
  const m = newRow();
  for (let n = 0; n < 500; n++) {
    buildRow(s, n, -1, {}, m);
    const got: number[] = [];
    let pos = 0;
    for (const [a, b, st] of spansOf(m)) {
      assert.equal(a, pos);
      assert.ok(b > a);
      for (let k = a; k < b; k++) got.push(st);
      pos = b;
    }
    assert.equal(pos, styles[n].length);
    assert.deepEqual(got, styles[n]);
  }
});

test('find occurrences equal the brute-force matchAll; the selection part is filled', () => {
  const s = new LineStore();
  const lines = ['error at 1, error at 2', 'no match', 'ERROR caps', 'a.b.c', ''];
  for (const t of lines) s.appendText(t, 0);
  const sel = new Selection();
  sel.click(s, 0, 3);
  sel.extend(s, 2, 4);
  const m = newRow();
  for (const q of [{ text: 'error' }, { text: 'error', caseSensitive: false }, { text: '\\.', regex: true }, { text: 'x*', regex: true }]) {
    const mt = compileQuery(q).matcher;
    assert.ok(mt);
    for (let n = 0; n < lines.length; n++) {
      buildRow(s, n, -1, { find: mt, selection: sel }, m);
      const re: RegExp = new RegExp(mt.line.source, mt.line.flags + 'g');
      const want: number[] = [...lines[n].matchAll(re)].filter((x) => x[0].length > 0).flatMap((x) => [x.index!, x.index! + x[0].length]);
      assert.deepEqual([...m.match.subarray(0, m.matches * 2)], want, `${q.text} line ${n}`);
      const ref = n === 0 ? [3, 22, true] : n === 1 ? [0, 8, true] : n === 2 ? [0, 4, false] : [-1, -1, false];
      assert.deepEqual([m.selStart, m.selEnd, m.selEol], ref);
    }
  }
});

test('style keys: theme colours as tokens, others as CSS, inverse video swaps', () => {
  assert.deepEqual(styleKey(0, 0, 0), { cls: '', fg: '', bg: '' });
  assert.deepEqual(styleKey(2, 0, BOLD), { cls: 'f1 b', fg: '', bg: '' });
  assert.deepEqual(styleKey(0, 0, INVERSE), { cls: 'fbg gfg', fg: '', bg: '' });
  assert.deepEqual(styleKey(4, 0, INVERSE), { cls: 'fbg g3', fg: '', bg: '' });
  assert.deepEqual(styleKey(TRUE_COLOUR + 0xff8000, 197, 0), { cls: '', fg: '#ff8000', bg: '#ff0000' });
});

test('placeholders for rows not loaded are asked for with one want() call; bench of a 60-row frame', () => {
  const s = new LineStore();
  const bold = s.styles.intern(3, 0, BOLD);
  for (let i = 0; i < 10_000; i++) {
    addStyled(s, `[net] ch${i % 8} = ${(i * 0.001).toFixed(4)} V status ok ${'.'.repeat(i % 40)}`, 1.7e12 + i, (k) => (k < 5 ? bold : 0));
  }
  const asked: [number, number][] = [];
  const mirror: RowSource = {
    get size() { return s.size; },
    get dropped() { return s.dropped; },
    has: (n) => s.has(n) && (n < 100 || n >= 120), text: (n) => s.text(n), time: (n) => s.time(n),
    endTime: (n) => s.endTime(n), deviceTime: (n) => s.deviceTime(n), flags: (n) => s.flags(n), runs: (n) => s.runs(n),
    oldestTime: () => s.oldestTime(), findFlag: (a, m, d) => s.findFlag(a, m, d), want: (a, b) => asked.push([a, b]),
  };
  const out: RowModel[] = [];
  assert.equal(buildRows(mirror, 90, 150, {}, out), 60);
  assert.deepEqual(asked, [[100, 120]]);
  assert.equal(out[10].kind, ROW_PLACEHOLDER);
  assert.equal(out[10].cls, 'ph');
  assert.equal(out[30].text, s.text(120));
  // Bench: 60 visible rows with times, a find and the selection, 2000 frames over moving rows.
  const ctx = {
    time: new TimeFormatter({ form: 'absolute' }), find: compileQuery({ text: 'ok' }).matcher, selection: new Selection(),
  };
  ctx.selection.click(s, 5000, 3);
  ctx.selection.extend(s, 5030, 9);
  const frames = 2000;
  const t = performance.now();
  for (let f = 0; f < frames; f++) {
    const from = (f * 37) % 9900;
    buildRows(s, from, from + 60, ctx, out, undefined, 0);
  }
  const us = ((performance.now() - t) / frames) * 1000;
  assert.equal(out[0].matches, 1);
  console.log(`# bench rows: ${us.toFixed(1)} µs per frame of 60 rows (times, find, selection, styles)`);
});
