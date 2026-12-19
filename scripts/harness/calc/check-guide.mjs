// Independent checks for the Smart Calculator's Guide and the companion hints' labels (step D5b): every Guide entry
// evaluates without an error in the order a visitor would try it, its "→ result" words match what the calculator
// shows, the Round 2 features each have an entry, a handful of results match values worked out here by hand (not
// copied from the engine), and every hint has a stable key with its words in English and Bokmål.

import assert from 'node:assert/strict';

import { DEFAULT_NUMBER_FORMAT, setDisplayFormat } from '../../../lib/calc/display.ts';
import { evaluateInput, evaluateNotebook } from '../../../lib/calc/eval.ts';
import { GUIDE_NOTEBOOK_SHEET, GUIDE_SECTIONS } from '../../../lib/calc/guide.ts';
import { HINT_LABELS } from '../../../lib/calc/hints.ts';
import { en as calcEn, nb as calcNb } from '../../../lib/ui/i18n/calculator.ts';
import { en as guideEn, nb as guideNb } from '../../../lib/ui/i18n/calculatorGuide.ts';

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}`);
    console.error('     ', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}

function approx(actual, expected, relTol = 1e-9, absTol = 0) {
  const diff = Math.abs(actual - expected);
  const bound = Math.max(absTol, relTol * Math.abs(expected));
  assert.ok(diff <= bound, `Expected ${expected} ± ${bound}, got ${actual} (diff=${diff})`);
}

setDisplayFormat(DEFAULT_NUMBER_FORMAT);

const EN = { ...calcEn, ...guideEn };
const NB = { ...calcNb, ...guideNb };
const items = GUIDE_SECTIONS.flatMap((s) => s.items);
const barItems = items.filter((i) => !i.target || i.target === 'bar');

/** Every bar entry evaluated as the Hybrid view would, top to bottom: assignments stored, `ans` the last value. */
const results = new Map();
{
  const vars = {};
  let ans;
  for (const item of barItems) {
    try {
      const r = evaluateInput(item.expr, { vars, ans });
      if (r.kind === 'value') {
        ans = r.value;
        if (r.assignedName) vars[r.assignedName] = r.value;
      }
      results.set(item.expr, r);
    } catch (err) {
      results.set(item.expr, err instanceof Error ? err : new Error(String(err)));
    }
  }
}
const value = (expr) => {
  const r = results.get(expr);
  assert.ok(r && !(r instanceof Error), `${expr} evaluated`);
  return r;
};

check('sections have unique ids, titles and entries, every word in English and Bokmål', () => {
  assert.equal(new Set(GUIDE_SECTIONS.map((s) => s.id)).size, GUIDE_SECTIONS.length);
  assert.equal(new Set(items.map((i) => i.noteKey)).size, items.length, 'one entry per note');
  const keys = [...GUIDE_SECTIONS.map((s) => s.titleKey), ...items.map((i) => i.noteKey), 'calc.guide.openExamples'];
  for (const k of keys) {
    assert.ok(typeof EN[k] === 'string' && EN[k].length > 0, `EN ${k}`);
    assert.ok(typeof NB[k] === 'string' && NB[k].length > 0, `NB ${k}`);
  }
  assert.deepEqual(Object.keys(guideEn).sort(), Object.keys(guideNb).sort());
});

check('every Round 2 feature has a Guide entry', () => {
  const exprs = new Set(barItems.map((i) => i.expr));
  for (const e of [
    '3 aF', '10 as + 5 fs', '4k7 Ohm', '4R7', '10R', '0xFF + 0b1010', '255 in hex', '42 to bin',
    '(30 dBm in W) + (20 dBm in W) in dBm', '60 mph in km/h', '100 MB / 8 Mbps', '20 dBm + 3 dBi', 'gamma(75 Ohm)',
    'vswr(0.2)', 'vswr2gamma(2)', 'rl(0.2)', 'ml(0.2)', 'sqrt(4*k_B*300 K*1 kOhm)', '10 nV/rtHz * sqrt(1 MHz)',
    '√2 * 230 V', '100 MHz + 10 Hz', '0 dBm',
  ]) {
    assert.ok(exprs.has(e), `entry ${e}`);
  }
  assert.ok(items.some((i) => i.target === 'notebook' && i.expr === GUIDE_NOTEBOOK_SHEET), 'the Notebook entry');
  assert.ok(items.some((i) => i.target === 'examples'), 'the Examples tab entry');
  for (const k of ['calc.guide.ex.display', 'calc.guide.ex.notebookMode', 'calc.guide.ex.examplesTab', 'calc.guide.ex.rkmSpace']) {
    assert.ok(items.some((i) => i.noteKey === k), k);
  }
});

check('every bar entry evaluates without an error, in order', () => {
  for (const item of barItems) {
    const r = results.get(item.expr);
    assert.ok(r && !(r instanceof Error), `${item.expr}: ${r instanceof Error ? r.message : 'missing'}`);
  }
});

check('the Notebook entry evaluates every line without an error', () => {
  const nb = evaluateNotebook(GUIDE_NOTEBOOK_SHEET);
  const bad = nb.lines.filter((l) => l.kind === 'error');
  assert.equal(bad.length, 0, bad.map((l) => `${l.raw}: ${l.error}`).join('; '));
  assert.equal(nb.lines.filter((l) => l.kind === 'value').length, 4);
  approx(nb.vars.f_c.re, 1 / (2 * Math.PI * 4700 * 10e-9));
});

check('each "→ result" in the words is what the calculator shows (English and Bokmål)', () => {
  let n = 0;
  for (const item of barItems) {
    for (const dict of [EN, NB]) {
      const m = /→\s*(.+)$/.exec(dict[item.noteKey]);
      if (!m) continue;
      assert.equal(value(item.expr).text, m[1].trim(), `${item.expr} (${item.noteKey})`);
      n++;
    }
  }
  assert.ok(n >= 40, `${n} results named`);
});

check('results against hand-worked values', () => {
  approx(value('3 aF').value.re, 3e-18);
  approx(value('10 as + 5 fs').value.re, 10e-18 + 5e-15);
  approx(value('4k7 Ohm').value.re, 4700);
  approx(value('4R7').value.re, 4.7);
  approx(value('√2 * 230 V').value.re, 230 * Math.SQRT2);
  approx(value('sqrt(4*k_B*300 K*1 kOhm)').value.re, Math.sqrt(4 * 1.380649e-23 * 300 * 1000));
  approx(value('10 nV/rtHz * sqrt(1 MHz)').value.re, 10e-9 * 1000);
  approx(value('0xFF + 0b1010').value.re, 265);
  assert.equal(value('255 in hex').text, '0xFF');
  assert.equal(value('42 to bin').text, '0b101010');
  approx(value('(30 dBm in W) + (20 dBm in W) in dBm').value.re, 10 * Math.log10(1.1 / 1e-3)); // 1 W + 0.1 W in dBm
  approx(value('60 mph in km/h').value.re, (60 * 1609.344) / 3600);
  approx(value('100 MB / 8 Mbps').value.re, (100e6 * 8) / 8e6);
  assert.equal(value('20 dBm + 3 dBi').text, '23 dBm');
  approx(value('gamma(75 Ohm)').value.re, 25 / 125);
  approx(value('vswr(0.2)').value.re, 1.2 / 0.8);
  approx(value('vswr2gamma(2)').value.re, 1 / 3);
  assert.equal(value('rl(0.2)').text, `${(-20 * Math.log10(0.2)).toPrecision(6)} dB`);
  assert.equal(value('ml(0.2)').text, `${(-10 * Math.log10(1 - 0.04)).toPrecision(6)} dB`);
  assert.equal(value('100 MHz + 10 Hz').text, '100 MHz');
  approx(value('ans * 2').value.re, 2 / (2 * Math.PI * 10e3 * 100e-12));
  // Resistor code: 10R is ohms even with a variable R; 10 R uses it.
  const R = evaluateInput('3 Ohm').value;
  approx(evaluateInput('10R', { vars: { R } }).value.re, 10);
  approx(evaluateInput('10 R', { vars: { R } }).value.re, 30);
});

check('every hint has a key, its English label and its words in English and Bokmål', () => {
  for (const [key, label] of Object.entries(HINT_LABELS)) {
    assert.equal(EN[`calc.hint.${key}`], label, `EN calc.hint.${key}`);
    assert.ok(NB[`calc.hint.${key}`], `NB calc.hint.${key}`);
  }
  const translated = Object.keys(HINT_LABELS).filter((k) => NB[`calc.hint.${k}`] !== EN[`calc.hint.${k}`]);
  assert.ok(translated.length >= 18, `${translated.length} hints in Bokmål words`);
  const seen = new Set();
  for (const e of [
    '50 + j*30 Ohm', '0 dBm', '1 W', '-20 dBV', '1 V', '1 rad', '45 deg', '1 kHz', '2*pi*1 kHz', '1 ms', '10 N*m', '10 N*m in ft*lbf',
    '25 degC', '100 K', '1 kOhm', '1 mS', '(50 + j*30 Ohm) * 1', '1 / (50 + j*30 Ohm)',
  ]) {
    const r = evaluateInput(e);
    const keys = r.hints.map((h) => h.key);
    assert.equal(new Set(keys).size, keys.length, `${e}: unique keys`);
    for (const h of r.hints) {
      assert.equal(h.label, HINT_LABELS[h.key], `${e}: ${h.key}`);
      seen.add(h.key);
    }
  }
  const missing = Object.keys(HINT_LABELS).filter((k) => !seen.has(k));
  assert.deepEqual(missing, [], 'every hint key appears for some value');
});

console.log(`check-guide: ${passed} checks passed (${items.length} Guide entries, ${Object.keys(HINT_LABELS).length} hint labels)`);
