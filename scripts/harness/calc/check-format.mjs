// Independent checks for the Smart Calculator's display precision setting (step D3, decision R6):
// notations Auto / Engineering / Scientific / Fixed at several digit counts, the default reproducing the formatting
// before D3, every place a result becomes text following the setting, and copies, TSV, history and storage keeping
// full precision whatever the setting. Expected strings are worked out by hand in the comments; the Auto reference is
// the pre-D3 algorithm copied verbatim below, and the property checks read every output back as a number.

import assert from 'node:assert/strict';

import {
  DEFAULT_NUMBER_FORMAT, formatRealLatex, formatRealNumber, formatWithSmartUnit, getDisplayFormat,
  normalizeNumberFormat, setDisplayFormat,
} from '../../../lib/calc/display.ts';
import { evaluateInput, evaluateNotebook } from '../../../lib/calc/eval.ts';
import { getCompanionHints } from '../../../lib/calc/hints.ts';
import { resolveCommittedVariableExpr, serializeValueForStorage } from '../../../lib/calc/history.ts';
import { BUILTIN_LAYOUTS, solveLayout } from '../../../lib/calc/layouts.ts';
import { evaluateVariableSet } from '../../../lib/calc/scope.ts';
import {
  isStoredCalcValue, loadHistory, loadNumberFormat, saveHistory, saveNumberFormat,
} from '../../../lib/calc/storage.ts';
import {
  formatBaseSIAscii, formatValueTsvText, formatVariablesTsv, splitCalcValueParts, splitCalcValueTsvParts, TSV_DIGITS,
} from '../../../lib/calc/tsv.ts';
import { DIM_VOLTAGE } from '../../../lib/calc/units.ts';
import { formatBaseSI, formatValueCopyText, formatValueLatex, formatValueText } from '../../../lib/calc/value.ts';

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}`);
    console.error('     ', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    setDisplayFormat(DEFAULT_NUMBER_FORMAT);
  }
}

const AUTO = (digits) => ({ notation: 'auto', digits, decimals: 2 });
const ENG = (digits) => ({ notation: 'eng', digits, decimals: 2 });
const SCI = (digits) => ({ notation: 'sci', digits, decimals: 2 });
const FIX = (decimals) => ({ notation: 'fixed', digits: 6, decimals });

/** Evaluate under a display format and give the result's text (the format is reset by `check`). */
const textIn = (format, input) => {
  setDisplayFormat(format);
  const r = evaluateInput(input);
  assert.equal(r.kind, 'value', `${input} is numeric`);
  return r.text;
};

// The pre-D3 formatter, verbatim (lib/calc/display.ts before step D3), as the reference for Auto.
function oldFormatRealNumber(n, digits = 6) {
  if (Number.isNaN(n)) return 'NaN';
  if (!Number.isFinite(n)) return n < 0 ? '−∞' : '∞';
  if (n === 0) return '0';
  const sign = n < 0 ? '−' : '';
  const abs = Math.abs(n);
  if (abs >= 1e-4 && abs < 1e9) return `${sign}${Number(abs.toPrecision(digits))}`;
  const [mant, exp] = abs.toExponential(Math.max(0, digits - 1)).split('e');
  return `${sign}${mant.replace(/\.?0+$/, '')}e${exp.replace(/^\+/, '').replace('-', '−')}`;
}
function oldFormatRealLatex(n, digits = 6) {
  if (Number.isNaN(n)) return '\\text{NaN}';
  if (!Number.isFinite(n)) return n < 0 ? '-\\infty' : '\\infty';
  if (n === 0) return '0';
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1e-4 && abs < 1e9) return `${sign}${Number(abs.toPrecision(digits))}`;
  const [mant, exp] = abs.toExponential(Math.max(0, digits - 1)).split('e');
  return `${sign}${mant.replace(/\.?0+$/, '')}\\times 10^{${Number(exp)}}`;
}

// A deterministic spread of numbers over 60 decades, with values just below rounding boundaries.
function* sampleNumbers() {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = 0; i < 3000; i++) {
    const n = (rnd() < 0.5 ? -1 : 1) * (1 + 9 * rnd()) * 10 ** Math.floor(rnd() * 60 - 30);
    yield n;
  }
  for (const n of [1, 10, 100, 999.9996, 999999.6, 9.9999996, 0.00099999996, 1e-4, 9.99999e-5, 1e9, 999999999.6,
    123456789012, 1e21, 6.02214076e23, 1.602176634e-19, 0.1 + 0.2, 1 / 3, 2 / 3, Math.PI, -Math.E]) yield n;
}

/** Read a formatted number back: `−` is a minus, `e` the exponent. */
const readBack = (s) => Number(s.replace(/−/g, '-'));

check('the default format is Auto with 6 digits and reproduces the pre-D3 formatter exactly', () => {
  assert.deepEqual(getDisplayFormat(), { notation: 'auto', digits: 6, decimals: 2 });
  for (const n of sampleNumbers()) {
    assert.equal(formatRealNumber(n), oldFormatRealNumber(n), `text of ${n}`);
    assert.equal(formatRealLatex(n), oldFormatRealLatex(n), `LaTeX of ${n}`);
    for (const d of [3, 8, 10, 15]) {
      assert.equal(formatRealNumber(n, d), oldFormatRealNumber(n, d), `text of ${n} at ${d}`);
      assert.equal(formatRealNumber(n, AUTO(d)), oldFormatRealNumber(n, d), `Auto/${d} of ${n}`);
      assert.equal(formatRealLatex(n, AUTO(d)), oldFormatRealLatex(n, d), `Auto/${d} LaTeX of ${n}`);
    }
  }
  for (const n of [0, -0, NaN, Infinity, -Infinity]) assert.equal(formatRealNumber(n), oldFormatRealNumber(n));
});

check('the review case: 100 MHz + 10 Hz is 100 MHz at 6 digits and 100.00001 MHz at 9', () => {
  assert.equal(textIn(DEFAULT_NUMBER_FORMAT, '100 MHz + 10 Hz'), '100 MHz');
  assert.equal(textIn(AUTO(9), '100 MHz + 10 Hz'), '100.00001 MHz');
  // 100 000 010 Hz has 8 significant digits, so 7 digits round it to 100 MHz and 8 show it
  assert.equal(textIn(AUTO(7), '100 MHz + 10 Hz'), '100 MHz');
  assert.equal(textIn(AUTO(8), '100 MHz + 10 Hz'), '100.00001 MHz');
  // 1/3 at 3 and 15 significant digits
  assert.equal(textIn(AUTO(3), '1/3'), '0.333');
  assert.equal(textIn(AUTO(15), '1/3'), '0.333333333333333');
});

check('Engineering: exponents a multiple of 3, none in [1, 1000), prefixed units unchanged', () => {
  const e6 = ENG(6);
  assert.equal(formatRealNumber(0.05, e6), '50e−3'); //          5e-2 = 50 × 10^-3
  assert.equal(formatRealNumber(12345, e6), '12.345e3'); //       1.2345e4 = 12.345 × 10^3
  assert.equal(formatRealNumber(-0.00012345, e6), '−123.45e−6');
  assert.equal(formatRealNumber(999.9996, e6), '1e3'); //         rounds to 1000.00 at 6 digits
  assert.equal(formatRealNumber(999999.6, e6), '1e6');
  assert.equal(formatRealNumber(42, e6), '42');
  assert.equal(formatRealNumber(1e-30, e6), '1e−30');
  assert.equal(formatRealNumber(2e-31, e6), '200e−33');
  assert.equal(formatRealNumber(123456789, ENG(3)), '123e6'); //   1.23e8 = 123 × 10^6
  assert.equal(formatRealNumber(1234, ENG(3)), '1.23e3');
  assert.equal(formatRealLatex(12345, e6), '12.345\\times 10^{3}');
  assert.equal(formatRealLatex(-0.05, e6), '-50\\times 10^{-3}');
  assert.equal(textIn(e6, '4.7 kOhm'), '4.7 kΩ');
  assert.equal(textIn(e6, '1 / (2 * pi * 10 kOhm * 100 pF)'), '159.155 kHz');
  assert.equal(textIn(e6, 'q'), '160.218e−21 C'); //               1.602176634e-19 C
  assert.equal(textIn(e6, '3000 + j*40000'), '3e3 + j 40e3');
  assert.equal(textIn(e6, 'ml(0.2)'), '177.288e−3 dB'); //         0.177288 dB
  assert.equal(textIn(e6, '0'), '0');
});

check('Scientific: mantissa and exponent always, in the unprefixed unit', () => {
  const s6 = SCI(6);
  assert.equal(formatRealNumber(4.7, s6), '4.7e0');
  assert.equal(formatRealNumber(-0.00012345, s6), '−1.2345e−4');
  assert.equal(formatRealNumber(9.9999996, s6), '1e1');
  assert.equal(formatRealLatex(4700, s6), '4.7\\times 10^{3}');
  assert.equal(textIn(s6, '4.7 kOhm'), '4.7e3 Ω');
  assert.equal(textIn(SCI(9), '100 MHz + 10 Hz'), '1.0000001e8 Hz'); // 100 000 010 Hz
  assert.equal(textIn(s6, '100 MHz + 10 Hz'), '1e8 Hz');
  assert.equal(textIn(s6, '2.5 g'), '2.5e−3 kg'); //                 mass in kg, its SI unit
  assert.equal(textIn(s6, '5 mm^2'), '5e−6 m²');
  assert.equal(textIn(s6, '2 L'), '2e−3 m³');
  assert.equal(textIn(s6, '-3 dBm'), '−3e0 dBm'); //                 a level keeps its unit
  assert.equal(textIn(s6, '25 degC'), '2.5e1 °C');
  assert.equal(textIn(s6, '10 km in mi'), '6.21371e0 mi'); //        a chosen unit is kept (10 km = 6.2137119 mi)
  assert.equal(textIn(s6, '0 V'), '0 V');
  assert.equal(textIn(SCI(3), '50 - j*30 kOhm'), '5e4 − j 3e4 Ω');
  setDisplayFormat(SCI(3));
  const z = evaluateInput('50 - j*30 kOhm');
  assert.ok(z.latex.includes('5\\times 10^{4}') && z.latex.includes('3\\times 10^{4}'), z.latex);
  assert.ok(z.latex.includes('\\Omega'), z.latex);
  assert.ok(!z.latex.includes('\\text{k}'), `no prefix in ${z.latex}`);
});

check('Fixed: that many decimals in the auto-chosen unit; never 0.00 for a non-zero value', () => {
  assert.equal(textIn(FIX(2), '100 MHz + 10 Hz'), '100.00 MHz');
  assert.equal(textIn(FIX(6), '100 MHz + 10 Hz'), '100.000010 MHz');
  assert.equal(textIn(FIX(2), '1/3'), '0.33');
  assert.equal(textIn(FIX(2), '-1/3'), '−0.33');
  assert.equal(textIn(FIX(0), '2.5'), '3'); //                      toFixed rounds half away from zero here (2.5 is exact)
  assert.equal(textIn(FIX(3), '4.7 kOhm'), '4.700 kΩ');
  assert.equal(textIn(FIX(2), 'q'), '1.60e−19 C'); //               would be 0.00 C
  assert.equal(textIn(FIX(2), '1e-5'), '1.00e−5');
  assert.equal(textIn(FIX(2), '0'), '0.00');
  assert.equal(textIn(FIX(2), '1e20'), '1.00e20'); //               too long as digits
  assert.equal(textIn(FIX(2), 'N_A'), '6.02e23 1/mol');
  assert.equal(textIn(FIX(1), '-10 degC'), '−10.0 °C');
  assert.equal(textIn(FIX(2), '3 + j*4'), '3.00 + j 4.00');
  assert.equal(formatRealLatex(1.602176634e-19, FIX(2)), '1.60\\times 10^{-19}');
});

check('every notation reads back within its rounding and keeps its shape (3000 numbers × digits 3–15)', () => {
  for (const n of sampleNumbers()) {
    for (let d = 3; d <= 15; d++) {
      for (const f of [AUTO(d), ENG(d), SCI(d)]) {
        const s = formatRealNumber(n, f);
        const back = readBack(s);
        // d significant digits: relative error at most half a unit in the last place, 5 × 10^-d
        assert.ok(Math.abs(back - n) <= 5 * 10 ** -d * Math.abs(n) * (1 + 1e-9), `${f.notation}/${d}: ${n} → ${s}`);
        const m = /^−?(\d+(?:\.\d+)?)(?:e(−?\d+))?$/.exec(s);
        assert.ok(m, `${f.notation}/${d} shape of ${s}`);
        const sig = m[1].replace('.', '').replace(/^0+/, '').replace(/0+$/, '').length;
        assert.ok(sig <= d, `${s} has at most ${d} significant digits`);
        if (f.notation === 'sci') {
          assert.ok(m[2] !== undefined, `${s} has an exponent`);
          assert.ok(Number(m[1]) >= 1 && Number(m[1]) < 10, `${s} mantissa in [1, 10)`);
        }
        if (f.notation === 'eng') {
          const exp = m[2] === undefined ? 0 : readBack(m[2]);
          assert.equal(((exp % 3) + 3) % 3, 0, `${s} exponent is a multiple of 3`);
          assert.ok(Number(m[1]) >= 1 && Number(m[1]) < 1000, `${s} mantissa in [1, 1000)`);
          assert.equal(m[2] === '0', false, `${s} shows no e0`);
        }
        // LaTeX says the same as the text
        const tex = formatRealLatex(n, f).replace(/\\times 10\^\{(-?\d+)\}/, 'e$1').replace(/-/g, '−');
        assert.equal(tex, s, `LaTeX of ${n} in ${f.notation}/${d}`);
      }
    }
    for (let dec = 0; dec <= 12; dec++) {
      const s = formatRealNumber(n, FIX(dec));
      const m = /^−?(\d+)(?:\.(\d+))?(?:e(−?\d+))?$/.exec(s);
      assert.ok(m, `fixed/${dec} shape of ${s}`);
      assert.equal((m[2] ?? '').length, dec, `${s} has ${dec} decimals`);
      assert.ok(readBack(s) !== 0, `${n} never shows as zero (${s})`);
      const back = readBack(s);
      if (m[3] === undefined) assert.ok(Math.abs(back - n) <= 0.5 * 10 ** -dec * (1 + 1e-9) + Math.abs(n) * 1e-15, `fixed/${dec}: ${n} → ${s}`);
      else assert.ok(Math.abs(back - n) <= 0.5 * 10 ** -dec * 10 ** readBack(m[3]) * (1 + 1e-9), `fixed/${dec}: ${n} → ${s}`);
      const tex = formatRealLatex(n, FIX(dec)).replace(/\\times 10\^\{(-?\d+)\}/, 'e$1').replace(/-/g, '−');
      assert.equal(tex, s, `LaTeX of ${n} in fixed/${dec}`);
    }
  }
});

check('every view\'s text follows the setting: results, LaTeX, base SI, hints, notebook, variables, layouts', () => {
  setDisplayFormat(SCI(4));
  const r = evaluateInput('0 dBm');
  assert.equal(r.text, '0 dBm'); //                                  zero is 0 in every notation but Fixed
  assert.equal(r.hints.find((h) => h.label === 'V rms in 50 Ω').text, '2.236e−1 V'); // √(1 mW · 50 Ω) = 0.2236068 V
  assert.equal(r.hints.find((h) => h.label === 'V rms in 50 Ω').latex, '2.236\\times 10^{-1}\\,\\text{V}');
  const z = evaluateInput('3 + j*4');
  assert.equal(z.hints.find((h) => h.label === 'Polar').text, '5e0 ∠ 5.313e1°'); // |z| = 5, ∠ 53.130102°
  assert.equal(evaluateInput('4.7 kOhm').baseSI, '4.7e3 kg·m²/(s³·A²)');
  assert.equal(formatBaseSI(evaluateInput('4.7 kOhm').value, 6), '4700 kg·m²/(s³·A²)'); // explicit digits: Auto
  const nb = evaluateNotebook('R = 10 kOhm\nC = 100 pF\nR*C');
  assert.equal(nb.lines[2].result.text, '1e−6 s');
  const vars = evaluateVariableSet([{ name: 'R', expr: '4.7 kOhm' }]);
  assert.equal(vars.entries.R.result.text, '4.7e3 Ω');
  assert.deepEqual(splitCalcValueParts(vars.values.R), { numericPart: '4.7e3', unitPart: 'Ω' });
  const layout = BUILTIN_LAYOUTS.find((l) => l.id === 'rc-time-constant');
  const solved = solveLayout(layout, 'tau', { R: '10 kOhm', C: '100 pF' });
  assert.equal(solved.text, '1e−6 s');
  assert.equal(formatWithSmartUnit(4700, [1, 2, -3, -2, 0, 0, 0]), '4.7e3 Ω');
  // An explicit format wins over the setting
  assert.equal(formatValueText(vars.values.R, { format: FIX(1) }), '4.7 kΩ');
  assert.equal(getCompanionHints(r.value, { format: AUTO(6) }).find((h) => h.label === 'V rms in 50 Ω').text, '223.607 mV');
  // Back to the default: the same texts as before D3
  setDisplayFormat(DEFAULT_NUMBER_FORMAT);
  assert.equal(evaluateInput('0 dBm').hints.find((h) => h.label === 'V rms in 50 Ω').text, '223.607 mV');
  assert.equal(evaluateNotebook('R = 10 kOhm\nC = 100 pF\nR*C').lines[2].result.text, '1 µs');
  assert.equal(formatValueLatex(vars.values.R), '4.7\\,\\text{k}\\Omega');
});

check('copies, TSV, stored variables and history keep full precision whatever the setting', () => {
  const inputs = ['1 / (2 * pi * 10 kOhm * 100 pF)', 'N_A', '-1/3', '50 - j*30 kOhm', '-10 degC', '13 dBm', 'q', '1/7 deg'];
  const atDefault = new Map();
  for (const input of inputs) {
    const v = evaluateInput(input).value;
    atDefault.set(input, {
      copy: formatValueCopyText(v),
      tsv: splitCalcValueTsvParts(v, TSV_DIGITS),
      cell: formatValueTsvText(v, TSV_DIGITS),
      base: formatBaseSIAscii(v, TSV_DIGITS),
      stored: serializeValueForStorage(v),
    });
  }
  // 1/(2π · 10 kΩ · 100 pF) = 159154.943091895 Hz to 15 digits
  assert.equal(atDefault.get(inputs[0]).copy, '159.154943091895 kHz');
  assert.equal(atDefault.get(inputs[0]).cell, '159.154943091895 kHz');
  assert.equal(atDefault.get('N_A').copy, '6.02214076e23 1/mol');
  assert.equal(atDefault.get('-1/3').cell, '-0.333333333333333');
  assert.equal(atDefault.get('50 - j*30 kOhm').cell, '50 - j 30 kΩ');
  for (const format of [SCI(3), ENG(4), FIX(0), AUTO(3)]) {
    setDisplayFormat(format);
    for (const input of inputs) {
      const r = evaluateInput(input);
      const v = r.value;
      const ref = atDefault.get(input);
      assert.equal(formatValueCopyText(v), ref.copy, `copy of ${input} in ${format.notation}`);
      assert.deepEqual(splitCalcValueTsvParts(v, TSV_DIGITS), ref.tsv, `TSV parts of ${input}`);
      assert.equal(formatValueTsvText(v, TSV_DIGITS), ref.cell, `TSV cell of ${input}`);
      assert.equal(formatBaseSIAscii(v, TSV_DIGITS), ref.base, `TSV base SI of ${input}`);
      assert.equal(serializeValueForStorage(v), ref.stored, `stored text of ${input}`);
      // the copy reads back to the value (15 digits); `1/mol` and `j 30 kΩ` are display forms the parser does not read
      if (input === 'N_A' || input.includes('j*')) continue;
      const back = evaluateInput(formatValueCopyText(v).replace(/−/g, '-')).value;
      assert.ok(Math.abs(back.re - v.re) <= 1e-14 * Math.abs(v.re) + 1e-300, `copy of ${input} reads back`);
    }
    // A materialised variable (R = ans * 2) is stored from the value, not from the rounded text
    const committed = resolveCommittedVariableExpr('R = ans * 2', evaluateInput('R = ans * 2', { ans: evaluateInput('1/3').value }));
    assert.equal(committed, '0.6666666666666666');
    const tsv = formatVariablesTsv(
      [{ name: 'f', expr: inputs[0], value: evaluateInput(inputs[0]).value }],
      { name: 'Name', expr: 'Expression', value: 'Value', unit: 'Unit', baseSI: 'Base SI' },
      TSV_DIGITS,
    );
    assert.equal(tsv.split('\n')[1], `f\t${inputs[0]}\t159.154943091895\tkHz\t159154.943091895 1/s`);
  }
});

check('the setting and the history\'s exact values are stored on the device and read back safely', () => {
  const mem = new Map();
  globalThis.window = { localStorage: {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k),
  } };
  try {
    assert.deepEqual(loadNumberFormat(), DEFAULT_NUMBER_FORMAT); // nothing stored yet
    saveNumberFormat(ENG(9));
    assert.deepEqual(loadNumberFormat(), ENG(9));
    mem.set('smartcalc.v1.numberFormat', JSON.stringify({ notation: 'hex', digits: 99, decimals: -4 }));
    assert.deepEqual(loadNumberFormat(), { notation: 'auto', digits: 15, decimals: 0 }); // clamped, unknown → Auto
    mem.set('smartcalc.v1.numberFormat', '{not json');
    assert.deepEqual(loadNumberFormat(), DEFAULT_NUMBER_FORMAT);
    assert.deepEqual(normalizeNumberFormat({ notation: 'fixed', digits: 7.6, decimals: 3 }), { notation: 'fixed', digits: 8, decimals: 3 });

    setDisplayFormat(AUTO(3));
    const third = evaluateInput('1 V / 3');
    const level = evaluateInput('13.0103 dBm');
    const inHex = evaluateInput('255 in hex');
    saveHistory([
      { id: 'a', expr: '1 V / 3', resultText: third.text, resultLatex: third.latex, timestamp: 1, value: third.value },
      { id: 'b', expr: '13.0103 dBm', resultText: level.text, resultLatex: level.latex, timestamp: 2, value: level.value },
      { id: 'c', expr: '255 in hex', resultText: inHex.text, resultLatex: inHex.latex, timestamp: 3, value: inHex.value },
      { id: 'd', expr: 'old', resultText: '42', resultLatex: '42', timestamp: 4 },
      { id: 'e', expr: 'bad', resultText: '1', resultLatex: '1', timestamp: 5, value: { re: 'x', im: 0, dim: [0] } },
    ]);
    const items = loadHistory();
    assert.equal(items.length, 5);
    assert.equal(items[0].resultText, '333 mV'); //  the text made at 3 digits
    assert.equal(items[0].value.re, 1 / 3); //      the value is exact
    assert.ok(isStoredCalcValue(items[1].value) && items[1].value.logKind === 'dBm');
    assert.equal(items[3].value, undefined);
    assert.equal(items[4].value, undefined, 'a broken stored value is dropped');
    setDisplayFormat(AUTO(9));
    assert.equal(formatValueText(items[0].value), '333.333333 mV'); // the tape shows it in the new format
    assert.equal(formatValueText(items[1].value), '13.0103 dBm');
    assert.equal(formatValueText(items[2].value), '0xFF'); //            a base keeps its form
    assert.equal(formatValueCopyText(items[0].value), '333.333333333333 mV');
    assert.ok(!isStoredCalcValue({ re: 1, im: 0, dim: [1, 0, 0], unitHint: undefined }));
    assert.ok(!isStoredCalcValue({ re: 1, im: 0, dim: DIM_VOLTAGE, unitHint: { symbol: 'V', latex: 'V', scale: 'big', dim: DIM_VOLTAGE } }));
    assert.ok(isStoredCalcValue(JSON.parse(JSON.stringify(evaluateInput('5 mil').value))));
  } finally {
    delete globalThis.window;
  }
});

console.log(`check-format: ${passed} checks passed.`);
