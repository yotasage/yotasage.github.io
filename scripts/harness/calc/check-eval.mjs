// Independent verification harness for Smart Calculator parser, evaluator,
// notebook scratchpad, symbolic calculus, and numerical quadrature (Step C2).

import assert from 'node:assert/strict';

import { exprToLatex, exprToText } from '../../../lib/calc/ast.ts';
import { differentiate, integrateNumeric, integrateSymbolic } from '../../../lib/calc/calculus.ts';
import { evalAstNumeric, evaluateInput, evaluateNotebook } from '../../../lib/calc/eval.ts';
import { parseExpression } from '../../../lib/calc/parse.ts';
import { makeScalar } from '../../../lib/calc/value.ts';
import { evaluateVariableSet } from '../../../lib/calc/scope.ts';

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

function approx(actual, expected, relTol = 1e-6, absTol = 1e-12) {
  const diff = Math.abs(actual - expected);
  const bound = Math.max(absTol, relTol * Math.abs(expected));
  assert.ok(diff <= bound, `Expected ${expected} ± ${bound}, got ${actual} (diff=${diff})`);
}

// ---------------------------------------------------------------------------
// 1. Unit-aware expressions & smart SI prefixing
// ---------------------------------------------------------------------------
check('1 / (100 MHz) -> 10 ns', () => {
  const r = evaluateInput('1 / (100 MHz)');
  assert.equal(r.kind, 'value');
  approx(r.value.re, 10e-9);
  assert.equal(r.text, '10 ns');
});

check('10 kOhm * 100 pF -> 1 µs', () => {
  const r = evaluateInput('10 kOhm * 100 pF');
  assert.equal(r.kind, 'value');
  approx(r.value.re, 1e-6);
  assert.equal(r.text, '1 µs');
});

check('25 um * 40 um -> 1000 µm²', () => {
  const r = evaluateInput('25 um * 40 um');
  assert.equal(r.kind, 'value');
  approx(r.value.re, 1000e-12);
  assert.equal(r.text, '1000 µm²');
});

check('25 um * 40 um in mm^2 -> 0.001 mm²', () => {
  const r = evaluateInput('25 um * 40 um in mm^2');
  assert.equal(r.kind, 'value');
  assert.equal(r.text, '0.001 mm²');
});

check('inch disambiguation: 10 in, 10 in to mm, 25.4 mm in in, 10 in in mm', () => {
  const a = evaluateInput('10 in');
  assert.equal(a.kind, 'value');
  approx(a.value.re, 0.254);

  const b = evaluateInput('10 in to mm');
  assert.equal(b.kind, 'value');
  assert.equal(b.text, '254 mm');

  const c = evaluateInput('25.4 mm in in');
  assert.equal(c.kind, 'value');
  assert.equal(c.text, '1 in');

  const d = evaluateInput('10 in in mm');
  assert.equal(d.kind, 'value');
  assert.equal(d.text, '254 mm');
});

check('explicit conversions: to, as, ->, temperature & dBm', () => {
  const r1 = evaluateInput('100 mW in dBm');
  assert.equal(r1.kind, 'value');
  assert.equal(r1.text, '20 dBm');

  const r2 = evaluateInput('30 dBm -> W');
  assert.equal(r2.kind, 'value');
  assert.equal(r2.text, '1 W');

  const r3 = evaluateInput('25 degC as degF');
  assert.equal(r3.kind, 'value');
  assert.equal(r3.text, '77 °F');

  const r4 = evaluateInput('4.7k * 2');
  assert.equal(r4.kind, 'value');
  approx(r4.value.re, 9400);
});

check('parallel operator || and parallel()', () => {
  const r1 = evaluateInput('10 kOhm || 10 kOhm');
  assert.equal(r1.kind, 'value');
  assert.equal(r1.text, '5 kΩ');

  const r2 = evaluateInput('parallel(100 ohm, 100 ohm, 50 ohm)');
  assert.equal(r2.kind, 'value');
  assert.equal(r2.text, '25 Ω');
});

// ---------------------------------------------------------------------------
// 2. Complex numbers, phasors, and RF impedance
// ---------------------------------------------------------------------------
check('50 + j*30 Ohm complex impedance shorthand', () => {
  const r = evaluateInput('50 + j*30 Ohm');
  assert.equal(r.kind, 'value');
  approx(r.value.re, 50);
  approx(r.value.im, 30);
  assert.equal(r.text, '50 + j 30 Ω');
  assert.ok(r.hints.some((h) => h.label === 'Polar'));
});

check('capacitive impedance 1 / (j * 2*pi * 1 MHz * 100 pF)', () => {
  const r = evaluateInput('1 / (j * 2*pi * 1 MHz * 100 pF)');
  assert.equal(r.kind, 'value');
  approx(r.value.re, 0, 1e-6, 1e-9);
  approx(r.value.im, -1 / (2 * Math.PI * 1e6 * 100e-12), 1e-6);
});

check('phasor notation: 10 ∠ 45 deg and 10 V angle 30 deg', () => {
  const r1 = evaluateInput('10 ∠ 45 deg');
  assert.equal(r1.kind, 'value');
  approx(r1.value.re, 10 * Math.SQRT1_2);
  approx(r1.value.im, 10 * Math.SQRT1_2);

  const r2 = evaluateInput('10 V angle 30 deg');
  assert.equal(r2.kind, 'value');
  approx(r2.value.re, 10 * Math.cos(Math.PI / 6));
  approx(r2.value.im, 10 * Math.sin(Math.PI / 6));
});

check('complex functions: abs, arg, re, im, conj, polar', () => {
  const z = evaluateInput('polar(5, 36.8698976458 deg)');
  assert.equal(z.kind, 'value');
  approx(z.value.re, 4, 1e-5);
  approx(z.value.im, 3, 1e-5);

  const a = evaluateInput('abs(3 + j*4)');
  assert.equal(a.kind, 'value');
  approx(a.value.re, 5);
});

// ---------------------------------------------------------------------------
// 3. CODATA constants, variables, shadowing, history & notebook
// ---------------------------------------------------------------------------
check('CODATA constants: c / (2.4 GHz) and sqrt(mu0 / eps0) == Z0', () => {
  const wl = evaluateInput('c / (2.4 GHz)');
  assert.equal(wl.kind, 'value');
  approx(wl.value.re, 299792458 / 2.4e9, 1e-9);

  const z0 = evaluateInput('sqrt(mu0 / eps0)');
  const z0Ref = evaluateInput('Z0');
  assert.equal(z0.kind, 'value');
  assert.equal(z0Ref.kind, 'value');
  approx(z0.value.re, z0Ref.value.re, 1e-9);
});

