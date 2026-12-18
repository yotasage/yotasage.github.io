// Independent verification harness for scale-invariant definite quadrature,
// symbolic simplification of small literals, unit-preserving differentiation,
// and real logarithmic quadratic antiderivatives (Findings 6, 7, 18e).

import assert from 'node:assert/strict';

import { differentiate, integrateNumeric, integrateSymbolic, simplifyExpr } from '../../../lib/calc/calculus.ts';
import { evalAstNumeric, evaluateInput } from '../../../lib/calc/eval.ts';
import { solveEquationSymbolic } from '../../../lib/calc/invert.ts';
import { solveLayout } from '../../../lib/calc/layouts.ts';
import { parseExpression } from '../../../lib/calc/parse.ts';
import { DIM_CHARGE, DIM_LENGTH, dimEqual } from '../../../lib/calc/units.ts';
import { makeScalar } from '../../../lib/calc/value.ts';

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

function approxRel(actual, expected, relTol = 1e-9) {
  const diff = Math.abs(actual - expected);
  const bound = relTol * Math.abs(expected);
  assert.ok(diff <= bound, `Expected ${expected} ± ${bound} (rel ${relTol}), got ${actual} (diff=${diff})`);
}

// ---------------------------------------------------------------------------
// Finding 6: Scale-invariant definite numerical integration & divergence checks
// ---------------------------------------------------------------------------
check('definite integral of atto-scale electronics quantities is not snapped to 0', () => {
  // ∫_0^{1 ns} 100 nA dt = 100e-9 * 1e-9 C = 1e-16 C = 100 aC
  const r1 = evaluateInput('int(100 nA, t, 0 s, 1 ns)');
  assert.equal(r1.kind, 'value');
  assert.ok(dimEqual(r1.value.dim, DIM_CHARGE), 'expected charge dimension (C)');
  approxRel(r1.value.re, 1e-16, 1e-9);
  assert.equal(r1.text, '0.1 fC');

  // Dimensionless tiny constant (verifies exact FTC path also does not absolute-snap)
  const rTiny = evaluateInput('int(1e-16, x, 0, 1)');
  assert.equal(rTiny.kind, 'value');
  approxRel(rTiny.value.re, 1e-16, 1e-12);
});

check('definite integral of sharp RC exponential decay over 100 time constants has <1e-9 rel error', () => {
  // ∫_0^{100 us} 1 uA * exp(-t / 1 us) dt = 1e-6 * 1e-6 * (1 - exp(-100)) C = 1 pC * (1 - e^-100)
  const expected = 1e-12 * (1 - Math.exp(-100));
  const r = evaluateInput('int(1 uA * exp(-t / 1 us), t, 0 s, 100 us)');
  assert.equal(r.kind, 'value');
  assert.ok(dimEqual(r.value.dim, DIM_CHARGE), 'expected charge dimension (C)');
  approxRel(r.value.re, expected, 1e-9);
});

check('classic definite integrals sin(x) and Gaussian exp(-x^2) keep tight precision', () => {
  const s = evaluateInput('int(sin(x), x, 0, pi)');
  assert.equal(s.kind, 'value');
  approxRel(s.value.re, 2, 1e-12);

  // erf(1) * sqrt(pi) / 2 = 0.746824132812427025399...
  const g = evaluateInput('int(exp(-x^2), x, 0, 1)');
  assert.equal(g.kind, 'value');
  approxRel(g.value.re, 0.746824132812427, 1e-10);

  // Oscillatory zero integral still snaps cleanly relative to its L1 scale (= 2)
  const osc = integrateNumeric((x) => Math.sin(10 * x), 0, Math.PI);
  assert.equal(osc.value, 0);
});

check('divergent definite integrals throw a clear error instead of returning a bogus number', () => {
  assert.throws(() => evaluateInput('int(1/x^2, x, -1, 2)'), /converge|singular|zero|div/i);
  assert.throws(() => evaluateInput('int(1/x, x, -1, 1)'), /converge|singular|zero|div/i);
  assert.throws(() => evaluateInput('int(1/x, x, -1, 2)'), /converge|singular|zero|div/i);
  assert.throws(() => evaluateInput('int(1/(x - 0.3)^2, x, 0, 1)'), /converge|singular|zero|div/i);
  assert.throws(() => integrateNumeric((x) => 1 / (x * x), -1, 2), /converge|singular/i);
  assert.throws(() => integrateNumeric((x) => 1 / x, -1, 1), /converge|singular/i);
});

// ---------------------------------------------------------------------------
// Finding 7: simplifyExpr never zeroes out small non-zero literals
// ---------------------------------------------------------------------------
check('diff and int preserve small non-zero literals (1e-13)', () => {
  const d = evaluateInput('diff(1e-13 * x, x)');
  assert.equal(d.kind, 'symbolic');
  const dVal = evalAstNumeric(d.expr);
  approxRel(dVal.re, 1e-13, 1e-12);

  const i = evaluateInput('int(1e-13 * x, x)');
  assert.equal(i.kind, 'symbolic');
  assert.equal(i.isIndefiniteIntegral, true);
  // Antiderivative of 1e-13 * x is 5e-14 * x^2
  for (const x of [-4, 1, 10]) {
    const val = evalAstNumeric(i.expr, { vars: { x: makeScalar(x) } }).re;
    approxRel(val, 5e-14 * x * x, 1e-12);
  }
  assert.ok(i.text.includes('5e−14') || i.text.includes('5e-14'), `Expected 5e-14 in "${i.text}"`);
});

