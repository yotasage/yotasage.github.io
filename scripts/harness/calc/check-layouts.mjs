// Independent verification harness for Smart Calculator bidirectional Equation Layouts,
// symbolic/numerical equation inversion, and JSON import/export validation (Step C3).

import assert from 'node:assert/strict';

import { solveEquationNumeric, solveEquationSymbolic } from '../../../lib/calc/invert.ts';
import {
  BUILTIN_LAYOUTS,
  serializeLayout,
  serializeLayoutBundle,
  solveLayout,
  validateLayoutJson,
} from '../../../lib/calc/layouts.ts';
import { evalAstNumeric, evaluateInput, evaluateNotebook } from '../../../lib/calc/eval.ts';
import { dimEqual, parseUnitExpr } from '../../../lib/calc/units.ts';
import { vConvert } from '../../../lib/calc/value.ts';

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

function approx(actual, expected, relTol = 1e-3, absTol = 1e-9) {
  const diff = Math.abs(actual - expected);
  const bound = Math.max(absTol, relTol * Math.abs(expected));
  assert.ok(diff <= bound, `Expected ${expected} ± ${bound}, got ${actual} (diff=${diff})`);
}

// ---------------------------------------------------------------------------
// 1. All built-in presets solve cleanly for EVERY variable
// ---------------------------------------------------------------------------
check(`all ${BUILTIN_LAYOUTS.length} built-in layouts are valid JSON & solve bidirectionally`, () => {
  assert.ok(BUILTIN_LAYOUTS.length >= 19, `Expected >= 19 presets, got ${BUILTIN_LAYOUTS.length}`);

  for (const layout of BUILTIN_LAYOUTS) {
    // Round-trip through JSON serializer + validator
    const json = serializeLayout(layout);
    const validated = validateLayoutJson(json);
    assert.equal(validated.ok, true, `Preset ${layout.id} failed JSON validation`);

    // Build consistent inputs from examples: solve first var from remaining examples, then verify every variable round-trips!
    const baseInputs = {};
    for (const v of layout.variables) {
      baseInputs[v.symbol] = v.example ?? '1';
    }
    const primarySym = layout.variables[0].symbol;
    const primaryRes = solveLayout(layout, primarySym, baseInputs);
    baseInputs[primarySym] = primaryRes.text;

    for (const target of layout.variables) {
      const res = solveLayout(layout, target.symbol, baseInputs);
      let expectedVal = evaluateInput(baseInputs[target.symbol]).value;
      // A speed typed in rpm or Hz is held in Hz; the solver gives ω in rad/s (mechanical-power's '1000 rpm').
      if (Boolean(res.value.angularFreq) !== Boolean(expectedVal.angularFreq)) {
        expectedVal = vConvert(expectedVal, parseUnitExpr('rad/s'));
      }
      approx(res.value.re, expectedVal.re, 1e-3, 1e-9);
      assert.ok(res.formulaLatex.length > 0);
      assert.ok(res.calculatorExpr.includes(target.symbol));
    }
  }
});

// ---------------------------------------------------------------------------
// 2. Symbolic single-occurrence inversion (custom layout without `solvers`)
// ---------------------------------------------------------------------------
check('symbolic rearranger solves tau = R * C, f = 1/(2*pi*sqrt(L*C)), and P = V^2/R without preset solvers', () => {
  const invR = solveEquationSymbolic('tau = R * C', 'R');
  assert.ok(invR !== null);

  // Spaced `5 N * m` is arithmetic, so symbolic inversion can isolate `m`.
  const invM = solveEquationSymbolic('E = 5 N * m', 'm');
  assert.ok(invM !== null);

  const customLC = {
    schemaVersion: 1,
    id: 'custom-lc',
    name: 'Custom LC',
    category: 'custom',
    description: 'No explicit solvers',
    equation: 'f = 1 / (2 * pi * sqrt(L * C))',
    variables: [
      { symbol: 'f', label: 'Frequency', defaultUnit: 'Hz' },
      { symbol: 'L', label: 'Inductance', defaultUnit: 'H' },
      { symbol: 'C', label: 'Capacitance', defaultUnit: 'F' },
    ],
  };

  const resF = solveLayout(customLC, 'f', { L: '1 uH', C: '100 pF' });
  assert.equal(resF.method, 'symbolic');
  approx(resF.value.re, 1 / (2 * Math.PI * Math.sqrt(1e-6 * 100e-12)), 1e-6);

  const resL = solveLayout(customLC, 'L', { f: resF.text, C: '100 pF' });
  assert.equal(resL.method, 'symbolic');
  approx(resL.value.re, 1e-6, 1e-4);

  const resC = solveLayout(customLC, 'C', { f: resF.text, L: '1 uH' });
  assert.equal(resC.method, 'symbolic');
  approx(resC.value.re, 100e-12, 1e-4);
});