check('user variable overrides constants, and a unit after a number stays a unit', () => {
  const vars = {
    R: evaluateInput('10 kOhm').value,
    C: evaluateInput('100 pF').value,
    c: makeScalar(42),
  };
  const rc = evaluateInput('R * C', { vars });
  assert.equal(rc.kind, 'value');
  assert.equal(rc.text, '1 µs');

  // `2 C` is two coulombs even with a variable C; `2 * C` and `2*C` use the variable.
  const twoC = evaluateInput('2 C', { vars });
  assert.equal(twoC.text, '2 C');
  approx(evaluateInput('2 * C', { vars }).value.re, 200e-12);
  approx(evaluateInput('2*C', { vars }).value.re, 200e-12);

  const cOverride = evaluateInput('c + 8', { vars });
  assert.equal(cOverride.kind, 'value');
  approx(cOverride.value.re, 50);
});

check('ans, ans1..ansN and notebook prev/lineN', () => {
  const h1 = evaluateInput('10 V').value;
  const h2 = evaluateInput('2 kOhm').value;
  const cur = evaluateInput('ans1 / ans', { ans: h2, historyValues: [h1, h2] });
  assert.equal(cur.kind, 'value');
  assert.equal(cur.text, '5 mA');

  const nb = evaluateNotebook([
    '# RC filter',
    'R = 10 kOhm',
    'C = 100 pF',
    'tau = R * C',
    'f_c = 1 / (2 * pi * prev)',
    'line2 * line3',
  ].join('\n'));
  assert.equal(nb.lines[1].kind, 'value');
  assert.equal(nb.lines[3].result?.text, '1 µs');
  approx(nb.vars.f_c.re, 1 / (2 * Math.PI * 1e-6), 1e-6);
  assert.equal(nb.lines[5].result?.text, '1 µs');
});

// ---------------------------------------------------------------------------
// 4. Symbolic Differentiation
// ---------------------------------------------------------------------------
function checkDerivativeNumeric(exprStr, xVar, order, testPoints) {
  const ast = parseExpression(exprStr);
  const dAst = differentiate(ast, xVar, order);
  const evalNum = (e, x) => evalAstNumeric(e, { vars: { [xVar]: makeScalar(x) } }).re;
  const h = 1e-5;
  for (const x of testPoints) {
    const symVal = evalNum(dAst, x);
    let fdVal;
    if (order === 1) {
      fdVal = (evalNum(ast, x + h) - evalNum(ast, x - h)) / (2 * h);
    } else if (order === 2) {
      fdVal = (evalNum(ast, x + h) - 2 * evalNum(ast, x) + evalNum(ast, x - h)) / (h * h);
    }
    approx(symVal, fdVal, 1e-4, 1e-5);
  }
  return dAst;
}

check('diff(x^3 + 2*x, x) -> 3·x² + 2', () => {
  const r = evaluateInput('diff(x^3 + 2*x, x)');
  assert.equal(r.kind, 'symbolic');
  checkDerivativeNumeric('x^3 + 2*x', 'x', 1, [-2, 0, 1.5, 4]);
  assert.ok(r.latex.includes('x^{2}'));
});

check('d/dx(sin(3*x)) and diff(sin(3*x), x, 2)', () => {
  const r1 = evaluateInput('d/dx(sin(3*x))');
  assert.equal(r1.kind, 'symbolic');
  checkDerivativeNumeric('sin(3*x)', 'x', 1, [0.2, 1.1, 2.5]);

  const r2 = evaluateInput('diff(sin(3*x), x, 2)');
  assert.equal(r2.kind, 'symbolic');
  checkDerivativeNumeric('sin(3*x)', 'x', 2, [0.2, 1.1, 2.5]);
});

check('diff product, quotient, chain, ln, exp, sqrt, atan', () => {
  checkDerivativeNumeric('x^2 * exp(x)', 'x', 1, [-1, 0.5, 2]);
  checkDerivativeNumeric('(x + 1) / (x^2 + 2)', 'x', 1, [-1, 0.5, 3]);
  checkDerivativeNumeric('ln(x^2 + 1)', 'x', 1, [0.5, 2, 5]);
  checkDerivativeNumeric('sqrt(2*x + 5)', 'x', 1, [0, 1.5, 6]);
  checkDerivativeNumeric('atan(2*x)', 'x', 1, [-1, 0.4, 2]);
});

// ---------------------------------------------------------------------------
// 5. Symbolic Indefinite Integration (verified by differentiating F(x) numerically!)
// ---------------------------------------------------------------------------
function checkAntiderivative(exprStr, xVar, testPoints) {
  const fAst = parseExpression(exprStr);
  const F = integrateSymbolic(fAst, xVar);
  assert.ok(F !== null, `Expected symbolic integral for "${exprStr}"`);
  const evalNum = (e, x) => evalAstNumeric(e, { vars: { [xVar]: makeScalar(x) } }).re;
  const h = 1e-6;
  for (const x of testPoints) {
    const fVal = evalNum(fAst, x);
    const dF = (evalNum(F, x + h) - evalNum(F, x - h)) / (2 * h);
    approx(dF, fVal, 1e-5, 1e-6);
  }
  return F;
}

check('int polynomials, power rule, 1/x, linear substitution', () => {
  checkAntiderivative('3*x^2 + 2*x - 5', 'x', [-2, 0.5, 3]);
  checkAntiderivative('1 / x', 'x', [0.5, 2, 7]);
  checkAntiderivative('(2*x + 3)^4', 'x', [-1, 0.5, 2]);
  checkAntiderivative('1 / (3*x + 1)', 'x', [0.5, 2, 4]);
});

check('int exp, sin, cos, tan, sec^2, sinh, cosh', () => {
  checkAntiderivative('exp(2*x + 1)', 'x', [-0.5, 0.5, 1.2]);
  checkAntiderivative('sin(3*x - 1)', 'x', [0.2, 1, 2]);
  checkAntiderivative('cos(4*x)', 'x', [0.1, 0.7, 1.5]);
  checkAntiderivative('tan(2*x)', 'x', [0.1, 0.3, 0.5]);
  checkAntiderivative('sec(2*x)^2', 'x', [0.1, 0.3, 0.5]);
  checkAntiderivative('sinh(2*x)', 'x', [-0.5, 0.4, 1]);
  checkAntiderivative('cosh(3*x)', 'x', [-0.4, 0.3, 0.9]);
});