check('symbolic inversion and custom layout preserve elementary charge literal 1.602e-19', () => {
  const inv = solveEquationSymbolic('Q = 1.602e-19 * N', 'N');
  assert.ok(inv !== null, 'expected symbolic inversion for N');
  assert.ok(!inv.text.includes('/0'), `literal must not be zeroed: "${inv.text}"`);
  const nVal = evalAstNumeric(inv.expr, { vars: { Q: makeScalar(1.602e-16) } }).re;
  approxRel(nVal, 1000, 1e-12);

  const chargeLayout = {
    schemaVersion: 1,
    id: 'charge-count',
    name: 'Charge Count',
    category: 'custom',
    description: 'Q = 1.602e-19 * N',
    equation: 'Q = 1.602e-19 * N',
    variables: [
      { symbol: 'Q', label: 'Charge' },
      { symbol: 'N', label: 'Electrons' },
    ],
  };
  const solved = solveLayout(chargeLayout, 'N', { Q: '1.602e-16' });
  assert.equal(solved.method, 'symbolic');
  approxRel(solved.value.re, 1000, 1e-12);
});

check('cancelling terms in sums still simplify to 0 while distinct small literals do not', () => {
  const zero1 = simplifyExpr(parseExpression('x - x'));
  assert.equal(zero1.kind, 'num');
  assert.equal(zero1.value, 0);

  const zero2 = simplifyExpr(parseExpression('1e-13 * x - 1e-13 * x'));
  assert.equal(zero2.kind, 'num');
  assert.equal(zero2.value, 0);

  const sum = simplifyExpr(parseExpression('1e-13 * x + 2e-13 * x'));
  approxRel(evalAstNumeric(sum, { vars: { x: makeScalar(5) } }).re, 1.5e-12, 1e-12);

  const diffSmall = simplifyExpr(parseExpression('2e-13 - 1e-13'));
  approxRel(evalAstNumeric(diffSmall).re, 1e-13, 1e-12);
});

// ---------------------------------------------------------------------------
// Finding 18e: diffOnce preserves attached units & integrateReciprocal negative constants
// ---------------------------------------------------------------------------
check('diffOnce keeps attached units on (x^2) m and 5 N*m * x', () => {
  const dLen = evaluateInput('diff((x^2) m, x)');
  assert.equal(dLen.kind, 'symbolic');
  const vLen = evalAstNumeric(dLen.expr, { vars: { x: makeScalar(3) } });
  assert.ok(dimEqual(vLen.dim, DIM_LENGTH), 'expected length dimension (m)');
  approxRel(vLen.re, 6, 1e-12);

  const dTorque = evaluateInput('diff(5 N*m * x, x)');
  assert.equal(dTorque.kind, 'symbolic');
  const vTorque = evalAstNumeric(dTorque.expr);
  assert.equal(vTorque.torque, true, 'expected torque unit N·m preserved');
  approxRel(vTorque.re, 5, 1e-12);

  // Higher order derivative of (x^2) m -> 2 m -> 0
  const d2 = differentiate(parseExpression('(x^2) m'), 'x', 2);
  const v2 = evalAstNumeric(d2);
  assert.ok(dimEqual(v2.dim, DIM_LENGTH));
  approxRel(v2.re, 2, 1e-12);
});

check('integrateReciprocal uses real log form for 1/(x^2 - 4), 1/(-4 + x^2), 1/(4 - x^2) and keeps atan for +4', () => {
  const verifyDerivative = (exprStr, points, expectFn) => {
    const fAst = parseExpression(exprStr);
    const F = integrateSymbolic(fAst, 'x');
    assert.ok(F !== null, `expected symbolic antiderivative for "${exprStr}"`);
    const text = evaluateInput(`int(${exprStr}, x)`).text;
    assert.ok(text.includes(expectFn), `expected "${expectFn}" in "${text}"`);
    const h = 1e-6;
    for (const x of points) {
      const fVal = evalAstNumeric(fAst, { vars: { x: makeScalar(x) } });
      const Fp = evalAstNumeric(F, { vars: { x: makeScalar(x + h) } });
      const Fm = evalAstNumeric(F, { vars: { x: makeScalar(x - h) } });
      assert.equal(Fp.im, 0, `${exprStr} antiderivative must be real at x=${x + h}`);
      assert.equal(Fm.im, 0, `${exprStr} antiderivative must be real at x=${x - h}`);
      const dF = (Fp.re - Fm.re) / (2 * h);
      approxRel(dF, fVal.re, 1e-5);
    }
  };

  verifyDerivative('1 / (x^2 - 4)', [-5, -3, -1, 0, 1, 3, 5], 'ln');
  verifyDerivative('1 / (-4 + x^2)', [-5, -3, -1, 0, 1, 3, 5], 'ln');
  verifyDerivative('1 / (4 - x^2)', [-5, -3, -1, 0, 1, 3, 5], 'ln');
  verifyDerivative('1 / (x^2 + 4)', [-3, 0, 2], 'atan');
  verifyDerivative('1 / (4 + x^2)', [-3, 0, 2], 'atan');
});

console.log(`check-numeric: ${passed} checks passed.`);