// ---------------------------------------------------------------------------
// 3. Numerical root-finding fallback for multi-occurrence / transcendental equations
// ---------------------------------------------------------------------------
check('numerical fallback solves multi-occurrence R_eq = (R1*R2)/(R1+R2) and x + sin(x) = 1', () => {
  // Multi-occurrence R1 without explicit solvers
  const customPar = {
    schemaVersion: 1,
    id: 'custom-par',
    name: 'Custom Parallel',
    category: 'custom',
    description: 'Uses numerical fallback for R1',
    equation: 'R_eq = (R1 * R2) / (R1 + R2)',
    variables: [
      { symbol: 'R_eq', label: 'Equivalent', defaultUnit: 'ohm' },
      { symbol: 'R1', label: 'R1', defaultUnit: 'ohm' },
      { symbol: 'R2', label: 'R2', defaultUnit: 'ohm' },
    ],
  };
  const solvedR1 = solveLayout(customPar, 'R1', { R_eq: '3.333333 kOhm', R2: '5 kOhm' });
  assert.equal(solvedR1.method, 'numeric');
  approx(solvedR1.value.re, 10_000, 1e-4);

  // Transcendental equation x + sin(x) = 1 -> x ≈ 0.510973429388569
  const root = solveEquationNumeric('x + sin(x) = 1', 'x', {}, parseUnitExpr('rad'));
  approx(root.re, 0.510973429388569, 1e-7);
});

// ---------------------------------------------------------------------------
// 4. Bundle serialization & strict validation rejection tests
// ---------------------------------------------------------------------------
check('bundle JSON round-trip succeeds', () => {
  const bundleJson = serializeLayoutBundle(BUILTIN_LAYOUTS.slice(0, 3));
  const res = validateLayoutJson(bundleJson);
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.layouts.length, 3);
});

check('validator rejects malformed JSON, wrong schemaVersion, bad units, and invalid equations', () => {
  assert.equal(validateLayoutJson('{bad json').ok, false);

  const wrongVer = validateLayoutJson(JSON.stringify({
    schemaVersion: 2, id: 'x', name: 'X', category: 'custom', description: '', equation: 'a = b',
    variables: [{ symbol: 'a', label: 'A' }, { symbol: 'b', label: 'B' }],
  }));
  assert.equal(wrongVer.ok, false);

  const badUnit = validateLayoutJson(JSON.stringify({
    schemaVersion: 1, id: 'x', name: 'X', category: 'custom', description: '', equation: 'a = b',
    variables: [{ symbol: 'a', label: 'A', defaultUnit: 'notAUnit' }, { symbol: 'b', label: 'B' }],
  }));
  assert.equal(badUnit.ok, false);

  const badEq = validateLayoutJson(JSON.stringify({
    schemaVersion: 1, id: 'x', name: 'X', category: 'custom', description: '', equation: 'a + b',
    variables: [{ symbol: 'a', label: 'A' }, { symbol: 'b', label: 'B' }],
  }));
  assert.equal(badEq.ok, false);
});