check('int 1/(a^2+x^2) and 1/sqrt(a^2-x^2)', () => {
  checkAntiderivative('1 / (4 + x^2)', 'x', [-3, 0.5, 2]);
  checkAntiderivative('1 / sqrt(9 - x^2)', 'x', [-2, 0.5, 2.2]);
});

check('int by parts: x*exp(a*x), x*sin(a*x), x*cos(a*x), x^2*ln(x), ln(x)/x', () => {
  checkAntiderivative('x * exp(2*x)', 'x', [-0.5, 0.5, 1.2]);
  checkAntiderivative('x * sin(3*x)', 'x', [0.2, 1.0, 2.0]);
  checkAntiderivative('x * cos(2*x)', 'x', [0.2, 1.0, 2.0]);
  checkAntiderivative('x^2 * ln(x)', 'x', [0.5, 1.5, 3.0]);
  checkAntiderivative('ln(x) / x', 'x', [0.5, 2.0, 5.0]);
});

check('evaluateInput int(x^2, x) returns symbolic + C', () => {
  const r = evaluateInput('int(x^2, x)');
  assert.equal(r.kind, 'symbolic');
  assert.equal(r.isIndefiniteIntegral, true);
  assert.ok(r.text.endsWith('+ C'));
  assert.ok(r.latex.endsWith('+ C'));
});

// ---------------------------------------------------------------------------
// 6. Definite Integration (FTC + Adaptive Gauss-Kronrod G7-K15)
// ---------------------------------------------------------------------------
check('definite integrals: x^2, sin(x), Gaussian exp(-x^2), reversed bounds', () => {
  const r1 = evaluateInput('int(x^2, x, 0, 3)');
  assert.equal(r1.kind, 'value');
  approx(r1.value.re, 9, 1e-10);

  const r2 = evaluateInput('integrate(sin(x), x, 0, pi)');
  assert.equal(r2.kind, 'value');
  approx(r2.value.re, 2, 1e-10);

  // Non-elementary Gaussian integral: erf(1) * sqrt(pi)/2 ≈ 0.746824132812427
  const r3 = evaluateInput('int(exp(-x^2), x, 0, 1)');
  assert.equal(r3.kind, 'value');
  approx(r3.value.re, 0.746824132812427, 1e-10);

  // Reversed limits negate integral
  const r4 = evaluateInput('int(x^2, x, 3, 0)');
  assert.equal(r4.kind, 'value');
  approx(r4.value.re, -9, 1e-10);

  // Direct G7-K15 check on oscillatory function
  const g = integrateNumeric((x) => Math.sin(10 * x), 0, Math.PI);
  approx(g.value, 0, 1e-10, 1e-10);
});

// ---------------------------------------------------------------------------
// 7. Torque: lbf, in·lbf, ft·lbf, ozf·in, kgf·cm against NIST SP 811 factors
// ---------------------------------------------------------------------------
// NIST SP 811 Appendix B.8: 1 lbf = 4.448222 N, 1 lbf·in = 0.1129848 N·m, 1 lbf·ft = 1.355818 N·m,
// 1 ozf·in = 7.061552e-3 N·m, 1 kgf = 9.80665 N (exact). The pound and standard gravity are exact by
// definition, so the engine must match these to their printed digits.
const IN_LBF = 0.1129848;
const FT_LBF = 1.355818;

check('lbf and the other gravitational force units', () => {
  for (const [input, n] of [['1 lbf', 4.448222], ['1 ozf', 0.2780139], ['1 kgf', 9.80665]]) {
    const r = evaluateInput(input);
    assert.equal(r.kind, 'value', input);
    approx(r.value.re, n, 5e-7);
    assert.ok(r.conversions.some((u) => u.symbol === 'lbf'), `${input} offers lbf`);
  }
  assert.equal(evaluateInput('10 lbf in N').text, '44.4822 N');
});

check('every way of writing an inch-pound is a torque of 0.1129848 N·m', () => {
  const forms = [
    'in*lbf', 'in·lbf', 'in⋅lbf', 'in lbf', 'in-lbf', 'in‐lb', 'lbf*in', 'lbf·in', 'lbf in', 'lbf-in',
    'in*lb', 'in*lbs', 'inch*lbs', 'inch-lbs', 'in·lb', 'in-lb', 'in lb', 'lb·in', 'lb-in', 'lbs*in', 'inch*pounds',
  ];
  for (const f of forms) {
    const r = evaluateInput(`1 ${f}`);
    assert.equal(r.kind, 'value', f);
    approx(r.value.re, IN_LBF, 5e-7);
    assert.equal(r.value.torque, true, `${f} is a torque`);
    assert.equal(r.text, '112.985 mN·m', f);
    const symbols = r.conversions.map((u) => u.symbol);
    for (const s of ['N·m', 'in·lbf', 'ft·lbf']) assert.ok(symbols.includes(s), `${f} offers ${s}`);
  }
});

check('foot-pounds, ounce-inches and kilogram-force centimetres', () => {
  for (const [input, n] of [
    ['1 ft*lbf', FT_LBF], ['1 ft-lb', FT_LBF], ['1 lb·ft', FT_LBF], ['1 foot-pounds', FT_LBF],
    ['1 ozf*in', 7.061552e-3], ['1 oz·in', 7.061552e-3], ['1 kgf*cm', 0.0980665], ['1 N*m', 1], ['1 N·m', 1],
  ]) {
    const r = evaluateInput(input);
    approx(r.value.re, n, 5e-7);
    assert.equal(r.value.torque, true, `${input} is a torque`);
  }
  assert.equal(evaluateInput('5 N*m').text, '5 N·m');
  assert.equal(evaluateInput('1 kN*m').text, '1 kN·m');
});

