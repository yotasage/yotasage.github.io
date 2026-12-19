// Independent verification harness for Smart Calculator UI-facing engine modules:
// - History 1:1 alignment & committed variable serialization (lib/calc/history.ts, finding 14)
// - Excel/TSV display splitting & ASCII formatting (lib/calc/tsv.ts, finding 16)
// - Conversion chip applicability filtering (lib/calc/eval.ts & layouts.ts, finding 18h)
// - Shared variable-name & reserved-name validation (lib/calc/parse.ts, finding 18i)
// - Notebook `#`-only comments (`10 // 2` rejected, finding 19)
// - Layout edit metadata preservation (`mergeEditedLayout`, finding 15)

import assert from 'node:assert/strict';

import { evaluateInput, evaluateNotebook, filterApplicableConversions, suggestValueConversions } from '../../../lib/calc/eval.ts';
import { buildHistoryEnv, resolveCommittedVariableExpr, serializeValueForStorage } from '../../../lib/calc/history.ts';
import { BUILTIN_LAYOUTS, mergeEditedLayout, solveLayout, validateLayoutJson } from '../../../lib/calc/layouts.ts';
import { isReservedName, parseExpression, validateVariableName } from '../../../lib/calc/parse.ts';
import { evaluateVariableSet } from '../../../lib/calc/scope.ts';
import { formatAsciiNumber, formatBaseSIAscii, formatVariablesTsv, splitCalcValueParts, splitCalcValueTsvParts } from '../../../lib/calc/tsv.ts';
import { dimEqual } from '../../../lib/calc/units.ts';
import { vConvert } from '../../../lib/calc/value.ts';

let passed = 0;
let failed = 0;

