// Independent checks for the Smart Calculator's Examples tab (step D5a, decisions R1 and R2): every example and every
// line of every Notebook example evaluates without an error, the former Notebook samples and Quick Bar chips are all
// there, and a handful of results match values worked out here by hand (not copied from the engine).

import assert from 'node:assert/strict';

import { DEFAULT_NUMBER_FORMAT, setDisplayFormat } from '../../../lib/calc/display.ts';
import { evaluateInput, evaluateNotebook } from '../../../lib/calc/eval.ts';
import { evaluateExample } from '../../../lib/calc/exampleReadout.ts';
import {
  CALC_EXAMPLE_SECTIONS,
  CALC_EXAMPLES,
  NOTEBOOK_CALCULUS_TEXT,
  NOTEBOOK_PHASOR_TEXT,
} from '../../../lib/calc/examples.ts';
import { evaluateVariableSet } from '../../../lib/calc/scope.ts';
import { DEFAULT_NOTEBOOK_TEXT } from '../../../lib/calc/storage.ts';
import { en, nb } from '../../../lib/ui/i18n/calculatorExamples.ts';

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

const byId = (id) => {
  const ex = CALC_EXAMPLES.find((e) => e.id === id);
  assert.ok(ex, `example ${id} exists`);
  return ex;
};

/** The example's value as the calculator computes it when loaded: its variables, then its expression. */
const valueOf = (id) => {
  const ex = byId(id);
  const scope = evaluateVariableSet(ex.variables);
  const r = evaluateInput(ex.expr, { vars: scope.values });
  assert.equal(r.kind, 'value', `${id} gives a number`);
  return r.value;
};

/** The value of a Notebook example's variable after the whole sheet. */
const sheetVar = (id, name) => {
  const v = evaluateNotebook(byId(id).notebookText).vars[name];
  assert.ok(v, `${id} defines ${name}`);
  return v;
};

const k_B = 1.380649e-23; // J/K, exact (SI 2019)

setDisplayFormat(DEFAULT_NUMBER_FORMAT);

// ---------------------------------------------------------------------------
// The catalogue
// ---------------------------------------------------------------------------
check('25 to 45 examples, unique ids, every section used, every workflow present', () => {
  assert.ok(CALC_EXAMPLES.length >= 25 && CALC_EXAMPLES.length <= 45, `${CALC_EXAMPLES.length} examples`);
  assert.equal(new Set(CALC_EXAMPLES.map((e) => e.id)).size, CALC_EXAMPLES.length, 'ids are unique');
  for (const s of CALC_EXAMPLE_SECTIONS) assert.ok(CALC_EXAMPLES.some((e) => e.section === s), `section ${s} used`);
  for (const e of CALC_EXAMPLES) {
    assert.ok(CALC_EXAMPLE_SECTIONS.includes(e.section), `${e.id}: known section`);
    assert.ok(['hybrid', 'notebook', 'quick'].includes(e.workflow), `${e.id}: known workflow`);
    if (e.workflow === 'notebook') {
      assert.ok(e.notebookText && e.notebookText.trim(), `${e.id}: a Notebook example has a sheet`);
      assert.equal(e.variables.length, 0, `${e.id}: a Notebook example defines its variables in its sheet`);
    } else {
      assert.ok(e.expr.trim(), `${e.id}: has an expression`);
    }
  }
  for (const w of ['hybrid', 'notebook', 'quick']) assert.ok(CALC_EXAMPLES.some((e) => e.workflow === w), w);
});

check('every example has its title, description, section and action in English and Bokmål', () => {
  const keys = new Set();
  for (const e of CALC_EXAMPLES) {
    keys.add(e.titleKey).add(e.descKey).add(e.tagKey).add(`ex.calc.open.${e.workflow}`);
  }
  for (const k of keys) {
    assert.ok(typeof en[k] === 'string' && en[k].trim(), `en ${k}`);
    assert.ok(typeof nb[k] === 'string' && nb[k].trim(), `nb ${k}`);
  }
});