check('torque conversions both ways, with the companion hints', () => {
  const a = evaluateInput('100 in*lbf in N*m');
  approx(a.value.re, 100 * IN_LBF, 5e-7);
  assert.equal(a.text, '11.2985 N·m');
  const b = evaluateInput('10 N*m to in-lb');
  approx(b.value.re / IN_LBF, 88.5075, 2e-6);
  assert.equal(b.text, '88.5075 in·lbf');
  assert.deepEqual(b.hints.map((h) => h.label), ['Newton metres', 'Foot-pounds']);
  const lbfFt = evaluateInput('10 N*m -> lbf*ft');
  assert.equal(lbfFt.text, '7.37562 lbf·ft');
  assert.deepEqual(lbfFt.hints.map((h) => h.label), ['Newton metres', 'Inch-pounds']);
  assert.deepEqual(evaluateInput('10 N*m -> ft*lbf').hints.map((h) => h.label), ['Newton metres', 'Inch-pounds']);
  assert.deepEqual(evaluateInput('10 N*m -> lbf*in').hints.map((h) => h.label), ['Newton metres', 'Foot-pounds']);
  assert.deepEqual(evaluateInput('10 N*m -> in*lbf').hints.map((h) => h.label), ['Newton metres', 'Foot-pounds']);
  const c = evaluateInput('12 in*lbf');
  assert.deepEqual(c.hints.map((h) => `${h.label}: ${h.text}`), ['Inch-pounds: 12 in·lbf', 'Foot-pounds: 1 ft·lbf']);
  // Torque arithmetic keeps the kind; joules stay energy.
  assert.equal(evaluateInput('10 in*lbf + 2 N*m').value.torque, true);
  assert.equal(evaluateInput('3 * 10 in*lbf').value.torque, true);
  assert.equal(evaluateInput('5 N*m to J').text, '5 J');
  assert.equal(evaluateInput('5 J').value.torque, undefined);
  assert.equal(evaluateInput('5 J to N*m').text, '5 N·m');
});

check('torque words leave pounds, inches and conversions alone', () => {
  assert.equal(evaluateInput('10 lb').text, '4.53592 kg');
  assert.equal(evaluateInput('10 lb in kg').text, '4.53592 kg');
  assert.equal(evaluateInput('10 in in mm').text, '254 mm');
  assert.equal(evaluateInput('10 in - 2 in').text, '203.2 mm');
  // kg·m is not read as kilogram-force; N·m² is not a torque.
  assert.equal(evaluateInput('2 kg*m').value.torque, undefined);
  assert.equal(evaluateInput('5 N*m^2').value.torque, undefined);
  // `in - lb` with spaces is a subtraction, as everywhere else.
  assert.throws(() => evaluateInput('10 in - lb'), /cannot subtract/);
});

// ---------------------------------------------------------------------------
// 8. Time units after `/` whose names are also constants (`km/h`, not Planck's h)
// ---------------------------------------------------------------------------
check('km/h is kilometres per hour; h with spaces is still Planck', () => {
  approx(evaluateInput('100 km/h in m/s').value.re, 100000 / 3600, 1e-12);
  assert.equal(evaluateInput('100 km/h in m/s').text, '27.7778 m/s');
  approx(evaluateInput('60 mi/h').value.re, 26.8224, 1e-12);
  approx(evaluateInput('10 km/h^2').value.re, 10000 / 3600 ** 2, 1e-12);
  approx(evaluateInput('5 m/s/h').value.re, 5 / 3600, 1e-12);
  // `2 eV / h` is a photon frequency: 2 × 1.602176634e-19 J / 6.62607015e-34 J·s.
  approx(evaluateInput('2 eV / h').value.re, (2 * 1.602176634e-19) / 6.62607015e-34, 1e-12);
  approx(evaluateInput('h').value.re, 6.62607015e-34, 1e-12);
});

check('units win after a number, compound units included; operators with a number or spaces use variables', () => {
  const vars = {
    m: evaluateInput('5 kg').value,
    h: evaluateInput('2 s').value,
    V: evaluateInput('3 A').value,
    x: evaluateInput('4').value,
  };
  const t = (s) => evaluateInput(s, { vars }).text;
  assert.equal(t('5 m'), '5 m');
  assert.equal(t('5 * m'), '25 kg');
  assert.equal(t('5*m'), '25 kg');
  assert.equal(t('5 V'), '5 V');
  assert.equal(t('x L'), '4 L');
  assert.equal(t('(2 + 3) V'), '5 V');
  assert.equal(t('9.81 m/s^2'), '9.81 m/s²');
  // A compound unit written without spaces is units: `km/h` is per hour even with a variable h.
  approx(evaluateInput('100 km/h', { vars }).value.re, 100000 / 3600, 1e-12);
  assert.equal(evaluateInput('100 km/h in m/s', { vars }).text, '27.7778 m/s');
  approx(evaluateInput('10 km/h^2', { vars }).value.re, 10000 / 3600 ** 2, 1e-12);
  approx(evaluateInput('2 h', { vars }).value.re, 7200, 1e-12);
  assert.equal(t('9.81 m/s^2'), '9.81 m/s²');
  assert.equal(t('8.314 J/(mol*K)'), '8.314 J/(mol·K)');
  assert.equal(t('5 N*m'), '5 N·m');
  assert.equal(t('5 N·m'), '5 N·m');
  assert.equal(t('5 N m'), '5 N·m');
  assert.equal(t('10 in-lb'), '1.12985 N·m');
  // An operator after the number, or with spaces around it, is arithmetic: the variable wins.
  assert.equal(t('5 N * m'), '25 kg²·m/s²');
  assert.equal(t('5 kg * m'), '25 kg²');
  approx(evaluateInput('100 km / h', { vars }).value.re, 50000, 1e-12);
  // Without such variables, the spaced forms are ordinary arithmetic (`5 N * m` is 5 J energy, not torque).
  assert.equal(evaluateInput('5 N * m').text, '5 J');
  assert.equal(evaluateInput('5 N * m').value.torque, undefined);
  assert.equal(evaluateInput('3 kOhm*2').text, '6 kΩ');
});

