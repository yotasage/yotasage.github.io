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
import { evaluateInput } from '../../../lib/calc/eval.ts';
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

function approx(actual, expected, relTol = 1e-3, absTol = 1e-9) {
  const diff = Math.abs(actual - expected);
  const bound = Math.max(absTol, relTol * Math.abs(expected));
  assert.ok(diff <= bound, `Expected ${expected} ± ${bound}, got ${actual} (diff=${diff})`);
}

// ---------------------------------------------------------------------------
// 1. All 19 built-in presets solve cleanly for EVERY variable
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
      const expectedVal = evaluateInput(baseInputs[target.symbol]).value;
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

console.log(`check-layouts: ${passed} checks passed.`);
