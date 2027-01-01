import test from 'node:test';
import assert from 'node:assert/strict';

import { LineList } from '../find';
import { runSliced } from '../scan';
import { CLEAR, GAP, LineStore, NOTE, SENT } from '../store';
import { copyRange, markEscapes, SAVE_WORDS, saveHeader, TextSave } from './copy';
import type { RowSource } from './source';
import { TimeFormatter } from './time';

let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
const ri = (n: number) => Math.floor(rnd() * n);

function addAscii(store: LineStore, text: string, time: number, flags = 0): number {
  const cps = new Uint32Array(text.length);
  const sty = new Uint16Array(text.length);
  for (let k = 0; k < text.length; k++) cps[k] = text.charCodeAt(k);
  return store.appendCodes(cps, sty, text.length, time, time + 0.5, flags);
}

const line80 = (n: number) => `${String(n).padStart(10, '0')} ${'x'.repeat(69)}`;

/** The same store without textRange (a page mirror), so copies take the line-by-line path. */
function mirror(s: LineStore): RowSource {
  return {
    get size() { return s.size; },
    get dropped() { return s.dropped; },
    has: (n) => s.has(n), text: (n) => s.text(n), time: (n) => s.time(n), endTime: (n) => s.endTime(n),
    deviceTime: (n) => s.deviceTime(n), flags: (n) => s.flags(n), runs: (n) => s.runs(n), oldestTime: () => s.oldestTime(),
    findFlag: (a, m, d) => s.findFlag(a, m, d),
  };
}

function brute(s: LineStore, sl: number, sc: number, el: number, ec: number): string {
  const lines: string[] = [];
  for (let n = sl; n <= el; n++) {
    const t = s.text(n);
    lines.push(t.slice(n === sl ? Math.min(sc, t.length) : 0, n === el ? Math.min(ec, t.length) : t.length));
  }
  return lines.join('\n');
}

test('copies of random selections equal the brute-force text, through textRange and line by line', () => {
  const s = new LineStore();
  for (let i = 0; i < 2000; i++) s.appendText(['', 'abc', 'ünï cödé ✓', line80(i), 'a😀b'][ri(5)], i);
  const m = mirror(s);
  for (let k = 0; k < 500; k++) {
    let a = ri(2000), b = ri(2000);
    if (a > b) [a, b] = [b, a];
    const r = { sLine: a, sCol: ri(12), eLine: b, eCol: ri(90) };
    if (a === b && r.eCol < r.sCol) r.eCol = r.sCol;
    const want = brute(s, a, r.sCol, b, r.eCol);
    assert.equal(copyRange(s, r).text, want);
    assert.equal(copyRange(m, r).text, want);
    assert.equal(copyRange(s, r, { eol: '\r\n' }).text, want.replace(/\n/g, '\r\n'));
  }
});

