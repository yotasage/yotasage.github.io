// Independent checks for the Smart Calculator's Round 2 RF helpers (step D2, decision R7):
// gamma / vswr / rl / ml / vswr2gamma, the 50 Ω companion hints of a power, and noise densities (nV/√Hz, pA/√Hz).
// Expected values are worked out by hand in the comments, not copied from the engine.

import assert from 'node:assert/strict';

import { formatWithSmartUnit, suggestConversions } from '../../../lib/calc/display.ts';
import { evaluateInput, evaluateNotebook } from '../../../lib/calc/eval.ts';
import { serializeValueForStorage } from '../../../lib/calc/history.ts';
import { isReservedName, parseExpression, validateVariableName } from '../../../lib/calc/parse.ts';
import { parseUnitExpr } from '../../../lib/calc/units.ts';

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

function approx(actual, expected, relTol = 1e-12, absTol = 0) {
  const diff = Math.abs(actual - expected);
  const bound = Math.max(absTol, relTol * Math.abs(expected));
  assert.ok(diff <= bound, `Expected ${expected} ± ${bound}, got ${actual} (diff=${diff})`);
}

const val = (input, env) => {
  const r = evaluateInput(input, env);
  assert.equal(r.kind, 'value', `${input} is numeric`);
  return r;
};
const hint = (input, label) => {
  const h = val(input).hints.find((x) => x.label === label);
  assert.ok(h, `${input} has the hint "${label}"`);
  return h;
};
const chipSymbols = (input) => val(input).conversions.map((u) => u.symbol);
const ZERO = [0, 0, 0, 0, 0, 0, 0];
const sameDim = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-12);

// ---------------------------------------------------------------------------
// Reflection coefficient, VSWR, return loss, mismatch loss
// ---------------------------------------------------------------------------
check('gamma(): (Z − Z0)/(Z + Z0) with Z0 = 50 Ω by default', () => {
  // (75 − 50)/(75 + 50) = 25/125 = 0.2
  let r = val('gamma(75 Ohm)');
  approx(r.value.re, 0.2);
  assert.equal(r.value.im, 0);
  assert.ok(sameDim(r.value.dim, ZERO));
  assert.equal(r.text, '0.2');
  // (25 − 50)/(25 + 50) = −1/3
  approx(val('gamma(25 Ohm)').value.re, -1 / 3);
  // Z0 given: (50 − 75)/(50 + 75) = −0.2; a matched load gives 0
  approx(val('gamma(50 Ohm, 75 Ohm)').value.re, -0.2);
  assert.equal(val('gamma(75 Ohm, 75 Ohm)').value.re, 0);
  // kΩ and plain numbers are ohms: 1 kΩ on 50 Ω gives 950/1050 = 19/21; gamma(100, 50) = 50/150 = 1/3
  approx(val('gamma(1 kOhm)').value.re, 19 / 21);
  approx(val('gamma(100, 50)').value.re, 1 / 3);
  approx(val('gamma(100 Ohm, 50)').value.re, 1 / 3);
  // A short (0 Ω) gives −1, an open is not a number here.
  approx(val('gamma(0 Ohm)').value.re, -1);
});

check('gamma() of a complex load: 50 + j50 Ω on 50 Ω is 0.2 + j0.4', () => {
  // Γ = j50/(100 + j50) = j50(100 − j50)/(100² + 50²) = (2500 + j5000)/12500 = 0.2 + j0.4
  // |Γ| = √(0.04 + 0.16) = √0.2 = 0.4472136, angle atan2(0.4, 0.2) = 63.43495°
  for (const input of ['gamma(50 + j*50)', 'gamma(50 + j*50 Ohm)', 'gamma((50 + j*50) Ohm, 50 Ohm)']) {
    const r = val(input);
    approx(r.value.re, 0.2, 1e-14);
    approx(r.value.im, 0.4, 1e-14);
  }
  assert.equal(val('gamma(50 + j*50)').text, '0.2 + j 0.4');
  assert.equal(hint('gamma(50 + j*50)', 'Polar').text, '0.447214 ∠ 63.4349°');
  // Complex Z0: (50 − (50 − j10))/(50 + 50 − j10) = j10/(100 − j10) = j10(100 + j10)/10100 = (−100 + j1000)/10100
  const r = val('gamma(50 Ohm, 50 - j*10 Ohm)');
  approx(r.value.re, -100 / 10100, 1e-13);
  approx(r.value.im, 1000 / 10100, 1e-13);
});