// ---------------------------------------------------------------------------
// Value fields that use other fields and the stored Variables
// ---------------------------------------------------------------------------
check('value fields use other fields, in any order, and the stored variables', () => {
  const divider = BUILTIN_LAYOUTS.find((l) => l.id === 'voltage-divider');
  // R_1 is written before the field it uses; 2*R_2 with R_2 = 10 kΩ is 20 kΩ, so V_out = 5 V / 3.
  const a = solveLayout(divider, 'V_out', { V_in: '5 V', R_1: '2*R_2', R_2: '10 kOhm' });
  approx(a.value.re, 5 / 3, 1e-12);
  // A bare number gets its field's default unit before another field uses it (R_2 = 10 Ω, R_1 = 30 Ω).
  const b = solveLayout(divider, 'V_out', { V_in: '4', R_1: 'R_2*3', R_2: '10' });
  approx(b.value.re, 1, 1e-12);
  // Stored variables (the Variables table) are available; a field of the same name wins over them.
  const stored = { R: evaluateInput('4.7 kOhm').value, V_in: evaluateInput('100 V').value };
  const c = solveLayout(divider, 'V_out', { V_in: '12 V', R_1: 'R', R_2: 'R + 0 Ohm' }, stored);
  approx(c.value.re, 6, 1e-12);
  // A field may use the stored variable of its own name (`R_1` in the field R_1).
  const d = solveLayout(divider, 'V_out', { V_in: '9 V', R_1: 'R_1', R_2: 'R_1*2' }, { R_1: evaluateInput('1 kOhm').value });
  approx(d.value.re, 6, 1e-12);
  // A unit after a number stays a unit in a field, even when a field or stored variable has its name (as everywhere).
  const ohm = BUILTIN_LAYOUTS.find((l) => l.variables.some((v) => v.symbol === 'V') && l.variables.some((v) => v.symbol === 'R'));
  if (ohm) {
    const other = ohm.variables.find((v) => v.symbol !== 'V');
    const inputs = Object.fromEntries(ohm.variables.map((v) => [v.symbol, v.example ?? '1']));
    const plain = solveLayout(ohm, other.symbol, inputs);
    const shadowed = solveLayout(ohm, other.symbol, inputs, { V: evaluateInput('7 kOhm').value });
    approx(shadowed.value.re, plain.value.re, 1e-12);
  }
  // Send to Calculator lists each assignment after the ones it uses.
  assert.ok(a.calculatorExpr.indexOf('R_2 =') < a.calculatorExpr.indexOf('R_1 ='), a.calculatorExpr);
  const notebook = a.calculatorExpr.split('\n');
  const vars = {};
  for (const line of notebook) {
    const r = evaluateInput(line, { vars });
    vars[r.assignedName] = r.value;
  }
  approx(vars.V_out.re, 5 / 3, 1e-12);
});

check('value fields: circular references, the solved quantity and failed fields are named', () => {
  const divider = BUILTIN_LAYOUTS.find((l) => l.id === 'voltage-divider');
  assert.throws(
    () => solveLayout(divider, 'V_out', { V_in: '5 V', R_1: 'R_2', R_2: 'R_1 + 1 Ohm' }),
    /Circular reference: R_1 → R_2 → R_1/,
  );
  assert.throws(() => solveLayout(divider, 'V_out', { V_in: '5 V', R_1: 'V_out * 1 Ohm/V', R_2: '1 kOhm' }), /being solved for/);
  assert.throws(() => solveLayout(divider, 'V_out', { V_in: '5 V', R_1: '1 kOhm', R_2: 'R_1 + 1 V' }), /Bottom resistor.*cannot add/i);
  assert.throws(() => solveLayout(divider, 'V_out', { V_in: '5 V', R_1: '1 kOhm', R_2: 'nope' }), /Unknown identifier: "nope"/);
});

