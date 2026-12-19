// Step E1 of docs/inl-dnl/milestones-7.md (D90): file names from the pattern on hostile names: path separators,
// reserved Windows names, control and invisible characters, 300 characters, duplicates in one set.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fileStem, localDate, safeStem, STEM_MAX, uniqueNames, unknownTokens, zipName, zipPath } from './names';

const WINDOWS_BAD = /[<>:"/\\|?*\u0000-\u001f]/;

test('names: the default pattern and every token', () => {
  const v = { session: 'A0_B0', source: 'A − B', chart: 'INL', code: 12, preset: 'IEEE one column', date: '2026-12-10' };
  assert.equal(fileStem('{session}_{source}_{chart}', v), 'A0_B0_A-B_INL', 'K18 (BL497): the pair as A-B');
  assert.equal(safeStem('x – y −z'), 'x-y-z');
  assert.equal(fileStem('{chart}-{code}-{preset}-{date}', v), 'INL-12-IEEE_one_column-2026-12-10');
  assert.equal(fileStem('{session}_{code}_{chart}', { session: 's', chart: 'dnl', code: null }), 's_dnl', 'a missing value leaves its token out');
  assert.equal(fileStem('{nope}{session}', { session: 's' }), 's', 'an unknown token gives nothing');
  assert.deepEqual(unknownTokens('{session}_{nope}_{chart}_{nope}_{}'), ['nope', '']);
  assert.deepEqual(unknownTokens('{session}_{source}_{chart}_{code}_{preset}_{date}'), []);
  assert.equal(fileStem('{code}', {}), 'figure', 'nothing left: the fallback');
  assert.equal(localDate(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('names: path separators, Windows characters, controls and invisible characters never reach a name', () => {
  const hostile = [
    '../../etc/passwd', '..\\..\\Windows\\System32\\x', 'C:\\Users\\a', 'a/b\\c:d*e?f"g<h>i|j', 'tab\there\nnew\rline', 'nul\u0000byte',
    'bell\u0007', 'del\u007f', 'c1\u0085', 'rtl\u202eexe.txt', 'zero\u200bwidth', 'bom\ufeff', 'sep\u2028line', '   ', '...', '-rf', '.hidden', 'trailing. ',
  ];
  for (const h of hostile) {
    const s = safeStem(h);
    assert.ok(s.length > 0 && s.length <= STEM_MAX + 1, `${JSON.stringify(h)} → ${s}`);
    assert.ok(!WINDOWS_BAD.test(s), `${JSON.stringify(h)} → ${s}`);
    assert.ok(!/[\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2028\u2029\u2066-\u2069\ufeff]/.test(s), `${JSON.stringify(h)} → ${s}`);
    assert.ok(!/^[.\-_ ]|[. ]$/.test(s), `no dot, dash or space at the ends: ${JSON.stringify(h)} → ${s}`);
    assert.ok(!s.includes('..'), `${JSON.stringify(h)} → ${s}`);
  }
  assert.equal(safeStem('../../etc/passwd'), 'etc_passwd');
  assert.equal(safeStem('   '), 'figure');
  assert.equal(fileStem('{source}', { source: '../x' }), 'x');
});

test('names: reserved Windows device names get a leading underscore, with or without an extension', () => {
  for (const r of ['CON', 'con', 'PRN', 'AUX', 'NUL', 'COM1', 'com9', 'LPT1', 'lpt0', 'COM¹', 'CONIN$', 'nul.txt', 'Con.tar.gz']) {
    const s = safeStem(r);
    assert.ok(s.startsWith('_'), `${r} → ${s}`);
  }
  for (const fine of ['CONSOLE', 'nullable', 'COM10', 'LPT', 'auxiliary', 'A0']) assert.equal(safeStem(fine), fine);
});

test('names: 300 characters are cut to the stem limit, never inside a character', () => {
  const s = safeStem('x'.repeat(300));
  assert.equal(s.length, STEM_MAX);
  const emoji = safeStem('😀'.repeat(300));
  assert.ok(emoji.length <= STEM_MAX);
  assert.ok(!/[\ud800-\udbff]$/.test(emoji), 'no lone high surrogate at the end');
  assert.equal(Array.from(emoji).every((c) => c === '😀'), true);
  const accent = safeStem('e\u0301'.repeat(10));
  assert.equal(accent, 'é'.repeat(10), 'composed (NFC)');
});

test('names: uniqueNames keeps one set apart, ignoring case; zip paths and the zip name', () => {
  const name = uniqueNames();
  assert.equal(name('A_inl', 'pdf'), 'A_inl.pdf');
  assert.equal(name('A_inl', 'pdf'), 'A_inl_2.pdf');
  assert.equal(name('a_INL', 'pdf'), 'a_INL_3.pdf');
  assert.equal(name('A_inl', 'svg'), 'A_inl.svg', 'another extension is another name');
  assert.equal(name('A_inl_2', 'pdf'), 'A_inl_2_2.pdf');
  assert.equal(name('../evil', '.p/d\\f'), 'evil.pdf');
  assert.equal(name('CON', 'png'), '_CON.png');
  const many = uniqueNames();
  const set = new Set<string>();
  for (let i = 0; i < 50; i++) set.add(many('same', 'csv').toLowerCase());
  assert.equal(set.size, 50);
  assert.equal(zipPath('folders', 'tikz', 'a.tex'), 'tikz/a.tex');
  assert.equal(zipPath('flat', 'tikz', 'a.tex'), 'a.tex');
  assert.equal(zipPath('folders', 'python', 'a.py'), 'python/a.py');
  assert.equal(zipName('A0_B0'), 'A0_B0_figures.zip');
  assert.equal(zipName('/'), 'inl_figures.zip');
});