check('vswr(): (1 + |Γ|)/(1 − |Γ|)', () => {
  // (1.2)/(0.8) = 1.5
  approx(val('vswr(0.2)').value.re, 1.5, 1e-15);
  assert.equal(val('vswr(0.2)').text, '1.5');
  // Negative and complex Γ use |Γ|: |−0.2| = 0.2; |0.2 + j0.4| = √0.2 → (1 + √0.2)/(1 − √0.2) = 2.618034 (φ²)
  approx(val('vswr(-0.2)').value.re, 1.5, 1e-15);
  approx(val('vswr(gamma(50 + j*50))').value.re, (3 + Math.sqrt(5)) / 2, 1e-13);
  assert.equal(val('vswr(gamma(50 + j*50))').text, '2.61803');
  // 75 Ω on 50 Ω: VSWR = 75/50 = 1.5; a match gives 1; a percentage is a ratio (20 % = 0.2)
  approx(val('vswr(gamma(75 Ohm))').value.re, 1.5, 1e-14);
  assert.equal(val('vswr(0)').text, '1');
  approx(val('vswr(20 %)').value.re, 1.5, 1e-15);
  assert.throws(() => evaluateInput('vswr(1)'), /infinite/);
  assert.throws(() => evaluateInput('vswr(1.5)'), /\|Γ\| ≤ 1/);
  assert.throws(() => evaluateInput('vswr(5 Ohm)'), /reflection coefficient/);
  assert.throws(() => evaluateInput('vswr(0.1, 0.2)'), /expects 1 argument/);
});

check('vswr2gamma(): |Γ| = (S − 1)/(S + 1)', () => {
  // VSWR 2 → 1/3; 1.5 → 0.5/2.5 = 0.2; 1 → 0
  approx(val('vswr2gamma(2)').value.re, 1 / 3, 1e-15);
  assert.equal(val('vswr2gamma(2)').text, '0.333333');
  approx(val('vswr2gamma(1.5)').value.re, 0.2, 1e-15);
  assert.equal(val('vswr2gamma(1)').text, '0');
  // Round trip: vswr(vswr2gamma(3)) = 3
  approx(val('vswr(vswr2gamma(3))').value.re, 3, 1e-14);
  assert.throws(() => evaluateInput('vswr2gamma(0.5)'), /at least 1/);
  assert.throws(() => evaluateInput('vswr2gamma(2 V)'), /plain number/);
});

check('rl(): return loss −20·log10|Γ| in dB', () => {
  // −20·log10(0.2) = 20·log10(5) = 13.97940009 dB
  const r = val('rl(0.2)');
  approx(r.value.re, 13.979400086720377, 1e-14);
  assert.equal(r.value.logKind, 'dB');
  assert.equal(r.text, '13.9794 dB');
  // |0.2 + j0.4| = √0.2: −20·log10(√0.2) = 10·log10(5) = 6.98970004 dB
  approx(val('rl(gamma(50 + j*50))').value.re, 6.989700043360188, 1e-13);
  // VSWR 2 → |Γ| = 1/3 → RL = 20·log10(3) = 9.54242509 dB
  approx(val('rl(vswr2gamma(2))').value.re, 9.542425094393248, 1e-13);
  // A total reflection has 0 dB return loss
  assert.equal(val('rl(-1)').value.re, 0);
  assert.throws(() => evaluateInput('rl(0)'), /infinite/);
  // The result is a relative level and adds as dB: 13.9794 dB − 3 dB = 10.9794 dB
  approx(val('rl(0.2) - 3 dB').value.re, 10.979400086720377, 1e-13);
});

check('ml(): mismatch loss −10·log10(1 − |Γ|²) in dB', () => {
  // −10·log10(1 − 0.04) = −10·log10(0.96) = 0.17728767 dB
  const r = val('ml(0.2)');
  approx(r.value.re, 0.17728766960431602, 1e-13);
  assert.equal(r.value.logKind, 'dB');
  assert.equal(r.text, '0.177288 dB');
  // |Γ|² = 0.2 → −10·log10(0.8) = 0.96910013 dB
  approx(val('ml(gamma(50 + j*50))').value.re, 0.9691001300805642, 1e-13);
  // VSWR 2: 1 − 1/9 = 8/9 → 10·log10(9/8) = 0.51152522 dB
  approx(val('ml(vswr2gamma(2))').value.re, 0.5115252244738129, 1e-13);
  // A small |Γ| keeps its digits: −10·log10(1 − 1e-6) ≈ 4.342947e−6 dB (10/ln10 · 1e-6 · (1 + 5e-7))
  approx(val('ml(0.001)').value.re, (10 / Math.LN10) * (1e-6 + 0.5e-12), 1e-9);
  assert.equal(val('ml(0)').value.re, 0);
  assert.throws(() => evaluateInput('ml(1)'), /\|Γ\| < 1/);
});