check('the former Notebook samples and Quick Bar chips are all examples (R1)', () => {
  const sheets = CALC_EXAMPLES.filter((e) => e.workflow === 'notebook').map((e) => e.notebookText);
  assert.ok(sheets.includes(DEFAULT_NOTEBOOK_TEXT), 'RC & RF filter (the first-visit sheet)');
  assert.ok(sheets.includes(NOTEBOOK_PHASOR_TEXT), 'Phasors & dBm');
  assert.ok(sheets.includes(NOTEBOOK_CALCULUS_TEXT), 'Calculus');
  const quick = new Set(CALC_EXAMPLES.filter((e) => e.workflow === 'quick').map((e) => e.expr));
  for (const chip of [
    '10 kOhm * 100 pF',
    '1 / (2 * pi * 10 kOhm * 100 pF)',
    'c / 2.4 GHz in mm',
    '50 + j*30 Ohm',
    '30 dBm in W',
    'diff(x^3 + sin(2*x), x)',
    'int(sin(x), x, 0, pi)',
    '100 km/h in m/s',
  ]) {
    assert.ok(quick.has(chip), `Quick Bar example ${chip}`);
  }
});

// ---------------------------------------------------------------------------
// Everything evaluates
// ---------------------------------------------------------------------------
let lineCount = 0;
check('every example evaluates without an error, with its input and result typeset', () => {
  for (const e of CALC_EXAMPLES) {
    const r = evaluateExample(e);
    assert.equal(r.errors, 0, `${e.id}: ${JSON.stringify(r.main?.error ?? r.lines.find((l) => l.math?.error))}`);
    if (e.workflow === 'notebook') {
      assert.ok(r.lines.some((l) => l.kind !== 'comment'), `${e.id}: has lines with results`);
      for (const l of r.lines) {
        if (l.kind === 'comment') continue;
        assert.ok(l.math.inputLatex && l.math.resultLatex, `${e.id} line ${l.lineNumber}: typeset`);
      }
    } else {
      assert.ok(r.main.inputLatex && r.main.resultLatex && r.main.resultText, `${e.id}: typeset`);
      assert.equal(r.variables.length, e.variables.length, `${e.id}: every variable shown`);
      for (const v of r.variables) assert.ok(v.inputLatex && !v.error, `${e.id}: variable typeset`);
      if (e.showHints) assert.ok(r.hints.length > 0, `${e.id}: shows hints`);
    }
  }
});

check('every line of every Notebook example evaluates (straight through evaluateNotebook)', () => {
  for (const e of CALC_EXAMPLES.filter((x) => x.workflow === 'notebook')) {
    for (const line of evaluateNotebook(e.notebookText).lines) {
      assert.notEqual(line.kind, 'error', `${e.id} line ${line.lineNumber} "${line.raw}": ${line.error}`);
      if (line.kind === 'value' || line.kind === 'symbolic') lineCount++;
    }
  }
  assert.ok(lineCount >= 40, `${lineCount} lines with results`);
});

check('the readout follows the display format (Scientific, 3 digits)', () => {
  setDisplayFormat({ notation: 'sci', digits: 3, decimals: 2 });
  try {
    // 1/(2π · 10 kΩ · 100 pF) = 159 155 Hz; Scientific shows the unprefixed unit.
    const text = evaluateExample(byId('cutoff')).main.resultText;
    assert.match(text, /^1\.59e5 Hz$/, text);
  } finally {
    setDisplayFormat(DEFAULT_NUMBER_FORMAT);
  }
});

// ---------------------------------------------------------------------------
// Results against hand-worked values
// ---------------------------------------------------------------------------
check('electronics: RC cutoff, time constant, junction temperature, resistor noise', () => {
  approx(valueOf('rc-cutoff').re, 1 / (2 * Math.PI * 10e3 * 10e-9)); // 1591.549 Hz
  approx(valueOf('cutoff').re, 1 / (2 * Math.PI * 10e3 * 100e-12)); // 159.155 kHz
  approx(valueOf('tau').re, 10e3 * 100e-12); // 1 µs
  approx(valueOf('junction').re, 273.15 + 25 + 2 * 10); // 45 °C held in kelvin
  approx(valueOf('johnson').re, Math.sqrt(4 * k_B * 300 * 1e3)); // 4.07035 nV/√Hz
  approx(valueOf('noise-bw').re, 4e-9 * Math.sqrt(10e3)); // 400 nV
});

check('units: kinetic energy, mph, attocoulombs, brackets, kWh, Mbps, torque, rpm', () => {
  approx(valueOf('kinematics').re, 0.5 * 1450 * (90 / 3.6) ** 2); // 453.125 kJ
  approx(valueOf('mph').re, 100 / 3.6); // the speed itself, in m/s
  assert.equal(byId('mph').expr, '100 km/h in mph');
  assert.match(evaluateExample(byId('mph')).main.resultText, /^62\.1371 mph$/); // 100 000 m / 1609.344 m
  approx(valueOf('atto').re, 100e-9 * 1e-9); // 1e-16 C
  assert.match(evaluateExample(byId('atto')).main.resultText, /^100 aC$/);
  approx(valueOf('brackets').re, 2 * 0.0254); // 50.8 mm
  approx(valueOf('kwh').re, 10.8e6); // 3 kWh = 3 × 3.6 MJ
  assert.match(evaluateExample(byId('kwh')).main.resultText, /^3 kWh$/);
  approx(valueOf('datarate').re, (1e9 * 8) / 8); // 1 GB in 8 s = 1e9 bit/s
  approx(valueOf('torque').re, 5); // 10 N × 0.5 m
  approx(valueOf('angular').re, (1000 / 60) * 2 * Math.PI); // 104.72 rad/s
});

