import test from 'node:test';
import assert from 'node:assert/strict';

import { LineList } from '../find';
import { LineStore } from '../store';
import { cellOf, colAtCell, LINE_END, Selection, wordAt } from './select';

let seed = 99;
const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
const ri = (n: number) => Math.floor(rnd() * n);

function randomStore(lines: number): LineStore {
  const s = new LineStore();
  const words = ['ok', 'temp=31.25', '[net]', 'ch6', '0.4050 V', 'x', ''];
  for (let i = 0; i < lines; i++) {
    const k = ri(6);
    const parts: string[] = [];
    for (let j = 0; j < k; j++) parts.push(words[ri(words.length)]);
    s.appendText(parts.join(' '), i);
  }
  return s;
}

/** Brute force: the selected [start, end) of the lines joined by '\n', mapped back per line. */
function reference(s: LineStore, sl: number, sc: number, el: number, ec: number) {
  const starts: number[] = [];
  let pos = 0;
  for (let n = s.first; n < s.end; n++) {
    starts.push(pos);
    pos += s.text(n).length + 1;
  }
  const g = (l: number, c: number) => starts[l - s.first] + Math.min(c, s.text(l).length);
  const a = g(sl, sc), b = g(el, ec);
  const lo = Math.min(a, b), hi = Math.max(a, b);
  const rows = new Map<number, [number, number, boolean]>();
  for (let n = s.first; n < s.end; n++) {
    const st = starts[n - s.first], len = s.text(n).length;
    const rs = Math.max(lo, st) - st, re = Math.min(hi, st + len) - st;
    const eol = lo <= st + len && st + len < hi;
    if (re > rs || eol) rows.set(n, [Math.max(0, rs), Math.max(Math.max(0, rs), re), eol]);
  }
  return rows;
}

function rowsOf(sel: Selection, s: LineStore) {
  const rows = new Map<number, [number, number, boolean]>();
  for (let n = s.first; n < s.end; n++) if (sel.rowRange(n, s.text(n).length)) rows.set(n, [sel.rs, sel.re, sel.reol]);
  return rows;
}

test('click and drag select the same characters as the brute-force reference, either direction', () => {
  const s = randomStore(300);
  const sel = new Selection();
  for (let k = 0; k < 2000; k++) {
    const l1 = ri(300), l2 = ri(300);
    const c1 = ri(s.text(l1).length + 3), c2 = ri(s.text(l2).length + 3);
    sel.click(s, l1, c1);
    assert.equal(sel.empty, true);
    sel.extend(s, l2, c2);
    assert.deepEqual(rowsOf(sel, s), reference(s, l1, Math.min(c1, s.text(l1).length), l2, Math.min(c2, s.text(l2).length)));
  }
});

test('double-click selects a word, triple-click a line; dragging grows by the unit', () => {
  const s = new LineStore();
  s.appendText('temp=31.25 °C [net] at 12:34:56', 0);
  s.appendText('second line here', 1);
  const sel = new Selection();
  sel.click(s, 0, 7, 'word');
  assert.deepEqual([sel.sCol, sel.eCol], [5, 10]);
  sel.click(s, 0, 25, 'word');
  assert.deepEqual([sel.sCol, sel.eCol], [23, 31]);
  sel.click(s, 0, 14, 'word');
  assert.deepEqual([sel.sCol, sel.eCol], [14, 15]);
  assert.deepEqual(wordAt('a   b', 2), [1, 4]);
  sel.click(s, 0, 7, 'word');
  sel.extend(s, 1, 9);
  assert.deepEqual([sel.sLine, sel.sCol, sel.eLine, sel.eCol], [0, 5, 1, 11]);
  sel.extend(s, 0, 1);
  assert.deepEqual([sel.sLine, sel.sCol, sel.eLine, sel.eCol], [0, 0, 0, 10]);
  sel.click(s, 1, 3, 'line');
  assert.deepEqual([sel.sLine, sel.sCol, sel.eLine, sel.eCol], [1, 0, 1, 16]);
  sel.extend(s, 0, 3);
  assert.deepEqual([sel.sLine, sel.sCol, sel.eLine, sel.eCol], [0, 0, 1, 16]);
  sel.selectAll(s);
  assert.deepEqual([sel.sLine, sel.sCol, sel.eLine, sel.eCol], [0, 0, 1, LINE_END]);
  assert.ok(sel.rowRange(1, 16) && sel.re === 16 && !sel.reol);
});