check('RF functions print as Γ, VSWR, RL, ML in LaTeX', () => {
  assert.equal(val('gamma(75 Ohm)').inputLatex, '\\Gamma\\left(75\\,\\Omega\\right)');
  assert.equal(val('vswr(0.2)').inputLatex, '\\operatorname{VSWR}\\left(0.2\\right)');
  assert.equal(val('rl(0.2)').inputLatex, '\\operatorname{RL}\\left(0.2\\right)');
  assert.equal(val('ml(0.2)').inputLatex, '\\operatorname{ML}\\left(0.2\\right)');
  assert.equal(val('vswr2gamma(2)').inputLatex, '\\left|\\Gamma\\right|\\left(\\operatorname{VSWR} = 2\\right)');
});

check('Names: ml is still millilitres after a number, and RF names stay free for variables', () => {
  // 5 ml = 5 mL = 5e-6 m³; 1 mL in L = 0.001 L
  const ml = val('5 ml');
  approx(ml.value.re, 5e-6);
  assert.ok(sameDim(ml.value.dim, [0, 3, 0, 0, 0, 0, 0]));
  assert.equal(val('1 mL in L').text, '0.001 L');
  // 250 ml + 0.25 L = 5e-4 m³ (shown in cm³ by the volume steps)
  approx(val('250 ml + 0.25 L').value.re, 5e-4, 1e-15);
  // A name followed by "(" is the function.
  assert.equal(parseExpression('ml(0.2)').kind, 'call');
  assert.equal(parseExpression('5 ml').kind, 'attach');
  // RL (a load resistance), gamma, vswr stay valid variable names; the older functions stay reserved.
  for (const name of ['RL', 'rl', 'gamma', 'Gamma', 'vswr', 'ML', 'vswr2gamma']) {
    assert.equal(validateVariableName(name), null, `${name} is a valid variable name`);
    assert.equal(isReservedName(name), false);
  }
  for (const name of ['db', 'dbm', 'parallel', 'sqrt']) assert.equal(isReservedName(name), true, `${name} stays reserved`);
  // A variable and the function of the same name side by side: RL = 75 Ω, then gamma(RL) = 0.2 and rl(0.2) is a dB.
  const nb = evaluateNotebook('RL = 75 Ohm\ngamma = gamma(RL)\nrl(gamma)\nRL * 2');
  assert.equal(nb.lines[1].result.text, '0.2');
  assert.equal(nb.lines[2].result.text, '13.9794 dB');
  assert.equal(nb.lines[3].result.text, '150 Ω');
});

check('Existing dB functions are unchanged', () => {
  // db(0.5) = 20·log10(0.5) = −6.0206 dB; db10(0.5) = −3.0103 dB; dbm(1 mW) = 0 dBm; fromdbm(30) = 1 W
  assert.equal(val('db(0.5)').text, '−6.0206 dB');
  assert.equal(val('db10(0.5)').text, '−3.0103 dB');
  assert.equal(val('dbm(1 mW)').text, '0 dBm');
  assert.equal(val('fromdbm(30)').text, '1 W');
  assert.equal(val('parallel(100 Ohm, 100 Ohm)').text, '50 Ω');
});

// ---------------------------------------------------------------------------
// 50 Ω companion hints
// ---------------------------------------------------------------------------
check('0 dBm: the sine in 50 Ω is 223.607 mV rms, 632.456 mV pp, 106.99 dBµV', () => {
  // P = 1 mW: V rms = √(1e-3 · 50) = √0.05 = 0.2236068 V; V pp = 2√2 · V rms = √0.4 · 2 = 0.6324555 V;
  // dBµV = 20·log10(0.2236068 / 1e-6) = 20·log10(223606.8) = 106.9897 dBµV
  assert.equal(hint('0 dBm', 'Linear power').text, '1 mW');
  const rms = hint('0 dBm', 'V rms in 50 Ω');
  approx(rms.value.re, Math.sqrt(0.05), 1e-15);
  assert.equal(rms.text, '223.607 mV');
  const pp = hint('0 dBm', 'V pp in 50 Ω');
  approx(pp.value.re, 2 * Math.sqrt(0.1), 1e-15);
  assert.equal(pp.text, '632.456 mV');
  const lvl = hint('0 dBm', 'Level in 50 Ω');
  approx(lvl.value.re, 106.98970004336019, 1e-13);
  assert.equal(lvl.text, '106.99 dBµV');
  assert.equal(lvl.value.logKind, 'dBuV');
});