check('RF: wavelength, dBm sums, dBi/dBc, VSWR, return and mismatch loss, kTB', () => {
  approx(valueOf('wavelength').re, 299792458 / 2.4e9); // 124.914 mm
  approx(valueOf('dbm-w').re, 1); // 30 dBm = 1 W
  approx(valueOf('dbm-sum').re, 10 * Math.log10(1000 + 100)); // 1 W + 0.1 W = 30.4139 dBm
  approx(valueOf('dbi-dbc').re, 20 + 3 - 30); // −7 dBm
  approx(valueOf('vswr').re, (1 + 0.2) / (1 - 0.2)); // Γ = 25/125
  approx(valueOf('return-loss').re, -20 * Math.log10(50 / 150)); // Γ = 50/150 → 9.54243 dB
  const g = (2 - 1) / (2 + 1);
  approx(valueOf('mismatch').re, -10 * Math.log10(1 - g * g)); // 0.511525 dB
  approx(valueOf('noise-floor').re, 10 * Math.log10((k_B * 290 * 1e6) / 1e-3)); // −113.975 dBm
});

check('complex: series RL magnitude, parallel impedance, Γ of 50 + j50 Ω', () => {
  approx(valueOf('phasor-impedance').re, Math.hypot(50, 2 * Math.PI * 1e6 * 10e-6)); // 80.2985 Ω
  // (50 + j30) ∥ 100 = (50 + j30)·100 / (150 + j30)
  const [ar, ai, br, bi] = [5000, 3000, 150, 30];
  const den = br * br + bi * bi;
  const par = valueOf('complex-par');
  approx(par.re, (ar * br + ai * bi) / den);
  approx(par.im, (ai * br - ar * bi) / den);
  // (Z − 50)/(Z + 50) with Z = 50 + j50: j50 / (100 + j50) = (2500 + j5000) / 12500
  const gam = valueOf('gamma-complex');
  approx(gam.re, 0.2);
  approx(gam.im, 0.4);
});

check('calculus, bases and resistor code', () => {
  approx(valueOf('calculus-eval').re, Math.PI / 2, 1e-9); // ∫₀^π sin² = π/2
  approx(valueOf('int').re, 2, 1e-9);
  assert.equal(evaluateExample(byId('hex')).main.resultText, '0x100'); // 255 + 1 = 256
  assert.equal(evaluateExample(byId('bin')).main.resultText, '0b11111111'); // 170 + 85 = 255
  approx(valueOf('rkm').re, 4700 / 2); // 4.7 kΩ ∥ 4.7 kΩ
  approx(valueOf('rkm-r').re, 14.7);
});

check('Notebook sheets: link budget, buck converter, op-amp noise, RC sheet', () => {
  // FSPL = 20 log10(0.5) + 20 log10(2440) + 32.44; Prx = 20 + 3 + 2.15 − FSPL
  const fspl = 20 * Math.log10(0.5) + 20 * Math.log10(2440) + 32.44;
  approx(sheetVar('rf-link', 'Prx_dBm').re, 25.15 - fspl);
  approx(sheetVar('buck-power', 'Iin').re, (5 * 2.5) / 0.91 / 24); // 0.572344 A
  approx(sheetVar('buck-power', 'Ploss').re, (5 * 2.5) / 0.91 - 12.5);
  const eTot = Math.sqrt((4e-9) ** 2 + 4 * k_B * 300 * 1e3 + (2e-12 * 1e3) ** 2);
  approx(sheetVar('nb-noise', 'V_noise').re, eTot * Math.sqrt(10e3)); // 604.713 nV
  approx(sheetVar('nb-rc', 'f_c').re, 1 / (2 * Math.PI * 10e3 * 100e-12));
  approx(sheetVar('nb-phasor', 'P_tx').re, 1);
});

console.log(`check-examples: ${passed} checks passed (${CALC_EXAMPLES.length} examples, ${lineCount} Notebook lines)`);