// ---------------------------------------------------------------------------
// Finding 5: Scale-invariant numerical solver, pole rejection, complex rejection
// ---------------------------------------------------------------------------
check('numerical solver is scale-invariant from fF to F and 1e-18 to 1e18 (both signs)', () => {
  const seriesCap = {
    schemaVersion: 1,
    id: 'series-cap',
    name: 'Series Capacitors',
    category: 'custom',
    description: 'C_eq = (C_1 * C_2) / (C_1 + C_2)',
    equation: 'C_eq = (C_1 * C_2) / (C_1 + C_2)',
    variables: [
      { symbol: 'C_eq', label: 'Equivalent', defaultUnit: 'F' },
      { symbol: 'C_1', label: 'C1', defaultUnit: 'F' },
      { symbol: 'C_2', label: 'C2', defaultUnit: 'F' },
    ],
  };

  for (const [ceq, c2, expected] of [
    ['10 fF', '20 fF', 20e-15],
    ['10 fF', '23 fF', (230 / 13) * 1e-15],
    ['10 pF', '20 pF', 20e-12],
    ['10 uF', '20 uF', 20e-6],
    ['10 F', '20 F', 20],
  ]) {
    const res = solveLayout(seriesCap, 'C_1', { C_eq: ceq, C_2: c2 });
    assert.equal(res.method, 'numeric');
    approx(res.value.re, expected, 1e-9, 0);
  }

  // Parallel resistors R_eq = 2 kΩ, R2 = 3 kΩ -> R1 = 6 kΩ
  const parRes = {
    schemaVersion: 1,
    id: 'par-res',
    name: 'Parallel Resistors',
    category: 'custom',
    description: 'R_eq = (R1 * R2) / (R1 + R2)',
    equation: 'R_eq = (R1 * R2) / (R1 + R2)',
    variables: [
      { symbol: 'R_eq', label: 'Equivalent', defaultUnit: 'ohm' },
      { symbol: 'R1', label: 'R1', defaultUnit: 'ohm' },
      { symbol: 'R2', label: 'R2', defaultUnit: 'ohm' },
    ],
  };
  const r6k = solveLayout(parRes, 'R1', { R_eq: '2 kOhm', R2: '3 kOhm' });
  assert.equal(r6k.method, 'numeric');
  approx(r6k.value.re, 6000, 1e-9, 0);

  // Extreme scales 1e-18 and 1e18 (both positive and negative)
  for (const target of [1.25e-18, -1.25e-18, 4.5e18, -4.5e18]) {
    const rhs = (target * (2 * target)) / (target + 2 * target); // = (2/3) * target
    const r = solveEquationNumeric(
      'y = (x * k) / (x + k)',
      'x',
      { y: evaluateInput(String(rhs)).value, k: evaluateInput(String(2 * target)).value },
    );
    approx(r.re, target, 1e-9, 0);
  }
});

check('numerical solver rejects poles, discontinuities, and complex non-roots', () => {
  const parRes = {
    schemaVersion: 1,
    id: 'par-res-pole',
    name: 'Parallel Resistors Pole',
    category: 'custom',
    description: 'R_eq = (R1 * R2) / (R1 + R2)',
    equation: 'R_eq = (R1 * R2) / (R1 + R2)',
    variables: [
      { symbol: 'R_eq', label: 'Equivalent', defaultUnit: 'ohm' },
      { symbol: 'R1', label: 'R1', defaultUnit: 'ohm' },
      { symbol: 'R2', label: 'R2', defaultUnit: 'ohm' },
    ],
  };
  // R_eq = 7 kOhm, R2 = 3 kOhm -> pole at -3 kOhm, true root at -5.25 kOhm
  const neg1 = solveLayout(parRes, 'R1', { R_eq: '7 kOhm', R2: '3 kOhm' });
  assert.equal(neg1.method, 'numeric');
  approx(neg1.value.re, -5250, 1e-9, 0);

  // Off-grid pole at -3.1 kOhm -> true root at 7*3.1 / (3.1 - 7) = -21.7/3.9 kOhm
  const neg2 = solveLayout(parRes, 'R1', { R_eq: '7 kOhm', R2: '3.1 kOhm' });
  assert.equal(neg2.method, 'numeric');
  approx(neg2.value.re, (-21700 / 3.9), 1e-9, 0);

  // Pure pole / no real root must throw
  assert.throws(() => solveEquationNumeric('1 / (x - 3.1) = 0', 'x', {}), /Could not find a real numerical solution/);
  assert.throws(() => solveEquationNumeric('floor(x) - 0.5 = 0', 'x', {}), /Could not find a real numerical solution/);

  // Complex residual must NOT be accepted as a real root (sqrt(-1) + (-1) + 1 = j != 0)
  assert.throws(() => solveEquationNumeric('sqrt(x) + x + 1 = 0', 'x', {}), /Could not find a real numerical solution/);
  assert.throws(() => solveEquationNumeric('sqrt(x) + 1 = 0', 'x', {}), /Could not find a real numerical solution/);
});