check('unspaced division/multiplication by 1<unit> stays arithmetic while exponents and 1/s keep working', () => {
  const r1 = evaluateInput('10V/1A');
  approx(r1.value.re, 10, 1e-12);
  assert.equal(r1.text, '10 Ω');

  const r2 = evaluateInput('10V/1mA');
  approx(r2.value.re, 10_000, 1e-12);
  assert.equal(r2.text, '10 kΩ');

  const r3 = evaluateInput('10m/1s');
  approx(r3.value.re, 10, 1e-12);
  assert.equal(r3.text, '10 m/s');

  const r4 = evaluateInput('10kOhm/1kOhm');
  approx(r4.value.re, 10, 1e-12);
  assert.equal(r4.text, '10');
  assert.deepEqual(r4.value.dim, [0, 0, 0, 0, 0, 0, 0]);

  const r5 = evaluateInput('10V/2A');
  approx(r5.value.re, 5, 1e-12);
  assert.equal(r5.text, '5 Ω');

  const r6 = evaluateInput('10m*1m');
  approx(r6.value.re, 10, 1e-12);
  assert.equal(r6.text, '10 m²');

  assert.equal(evaluateInput('10 Hz to 1/s').text, '10 1/s');
  assert.equal(evaluateInput('10 m^-1').text, '10 1/m');
  assert.equal(evaluateInput('10 m^(-1)').text, '10 1/m');
  assert.equal(evaluateInput('25 um^2').text, '25 µm²');
  assert.equal(evaluateInput('9.81 m/s^2').text, '9.81 m/s²');
  assert.equal(evaluateInput('8.314 J/(mol*K)').text, '8.314 J/(mol·K)');
});

check('spaced * is arithmetic (no torque join), while space-juxtaposed and unspaced torque keep working', () => {
  const vars = { m: makeScalar(2) };
  const a = evaluateInput('10 / 5 N * m', { vars });
  approx(a.value.re, 4, 1e-12);
  assert.deepEqual(a.value.dim, [-1, -1, 2, 0, 0, 0, 0]);
  assert.equal(a.value.torque, undefined);

  const b = evaluateInput('10 / 5 N * m');
  approx(b.value.re, 2, 1e-12);
  assert.deepEqual(b.value.dim, [-1, 0, 2, 0, 0, 0, 0]);
  assert.equal(b.text, '2 s²/kg');
  assert.equal(b.value.torque, undefined);

  const c = evaluateInput('5 N * m');
  approx(c.value.re, 5, 1e-12);
  assert.equal(c.text, '5 J');
  assert.equal(c.value.torque, undefined);

  const d = evaluateInput('5 N*m', { vars });
  approx(d.value.re, 5, 1e-12);
  assert.equal(d.text, '5 N·m');
  assert.equal(d.value.torque, true);

  // Juxtaposed force-length without operator stays torque.
  assert.equal(evaluateInput('5 N m', { vars }).text, '5 N·m');
  assert.equal(evaluateInput('10 in lb').value.torque, true);
  approx(evaluateInput('10 in lb').value.re, 10 * 0.0254 * 0.45359237 * 9.80665, 1e-12);
  assert.equal(evaluateInput('10 lbf in').value.torque, true);
  approx(evaluateInput('10 lbf in').value.re, 10 * 0.0254 * 0.45359237 * 9.80665, 1e-12);

  // Differentiating `5 N * m` w.r.t. `m` sees `m` directly.
  const dm = evaluateInput('diff(5 N * m, m)');
  assert.equal(dm.kind, 'symbolic');
  approx(evalAstNumeric(dm.expr).re, 5, 1e-12);
});

check('lb/oz are pound-force only when force*length is the whole unit expression', () => {
  const mass1 = evaluateInput('5 in*lb/ft');
  approx(mass1.value.re, (5 * 0.0254 * 0.45359237) / 0.3048, 1e-12);
  assert.equal(mass1.text, '188.997 g');
  assert.equal(mass1.value.torque, undefined);

  const mass1Spaced = evaluateInput('5 in * lb/ft');
  approx(mass1Spaced.value.re, (5 * 0.0254 * 0.45359237) / 0.3048, 1e-12);
  assert.equal(mass1Spaced.text, '188.997 g');
  assert.equal(mass1Spaced.value.torque, undefined);

  const mass2 = evaluateInput('10 lb*in/in');
  approx(mass2.value.re, 10 * 0.45359237, 1e-12);
  assert.equal(mass2.text, '4.53592 kg');
  assert.equal(mass2.value.torque, undefined);

  const torque = evaluateInput('10 in*lb');
  approx(torque.value.re, 10 * 0.0254 * 0.45359237 * 9.80665, 1e-12);
  assert.equal(torque.text, '1.12985 N·m');
  assert.equal(torque.value.torque, true);

  const power = evaluateInput('10 lbf*in/s');
  approx(power.value.re, 10 * 0.45359237 * 9.80665 * 0.0254, 1e-12);
  assert.equal(power.text, '1.12985 W');
  assert.equal(power.value.torque, undefined);
});

check('in as inch vs conversion keyword for torque, parenthesized, and variable expressions', () => {
  const torqueExact = 10 * 0.45359237 * 9.80665 * 0.0254;
  const a = evaluateInput('10 lbf in in N*m');
  approx(a.value.re, torqueExact, 1e-12);
  assert.equal(a.text, '1.12985 N·m');
  assert.equal(a.value.torque, true);

  const b = evaluateInput('10 lb in in N*m');
  approx(b.value.re, torqueExact, 1e-12);
  assert.equal(b.text, '1.12985 N·m');
  assert.equal(b.value.torque, true);

  const c = evaluateInput('(10 + 5) in in mm');
  approx(c.value.re, 15 * 0.0254, 1e-12);
  assert.equal(c.text, '381 mm');

  const d = evaluateInput('x in in mm', { vars: { x: makeScalar(10) } });
  approx(d.value.re, 10 * 0.0254, 1e-12);
  assert.equal(d.text, '254 mm');

  // Existing conversion and inch forms stay intact.
  assert.equal(evaluateInput('10 in in mm').text, '254 mm');
  assert.equal(evaluateInput('10 lb in kg').text, '4.53592 kg');
  assert.equal(evaluateInput('100 km/h in m/s').text, '27.7778 m/s');
  assert.equal(evaluateInput('10 in').text, '254 mm');
  assert.equal(evaluateInput('25.4 mm in in').text, '1 in');
  assert.equal(evaluateInput('100 mm^2 in in^2').text, '0.155 in²');
  assert.equal(evaluateInput('10 N*m in in-lb').text, '88.5075 in·lbf');
});