function check(label, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${label}`);
  } catch (err) {
    failed += 1;
    console.error(`  ✗ ${label}`);
    console.error(`    ${err instanceof Error ? err.message : String(err)}`);
  }
}

function approx(actual, expected, relTol = 1e-12, absTol = 1e-15) {
  const diff = Math.abs(actual - expected);
  const bound = Math.max(absTol, relTol * Math.abs(expected));
  assert.ok(diff <= bound, `Expected ${expected} ± ${bound}, got ${actual} (diff=${diff})`);
}

console.log('Smart Calculator UI-logic checks:');

// ---------------------------------------------------------------------------
// 1. History alignment & self/ans assignment serialization (Finding 14)
// ---------------------------------------------------------------------------
check('buildHistoryEnv aligns ansN 1:1 across symbolic and failed entries', () => {
  const history = [
    { expr: '10 V' },                // ans1 -> 10 V
    { expr: 'diff(x^3, x)' },        // ans2 -> undefined (symbolic)
    { expr: 'deletedVar * 2' },      // ans3 -> undefined (failed)
    { expr: '2 kOhm' },              // ans4 -> 2 kOhm
    { expr: 'int(sin(x), x)' },      // ans5 -> undefined (symbolic)
  ];
  const env = buildHistoryEnv(history, {});
  assert.equal(env.historyValues.length, 5);
  assert.ok(env.historyValues[0]);
  assert.equal(env.historyValues[1], undefined);
  assert.equal(env.historyValues[2], undefined);
  assert.ok(env.historyValues[3]);
  assert.equal(env.historyValues[4], undefined);
  // Latest numeric ans stays 2 kOhm even though row 5 is symbolic
  approx(env.ans.re, 2000);

  const cur = evaluateInput('ans1 / ans4', env);
  assert.equal(cur.kind, 'value');
  assert.equal(cur.text, '5 mA');

  assert.throws(() => evaluateInput('ans2 * 2', env), /does not have a numeric value/i);
  assert.throws(() => evaluateInput('ans3 + 1', env), /does not have a numeric value/i);
  assert.throws(() => evaluateInput('ans9', env), /does not exist/i);
  assert.throws(() => evaluateInput('ans0', env), /does not exist/i);
});

check('resolveCommittedVariableExpr materializes ans/self refs and keeps live expressions', () => {
  const rInit = evaluateInput('R = 10 kOhm');
  assert.equal(resolveCommittedVariableExpr('R = 10 kOhm', rInit), '10 kOhm');

  const cInit = evaluateInput('C = 100 pF');
  const vars0 = { R: rInit.value, C: cInit.value };

  // Live dependent expression stays live
  const tauRes = evaluateInput('tau = R * C', { vars: vars0 });
  assert.equal(resolveCommittedVariableExpr('tau = R * C', tauRes), 'R * C');

  // R = ans * 2 materializes to parseable numeric value usable in Variables table
  const ansRes = evaluateInput('R = ans * 2', { vars: vars0, ans: rInit.value });
  const storedAns = resolveCommittedVariableExpr('R = ans * 2', ansRes);
  assert.ok(storedAns && !storedAns.includes('ans'));
  const scopeAns = evaluateVariableSet([{ name: 'R', expr: storedAns }]);
  assert.equal(scopeAns.entries.R.error, undefined);
  approx(scopeAns.values.R.re, 20000);

  // R = R * 2 materializes without self-reference error
  const selfRes = evaluateInput('R = R * 2', { vars: vars0 });
  const storedSelf = resolveCommittedVariableExpr('R = R * 2', selfRes);
  assert.ok(storedSelf && !/\bR\b/.test(storedSelf));
  const scopeSelf = evaluateVariableSet([{ name: 'R', expr: storedSelf }]);
  assert.equal(scopeSelf.entries.R.error, undefined);
  approx(scopeSelf.values.R.re, 20000);

  // R = ans1 + 5 kOhm and R = prev * 3 also materialize
  const ans1Res = evaluateInput('R = ans1 + 5 kOhm', { vars: vars0, historyValues: [rInit.value] });
  const storedAns1 = resolveCommittedVariableExpr('R = ans1 + 5 kOhm', ans1Res);
  const scopeAns1 = evaluateVariableSet([{ name: 'R', expr: storedAns1 }]);
  approx(scopeAns1.values.R.re, 15000);

  // Units-first: `m = 5 m` is metres (not self-ref), `m = 5 * m` IS self-ref
  const mUnit = evaluateInput('m = 5 m');
  assert.equal(resolveCommittedVariableExpr('m = 5 m', mUnit), '5 m');
  const mSelf = evaluateInput('m = 5 * m', { vars: { m: mUnit.value } });
  const storedMSelf = resolveCommittedVariableExpr('m = 5 * m', mSelf);
  const scopeMSelf = evaluateVariableSet([{ name: 'm', expr: storedMSelf }]);
  assert.equal(scopeMSelf.entries.m.error, undefined);
  approx(scopeMSelf.values.m.re, 25);
});

check('serializeValueForStorage round-trips all CalcValue kinds (even with colliding vars)', () => {
  // Colliding user variables with unit names must NOT break serialized values
  const collidingVars = {
    m: evaluateInput('999').value,
    s: evaluateInput('888').value,
    mol: evaluateInput('777').value,
    kg: evaluateInput('666').value,
  };

  const cases = [
    '0',
    '1 / 3',
    '-1e-16',
    '3 + j*4',
    '-2 - j*5',
    'j*7',
    '-j*3',
    '50 + j*30 Ohm',
    '50 - j*20 kOhm',
    '-j*100 Ohm',
    'N_A',
    '1 / (2 kg * 3 m)',
    '(3 + j*4) / (1 mol)',
    '25 degC',
    '0 degC',
    '-40 degC',
    '0 degF',
    '98.6 degF',
    '30 dBm',
    '-10 dBW',
    '60 dBuV',
    '-3 dB',
    '2 * 1 Np',
    '45 deg',
    '3 deg',
    '1.5 rad',
    '120 in-lb',
    '2 * pi * 1 kHz',
    '10 MB',
    '10 MB / 1 s',
    '1 B * 1 m',
  ];

  for (const expr of cases) {
    const orig = evaluateInput(expr);
    assert.equal(orig.kind, 'value', `Expected numeric for ${expr}`);
    const serialized = serializeValueForStorage(orig.value);
    assert.ok(!serialized.includes('−'), `Serialized "${expr}" must not contain U+2212: ${serialized}`);
    const roundTrip = evaluateInput(serialized, { vars: collidingVars });
    assert.equal(roundTrip.kind, 'value', `Round-trip failed for ${expr} -> ${serialized}`);
    approx(roundTrip.value.re, orig.value.re, 1e-12, 1e-15);
    approx(roundTrip.value.im, orig.value.im, 1e-12, 1e-15);
    assert.ok(dimEqual(roundTrip.value.dim, orig.value.dim), `Dim mismatch for ${expr} -> ${serialized}`);
    assert.equal(roundTrip.value.logKind, orig.value.logKind, `logKind mismatch for ${expr}`);
    assert.equal(roundTrip.value.tempKind, orig.value.tempKind, `tempKind mismatch for ${expr}`);
    assert.equal(roundTrip.value.dataKind, orig.value.dataKind, `dataKind mismatch for ${expr}`);
    assert.equal(Boolean(roundTrip.value.torque), Boolean(orig.value.torque), `torque mismatch for ${expr}`);
    assert.equal(Boolean(roundTrip.value.angularFreq), Boolean(orig.value.angularFreq), `angularFreq mismatch for ${expr}`);
  }
});

// ---------------------------------------------------------------------------
// 2. Excel/TSV display splitting & formatting (Finding 16)
// ---------------------------------------------------------------------------
check('formatAsciiNumber uses ASCII minus and plain e notation', () => {
  assert.equal(formatAsciiNumber(-5), '-5');
  assert.equal(formatAsciiNumber(1.5e-6), '1.5e-6');
  assert.equal(formatAsciiNumber(-6.02214e23), '-6.02214e23');
  assert.equal(formatAsciiNumber(0), '0');
  assert.ok(!formatAsciiNumber(-1e-12).includes('−'));
});

check('splitCalcValueParts & splitCalcValueTsvParts handle reciprocal, complex, negative, dimensionless', () => {
  const na = evaluateInput('N_A').value;
  assert.deepEqual(splitCalcValueTsvParts(na), { numericPart: '6.02214e23', unitPart: '1/mol' });

  const recip = evaluateInput('1 / (2 kg * 4 m)').value;
  assert.deepEqual(splitCalcValueTsvParts(recip), { numericPart: '0.125', unitPart: '1/(kg·m)' });

  const negMv = evaluateInput('-5 mV').value;
  assert.deepEqual(splitCalcValueParts(negMv), { numericPart: '−5', unitPart: 'mV' });
  assert.deepEqual(splitCalcValueTsvParts(negMv), { numericPart: '-5', unitPart: 'mV' });

  const tiny = evaluateInput('-1.5e-12').value;
  assert.deepEqual(splitCalcValueTsvParts(tiny), { numericPart: '-1.5e-12', unitPart: '' });

  const imp = evaluateInput('50 - j*30 kOhm').value;
  assert.deepEqual(splitCalcValueParts(imp), { numericPart: '50 − j 30', unitPart: 'kΩ' });
  assert.deepEqual(splitCalcValueTsvParts(imp), { numericPart: '50 - j 30', unitPart: 'kΩ' });

  const pureIm = evaluateInput('-j*20 Ohm').value;
  assert.deepEqual(splitCalcValueTsvParts(pureIm), { numericPart: '-j 20', unitPart: 'Ω' });

  const dimlessComplex = evaluateInput('3 + j*4').value;
  assert.deepEqual(splitCalcValueTsvParts(dimlessComplex), { numericPart: '3 + j 4', unitPart: '' });

  const deg = evaluateInput('45 deg').value;
  assert.deepEqual(splitCalcValueTsvParts(deg), { numericPart: '45', unitPart: '°' });

  const pct = evaluateInput('0.25 in %').value;
  assert.deepEqual(splitCalcValueTsvParts(pct), { numericPart: '25', unitPart: '%' });

  const negTemp = evaluateInput('-10 degC').value;
  assert.deepEqual(splitCalcValueTsvParts(negTemp), { numericPart: '-10', unitPart: '°C' });

  const dbm = evaluateInput('-3 dBm').value;
  assert.deepEqual(splitCalcValueTsvParts(dbm), { numericPart: '-3', unitPart: 'dBm' });
});

check('formatVariablesTsv & formatBaseSIAscii produce clean Excel-ready TSV with no U+2212', () => {
  const na = evaluateInput('N_A').value;
  const negV = evaluateInput('-5 mV').value;
  const tiny = evaluateInput('1.5e-6').value;
  const imp = evaluateInput('50 - j*30 Ohm').value;

  assert.equal(formatBaseSIAscii(negV), '-0.005 kg·m²/(s³·A)');
  assert.equal(formatBaseSIAscii(tiny), '1.5e-6');

  const tsv = formatVariablesTsv(
    [
      { name: 'N_A_copy', expr: 'N_A', value: na },
      { name: 'V_neg', expr: '-5 mV', value: negV },
      { name: 'Z', expr: '50 - j*30 Ohm', value: imp },
      { name: 'bad', expr: '1 / 0', error: 'Division by zero' },
    ],
    { name: 'Name', expr: 'Expression', value: 'Value', unit: 'Unit', baseSI: 'Base SI' },
  );

  assert.ok(!tsv.includes('−'), 'TSV output must never contain U+2212');
  const lines = tsv.split('\n');
  assert.equal(lines.length, 5);
  assert.equal(lines[0], 'Name\tExpression\tValue\tUnit\tBase SI');
  assert.equal(lines[1], 'N_A_copy\tN_A\t6.02214e23\t1/mol\t6.02214e23 1/mol');
  assert.equal(lines[2], 'V_neg\t-5 mV\t-5\tmV\t-0.005 kg·m²/(s³·A)');
  assert.equal(lines[3], 'Z\t50 - j*30 Ohm\t50 - j 30\tΩ\t50 - j 30 kg·m²/(s³·A²)');
  assert.equal(lines[4], 'bad\t1 / 0\tDivision by zero\t\t');
});

// ---------------------------------------------------------------------------
// 3. Conversion chip filtering (Finding 18h)
// ---------------------------------------------------------------------------
check('suggestValueConversions filters out unapplicable log/temp chips', () => {
  const checkChips = (expr, forbidden, required) => {
    const res = evaluateInput(expr);
    assert.equal(res.kind, 'value');
    const syms = res.conversions.map((u) => u.symbol);
    for (const f of forbidden) {
      assert.ok(!syms.includes(f), `${expr} must not offer "${f}" chip (got [${syms.join(', ')}])`);
    }
    for (const r of required) {
      assert.ok(syms.includes(r), `${expr} should offer "${r}" chip (got [${syms.join(', ')}])`);
    }
    // Every offered chip must convert cleanly to a finite CalcValue
    for (const unit of res.conversions) {
      const converted = vConvert(res.value, unit);
      assert.ok(Number.isFinite(converted.re) && Number.isFinite(converted.im));
    }
  };

  checkChips('0 W', ['dBm', 'dBW'], ['µW', 'mW', 'W', 'kW']);
  checkChips('-5 W', ['dBm', 'dBW'], ['mW', 'W', 'kW']);
  checkChips('(5 + j*2) W', ['dBm', 'dBW'], ['mW', 'W', 'kW']);
  checkChips('100 mW', [], ['dBm', 'dBW', 'mW', 'W']);

  checkChips('0 V', ['dBV', 'dBµV'], ['µV', 'mV', 'V', 'kV']);
  checkChips('-5 V', ['dBV', 'dBµV'], ['mV', 'V', 'kV']);
  checkChips('(5 + j*2) V', ['dBV', 'dBµV'], ['mV', 'V', 'kV']);
  checkChips('10 V', [], ['dBV', 'dBµV', 'mV', 'V']);

  const complexTemp = evaluateInput('(25 + j*3) K');
  assert.equal(complexTemp.conversions.length, 0);

  // Layouts also use suggestValueConversions
  const ohmsLaw = BUILTIN_LAYOUTS.find((l) => l.id === 'ohms-law');
  const zeroV = solveLayout(ohmsLaw, 'V', { I: '0 A', R: '100 Ohm' });
  const zeroVSyms = zeroV.conversions.map((u) => u.symbol);
  assert.ok(!zeroVSyms.includes('dBV') && !zeroVSyms.includes('dBµV'));
  assert.ok(zeroVSyms.includes('V'));

  // Direct filterApplicableConversions check
  const p0 = evaluateInput('0 W').value;
  const filtered = filterApplicableConversions(p0, suggestValueConversions(evaluateInput('1 W').value));
  assert.ok(!filtered.some((u) => u.symbol === 'dBm' || u.symbol === 'dBW'));
});

// ---------------------------------------------------------------------------
// 4. Reserved names & Greek/subscript identifiers (Finding 18i)
// ---------------------------------------------------------------------------
check('validateVariableName & parseExpression share reserved names and accept Greek/subscripts', () => {
  const validNames = ['R', 'R_1', 'f_c', 'I', 'J', 'ω', 'τ', 'λ', 'θ_0', 'ΔV', 'ε_r', 'η', 'c', 'h', 'pi'];
  for (const name of validNames) {
    assert.equal(validateVariableName(name), null, `Expected "${name}" to be valid`);
    assert.equal(isReservedName(name), false, `Expected "${name}" not to be reserved`);
    const ast = parseExpression(`${name} = 5`);
    assert.equal(ast.kind, 'assign');
    assert.equal(ast.name, name);
  }

  const reservedNames = [
    'to', 'TO', 'as', 'in', 'IN', 'angle', 'ans', 'prev',
    'ans1', 'ans12', 'line1', 'line42',
    'j', 'i',
    'sin', 'cos', 'sqrt', 'db', 'dbm', 'diff', 'int', 'integrate', 'parallel',
  ];
  for (const name of reservedNames) {
    assert.equal(validateVariableName(name), 'reserved', `Expected "${name}" to be reserved`);
    assert.equal(isReservedName(name), true, `Expected isReservedName("${name}") === true`);
    assert.throws(() => parseExpression(`${name} = 5`), /reserved/i, `parseExpression("${name} = 5") must reject`);
  }

  const invalidNames = ['', '1R', 'R-1', 'a b', '%', '°', 'a%b'];
  for (const name of invalidNames) {
    assert.equal(validateVariableName(name), 'invalid', `Expected "${name}" to be invalid`);
  }
});

// ---------------------------------------------------------------------------
// 5. Notebook `#`-only comments (Finding 19)
// ---------------------------------------------------------------------------
check('Notebook rejects `10 // 2` instead of truncating to 10, and keeps `#` comments', () => {
  const nb = evaluateNotebook([
    '# RC comment',
    'R = 10 kOhm # inline comment',
    '10 // 2',
    '// not a comment',
    'R * 2',
  ].join('\n'));

  assert.equal(nb.lines[0].kind, 'comment');
  assert.equal(nb.lines[1].kind, 'value');
  approx(nb.lines[1].result.value.re, 10000);
  assert.equal(nb.lines[2].kind, 'error', '`10 // 2` must error, not silently return 10');
  assert.equal(nb.lines[3].kind, 'error', '`//` is not a comment');
  assert.equal(nb.lines[4].kind, 'value');
  approx(nb.lines[4].result.value.re, 20000);
});

// ---------------------------------------------------------------------------
// 6. Layout edit metadata preservation (Finding 15 UI part)
// ---------------------------------------------------------------------------
check('mergeEditedLayout keeps latex & solvers when equation is unchanged, drops them when changed', () => {
  const existing = {
    schemaVersion: 1,
    id: 'custom-rc',
    name: 'My RC',
    category: 'rc-rlc',
    description: 'Old desc',
    equation: 'tau = R * C',
    latex: '\\tau = R \\cdot C',
    variables: [
      { symbol: 'tau', label: 'Time constant', defaultUnit: 's', example: '1 us' },
      { symbol: 'R', label: 'Resistance', defaultUnit: 'ohm', example: '10 kOhm' },
      { symbol: 'C', label: 'Capacitance', defaultUnit: 'F', example: '100 pF' },
    ],
    solvers: {
      tau: { expr: 'R * C', latex: '\\tau = R \\cdot C' },
      R: { expr: 'tau / C', latex: 'R = \\frac{\\tau}{C}' },
      C: { expr: 'tau / R', latex: 'C = \\frac{\\tau}{R}' },
    },
  };

  // Unchanged equation (even with surrounding whitespace) preserves latex & solvers
  const kept = mergeEditedLayout(
    existing,
    {
      name: 'Renamed RC',
      category: 'custom',
      description: 'Updated description',
      equation: '  tau = R * C  ',
      variables: existing.variables,
    },
    'fallback-id',
  );
  assert.equal(kept.id, 'custom-rc');
  assert.equal(kept.name, 'Renamed RC');
  assert.equal(kept.latex, '\\tau = R \\cdot C');
  assert.deepEqual(kept.solvers, existing.solvers);
  const keptValid = validateLayoutJson(JSON.stringify(kept));
  assert.equal(keptValid.ok, true);

  // Changed equation drops latex & solvers
  const dropped = mergeEditedLayout(
    existing,
    {
      name: 'Modified RC',
      category: 'custom',
      description: 'New formula',
      equation: 'tau = 2 * R * C',
      variables: existing.variables,
    },
    'fallback-id',
  );
  assert.equal(dropped.id, 'custom-rc');
  assert.equal(dropped.latex, undefined);
  assert.equal(dropped.solvers, undefined);
  const droppedValid = validateLayoutJson(JSON.stringify(dropped));
  assert.equal(droppedValid.ok, true);
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