// ---------------------------------------------------------------------------
// Finding 13: Symbolic inversion for dB / dBm functions and attached units
// ---------------------------------------------------------------------------
check('symbolic inversion handles db, db20, db10, and dbm with dB/dBm-tagged inputs', () => {
  const dbLayout = (fn, gUnit, inUnit, outUnit) => ({
    schemaVersion: 1,
    id: `custom-${fn}`,
    name: `Custom ${fn}`,
    category: 'custom',
    description: `G = ${fn}(out / in)`,
    equation: `G = ${fn}(Y / X)`,
    variables: [
      { symbol: 'G', label: 'Gain', defaultUnit: gUnit },
      { symbol: 'Y', label: 'Output', defaultUnit: outUnit },
      { symbol: 'X', label: 'Input', defaultUnit: inUnit },
    ],
  });

  // G = db(V_out / V_in): G = 6 dB, V_in = 1 V -> 10^(6/20) V ≈ 1.995262315 V
  const rDb = solveLayout(dbLayout('db', 'dB', 'V', 'V'), 'Y', { G: '6 dB', X: '1 V' });
  assert.equal(rDb.method, 'symbolic');
  approx(rDb.value.re, Math.pow(10, 6 / 20), 1e-9, 0);
  // Also with bare G = 6 (receives defaultUnit dB)
  const rDbBare = solveLayout(dbLayout('db', 'dB', 'V', 'V'), 'Y', { G: '6', X: '1 V' });
  approx(rDbBare.value.re, Math.pow(10, 6 / 20), 1e-9, 0);

  // db20
  const rDb20 = solveLayout(dbLayout('db20', 'dB', 'V', 'V'), 'Y', { G: '6 dB', X: '1 V' });
  assert.equal(rDb20.method, 'symbolic');
  approx(rDb20.value.re, Math.pow(10, 6 / 20), 1e-9, 0);

  // db10 (power ratio): G = 3 dB, P_in = 1 W -> 10^(3/10) W ≈ 1.995262315 W
  const rDb10 = solveLayout(dbLayout('db10', 'dB', 'W', 'W'), 'Y', { G: '3 dB', X: '1 W' });
  assert.equal(rDb10.method, 'symbolic');
  approx(rDb10.value.re, Math.pow(10, 3 / 10), 1e-9, 0);

  // dbm: L = dbm(P), L = 30 dBm -> 1 W
  const dbmLayout = {
    schemaVersion: 1,
    id: 'custom-dbm',
    name: 'Custom dBm',
    category: 'custom',
    description: 'L = dbm(P)',
    equation: 'L = dbm(P)',
    variables: [
      { symbol: 'L', label: 'Level', defaultUnit: 'dBm' },
      { symbol: 'P', label: 'Power', defaultUnit: 'W' },
    ],
  };
  const rDbm = solveLayout(dbmLayout, 'P', { L: '30 dBm' });
  assert.equal(rDbm.method, 'symbolic');
  approx(rDbm.value.re, 1, 1e-9, 0);
});

check('symbolic inversion preserves attached linear units and falls back for affine/log units', () => {
  const inv = solveEquationSymbolic('y = (x) mm', 'x');
  assert.ok(inv !== null, 'expected symbolic inversion for y = (x) mm');
  const val = evalAstNumeric(inv.expr, { vars: { y: evaluateInput('5 mm').value } });
  approx(val.re, 5, 1e-12, 0);
  assert.ok(dimEqual(val.dim, evaluateInput('1').value.dim), 'x should be dimensionless');

  // Affine / log units return null so numerical fallback handles them
  assert.equal(solveEquationSymbolic('T = (x) degC', 'x'), null);
  assert.equal(solveEquationSymbolic('L = (x) dBm', 'x'), null);

  const tempLayout = {
    schemaVersion: 1,
    id: 'temp-attach',
    name: 'Temp Attach',
    category: 'custom',
    description: 'T = (x) degC',
    equation: 'T = (x) degC',
    variables: [
      { symbol: 'T', label: 'Temp', defaultUnit: 'degC' },
      { symbol: 'x', label: 'Number' },
    ],
  };
  const solvedT = solveLayout(tempLayout, 'x', { T: '25 degC' });
  assert.equal(solvedT.method, 'numeric');
  approx(solvedT.value.re, 25, 1e-9, 0);
});