test('times, direction marks, gap and clear words, a filtered view', () => {
  const s = new LineStore();
  const t0 = Date.UTC(2026, 11, 9, 13, 4, 5, 678);
  s.appendText('boot', t0);
  s.appendText('> sine 2000', t0 + 1000.25, SENT);
  s.appendText('connected', t0 + 1500, NOTE);
  s.appendText('', t0 + 2000, CLEAR);
  s.appendText('back', t0 + 5300, GAP);
  const all = { sLine: 0, sCol: 0, eLine: 4, eCol: 99 };
  const abs = (t: number) => {
    const d = new Date(t);
    const p = (x: number, w = 2) => String(x).padStart(w, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
  };
  const got = copyRange(s, all, { time: { form: 'absolute' }, direction: true, ...SAVE_WORDS }).text.split('\n');
  assert.deepEqual(got, [
    `${abs(t0)} boot`, `${abs(t0 + 1000)} ▸ > sine 2000`, `${abs(t0 + 1500)} · connected`,
    `${abs(t0 + 2000)} --- screen cleared ---`, '--- lines may be missing here (3.3 s) ---', `${abs(t0 + 5300)} back`,
  ]);
  const rel = copyRange(s, all, { time: { form: 'relative', start: t0 - 3_600_000 } }).text.split('\n');
  assert.equal(rel[1], '1:00:01.000 > sine 2000');
  const delta = copyRange(s, all, { time: { form: 'delta', decimals: 4 } }).text.split('\n');
  assert.deepEqual(delta.slice(0, 3), [' boot', '+1.0002 > sine 2000', '+0.4997 connected']);
  const rows = new LineList();
  rows.push(0);
  rows.push(2);
  rows.push(4);
  assert.equal(copyRange(s, all, {}, rows).text, 'boot\nconnected\nback');
  // Absolute times against Date at many instants (DST changes included).
  const f = new TimeFormatter({ form: 'absolute' });
  for (let k = 0; k < 20000; k++) {
    const t = 1.7e12 + rnd() * 1e11;
    assert.equal(f.absolute(t), abs(t));
  }
  const fd = new TimeFormatter({ form: 'absolute', date: true });
  const d = new Date(t0);
  assert.ok(fd.absolute(t0).startsWith(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} `));
});

test('D3 marks are copied as shown, left out, or as escapes the send bar reads back', () => {
  const s = new LineStore();
  s.appendText('a\x01b\\c\x1bd\x7f', 0);
  assert.equal(s.text(0), 'a␁b\\c␛d␡');
  const r = { sLine: 0, sCol: 0, eLine: 0, eCol: 99 };
  const attrs = s.styles.attrs;
  assert.equal(copyRange(s, r, { marks: 'shown', attrs }).text, 'a␁b\\c␛d␡');
  assert.equal(copyRange(s, r, { marks: 'hidden', attrs }).text, 'ab\\cd');
  assert.equal(copyRange(s, r, { marks: 'escapes', attrs }).text, 'a\\x01b\\\\c\\x1Bd\\x7F');
  // A part of the line: from inside the text to the end.
  assert.equal(copyRange(s, { sLine: 0, sCol: 2, eLine: 0, eCol: 99 }, { marks: 'escapes', attrs }).text, 'b\\\\c\\x1Bd\\x7F');
  assert.equal(markEscapes('⟨E2 82⟩␍␊␉'), '\\xE2\\x82\\r\\n\\t');
});

test('save the terminal: 1 M lines in slices with progress, equal to the brute-force text; copy of 1 M lines', async () => {
  const s = new LineStore();
  const N = 1_000_000;
  for (let i = 0; i < N; i++) addAscii(s, line80(i), 1.7e12 + i * 0.0667);
  // Plain copy of every line (textRange).
  let t = performance.now();
  const plain = copyRange(s, { sLine: 0, sCol: 0, eLine: N - 1, eCol: 1e9 });
  const plainMs = performance.now() - t;
  assert.equal(plain.text.length, N * 81 - 1);
  // Copy with times (line by line).
  t = performance.now();
  const timed = copyRange(s, { sLine: 0, sCol: 0, eLine: N - 1, eCol: 1e9 }, { time: { form: 'relative', start: 1.7e12 } });
  const timedMs = performance.now() - t;
  assert.equal(timed.lines, N);
  // Save with a header, in 8 ms slices.
  const header = saveHeader({ saved: Date.now(), lines: N, dropped: 0, oldest: s.oldestTime(), timeForm: 'absolute' });
  const save = new TextSave(s, { header, time: { form: 'absolute' } });
  let reports = 0;
  t = performance.now();
  const p = await runSliced(save, { onProgress: () => reports++, pause: () => Promise.resolve() });
  const saveMs = performance.now() - t;
  assert.equal(p.done, true);
  assert.equal(p.matches, N);
  assert.ok(reports > 1, 'progress reported');
  const text = save.parts.join('');
  assert.ok(text.startsWith('# Serial monitor\n'));
  const body = text.slice(header.length).split('\n');
  assert.equal(body.length, N + 1);
  const f = new TimeFormatter({ form: 'absolute' });
  for (const n of [0, 1, 4095, 4096, 500_000, N - 1]) assert.equal(body[n], `${f.absolute(s.time(n))} ${line80(n)}`);
  console.log(`# bench copy 1 M lines: plain ${plainMs.toFixed(0)} ms, with times ${timedMs.toFixed(0)} ms; save 1 M lines with times ${saveMs.toFixed(0)} ms in ${reports} slices`);
});

test('a save keeps going while the store drops lines, and saves a filtered view', () => {
  const s = new LineStore({ lines: 10_000 });
  for (let i = 0; i < 10_000; i++) addAscii(s, `L${i}`, i);
  const save = new TextSave(s, {});
  save.step(Infinity, 3000);
  for (let i = 10_000; i < 15_000; i++) addAscii(s, `L${i}`, i);
  const p = save.step();
  assert.equal(p.done, true);
  const lines = save.parts.join('').split('\n').slice(0, -1);
  assert.equal(save.written + save.lost, 10_000);
  assert.deepEqual(lines.slice(0, 3), ['L0', 'L1', 'L2']);
  assert.equal(lines[lines.length - 1], 'L9999');
  const rows = new LineList();
  for (let n = s.first; n < s.end; n += 3) rows.push(n);
  const fs = new TextSave(s, { rows });
  fs.step();
  const want: string[] = [];
  for (let n = s.first; n < s.end; n += 3) want.push(`L${n}`);
  assert.equal(fs.parts.join(''), want.join('\n') + '\n');
});