check('units-first after any expression even when a constant shares the unit name', () => {
  const a = evaluateInput('(2 + 3) h');
  approx(a.value.re, 5 * 3600, 1e-12);
  assert.equal(a.text, '18000 s');

  const b = evaluateInput('x h', { vars: { x: makeScalar(2) } });
  approx(b.value.re, 2 * 3600, 1e-12);
  assert.equal(b.text, '7200 s');

  const c = evaluateInput('(0 + 1) kB');
  approx(c.value.re, 8000, 1e-12);
  assert.equal(c.value.dataKind, 'data');
  assert.equal(c.text, '1 kB');

  // Explicit `*` selects Planck's constant or a variable `h`; `j`/`i` stay imaginary.
  approx(evaluateInput('2 * h').value.re, 2 * 6.62607015e-34, 1e-12);
  approx(evaluateInput('2*h').value.re, 2 * 6.62607015e-34, 1e-12);
  approx(evaluateInput('2 * h', { vars: { h: makeScalar(10) } }).value.re, 20, 1e-12);
  const imag = evaluateInput('(2 + 3) j');
  approx(imag.value.re, 0, 1e-12);
  approx(imag.value.im, 5, 1e-12);
});

// ---------------------------------------------------------------------------
// 9. Variables that use each other in any order (the Variables table)
// ---------------------------------------------------------------------------
check('stored variables use each other whatever their order', () => {
  const s = evaluateVariableSet([
    { name: 'f', expr: '1/(2*pi*tau)' },
    { name: 'tau', expr: 'R*C' },
    { name: 'C', expr: '100 pF' },
    { name: 'R', expr: '10 kOhm' },
  ]);
  approx(s.values.tau.re, 1e-6, 1e-12);
  approx(s.values.f.re, 1 / (2 * Math.PI * 1e-6), 1e-12);
  assert.deepEqual(s.order, ['R', 'C', 'tau', 'f']);
  // A unit after a number stays a unit (`2 L` is litres with a variable L); with an operator it is the variable.
  const u = evaluateVariableSet([
    { name: 'x', expr: '2 L' }, { name: 'y', expr: '2*L' }, { name: 'L', expr: '10 uH' },
    { name: 'm', expr: '5 kg' }, { name: 'F', expr: 'm*9.81 m/s^2' },
  ]);
  approx(u.values.x.re, 2e-3, 1e-12);
  assert.equal(u.entries.x.result.text, '2 L');
  approx(u.values.y.re, 20e-6, 1e-12);
  assert.equal(u.entries.F.result.text, '49.05 N');
  assert.deepEqual(u.order, ['x', 'L', 'y', 'm', 'F']);
  // The variable of diff()/int() is its own.
  const i = evaluateVariableSet([{ name: 'k', expr: 'int(x*a, x, 0, 2)' }, { name: 'x', expr: '1/0.5' }, { name: 'a', expr: '3' }]);
  approx(i.values.k.re, 6, 1e-9);
});

check('stored variables: circular references, itself, and failed variables', () => {
  const s = evaluateVariableSet([
    { name: 'a', expr: 'b + 1' },
    { name: 'b', expr: 'c * 2' },
    { name: 'c', expr: 'a' },
    { name: 'd', expr: 'a + 1' },
    { name: 'e', expr: 'e + 1' },
    { name: 'g', expr: '1 V + 1 A' },
    { name: 'k', expr: 'g * 2' },
    { name: 'ok', expr: '3 m' },
  ]);
  assert.match(s.entries.a.error, /^Circular reference: a → b → c → a$/);
  assert.match(s.entries.b.error, /^Circular reference/);
  assert.match(s.entries.c.error, /^Circular reference/);
  assert.equal(s.entries.d.error, 'Uses a, which has an error');
  assert.equal(s.entries.e.error, 'e uses itself');
  assert.match(s.entries.g.error, /cannot add/);
  assert.equal(s.entries.k.error, 'Uses g, which has an error');
  assert.equal(s.entries.ok.result.text, '3 m');
  assert.deepEqual(Object.keys(s.values), ['ok']);
});

check('stored variables work for Object.prototype property names', () => {
  const s = evaluateVariableSet([
    { name: 'y', expr: 'constructor * 2' },
    { name: 'constructor', expr: '5 m' },
    { name: 'toString', expr: '3 V' },
    { name: 'valueOf', expr: '4 A' },
    { name: '__proto__', expr: '2 s' },
    { name: 'z', expr: 'toString / valueOf' },
    { name: 'w', expr: '__proto__ * 3' },
  ]);
  approx(s.values.constructor.re, 5, 1e-12);
  approx(s.values.y.re, 10, 1e-12);
  assert.equal(s.entries.y.result.text, '10 m');
  approx(s.values.z.re, 0.75, 1e-12);
  assert.equal(s.entries.z.result.text, '750 mΩ');
  approx(s.values.w.re, 6, 1e-12);
  assert.equal(s.entries.w.result.text, '6 s');

  // Returned `values` record works directly as `vars` for evaluateInput.
  assert.equal(evaluateInput('constructor * 2', { vars: s.values }).text, '10 m');
  assert.equal(evaluateInput('__proto__ + 1 s', { vars: s.values }).text, '3 s');

  const selfRef = evaluateVariableSet([{ name: 'constructor', expr: 'constructor + 1' }]);
  assert.equal(selfRef.entries.constructor.error, 'constructor uses itself');
});

check('AST printers produce valid text & LaTeX', () => {
  const ast = parseExpression('1 / (2 * pi * sqrt(L * C))');
  assert.ok(exprToText(ast).includes('π'));
  assert.ok(exprToLatex(ast).includes('\\frac'));
  assert.ok(exprToLatex(ast).includes('\\sqrt'));
});

// ---------------------------------------------------------------------------
// 10. Findings 1, 4, 10, 11, 12, 17, 18a-d, 18f
// ---------------------------------------------------------------------------
check('complex branch cut: negative reals take upper cut without -0 parts (finding 1)', () => {
  assert.equal(evaluateInput('sqrt(-1)').text, 'j');
  assert.equal(evaluateInput('sqrt(-4)').text, 'j 2');
  const lnNeg1 = evaluateInput('ln(-1)');
  approx(lnNeg1.value.re, 0, 1e-12, 1e-12);
  approx(lnNeg1.value.im, Math.PI, 1e-12);
  assert.equal(lnNeg1.text, 'j 3.14159');
  assert.equal(evaluateInput('arg(-1) in deg').text, '180°');
  assert.equal(evaluateInput('(-1)^0.5').text, 'j');
  const powNeg8 = evaluateInput('(-8)^(1/3)');
  approx(powNeg8.value.re, 1, 1e-12);
  approx(powNeg8.value.im, Math.sqrt(3), 1e-12);
  assert.equal(powNeg8.text, '1 + j 1.73205');
  assert.equal(evaluateInput('sqrt(conj(-1))').text, 'j');
  assert.equal(evaluateInput('sqrt((1 + j) - (2 + j))').text, 'j');
  assert.ok(Object.is(evaluateInput('-0').value.re, 0));
  assert.ok(Object.is(evaluateInput('-1').value.im, 0));
});