// ---------------------------------------------------------------------------
// Finding 15 (engine): complex default unit & Send to Calculator notebook parity
// ---------------------------------------------------------------------------
check('withDefaultUnit preserves imaginary part on bare complex inputs', () => {
  const ohm = BUILTIN_LAYOUTS.find((l) => l.id === 'ohms-law');
  const res = solveLayout(ohm, 'V', { I: '10 mA', R: '50 + j*30' });
  approx(res.value.re, 0.5, 1e-12, 0);
  approx(res.value.im, 0.3, 1e-12, 0);
  assert.equal(res.text, '500 + j 300 mV');
  assert.ok(res.calculatorExpr.includes('R = (50 + j*30) ohm'), res.calculatorExpr);

  const nb = evaluateNotebook(res.calculatorExpr);
  assert.ok(nb.lines.every((l) => l.kind !== 'error'), res.calculatorExpr);
  approx(nb.vars.V.re, 0.5, 1e-12, 0);
  approx(nb.vars.V.im, 0.3, 1e-12, 0);
});

check('Send to Calculator evaluates identically in Notebook for every built-in layout, SPICE/expr inputs, and numeric method', () => {
  const verifyNotebookMatches = (res, label) => {
    const nb = evaluateNotebook(res.calculatorExpr);
    const errors = nb.lines.filter((l) => l.kind === 'error');
    assert.equal(errors.length, 0, `${label}: notebook errors: ${errors.map((e) => e.error).join('; ')}\n${res.calculatorExpr}`);
    const lastValLine = [...nb.lines].reverse().find((l) => l.kind === 'value');
    assert.ok(lastValLine && lastValLine.result?.kind === 'value', `${label}: missing final value`);
    const nbVal = lastValLine.result.value;
    approx(nbVal.re, res.value.re, 1e-6, 1e-12);
    approx(nbVal.im, res.value.im, 1e-6, 1e-12);
    assert.ok(dimEqual(nbVal.dim, res.value.dim), `${label}: dimension mismatch`);
  };

  // Every built-in layout & every variable with example inputs
  for (const layout of BUILTIN_LAYOUTS) {
    const baseInputs = Object.fromEntries(layout.variables.map((v) => [v.symbol, v.example ?? '1']));
    for (const target of layout.variables) {
      const res = solveLayout(layout, target.symbol, baseInputs);
      verifyNotebookMatches(res, `${layout.id}/${target.symbol} (examples)`);
    }
  }

  // SPICE-suffix input (`4.7k`) and expression input (`2 + 3`) receiving defaultUnit
  const ohm = BUILTIN_LAYOUTS.find((l) => l.id === 'ohms-law');
  const spiceRes = solveLayout(ohm, 'V', { I: '10 mA', R: '4.7k' });
  approx(spiceRes.value.re, 47, 1e-12, 0);
  assert.ok(spiceRes.calculatorExpr.includes('R = (4.7k) ohm'), spiceRes.calculatorExpr);
  assert.ok(spiceRes.calculatorExpr.includes('I = 10 mA'), spiceRes.calculatorExpr);
  verifyNotebookMatches(spiceRes, 'ohms-law SPICE 4.7k');

  const exprRes = solveLayout(ohm, 'V', { I: '2 + 3', R: '10' });
  approx(exprRes.value.re, 50, 1e-12, 0);
  assert.ok(exprRes.calculatorExpr.includes('I = (2 + 3) A'), exprRes.calculatorExpr);
  assert.ok(exprRes.calculatorExpr.includes('R = 10 ohm'), exprRes.calculatorExpr);
  verifyNotebookMatches(exprRes, 'ohms-law expr 2+3 & plain literal 10');

  // Dependent field that is dimensionless (`2*R_1` with a dimensionless stored var) gets wrapped as `(2*R_1) ohm`;
  // dependent field that already inherits a unit stays unwrapped.
  const depLayout = {
    schemaVersion: 1,
    id: 'dep-dimless',
    name: 'Dependent Dimensionless',
    category: 'custom',
    description: 'V = I * R',
    equation: 'V = I * R',
    variables: [
      { symbol: 'V', label: 'Voltage', defaultUnit: 'V' },
      { symbol: 'I', label: 'Current', defaultUnit: 'A' },
      { symbol: 'R', label: 'Resistance', defaultUnit: 'ohm' },
    ],
  };
  const depRes = solveLayout(depLayout, 'V', { I: '10 mA', R: '2*R_1' }, { R_1: evaluateInput('50').value });
  approx(depRes.value.re, 1, 1e-12, 0);
  assert.ok(depRes.calculatorExpr.includes('R = (2*R_1) ohm'), depRes.calculatorExpr);
  const nbDep = evaluateNotebook(depRes.calculatorExpr, { R_1: evaluateInput('50').value });
  assert.ok(nbDep.lines.every((l) => l.kind !== 'error'));
  approx(nbDep.vars.V.re, 1, 1e-12, 0);

  // Every built-in layout with an expression input (`2 + 3`) and SPICE-suffix input (`4.7k` where log-safe)
  for (const layout of BUILTIN_LAYOUTS) {
    const primary = layout.variables[0].symbol;
    const other = layout.variables[1];
    const inputsExpr = Object.fromEntries(layout.variables.map((v) => [v.symbol, v.example ?? '1']));
    inputsExpr[other.symbol] = '2 + 3';
    const rExpr = solveLayout(layout, primary, inputsExpr);
    assert.ok(rExpr.calculatorExpr.includes(`${other.symbol} = (2 + 3) ${other.defaultUnit}`), rExpr.calculatorExpr);
    verifyNotebookMatches(rExpr, `${layout.id} expr 2+3`);

    if (other.defaultUnit !== 'dBm' && other.defaultUnit !== 'dB') {
      const inputsSpice = Object.fromEntries(layout.variables.map((v) => [v.symbol, v.example ?? '1']));
      inputsSpice[other.symbol] = '4.7k';
      const rSpice = solveLayout(layout, primary, inputsSpice);
      assert.ok(rSpice.calculatorExpr.includes(`${other.symbol} = (4.7k) ${other.defaultUnit}`), rSpice.calculatorExpr);
      verifyNotebookMatches(rSpice, `${layout.id} SPICE 4.7k`);
    }
  }

  // Numeric method target line must be a valid Notebook assignment (no double `=`)
  const customPar = {
    schemaVersion: 1,
    id: 'par-num-send',
    name: 'Parallel Numeric Send',
    category: 'custom',
    description: 'R_eq = (R1 * R2) / (R1 + R2)',
    equation: 'R_eq = (R1 * R2) / (R1 + R2)',
    variables: [
      { symbol: 'R_eq', label: 'Equivalent', defaultUnit: 'ohm' },
      { symbol: 'R1', label: 'R1', defaultUnit: 'ohm' },
      { symbol: 'R2', label: 'R2', defaultUnit: 'ohm' },
    ],
  };
  const numRes = solveLayout(customPar, 'R1', { R_eq: '2 kOhm', R2: '3 kOhm' });
  assert.equal(numRes.method, 'numeric');
  const lastLine = numRes.calculatorExpr.split('\n').at(-1);
  const codePart = lastLine.split('#')[0];
  assert.equal(codePart.split('=').length - 1, 1, `Expected single '=' before comment, got "${lastLine}"`);
  verifyNotebookMatches(numRes, 'custom parallel numeric method');
});

console.log(`check-layouts: ${passed} checks passed.`);
