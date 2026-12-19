// Independent verification suite for lib/calc/{units,constants,value}.ts (Step C1).
// Run via: scripts/harness/resistor/node_modules/.bin/tsx scripts/harness/calc/check-units.mjs

import {
  DIM_AREA,
  DIM_CAPACITANCE,
  DIM_FREQ,
  DIM_INDUCTANCE,
  DIM_LENGTH,
  DIM_MASS,
  DIM_POWER,
  DIM_RESISTANCE,
  DIM_TEMP,
  DIM_TIME,
  DIM_VOLTAGE,
  DIM_VOLUME,
  DIM_ZERO,
  dimAdd,
  dimEqual,
  dimIsZero,
  dimKey,
  dimScale,
  dimSub,
  lookupBarePrefix,
  parseUnitExpr,
  parseUnitToken,
} from '../../../lib/calc/units.ts';
import { formatWithSmartUnit, suggestConversions } from '../../../lib/calc/display.ts';
import { CONSTANTS, lookupConstant } from '../../../lib/calc/constants.ts';
import { getCompanionHints } from '../../../lib/calc/hints.ts';
import {
  CalcError,
  applyUnit,
  formatBaseSI,
  formatPolar,
  formatPolarLatex,
  formatValueLatex,
  formatValueText,
  fromNumberAndUnit,
  makeComplex,
  makeScalar,
  vAbs,
  vAdd,
  vArg,
  vAtan,
  vAtan2,
  vCeil,
  vConj,
  vConvert,
  vCos,
  vDb,
  vDb10,
  vDbm,
  vDiv,
  vExp,
  vFloor,
  vFromDb,
  vFromDbm,
  vIm,
  vLn,
  vLog10,
  vLog2,
  vMax,
  vMin,
  vMul,
  vNeg,
  vParallel,
  vPolar,
  vPow,
  vRe,
  vRound,
  vSin,
  vSqrt,
  vSub,
  valueInUnit,
} from '../../../lib/calc/value.ts';

let passed = 0;
const failures = [];
let currentGroup = '';

function section(name) {
  currentGroup = name;
}

function ok(cond, msg) {
  if (cond) passed++;
  else failures.push(`[${currentGroup}] ${msg}`);
}

function close(a, b, rel = 1e-6, abs = 1e-12) {
  return Math.abs(a - b) <= Math.max(abs, rel * Math.max(Math.abs(a), Math.abs(b)));
}