check('angular frequency: rad/s, deg/s, rad/min, Hz/rpm conversions, hints & chips (finding 4)', () => {
  const hzToRad = evaluateInput('1 Hz in rad/s');
  approx(hzToRad.value.re, 2 * Math.PI, 1e-12);
  assert.equal(hzToRad.text, '6.28319 rad/s');
  assert.equal(hzToRad.value.angularFreq, true);

  const radToHz = evaluateInput('10 rad/s in Hz');
  approx(radToHz.value.re, 10 / (2 * Math.PI), 1e-12);
  assert.equal(radToHz.text, '1.59155 Hz');
  assert.equal(radToHz.value.angularFreq, undefined);

  const degS = evaluateInput('360 deg/s');
  approx(degS.value.re, 2 * Math.PI, 1e-12);
  assert.equal(degS.text, '6.28319 rad/s');
  assert.equal(evaluateInput('360 deg/s in Hz').text, '1 Hz');

  const kHzToRad = evaluateInput('1 kHz to rad/s');
  approx(kHzToRad.value.re, 2000 * Math.PI, 1e-12);
  assert.equal(kHzToRad.text, '6.28319 krad/s');

  assert.equal(evaluateInput('60 rpm in Hz').text, '1 Hz');
  assert.equal(evaluateInput('60 rpm in rad/s').text, '6.28319 rad/s');

  // 2π times a frequency is ω; another plain number times Hz stays Hz
  const plain = evaluateInput('2*pi*1 kHz');
  assert.equal(plain.text, '6.28319 krad/s');
  assert.equal(plain.value.angularFreq, true);
  assert.equal(evaluateInput('4*pi*1 kHz').value.angularFreq, undefined);

  // Hints and conversion chips
  const w10 = evaluateInput('10 rad/s');
  assert.deepEqual(
    w10.hints.map((h) => `${h.label}: ${h.text}`),
    ['Frequency (f): 1.59155 Hz', 'Period (T): 628.319 ms'],
  );
  assert.deepEqual(
    w10.conversions.map((u) => u.symbol),
    ['rad/s', 'krad/s', 'Mrad/s', 'Hz', 'kHz', 'MHz', 'rpm'],
  );
  const f1k = evaluateInput('1 kHz');
  assert.deepEqual(
    f1k.hints.map((h) => `${h.label}: ${h.text}`),
    ['Period (T): 1 ms', 'Angular freq (ω): 6.28319 krad/s'],
  );

  // Prefixes, rad/min, scaling, add/sub
  assert.equal(evaluateInput('2 * 5 krad/s').text, '10 krad/s');
  assert.equal(evaluateInput('3 rad/s + 7 rad/s').text, '10 rad/s');
  assert.equal(evaluateInput('60 rad/min in rad/s').text, '1 rad/s');
  assert.equal(evaluateInput('10 rad/s + 1 Hz').text, '11 rad/s'); // both 1/s in SI
  // f = ω/(2π) is a frequency (not ω/(2π) in rad/s converted again), and 2πf + ω adds as angular frequencies.
  const wv = { w: evaluateInput('314 rad/s').value, f: evaluateInput('50 Hz').value };
  assert.equal(evaluateInput('w / (2*pi) in Hz', { vars: wv }).text, '49.9747 Hz');
  assert.equal(evaluateInput('2*pi*f', { vars: wv }).text, '314.159 rad/s');
  assert.equal(evaluateInput('2*pi*1 kHz + 1 rad/s').text, '6.28419 krad/s');
});

check('round, floor, ceil and abs operate in display unit / temperature scale (finding 10)', () => {
  assert.equal(evaluateInput('round(25.7 degC)').text, '26 °C');
  assert.equal(evaluateInput('floor(1.7 mm)').text, '1 mm');
  assert.equal(evaluateInput('ceil(1.2 kOhm)').text, '2 kΩ');
  assert.equal(evaluateInput('round(45.6 deg)').text, '46°');
  assert.equal(evaluateInput('round(2.5)').text, '3');
  assert.equal(evaluateInput('floor(-2.5)').text, '−3');
  assert.equal(evaluateInput('abs(-10 degC)').text, '10 °C');
  assert.equal(evaluateInput('abs(-40 degF)').text, '40 °F');
  assert.equal(evaluateInput('abs(-3 V)').text, '3 V');
  assert.equal(evaluateInput('abs(3 + j*4)').text, '5');
  // Forced unit preserved through rounding
  const nb = evaluateNotebook('x = 1500.7 m to m\nround(x)\nfloor(x)\nceil(x)');
  assert.equal(nb.lines[1].result?.text, '1501 m');
  assert.equal(nb.lines[2].result?.text, '1500 m');
  assert.equal(nb.lines[3].result?.text, '1501 m');
});

check('data rates, data arithmetic guards, and min/max/atan2/parallel checks (finding 11)', () => {
  const r1 = evaluateInput('10 MB / 1 s');
  approx(r1.value.re, 80e6, 1e-12);
  assert.equal(r1.text, '80 Mbit/s');
  assert.deepEqual(
    r1.conversions.map((u) => u.symbol),
    ['bit/s', 'kbit/s', 'Mbit/s', 'Gbit/s', 'B/s', 'kB/s', 'MB/s', 'GB/s'],
  );
  assert.equal(evaluateInput('100 Mb/s').text, '100 Mbit/s');
  assert.equal(evaluateInput('8 bit * 1000 Hz').text, '8 kbit/s');
  assert.equal(evaluateInput('1 GB / 8 s').text, '1 Gbit/s');
  assert.equal(evaluateInput('10 MB/s to Mbit/s').text, '80 Mbit/s');
  assert.equal(evaluateInput('1 kB / 1 B').text, '1000');
  assert.equal(evaluateInput('min(1 kB, 600 B)').text, '600 B');
  assert.throws(() => evaluateInput('1 B * 1 B'), /two data/i);
  assert.throws(() => evaluateInput('1 / 1 B'), /data/i);
  assert.throws(() => evaluateInput('min(1 B, 10)'), /mismatch/i);
  assert.throws(() => evaluateInput('max(1 B, 10)'), /mismatch/i);
  assert.throws(() => evaluateInput('atan2(1 dBm, 1 dBm)'), /linear/i);
  assert.throws(() => evaluateInput('parallel(1 B, 1 B)'), /data/i);
});