check('1 W and −30 dBW: the 50 Ω hints of a linear power and a dBW level', () => {
  // 1 W: V rms = √50 = 7.0710678 V; V pp = 2√2·√50 = 2·√100 = 20 V; dBµV = 20·log10(7.0710678e6) = 136.9897
  assert.equal(hint('1 W', 'Power level').text, '30 dBm');
  assert.equal(hint('1 W', 'V rms in 50 Ω').text, '7.07107 V');
  approx(hint('1 W', 'V pp in 50 Ω').value.re, 20, 1e-14);
  assert.equal(hint('1 W', 'V pp in 50 Ω').text, '20 V');
  assert.equal(hint('1 W', 'Level in 50 Ω').text, '136.99 dBµV');
  // −30 dBW = 1 mW: the same as 0 dBm
  assert.equal(hint('-30 dBW', 'V rms in 50 Ω').text, '223.607 mV');
  // 10 mW (a computed power, 2 V · 5 mA): V rms = √0.5 = 0.7071068 V
  assert.equal(hint('2 V * 5 mA', 'V rms in 50 Ω').text, '707.107 mV');
  // No 50 Ω hints for a zero, negative or complex power.
  for (const input of ['0 W', '-1 W', '(1 + j) W']) {
    assert.ok(!val(input).hints.some((h) => h.label.includes('50 Ω')), `${input} has no 50 Ω hint`);
  }
});

check('dBV and dBµV levels: the power into 50 Ω in dBm; plain volts get none', () => {
  // 60 dBµV = 1 mV rms: P = (1e-3)²/50 = 2e-8 W = 10·log10(2e-5) dBm = −46.9897 dBm
  assert.equal(hint('60 dBuV', 'Power in 50 Ω').text, '−46.9897 dBm');
  // 107 dBµV ≈ 0 dBm: 20·log10(√0.05 / 1e-6) = 106.9897, so 107 dBµV = 0.0103 dBm
  approx(hint('107 dBuV', 'Power in 50 Ω').value.re, 107 - 106.98970004336019, 1e-11);
  // 0 dBV = 1 V rms: 1/50 W = 20 mW = 13.0103 dBm
  assert.equal(hint('0 dBV', 'Power in 50 Ω').text, '13.0103 dBm');
  assert.ok(!val('1 V').hints.some((h) => h.label.includes('50 Ω')), 'a voltage in V gets no 50 Ω hint');
});

// ---------------------------------------------------------------------------
// Noise densities
// ---------------------------------------------------------------------------
check('Voltage noise density shows as nV/√Hz with SI prefixes on the volt', () => {
  // 10 nV/√Hz = 1e-8 V·Hz^−½, dimension kg·m²·s^−2.5·A^−1
  for (const input of ['10 nV/sqrt(Hz)', '10 nV/√Hz', '10 nV/√(Hz)', '10 nV/rtHz', '10 nV / sqrt(Hz)', '10e-9 V/sqrt(Hz)']) {
    const r = val(input);
    approx(r.value.re, 1e-8, 1e-15);
    assert.ok(sameDim(r.value.dim, [1, 2, -2.5, -1, 0, 0, 0]), `${input} has V/√Hz dimension`);
    assert.equal(r.text, '10 nV/√Hz', input);
  }
  assert.equal(val('10 nV/sqrt(Hz)').latex, '10\\,\\text{n}\\text{V}/\\sqrt{\\text{Hz}}');
  // 1.5 µV/√Hz, 0.9 nV/√Hz = 900 pV/√Hz, 3 V/√Hz
  assert.equal(val('1.5 uV/sqrt(Hz)').text, '1.5 µV/√Hz');
  assert.equal(val('0.9 nV/sqrt(Hz)').text, '900 pV/√Hz');
  assert.equal(val('3 V/sqrt(Hz)').text, '3 V/√Hz');
  // Thermal noise of 1 kΩ at 300 K: √(4·k_B·T·R) = √(4 · 1.380649e-23 · 300 · 1000) = √1.6567788e-17
  // = 4.070355e-9 V/√Hz (4.07035² = 16.56775, 4.07036² = 16.56783)
  const en = val('sqrt(4 * k_B * 300 K * 1 kOhm)');
  approx(en.value.re, Math.sqrt(4 * 1.380649e-23 * 300 * 1000), 1e-12);
  assert.equal(en.text, '4.07035 nV/√Hz');
});