test('the selection survives new lines and is cut, flagged, then emptied as old lines are dropped', () => {
  const s = new LineStore({ lines: 5000 });
  for (let i = 0; i < 5000; i++) s.appendText(`line ${i}`, i);
  const sel = new Selection();
  sel.click(s, 100, 2);
  sel.extend(s, 4000, 3);
  for (let i = 0; i < 1000; i++) s.appendText(`more ${i}`, i);
  assert.equal(sel.drop(s.first), s.first > 100);
  assert.equal([sel.sLine, sel.eLine, sel.eCol].join(), [Math.max(100, s.first), 4000, 3].join());
  assert.equal(sel.clipped, s.first > 100);
  assert.equal(sel.sCol, s.first > 100 ? 0 : 2);
  for (let i = 0; i < 6000; i++) s.appendText(`again ${i}`, i);
  assert.ok(s.first > 4000);
  assert.equal(sel.drop(s.first), true);
  assert.equal(sel.empty, true);
  assert.equal(sel.clipped, true);
  assert.equal(sel.active, false);
});

test('keys extend the focus by characters, words, lines, pages and to the ends, skipping hidden lines', () => {
  const s = new LineStore();
  for (const t of ['alpha beta', 'gamma', 'delta epsilon', 'zeta']) s.appendText(t, 0);
  const sel = new Selection();
  sel.click(s, 0, 2);
  sel.key(s, 'right');
  assert.deepEqual([sel.eLine, sel.eCol], [0, 3]);
  sel.key(s, 'wordRight');
  assert.deepEqual([sel.eLine, sel.eCol], [0, 5]);
  sel.key(s, 'end');
  sel.key(s, 'right');
  assert.deepEqual([sel.eLine, sel.eCol], [1, 0]);
  sel.key(s, 'down');
  assert.deepEqual([sel.eLine, sel.eCol], [2, 0]);
  sel.key(s, 'wordRight');
  sel.key(s, 'pageDown', 10);
  assert.deepEqual([sel.eLine, sel.eCol], [3, 4]);
  sel.key(s, 'docStart');
  assert.deepEqual([sel.sLine, sel.sCol, sel.eLine, sel.eCol], [0, 0, 0, 2]);
  sel.key(s, 'docEnd');
  assert.deepEqual([sel.eLine, sel.eCol], [3, LINE_END]);
  // A filtered view showing lines 0 and 3 only.
  const rows = new LineList();
  rows.push(0);
  rows.push(3);
  sel.click(s, 0, 1);
  sel.key(s, 'down', 1, rows);
  assert.equal(sel.eLine, 3);
  sel.key(s, 'up', 1, rows);
  assert.equal(sel.fLine, 0);
  sel.selectAll(s, rows);
  assert.deepEqual([sel.sLine, sel.eLine], [0, 3]);
});

test('wide lines: surrogate pairs and combining marks are never split; up and down keep the cell column', () => {
  const s = new LineStore();
  s.appendText('a😀b', 0); // WIDE
  s.appendText('漢字abc', 0);
  s.appendText('abcdefg', 0);
  s.appendText('éx', 0);
  const sel = new Selection();
  sel.click(s, 0, 1);
  sel.key(s, 'right');
  assert.equal(sel.eCol, 3);
  sel.click(s, 0, 2); // inside the pair
  assert.equal(sel.aCol, 1);
  sel.extend(s, 0, 2);
  assert.equal(sel.fCol, 3);
  sel.click(s, 3, 1); // between e and its accent
  assert.equal(sel.aCol, 0);
  sel.key(s, 'right');
  assert.equal(sel.eCol, 2);
  sel.click(s, 2, 4);
  sel.key(s, 'up');
  assert.deepEqual([sel.fLine, sel.fCol], [1, 2]);
  assert.equal(cellOf('漢字abc', 3), 5);
  assert.equal(colAtCell('漢字abc', 4.9), 3);
  assert.equal(colAtCell('漢字abc', 4.2), 2);
  assert.equal(colAtCell('漢字abc', 1.2), 1);
  assert.equal(colAtCell('漢字abc', 0.9), 0);
  assert.equal(colAtCell('a😀b', 2.5), 3);
  assert.equal(colAtCell('éx', 0.7), 2);
});