function eq(actual, expected, msg) {
  const same = typeof actual === 'number' && typeof expected === 'number'
    ? close(actual, expected)
    : actual === expected;
  ok(same, `${msg}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
}

function throwsErr(fn, substr, msg) {
  try {
    fn();
    failures.push(`[${currentGroup}] ${msg}: expected error containing "${substr}", but succeeded`);
  } catch (err) {
    const text = err instanceof Error ? err.message : String(err);
    ok(err instanceof CalcError && text.toLowerCase().includes(substr.toLowerCase()),
      `${msg}: unexpected error "${text}"`);
  }
}

const qty = (n, uStr) => {
  const u = parseUnitExpr(uStr);
  if (!u) throw new Error(`Test unit parse failed: ${uStr}`);
  return fromNumberAndUnit(n, u);
};

const constantVal = (name) => {
  const c = lookupConstant(name);
  if (!c) throw new Error(`Missing constant: ${name}`);
  return makeScalar(c.value, c.dim);
};

// ---------------------------------------------------------------------------
section('Dimensions');
// ---------------------------------------------------------------------------
ok(dimIsZero(DIM_ZERO), 'DIM_ZERO is zero');
ok(!dimIsZero(DIM_TIME), 'DIM_TIME is not zero');
ok(dimEqual(dimAdd(DIM_RESISTANCE, DIM_CAPACITANCE), DIM_TIME), 'R * C has dimension of Time');
ok(dimEqual(dimSub(DIM_ZERO, DIM_TIME), DIM_FREQ), '1 / T has dimension of Frequency');
ok(dimEqual(dimScale(dimAdd(DIM_INDUCTANCE, DIM_CAPACITANCE), 0.5), DIM_TIME), 'sqrt(L * C) has dimension of Time');
ok(dimEqual(dimAdd(DIM_LENGTH, DIM_LENGTH), DIM_AREA), 'L * L = Area');
ok(dimEqual(dimScale(DIM_LENGTH, 3), DIM_VOLUME), 'L^3 = Volume');
eq(dimKey(DIM_TIME), '0,0,1,0,0,0,0', 'dimKey(DIM_TIME)');

// ---------------------------------------------------------------------------
section('Unit tokens, prefixes & compound expressions');
// ---------------------------------------------------------------------------
eq(parseUnitToken('m')?.symbol, 'm', 'm is metre');
eq(parseUnitToken('m')?.scale, 1, 'm scale is 1');
eq(parseUnitToken('mm')?.symbol, 'mm', 'mm is millimetre');
eq(parseUnitToken('mm')?.scale, 1e-3, 'mm scale is 1e-3');
eq(parseUnitToken('um')?.symbol, 'µm', 'um is micrometre');
eq(parseUnitToken('um')?.scale, 1e-6, 'um scale is 1e-6');
eq(parseUnitToken('µm')?.scale, 1e-6, 'µm scale is 1e-6');
eq(parseUnitToken('T')?.symbol, 'T', 'T is tesla');
eq(parseUnitToken('kOhm')?.symbol, 'kΩ', 'kOhm parses to kΩ');
eq(parseUnitToken('megOhm')?.scale, 1e6, 'megOhm SPICE prefix');
eq(parseUnitToken('pF')?.scale, 1e-12, 'pF scale');
close(parseUnitToken('aF')?.scale, 1e-18, 1e-12, 0);
eq(parseUnitToken('aF')?.symbol, 'aF', 'aF symbol');
close(parseUnitToken('as')?.scale, 1e-18, 1e-12, 0);
close(parseUnitToken('am')?.scale, 1e-18, 1e-12, 0);
close(parseUnitToken('aC')?.scale, 1e-18, 1e-12, 0);
eq(parseUnitToken('atm')?.symbol, 'atm', 'atm stays the atmosphere, not atto-tm');
eq(parseUnitToken('amp')?.symbol, 'A', 'amp stays the ampere');
close(parseUnitToken('aOhm')?.scale, 1e-18, 1e-12, 0);
eq(parseUnitToken('KiB')?.scale, 8 * 1024, 'KiB scale in bits');
eq(parseUnitToken('MB')?.scale, 8 * 1e6, 'MB decimal scale in bits');

// Bare prefixes must not collide with single-letter units
eq(lookupBarePrefix('k'), 1e3, 'bare k');
eq(lookupBarePrefix('M'), 1e6, 'bare M');
eq(lookupBarePrefix('meg'), 1e6, 'bare meg');
eq(lookupBarePrefix('G'), 1e9, 'bare G');
eq(lookupBarePrefix('u'), 1e-6, 'bare u');
eq(lookupBarePrefix('µ'), 1e-6, 'bare µ');
eq(lookupBarePrefix('n'), 1e-9, 'bare n');
eq(lookupBarePrefix('p'), 1e-12, 'bare p');
eq(lookupBarePrefix('f'), 1e-15, 'bare f');
eq(lookupBarePrefix('a'), 1e-18, 'bare a (atto, as in SPICE)');
eq(lookupBarePrefix('m'), null, 'bare m excluded (metre)');
eq(lookupBarePrefix('T'), null, 'bare T excluded (tesla)');
eq(lookupBarePrefix('s'), null, 'bare s excluded (second)');
eq(lookupBarePrefix('V'), null, 'bare V excluded (volt)');
eq(lookupBarePrefix('A'), null, 'bare A excluded (ampere)');

// Compound units
const um2 = parseUnitExpr('um^2');
ok(um2 !== null && dimEqual(um2.dim, DIM_AREA), 'um^2 parses as Area');
eq(um2?.scale, 1e-12, 'um^2 scale');
const jMolK = parseUnitExpr('J/(mol*K)');
ok(jMolK !== null && close(jMolK.scale, 1), 'J/(mol*K) parses');
const kgms2 = parseUnitExpr('kg*m/s^2');
ok(kgms2 !== null && dimEqual(kgms2.dim, parseUnitToken('N').dim), 'kg*m/s^2 matches Newton');
const pfPerMm = parseUnitExpr('pF/mm');
ok(pfPerMm !== null && close(pfPerMm.scale, 1e-9), 'pF/mm = 1e-9 F/m');

// Standalone numerator `1` only (`1/s`, `1/(m*s)`), never after `*` or `/` or before a unit
const invS = parseUnitExpr('1/s');
ok(invS !== null && dimEqual(invS.dim, DIM_FREQ) && close(invS.scale, 1), '1/s parses as frequency');
const invMS = parseUnitExpr('1/(m*s)');
ok(invMS !== null && close(invMS.scale, 1), '1/(m*s) parses');
eq(parseUnitExpr('V/1A'), null, 'V/1A rejected as unit expr');
eq(parseUnitExpr('V/1'), null, 'V/1 rejected as unit expr');
eq(parseUnitExpr('m*1'), null, 'm*1 rejected as unit expr');
eq(parseUnitExpr('1A'), null, '1A rejected as unit expr');
eq(parseUnitExpr('1*A'), null, '1*A rejected as unit expr');
eq(parseUnitExpr('1'), null, 'bare 1 rejected as unit expr');

// Whole-expression torque rule for lb/oz vs compound expressions
const inLbPerFt = parseUnitExpr('in*lb/ft');
ok(inLbPerFt !== null && !inLbPerFt.torque && close(inLbPerFt.scale, (0.0254 * 0.45359237) / 0.3048), 'in*lb/ft is mass, not torque');
const lbInPerIn = parseUnitExpr('lb*in/in');
ok(lbInPerIn !== null && !lbInPerIn.torque && close(lbInPerIn.scale, 0.45359237), 'lb*in/in is mass, not torque');
const lbfInPerS = parseUnitExpr('lbf*in/s');
ok(lbfInPerS !== null && !lbfInPerS.torque && dimEqual(lbfInPerS.dim, DIM_POWER), 'lbf*in/s is power, not torque');
const inLb = parseUnitExpr('in*lb');
ok(inLb !== null && inLb.torque === true && close(inLb.scale, 0.0254 * 0.45359237 * 9.80665), 'in*lb is torque');

// ---------------------------------------------------------------------------
section('Frequency, Period & RC / LC Electronics');
// ---------------------------------------------------------------------------
// 1 / (100 MHz) -> 10 ns
const period100MHz = vDiv(makeScalar(1), qty(100, 'MHz'));
eq(period100MHz.re, 1e-8, '1 / (100 MHz) = 10 ns in SI');
eq(formatValueText(period100MHz), '10 ns', '1 / (100 MHz) formats as 10 ns');

// 1 / (10 ns) -> 100 MHz
const freq10ns = vDiv(makeScalar(1), qty(10, 'ns'));
eq(freq10ns.re, 1e8, '1 / (10 ns) = 100 MHz in SI');
eq(formatValueText(freq10ns), '100 MHz', '1 / (10 ns) formats as 100 MHz');

// 10 kOhm * 100 pF -> 1 µs
const rcTau = vMul(qty(10, 'kOhm'), qty(100, 'pF'));
eq(rcTau.re, 1e-6, '10 kOhm * 100 pF = 1e-6 s');
eq(formatValueText(rcTau), '1 µs', '10 kOhm * 100 pF formats as 1 µs');

// 1 / (2*pi * 10 kOhm * 100 pF) -> 159.155 kHz
const twoPi = makeScalar(2 * Math.PI);
const fc = vDiv(makeScalar(1), vMul(twoPi, rcTau));
eq(fc.re, 1 / (2 * Math.PI * 1e-6), 'RC cutoff frequency SI');
eq(formatValueText(fc), '159.155 kHz', 'RC cutoff formats as 159.155 kHz');

// 1 / (2*pi * sqrt(10 uH * 100 pF)) -> 5.03292 MHz
const lcProd = vMul(qty(10, 'uH'), qty(100, 'pF'));
const f0 = vDiv(makeScalar(1), vMul(twoPi, vSqrt(lcProd)));
eq(f0.re, 1 / (2 * Math.PI * Math.sqrt(10e-6 * 100e-12)), 'LC resonant frequency SI');
eq(formatValueText(f0), '5.03292 MHz', 'LC resonant frequency formats as 5.03292 MHz');

// Parallel resistors: 100 Ω || 100 Ω = 50 Ω
const rPar = vParallel(qty(100, 'ohm'), qty(100, 'ohm'));
eq(rPar.re, 50, '100 || 100 = 50 Ω');
eq(formatValueText(rPar), '50 Ω', 'parallel formats as 50 Ω');

// ---------------------------------------------------------------------------
section('Area & Length Conversions');
// ---------------------------------------------------------------------------
// 25 um * 40 um -> 1000 µm² -> 0.001 mm² -> 1e-9 m²
const area = vMul(qty(25, 'um'), qty(40, 'um'));
eq(area.re, 1e-9, '25 um * 40 um = 1e-9 m²');
eq(formatValueText(area), '1000 µm²', '25 um * 40 um formats as 1000 µm²');
eq(formatValueText(vConvert(area, 'mm^2')), '0.001 mm²', 'converted to mm²');
eq(formatValueText(vConvert(area, 'm^2')), '1e−9 m²', 'converted to m²');
eq(valueInUnit(area, 'mm^2').re, 0.001, 'valueInUnit mm²');

// 100 mil -> 2.54 mm
const len100mil = qty(100, 'mil');
eq(len100mil.re, 2.54e-3, '100 mil in SI metres');
eq(formatValueText(len100mil), '2.54 mm', '100 mil formats as 2.54 mm');
eq(formatValueText(vConvert(len100mil, 'mm')), '2.54 mm', '100 mil to mm');
eq(formatValueText(vConvert(qty(2.54, 'mm'), 'mil')), '100 mil', '2.54 mm to mil');

// ---------------------------------------------------------------------------
section('Complex Impedance & Phasors');
// ---------------------------------------------------------------------------
// Z_C = 1 / (j * 2*pi * 1 MHz * 100 pF) -> -j 1.592 kΩ and polar 1.592 kΩ ∠ -90°
const j = makeComplex(0, 1);
const omega1M = vMul(twoPi, qty(1, 'MHz'));
const zc = vDiv(makeScalar(1), vMul(j, vMul(omega1M, qty(100, 'pF'))));
ok(dimEqual(zc.dim, DIM_RESISTANCE), 'Z_C has dimension of Resistance');
eq(zc.re, 0, 'Z_C real part is 0');
eq(zc.im, -1 / (2 * Math.PI * 1e6 * 100e-12), 'Z_C imaginary part');
eq(formatValueText(zc, { digits: 4 }), '−j 1.592 kΩ', 'Z_C text at 4 digits');
eq(formatPolar(zc, { digits: 4 }), '1.592 kΩ ∠ −90°', 'Z_C polar at 4 digits');
ok(formatValueLatex(zc, { digits: 4 }).includes('\\Omega'), 'Z_C LaTeX contains \\Omega');
ok(formatPolarLatex(zc, { digits: 4 }).includes('\\angle'), 'Z_C polar LaTeX contains \\angle');

// Polar input & rectangular helpers
const zPol = vPolar(qty(10, 'V'), qty(45, 'deg'));
ok(dimEqual(zPol.dim, DIM_VOLTAGE), 'polar preserves voltage dimension');
eq(zPol.re, 10 * Math.SQRT1_2, 'polar(10 V, 45 deg) real part');
eq(zPol.im, 10 * Math.SQRT1_2, 'polar(10 V, 45 deg) imag part');
eq(vAbs(zPol).re, 10, 'abs(polar(10 V, 45 deg)) = 10 V');
eq(valueInUnit(vArg(zPol), 'deg').re, 45, 'arg(polar(10 V, 45 deg)) = 45 deg');
eq(vIm(vConj(zPol)).re, -10 * Math.SQRT1_2, 'conj flips imaginary part');
eq(vRe(applyUnit(makeComplex(50, 30), parseUnitToken('ohm'))).re, 50, 'applyUnit on complex');

// ---------------------------------------------------------------------------
section('Logarithmic dBm / dBW / dBV / dB');
// ---------------------------------------------------------------------------
eq(formatValueText(vConvert(qty(10, 'dBm'), 'mW')), '10 mW', '10 dBm -> 10 mW');
eq(formatValueText(vConvert(qty(0, 'dBm'), 'mW')), '1 mW', '0 dBm -> 1 mW');
eq(formatValueText(vConvert(qty(30, 'dBm'), 'W')), '1 W', '30 dBm -> 1 W');
const dbm50mW = vConvert(qty(50, 'mW'), 'dBm');
eq(dbm50mW.re, 10 * Math.log10(50), '50 mW in dBm exact');
eq(formatValueText(dbm50mW), '16.9897 dBm', '50 mW -> 16.9897 dBm');
eq(valueInUnit(vConvert(qty(10, 'dBm'), 'dBW'), 'dBW').re, -20, '10 dBm -> -20 dBW');
eq(valueInUnit(vConvert(qty(20, 'dBV'), 'V'), 'V').re, 10, '20 dBV -> 10 V');
eq(valueInUnit(vConvert(qty(1, 'V'), 'dBuV'), 'dBuV').re, 120, '1 V -> 120 dBµV');
eq(vAdd(qty(10, 'dBm'), qty(3, 'dB')).re, 13, '10 dBm + 3 dB = 13 dBm');
eq(vSub(qty(20, 'dBm'), qty(10, 'dBm')).logKind, 'dB', '20 dBm - 10 dBm yields dB');
eq(vSub(qty(20, 'dBm'), qty(10, 'dBm')).re, 10, '20 dBm - 10 dBm = 10 dB');
eq(vDb(makeScalar(10)).re, 20, 'db(10) = 20 dB');
eq(vDb10(makeScalar(10)).re, 10, 'db10(10) = 10 dB');
eq(vDbm(qty(1, 'W')).re, 30, 'dbm(1 W) = 30 dBm');
eq(vFromDbm(makeScalar(30)).re, 1, 'fromDbm(30) = 1 W');

// ---------------------------------------------------------------------------
section('Affine Temperature Conversions');
// ---------------------------------------------------------------------------
const t25C = qty(25, 'degC');
eq(t25C.re, 298.15, '25 degC in K');
eq(formatValueText(vConvert(t25C, 'K')), '298.15 K', '25 degC -> 298.15 K');
eq(formatValueText(vConvert(t25C, 'degF')), '77 °F', '25 degC -> 77 °F');
eq(formatValueText(vConvert(qty(100, 'degC'), 'degF')), '212 °F', '100 degC -> 212 °F');
eq(formatValueText(vConvert(qty(300, 'K'), 'degC')), '26.85 °C', '300 K -> 26.85 °C');
eq(vSub(qty(100, 'degC'), qty(25, 'degC')).re, 75, '100 degC - 25 degC = 75 K delta');
eq(vSub(qty(100, 'degC'), qty(25, 'degC')).tempKind, undefined, 'temperature difference clears tempKind');

// ---------------------------------------------------------------------------
section('Physical Constants');
// ---------------------------------------------------------------------------
ok(CONSTANTS.length >= 13, 'At least 13 built-in constants');
// c / (2.4 GHz) -> 124.914 mm (124.91 mm at 5 digits)
const lambda24 = vDiv(constantVal('c'), qty(2.4, 'GHz'));
eq(lambda24.re, 299792458 / 2.4e9, 'c / 2.4 GHz in metres');
eq(formatValueText(lambda24, { digits: 5 }), '124.91 mm', 'c / 2.4 GHz formats as 124.91 mm');

// sqrt(mu0 / eps0) ≈ 376.7303 Ω
const zFree = vSqrt(vDiv(constantVal('mu0'), constantVal('eps0')));
ok(dimEqual(zFree.dim, DIM_RESISTANCE), 'sqrt(mu0 / eps0) has dimension of Resistance');
eq(zFree.re, 376.730313412, 'sqrt(mu0 / eps0) ≈ 376.7303 Ω');
eq(formatValueText(zFree, { digits: 7 }), '376.7303 Ω', 'sqrt(mu0 / eps0) formats as 376.7303 Ω');

// 1 / sqrt(mu0 * eps0) === c
const cCheck = vDiv(makeScalar(1), vSqrt(vMul(constantVal('mu0'), constantVal('eps0'))));
eq(cCheck.re, 299792458, '1 / sqrt(mu0 * eps0) = c');

// ---------------------------------------------------------------------------
section('Angles, Trig, Logs & Misc Functions');
// ---------------------------------------------------------------------------
eq(vSin(qty(90, 'deg')).re, 1, 'sin(90 deg) = 1');
eq(vCos(qty(90, 'deg')).re, 0, 'cos(90 deg) = 0');
eq(valueInUnit(vAtan(makeScalar(1)), 'deg').re, 45, 'atan(1) in deg = 45');
eq(valueInUnit(vAtan2(qty(40, 'ohm'), qty(30, 'ohm')), 'deg').re, Math.atan2(40, 30) * (180 / Math.PI), 'atan2 with matching units');
eq(vLn(vExp(makeScalar(2.5))).re, 2.5, 'ln(exp(2.5)) = 2.5');
eq(vLog10(makeScalar(1000)).re, 3, 'log10(1000) = 3');
eq(vLog2(makeScalar(1024)).re, 10, 'log2(1024) = 10');
eq(vPow(j, makeScalar(2)).re, -1, 'j^2 = -1');
eq(vPow(j, makeScalar(2)).im, 0, 'j^2 imag = 0');
eq(vMin(qty(1, 'kOhm'), qty(500, 'ohm')).re, 500, 'min(1 kOhm, 500 ohm) = 500');
eq(vMax(qty(1, 'kOhm'), qty(500, 'ohm')).re, 1000, 'max(1 kOhm, 500 ohm) = 1000');
eq(vNeg(qty(5, 'V')).re, -5, 'vNeg(5 V) = -5 V');

// ---------------------------------------------------------------------------
section('Suggestions, Base SI & Companion Hints');
// ---------------------------------------------------------------------------
const areaSug = suggestConversions({ dim: DIM_AREA }).map((u) => u.symbol);
ok(areaSug.includes('mm²') && areaSug.includes('m²') && areaSug.includes('mil²'), 'area suggestions include mm², m², mil²');
const pwrSug = suggestConversions({ dim: DIM_POWER }).map((u) => u.symbol);
ok(pwrSug.includes('dBm') && pwrSug.includes('mW') && pwrSug.includes('W'), 'power suggestions include dBm, mW, W');
eq(formatWithSmartUnit(1e-9, DIM_AREA), '1000 µm²', 'formatWithSmartUnit area without hint');
eq(formatBaseSI(area), '1e−9 m²', 'formatBaseSI(area)');

const zcHints = getCompanionHints(zc);
ok(zcHints.some((h) => h.label === 'Polar'), 'complex impedance has Polar companion hint');
ok(zcHints.some((h) => h.label.includes('Admittance')), 'complex impedance has Admittance companion hint');
const fHints = getCompanionHints(qty(100, 'MHz'));
ok(fHints.some((h) => h.label === 'Period (T)' && h.text === '10 ns'), '100 MHz has Period = 10 ns companion hint');
const pHints = getCompanionHints(qty(10, 'mW'));
ok(pHints.some((h) => h.text === '10 dBm'), '10 mW has 10 dBm companion hint');

// ---------------------------------------------------------------------------
section('Error Handling (Dimension Mismatches & Invalid Ops)');
// ---------------------------------------------------------------------------
throwsErr(() => vAdd(qty(10, 'V'), qty(5, 'A')), 'dimension mismatch', '10 V + 5 A throws');
throwsErr(() => vSub(qty(10, 'm'), qty(5, 's')), 'dimension mismatch', '10 m - 5 s throws');
throwsErr(() => vConvert(qty(10, 'V'), 'A'), 'dimension mismatch', '10 V to A throws');
throwsErr(() => vSin(qty(10, 'm')), 'dimensionless', 'sin(10 m) throws');
throwsErr(() => vPow(qty(2, 'm'), qty(3, 's')), 'dimensionless', '2m ^ 3s throws');
throwsErr(() => vDiv(qty(10, 'V'), makeScalar(0)), 'division by zero', 'division by zero throws');
throwsErr(() => vAdd(qty(10, 'dBm'), qty(10, 'dBm')), 'dB offset', 'dBm + dBm throws clear error');
throwsErr(() => vConvert(qty(-5, 'mW'), 'dBm'), 'non-positive', 'negative power to dBm throws');

// ---------------------------------------------------------------------------
section('Complex Branch Cut & Signed-Zero Normalization');
// ---------------------------------------------------------------------------
const neg1 = vNeg(makeScalar(1));
ok(Object.is(neg1.im, 0), 'vNeg(1) has +0 imaginary part, not -0');
ok(Object.is(vNeg(makeScalar(0)).re, 0), 'vNeg(0) has +0 real part');
ok(Object.is(vConj(neg1).im, 0), 'vConj(-1) has +0 imaginary part');
ok(Object.is(vSub(makeComplex(-1, 1), makeComplex(0, 1)).im, 0), 'vSub equal imag parts gives +0');
eq(formatValueText(vSqrt(neg1)), 'j', 'sqrt(-1) = j');
eq(formatValueText(vSqrt(vNeg(makeScalar(4)))), 'j 2', 'sqrt(-4) = j 2');
eq(vLn(neg1).im, Math.PI, 'ln(-1) imag = +pi');
eq(formatValueText(vLn(neg1)), 'j 3.14159', 'ln(-1) = j 3.14159');
eq(valueInUnit(vArg(neg1), 'deg').re, 180, 'arg(-1) in deg = 180');
eq(formatValueText(vPow(neg1, makeScalar(0.5))), 'j', '(-1)^0.5 = j');
const cbrtPow = vPow(vNeg(makeScalar(8)), makeScalar(1 / 3));
eq(cbrtPow.re, 1, '(-8)^(1/3) real = 1');
eq(cbrtPow.im, Math.sqrt(3), '(-8)^(1/3) imag = +sqrt(3)');
eq(formatValueText(cbrtPow), '1 + j 1.73205', '(-8)^(1/3) = 1 + j 1.73205');
eq(formatValueText(vSqrt(vConj(neg1))), 'j', 'sqrt(conj(-1)) = j');
eq(formatValueText(vSqrt(vDiv(makeScalar(1), neg1))), 'j', 'sqrt(1 / -1) = j');

// ---------------------------------------------------------------------------
section('Angular Frequency (rad/s, deg/s, rad/min, Hz, rpm)');
// ---------------------------------------------------------------------------
const radS = parseUnitExpr('rad/s');
const kradS = parseUnitExpr('krad/s');
const degS = parseUnitExpr('deg/s');
const radMin = parseUnitExpr('rad/min');
ok(radS?.angularFreq === true && kradS?.angularFreq === true, 'rad/s and krad/s carry angularFreq');
ok(degS?.angularFreq === true && radMin?.angularFreq === true, 'deg/s and rad/min carry angularFreq');
ok(!parseUnitToken('Hz')?.angularFreq && !parseUnitToken('rpm')?.angularFreq, 'Hz and rpm are not angularFreq');
eq(formatValueText(vConvert(qty(1, 'Hz'), 'rad/s')), '6.28319 rad/s', '1 Hz in rad/s');
eq(vConvert(qty(1, 'Hz'), 'rad/s').re, 2 * Math.PI, '1 Hz in rad/s exact');
eq(formatValueText(vConvert(qty(10, 'rad/s'), 'Hz')), '1.59155 Hz', '10 rad/s in Hz');
eq(vConvert(qty(10, 'rad/s'), 'Hz').re, 10 / (2 * Math.PI), '10 rad/s in Hz exact');
eq(formatValueText(qty(360, 'deg/s')), '6.28319 rad/s', '360 deg/s displays in rad/s');
eq(formatValueText(vConvert(qty(360, 'deg/s'), 'Hz')), '1 Hz', '360 deg/s in Hz = 1 Hz');
eq(formatValueText(vConvert(qty(1, 'kHz'), 'rad/s')), '6.28319 krad/s', '1 kHz to rad/s = 6.28319 krad/s');
eq(formatValueText(vConvert(qty(60, 'rpm'), 'Hz')), '1 Hz', '60 rpm in Hz = 1 Hz');
eq(formatValueText(vConvert(qty(60, 'rpm'), 'rad/s')), '6.28319 rad/s', '60 rpm in rad/s = 6.28319 rad/s');
// A frequency times exactly 2π is an angular frequency (ω = 2πf); an angular frequency over 2π is a frequency.
eq(formatValueText(vMul(makeScalar(2 * Math.PI), qty(1, 'kHz'))), '6.28319 krad/s', '2*pi*1 kHz is ω in krad/s');
ok(vMul(qty(1, 'kHz'), makeScalar(2 * Math.PI)).angularFreq === true, '1 kHz*2*pi is marked angular');
ok(!vMul(makeScalar(4 * Math.PI), qty(1, 'kHz')).angularFreq, '4*pi*1 kHz is not marked angular');
ok(!vDiv(qty(314, 'rad/s'), makeScalar(2 * Math.PI)).angularFreq, 'w/(2*pi) is a frequency in Hz');
eq(formatValueText(vDiv(qty(314, 'rad/s'), makeScalar(2 * Math.PI))), '49.9747 Hz', 'w/(2*pi) = 49.9747 Hz');
ok(vMul(makeScalar(2), qty(5, 'rad/s')).angularFreq === true, 'scaling rad/s preserves angularFreq');
ok(vAdd(qty(5, 'rad/s'), qty(3, 'rad/s')).angularFreq === true, 'adding two rad/s preserves angularFreq');
ok(vSub(qty(5, 'rad/s'), qty(3, 'rad/s')).angularFreq === true, 'subtracting two rad/s preserves angularFreq');
ok(!vConvert(qty(10, 'rad/s'), 'Hz').angularFreq, 'converting to Hz clears angularFreq');
// rad/s and Hz are both 1/s in SI: they add, and the sum is shown as an angular frequency.
ok(vAdd(qty(10, 'rad/s'), qty(1, 'Hz')).angularFreq === true && vAdd(qty(10, 'rad/s'), qty(1, 'Hz')).re === 11, 'rad/s + Hz adds as 1/s');
const angHints = getCompanionHints(qty(10, 'rad/s'));
ok(angHints.some((h) => h.label === 'Frequency (f)' && h.text === '1.59155 Hz'), '10 rad/s hints Frequency (f)');
ok(angHints.some((h) => h.label === 'Period (T)' && h.text === '628.319 ms'), '10 rad/s hints Period (T)');
const hzHints = getCompanionHints(qty(1, 'kHz'));
ok(hzHints.some((h) => h.label === 'Period (T)' && h.text === '1 ms'), '1 kHz hints Period (T)');
ok(hzHints.some((h) => h.label === 'Angular freq (ω)' && h.text === '6.28319 krad/s'), '1 kHz hints Angular freq (ω)');
const angSug = suggestConversions({ dim: DIM_FREQ, angularFreq: true }).map((u) => u.symbol);
eq(angSug.join(','), 'rad/s,krad/s,Mrad/s,Hz,kHz,MHz,rpm', 'angularFreq conversion chips');

// ---------------------------------------------------------------------------
section('round, floor, ceil, abs on Quantities & Affine Temperature Noise');
// ---------------------------------------------------------------------------
eq(formatValueText(vRound(qty(25.7, 'degC'))), '26 °C', 'round(25.7 degC)');
eq(formatValueText(vFloor(qty(1.7, 'mm'))), '1 mm', 'floor(1.7 mm)');
eq(formatValueText(vCeil(qty(1.2, 'kOhm'))), '2 kΩ', 'ceil(1.2 kOhm)');
eq(formatValueText(vRound(qty(45.6, 'deg'))), '46°', 'round(45.6 deg)');
eq(formatValueText(vRound(makeScalar(2.5))), '3', 'round(2.5)');
eq(formatValueText(vFloor(makeScalar(-2.5))), '−3', 'floor(-2.5)');
eq(formatValueText(vFloor(vConvert(qty(1500.7, 'm'), 'm'))), '1500 m', 'floor respects forced unit');
eq(formatValueText(vAbs(qty(-10, 'degC'))), '10 °C', 'abs(-10 degC)');
eq(formatValueText(vAbs(qty(-40, 'degF'))), '40 °F', 'abs(-40 degF)');
eq(formatValueText(vAbs(qty(-3, 'V'))), '3 V', 'abs(-3 V)');
eq(vAbs(makeComplex(3, 4)).re, 5, 'abs(3 + j*4) = 5');
eq(formatValueText(qty(0, 'degF')), '0 °F', '0 degF snaps noise to 0 °F');
eq(formatValueText(vConvert(qty(32, 'degF'), 'degC')), '0 °C', '32 degF in degC = 0 °C');
eq(formatValueText(qty(0.001, 'degC')), '0.001 °C', '0.001 degC is not hidden');
eq(formatWithSmartUnit(qty(0, 'degF').re, DIM_TEMP, { tempKind: 'F' }), '0 °F', 'formatWithSmartUnit 0 degF');

// ---------------------------------------------------------------------------
section('Data Rates, Data Kinds, Neper Scaling, fromDb & Extreme Masses');
// ---------------------------------------------------------------------------
eq(formatValueText(vDiv(qty(10, 'MB'), qty(1, 's'))), '80 Mbit/s', '10 MB / 1 s = 80 Mbit/s');
eq(formatValueText(qty(100, 'Mb/s')), '100 Mbit/s', '100 Mb/s = 100 Mbit/s');
eq(formatValueText(vMul(qty(8, 'bit'), qty(1000, 'Hz'))), '8 kbit/s', '8 bit * 1000 Hz = 8 kbit/s');
eq(formatValueText(vDiv(qty(1, 'GB'), qty(8, 's'))), '1 Gbit/s', '1 GB / 8 s = 1 Gbit/s');
eq(formatValueText(vConvert(qty(10, 'MB/s'), 'Mbit/s')), '80 Mbit/s', '10 MB/s to Mbit/s = 80 Mbit/s');
eq(formatBaseSI(vDiv(qty(10, 'MB'), qty(1, 's'))), '80000000 bit/s', 'formatBaseSI data rate');
const rateSug = suggestConversions({ dim: DIM_FREQ, dataKind: 'data' }).map((u) => u.symbol);
eq(rateSug.join(','), 'bit/s,kbit/s,Mbit/s,Gbit/s,B/s,kB/s,MB/s,GB/s', 'data rate conversion chips');
eq(parseUnitExpr('B*B'), null, 'B*B rejected as unit expr');
eq(parseUnitExpr('1/B'), null, '1/B rejected as unit expr');
eq(parseUnitExpr('B^2'), null, 'B^2 rejected as unit expr');
throwsErr(() => vMul(qty(1, 'B'), qty(1, 'B')), 'two data', '1 B * 1 B throws');
throwsErr(() => vDiv(makeScalar(1), qty(1, 'B')), 'data quantity', '1 / 1 B throws');
eq(vDiv(qty(1, 'kB'), qty(1, 'B')).re, 1000, '1 kB / 1 B = 1000');
ok(!vDiv(qty(1, 'kB'), qty(1, 'B')).dataKind, '1 kB / 1 B clears dataKind');
throwsErr(() => vMin(qty(1, 'B'), makeScalar(10)), 'dimension mismatch', 'min(1 B, 10) throws');
throwsErr(() => vMax(qty(1, 'B'), makeScalar(10)), 'dimension mismatch', 'max(1 B, 10) throws');
throwsErr(() => vAtan2(qty(1, 'dBm'), qty(1, 'dBm')), 'linear', 'atan2(1 dBm, 1 dBm) throws');
throwsErr(() => vParallel(qty(1, 'B'), qty(1, 'B')), 'data', 'parallel(1 B, 1 B) throws');
eq(formatValueText(vMin(qty(1, 'kB'), qty(600, 'B'))), '600 B', 'min(1 kB, 600 B) = 600 B');

// Neper scaling (18c) & fromDb complex rejection (18d)
eq(formatValueText(vConvert(vMul(makeScalar(2), qty(1, 'Np')), 'dB')), '17.3718 dB', '2 * 1 Np in dB');
eq(vConvert(vMul(makeScalar(2), qty(1, 'Np')), 'dB').re, 40 / Math.LN10, '2 * 1 Np in dB exact');
eq(formatValueText(vConvert(qty(1, 'Np'), 'dB')), '8.68589 dB', '1 Np in dB');
throwsErr(() => vFromDb(makeComplex(6, 3), 20, 'fromdb()'), 'real', 'fromdb(6 + j*3) throws');
throwsErr(() => vFromDb(makeComplex(6, 3), 10, 'fromdb10()'), 'real', 'fromdb10(6 + j*3) throws');
throwsErr(() => vFromDbm(makeComplex(6, 3)), 'real', 'fromdbm(6 + j*3) throws');

// Extreme masses fall back to kg (18f)
eq(formatValueText(constantVal('m_e')), '9.10938e−31 kg', 'm_e formats in kg');
eq(formatValueText(constantVal('m_p')), '1.67262e−27 kg', 'm_p formats in kg');
eq(formatValueText(qty(5.97e24, 'kg')), '5.97e24 kg', '5.97e24 kg formats in kg');
eq(formatValueText(qty(1.5, 'kg')), '1.5 kg', '1.5 kg unchanged');
eq(formatValueText(qty(250, 'mg')), '250 mg', '250 mg unchanged');
eq(formatValueText(qty(2, 'g')), '2 g', '2 g unchanged');
eq(formatWithSmartUnit(0, DIM_MASS), '0 kg', '0 kg');

// ---------------------------------------------------------------------------
if (failures.length > 0) {
  console.error(`FAIL (${failures.length} failed, ${passed} passed):`);
  for (const f of failures) console.error('  -', f);
  process.exit(1);
}
console.log(`PASS: ${passed} assertions passed across lib/calc/{units,constants,value}.ts`);