check('Current noise density shows as pA/√Hz', () => {
  // 2 pA/√Hz = 2e-12 A·Hz^−½, dimension s^0.5·A
  const r = val('2 pA/√Hz');
  approx(r.value.re, 2e-12, 1e-15);
  assert.ok(sameDim(r.value.dim, [0, 0, 0.5, 1, 0, 0, 0]));
  assert.equal(r.text, '2 pA/√Hz');
  assert.equal(r.latex, '2\\,\\text{p}\\text{A}/\\sqrt{\\text{Hz}}');
  assert.equal(val('500 fA/sqrt(Hz)').text, '500 fA/√Hz');
  // Shot noise of 1 mA: √(2·q·I) = √(2 · 1.602176634e-19 · 1e-3) = √3.204353e-22 = 1.790071e-11 A/√Hz
  // (1.79007² = 3.204351) = 17.9007 pA/√Hz
  approx(val('sqrt(2 * q * 1 mA)').value.re, Math.sqrt(2 * 1.602176634e-19 * 1e-3), 1e-12);
  assert.equal(val('sqrt(2 * q * 1 mA)').text, '17.9007 pA/√Hz');
  // Current noise into a resistor is a voltage noise: 2 pA/√Hz · 10 kΩ = 20 nV/√Hz
  assert.equal(val('2 pA/√Hz * 10 kOhm').text, '20 nV/√Hz');
});

check('Noise densities convert and get chips', () => {
  // 10 nV/√Hz = 0.01 µV/√Hz = 10000 pV/√Hz
  assert.equal(val('10 nV/sqrt(Hz) in µV/√Hz').text, '0.01 µV/√Hz');
  assert.equal(val('10 nV/rtHz to pV/rtHz').text, '10000 pV/√Hz');
  assert.equal(val('10 nV/√Hz in uV/sqrt(Hz)').text, '0.01 µV/√Hz');
  assert.deepEqual(chipSymbols('10 nV/sqrt(Hz)'), ['pV/√Hz', 'nV/√Hz', 'µV/√Hz']);
  assert.deepEqual(chipSymbols('2 pA/√Hz'), ['fA/√Hz', 'pA/√Hz', 'nA/√Hz']);
  // The unit parser reads every spelling the same way: µV/√Hz scale = 1e-6
  for (const u of ['µV/√Hz', 'uV/sqrt(Hz)', 'µV/√(Hz)', 'uV/rtHz']) {
    const spec = parseUnitExpr(u);
    assert.ok(spec, `${u} parses`);
    approx(spec.scale, 1e-6, 1e-15);
    assert.equal(spec.symbol, 'µV/√Hz', u);
    assert.equal(spec.latex, '\\mu \\text{V}/\\sqrt{\\text{Hz}}', u);
  }
  // The engine's own list and formatter agree with the display
  assert.deepEqual(suggestConversions({ dim: [1, 2, -2.5, -1, 0, 0, 0] }).map((u) => u.symbol), ['pV/√Hz', 'nV/√Hz', 'µV/√Hz']);
  assert.equal(formatWithSmartUnit(4e-9, [1, 2, -2.5, -1, 0, 0, 0]), '4 nV/√Hz');
  // Bandwidth integration: 10 nV/√Hz · √(1 MHz) = 10 µV
  assert.equal(val('10 nV/√Hz * sqrt(1 MHz)').text, '10 µV');
});

check('Noise densities survive storage and √ stays plain arithmetic', () => {
  // serialize → parse gives the same value back
  for (const input of ['10 nV/sqrt(Hz)', '1.5 uV/sqrt(Hz)', '2 pA/√Hz']) {
    const v = val(input).value;
    const text = serializeValueForStorage(v);
    approx(val(text).value.re, v.re, 1e-15);
  }
  // √ outside units: √2 = 1.41421356, √(16) = 4, 2√2 not a unit
  approx(val('√2').value.re, Math.SQRT2, 1e-15);
  assert.equal(val('√(16)').text, '4');
  approx(val('3 * √9').value.re, 9, 1e-15);
  // A non-unit inside sqrt after a unit stays arithmetic: 2 V/sqrt(2) = 1.41421 V
  assert.equal(val('2 V/sqrt(2)').text, '1.41421 V');
});

console.log(`check-rf: ${passed} checks passed.`);