check('complex impedance shorthand: no nested product scaling; tiny and zero imag work (finding 12)', () => {
  assert.throws(() => evaluateInput('50 + j * 1000 * 1 mOhm'), /mismatch/i);
  const tiny = evaluateInput('50 + j*1 fF');
  approx(tiny.value.re, 50e-15, 1e-12);
  approx(tiny.value.im, 1e-15, 1e-12);
  assert.equal(tiny.text, '50 + j 1 fF');

  const zeroIm = evaluateInput('50 + j*0 Ohm');
  approx(zeroIm.value.re, 50, 1e-12);
  approx(zeroIm.value.im, 0, 1e-12, 1e-12);
  assert.equal(zeroIm.text, '50 Ω');

  assert.equal(evaluateInput('50 + j*30 Ohm').text, '50 + j 30 Ω');
  const negK = evaluateInput('50 - j*20 kOhm');
  approx(negK.value.re, 50_000, 1e-12);
  approx(negK.value.im, -20_000, 1e-12);
  assert.equal(negK.text, '50 − j 20 kΩ');
  assert.equal(evaluateInput('50 + 30 j Ohm').text, '50 + j 30 Ω');
  assert.equal(evaluateInput('50 Ohm + j*30').text, '50 + j 30 Ω');
  assert.throws(() => evaluateInput('50 + 30 Ohm'), /mismatch/i);
});

check('affine temp noise, MEG, °c/°f, Np scaling, fromdb/diff errors, extreme masses (17 & 18a-d, 18f)', () => {
  // 17
  assert.equal(evaluateInput('0 degF').text, '0 °F');
  assert.equal(evaluateInput('32 degF in degC').text, '0 °C');
  assert.equal(evaluateInput('0.001 degC').text, '0.001 °C');
  // 18a
  approx(evaluateInput('10 MEG').value.re, 1e7, 1e-12);
  approx(evaluateInput('10 meg').value.re, 1e7, 1e-12);
  approx(evaluateInput('10 Meg').value.re, 1e7, 1e-12);
  // 18b
  assert.equal(evaluateInput('25 °c').text, '25 °C');
  assert.equal(evaluateInput('25 °f').text, '25 °F');
  assert.equal(evaluateInput('25 °c in °f').text, '77 °F');
  // 18c
  const twoNp = evaluateInput('2 * 1 Np in dB');
  approx(twoNp.value.re, 40 / Math.LN10, 1e-12);
  assert.equal(twoNp.text, '17.3718 dB');
  assert.equal(evaluateInput('1 Np in dB').text, '8.68589 dB');
  // 18d
  assert.throws(() => evaluateInput('fromdb(6 + j*3)'), /real/i);
  assert.throws(() => evaluateInput('fromdb10(6 + j*3)'), /real/i);
  assert.throws(() => evaluateInput('fromdb20(6 + j*3)'), /real/i);
  assert.throws(() => evaluateInput('fromdbm(6 + j*3)'), /real/i);
  assert.throws(() => evaluateInput('diff(x^3, x, 2 + j)'), /real/i);
  assert.throws(() => evaluateInput('diff(x^3, x, 1.5)'), /integer/i);
  assert.throws(() => evaluateInput('diff(x^3, x, -1)'), /integer/i);
  assert.throws(() => evaluateInput('diff(x^3, x, 2 m)'), /dimensionless/i);
  // 18f
  assert.equal(evaluateInput('m_e').text, '9.10938e−31 kg');
  assert.equal(evaluateInput('m_p').text, '1.67262e−27 kg');
  assert.equal(evaluateInput('5.97e24 kg').text, '5.97e24 kg');
  assert.equal(evaluateInput('1.5 kg').text, '1.5 kg');
  assert.equal(evaluateInput('250 mg').text, '250 mg');
  assert.equal(evaluateInput('2 g').text, '2 g');
});

check('atto prefix: units, display, bare multiplier, and `as` as attoseconds or the conversion keyword', () => {
  assert.equal(evaluateInput('1 aF').text, '1 aF');
  assert.equal(evaluateInput('0.5 fF').text, '500 aF');
  assert.equal(evaluateInput('3 aC').text, '3 aC');
  assert.equal(evaluateInput('2 aA').text, '2 aA');
  assert.equal(evaluateInput('5 am').text, '5 am');
  assert.equal(evaluateInput('1 aJ').text, '1 aJ');
  assert.equal(evaluateInput('1 fs to as').text, '1000 as');
  assert.equal(evaluateInput('10a').value.re, 1e-17);
  // Below 1 aX the base unit in scientific notation reads better than a fraction of an atto unit.
  assert.equal(evaluateInput('q').text, '1.60218e−19 C');
  assert.equal(evaluateInput('k_B*300 K').text, '4.14195e−21 J');
  // `as` is attoseconds when no conversion target follows it, else the keyword.
  assert.equal(evaluateInput('10 as').text, '10 as');
  assert.equal(evaluateInput('(10 as)').text, '10 as');
  assert.equal(evaluateInput('10 as + 5 fs').text, '5.01 fs');
  assert.equal(evaluateInput('10 as in fs').text, '0.01 fs');
  assert.equal(evaluateInput('10 as as fs').text, '0.01 fs');
  assert.equal(evaluateInput('10 fs as as').text, '10000 as');
  assert.equal(evaluateInput('100 mW as dBm').text, '20 dBm');
  assert.equal(evaluateInput('1 ns as ps').text, '1000 ps');
  assert.equal(evaluateInput('10 in as mm').text, '254 mm');
  assert.equal(evaluateInput('10 in in mm').text, '254 mm');
  const nb = evaluateNotebook('x = 3\nx as');
  assert.equal(nb.lines[1].result?.text, '3 as');
});

console.log(`check-eval: ${passed} checks passed.`);
