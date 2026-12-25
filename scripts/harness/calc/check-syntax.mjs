// Independent checks for the Smart Calculator's Round 2 syntax and units (step D1):
// R3 resistor code (RKM), R4 number bases, R5 conversions inside brackets, R8 units (mph, bps, dBc/dBi, K/W, kWh).
// Expected values are worked out by hand in the comments, not copied from the engine.

import assert from 'node:assert/strict';

import { exprToLatex } from '../../../lib/calc/ast.ts';
import { HEX, BIN, OCT, lookupBaseTarget } from '../../../lib/calc/bases.ts';
import { evaluateInput, filterApplicableConversions, suggestValueConversions } from '../../../lib/calc/eval.ts';
import { serializeValueForStorage } from '../../../lib/calc/history.ts';
import { parseExpression } from '../../../lib/calc/parse.ts';
import { parseUnitExpr, parseUnitToken } from '../../../lib/calc/units.ts';
import { formatValueLatex, formatValueText, makeScalar, vConvert } from '../../../lib/calc/value.ts';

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
const chipSymbols = (input) => val(input).conversions.map((u) => u.symbol);
const OHM = [1, 2, -3, -2, 0, 0, 0];
const sameDim = (a, b) => a.every((x, i) => x === b[i]);

// ---------------------------------------------------------------------------
// R3 Resistor code (BS 1852 / IEC 60062 RKM)
// ---------------------------------------------------------------------------
check('RKM: the multiplier letter is the decimal point, dimensionless', () => {
  // 4k7 = 4.7e3, 2u2 = 2.2e-6, 4M7 = 4.7e6, 1n5 = 1.5e-9, 3p3 = 3.3e-12, 1G2 = 1.2e9, 6f8 = 6.8e-15, 4K7 = 4.7e3
  const cases = [['4k7', 4700], ['2u2', 2.2e-6], ['2µ2', 2.2e-6], ['2μ2', 2.2e-6], ['4M7', 4.7e6], ['1n5', 1.5e-9],
    ['3p3', 3.3e-12], ['1G2', 1.2e9], ['6f8', 6.8e-15], ['4K7', 4700], ['4k75', 4750], ['1T5', 1.5e12], ['2P2', 2.2e15],
    ['10k0', 10000], ['0k5', 500]];
  for (const [input, expected] of cases) {
    const r = val(input);
    approx(r.value.re, expected);
    assert.ok(sameDim(r.value.dim, [0, 0, 0, 0, 0, 0, 0]), `${input} is dimensionless`);
  }
  assert.equal(val('4k7').text, '4700');
});

check('RKM: R marks ohms (4R7, 10R, 0R1, 0R005)', () => {
  // 4R7 = 4.7 Ω, 10R = 10 Ω, 0R1 = 0.1 Ω = 100 mΩ, 0R005 = 5 mΩ
  for (const [input, expected, text] of [['4R7', 4.7, '4.7 Ω'], ['10R', 10, '10 Ω'], ['0R1', 0.1, '100 mΩ'],
    ['0R005', 0.005, '5 mΩ'], ['1R', 1, '1 Ω']]) {
    const r = val(input);
    approx(r.value.re, expected);
    assert.ok(sameDim(r.value.dim, OHM), `${input} is a resistance`);
    assert.equal(r.text, text);
  }
});

check('RKM: a unit after the code applies to it (4k7 Ohm, 4n7 F, 2u2 H)', () => {
  const r = val('4k7 Ohm');
  approx(r.value.re, 4700);
  assert.equal(r.text, '4.7 kΩ');
  const c = val('4n7 F');
  approx(c.value.re, 4.7e-9);
  assert.equal(c.text, '4.7 nF');
  assert.equal(val('2u2 H').text, '2.2 µH');
  // 4k7 || 4k7 = 2350
  approx(val('4k7 Ohm || 4k7 Ohm').value.re, 2350);
  // 10R + 4R7 = 14.7 Ω
  approx(val('10R + 4R7').value.re, 14.7);
});

check('RKM: only unspaced; 10R is ohms even with a variable R, 10 R and 10*R use the variable', () => {
  const env = { vars: { R: makeScalar(5) } };
  const unspaced = val('10R', env);
  approx(unspaced.value.re, 10);
  assert.ok(sameDim(unspaced.value.dim, OHM));
  approx(val('10 R', env).value.re, 50); // 10 × 5
  approx(val('10*R', env).value.re, 50);
  approx(val('10 * R', env).value.re, 50);
  // A decimal or scientific number before the letter is not resistor code.
  assert.throws(() => evaluateInput('1.5k7'), /k7/);
  // m is metres after a number here, so 1m5 is not read as 1.5 milli.
  assert.throws(() => evaluateInput('1m5'), /m5/);
});

check('RKM regressions: multipliers, units and exponents read as before', () => {
  approx(val('10k').value.re, 1e4);
  approx(val('4.7k').value.re, 4700);
  approx(val('1e3').value.re, 1000);
  approx(val('2e-3').value.re, 0.002);
  approx(val('1.5e-6').value.re, 1.5e-6);
  approx(val('10meg').value.re, 1e7);
  approx(val('100p').value.re, 1e-10);
  assert.equal(val('5m').text, '5 m'); // metres
  assert.equal(val('1h').text, '3600 s');
  assert.equal(val('10ms').text, '10 ms');
  assert.equal(val('100MHz').text, '100 MHz');
  assert.equal(val('3dB').text, '3 dB');
  assert.equal(val('4K').text, '4 K'); // kelvin, not kilo
  assert.equal(val('10 kOhm').text, '10 kΩ');
  assert.equal(val('100 pF').text, '100 pF');
  assert.equal(val('25 um^2').text, '25 µm²');
});

// ---------------------------------------------------------------------------
// R4 Number bases
// ---------------------------------------------------------------------------
check('Base literals: 0x, 0b, 0o in any case, with _ separators', () => {
  // 0xFF = 15·16 + 15 = 255; 0b1010 = 8 + 2 = 10; 0o17 = 8 + 7 = 15; 0xFFFF = 65535; 0b10101010 = 128+32+8+2 = 170
  const cases = [['0xFF', 255], ['0xff', 255], ['0XFF', 255], ['0b1010', 10], ['0B1010', 10], ['0o17', 15],
    ['0O17', 15], ['0xFF_FF', 65535], ['0b1010_1010', 170], ['0x10', 16], ['0o777', 511], ['0b0', 0]];
  for (const [input, expected] of cases) assert.equal(val(input).value.re, expected, input);
  approx(val('0xFF + 1').value.re, 256);
  approx(val('2 * 0x10').value.re, 32);
  approx(val('-0b11').value.re, -3);
  assert.equal(val('0xFF').text, '255');
  assert.equal(val('0xFF Hz').text, '255 Hz'); // a spaced unit after a literal is that unit
});

check('Base literals: invalid digits are errors; 0B and 0 b stay bytes and bits', () => {
  assert.throws(() => evaluateInput('0b102'), /Invalid binary literal/);
  assert.throws(() => evaluateInput('0xFG'), /Invalid hexadecimal literal/);
  assert.throws(() => evaluateInput('0o19'), /Invalid octal literal/);
  // 0 B is zero bytes; 8 B = 64 bit checks the byte reading next to a digit.
  assert.equal(val('0B').text, '0 B');
  assert.equal(val('8B').value.re, 64);
  assert.equal(val('0 b').value.re, 0);
});

check('Base literals print as written in the input LaTeX', () => {
  assert.equal(exprToLatex(parseExpression('0xFF')), '\\texttt{0xFF}');
  assert.equal(exprToLatex(parseExpression('0b1010 + 1')), '\\texttt{0b1010} + 1');
});

check('Conversion to hex, bin, oct with every keyword', () => {
  // 255 = 0xFF = 0b11111111 = 0o377 (3·64 + 7·8 + 7)
  assert.equal(val('255 in hex').text, '0xFF');
  assert.equal(val('255 to bin').text, '0b11111111');
  assert.equal(val('255 as oct').text, '0o377');
  assert.equal(val('255 -> hex').text, '0xFF');
  assert.equal(val('255 in HEX').text, '0xFF');
  assert.equal(val('10 in hex').text, '0xA'); // `in` before a base target is the keyword, not inches
  assert.equal(val('0 in hex').text, '0x0');
  assert.equal(val('0xFF + 1 in hex').text, '0x100'); // 256 = 0x100
  assert.equal(val('round(2.6) in bin').text, '0b11'); // 3
  // 2^53 − 1 = 9007199254740991 = 0x1FFFFFFFFFFFFF (53 one bits: 1 then 13 F digits)
  assert.equal(val('2^53 - 1 in hex').text, '0x1FFFFFFFFFFFFF');
  assert.equal(val('255 in hex').latex, '\\texttt{0xFF}');
  assert.equal(val('255 in hex').baseSI, '255');
});

check('Negative integers show a minus before the prefix', () => {
  assert.equal(val('-255 in hex').text, '−0xFF');
  assert.equal(val('-255 in hex').latex, '-\\texttt{0xFF}');
  assert.equal(val('-5 in bin').text, '−0b101');
});

check('Non-integers and values with a unit give a clear error', () => {
  assert.throws(() => evaluateInput('2.5 in hex'), /Only integers can be shown in hex/);
  assert.throws(() => evaluateInput('5 m in hex'), /dimensionless integers/);
  assert.throws(() => evaluateInput('3 dBm in bin'), /dimensionless integers/);
  assert.throws(() => evaluateInput('(3 + 4j) in hex'), /real integers/);
  assert.throws(() => evaluateInput('2^53 in hex'), /2\^53/);
  // IEEE-754 noise around an integer is not a fraction: 0.1·3·10 = 3.0000000000000004 is 3
  assert.equal(val('0.1*3*10 in hex').text, '0x3');
});

check('A base result is a plain number again in arithmetic', () => {
  approx(val('(255 in hex) + 1').value.re, 256);
  assert.equal(val('(255 in hex) + 1').text, '256');
  assert.equal(val('-(255 in hex)').text, '−0xFF');
});

check('Dimensionless integers get hex and bin chips; the chip shows the base', () => {
  const chips = val('255').conversions;
  const syms = chips.map((u) => u.symbol);
  assert.ok(syms.includes('hex') && syms.includes('bin'), `chips ${syms}`);
  assert.ok(!syms.includes('oct'));
  assert.ok(!chipSymbols('2.5').includes('hex'), '2.5 has no hex chip');
  assert.ok(!chipSymbols('5 m').includes('hex'), '5 m has no hex chip');
  assert.ok(!chipSymbols('3 dB').includes('hex'), '3 dB has no hex chip');
  assert.ok(!chipSymbols('50 %').includes('hex'), '50 % has no hex chip');
  // The UI applies a chip with filterApplicableConversions, vConvert and formatValueText (ResultDisplay.tsx).
  const r = val('0xFF');
  const applicable = filterApplicableConversions(r.value, r.conversions);
  const hex = applicable.find((u) => u.symbol === 'hex');
  const bin = applicable.find((u) => u.symbol === 'bin');
  assert.equal(formatValueText(vConvert(r.value, hex)), '0xFF');
  assert.equal(formatValueText(vConvert(r.value, bin)), '0b11111111');
  assert.equal(formatValueLatex(vConvert(r.value, hex)), '\\texttt{0xFF}');
  assert.equal(suggestValueConversions(val('4k7').value).some((u) => u.symbol === 'hex'), true);
});

check('Base targets: lookup and stored values', () => {
  assert.equal(lookupBaseTarget('Hex'), HEX);
  assert.equal(lookupBaseTarget('bin'), BIN);
  assert.equal(lookupBaseTarget('OCT'), OCT);
  assert.equal(lookupBaseTarget('dec'), null);
  assert.equal(parseUnitToken('hex'), null); // not a unit: `5 hex` is not a quantity
  // A base result is stored as its decimal value, which reads back to the same number.
  const stored = serializeValueForStorage(val('255 in hex').value);
  assert.equal(stored, '255');
  assert.equal(val(stored).value.re, 255);
});

// ---------------------------------------------------------------------------
// R5 Conversions inside brackets and function arguments
// ---------------------------------------------------------------------------
check('(30 dBm in W) + (20 dBm in W) in dBm = 30.4139 dBm', () => {
  // 30 dBm = 1 W, 20 dBm = 0.1 W; 1.1 W = 10·log10(1100 mW) dBm = 30 + 10·log10(1.1) = 30.41392685158225 dBm
  const r = val('(30 dBm in W) + (20 dBm in W) in dBm');
  approx(r.value.re, 30 + 10 * Math.log10(1.1), 1e-12);
  assert.equal(r.text, '30.4139 dBm');
  const lin = val('(30 dBm in W) + (20 dBm in W)');
  approx(lin.value.re, 1.1);
  assert.equal(lin.text, '1.1 W');
});

check('Converted values carry their unit and calculate correctly', () => {
  // 1 inch = 25.4 mm; × 2 = 50.8 mm
  const r = val('(1 inch in mm) * 2');
  approx(r.value.re, 0.0508);
  assert.equal(r.text, '50.8 mm');
  // 1 km in mi = 1000 / 1609.344 = 0.621371 mi, shown in miles
  assert.equal(val('(1 km in mi)').text, '0.621371 mi');
  // max(1 km, 1 mi) = 1 mi = 1609.344 m
  approx(val('max(1 km in mi, 1 mi)').value.re, 1609.344);
  approx(val('min(1 km in mi, 1 mi)').value.re, 1000);
  // |3 + 4j| Ω = 5 Ω = 5000 mΩ, kept in the unit converted to
  assert.equal(val('abs((3+4j) Ohm in mOhm)').text, '5000 mΩ');
  // 2 × 3 in = 6 in = 152.4 mm
  approx(val('2 (3 in in mm)').value.re, 0.1524);
  // A target with its own brackets ends at the bracket that closes the conversion.
  approx(val('(1 J/(mol*K) in J/(mol*K)) * 2').value.re, 2);
  // sqrt(4 m² as cm²) = 2 m
  approx(val('sqrt(4 m^2 in cm^2)').value.re, 2);
  assert.equal(val('(1 kHz in Hz) + 1 Hz').text, '1.001 kHz');
});

check('`in` as inches and `as` as attoseconds inside brackets', () => {
  approx(val('(10 in in mm)').value.re, 0.254); // 10 × 25.4 mm
  assert.equal(val('(10 in in mm)').text, '254 mm');
  approx(val('(10 in)').value.re, 0.254);
  approx(val('max(10 in, 5 cm)').value.re, 0.254);
  approx(val('max(5 cm, 10 in)').value.re, 0.254);
  assert.equal(val('(10 as)').text, '10 as');
  assert.equal(val('(10 as in fs)').text, '0.01 fs');
  assert.equal(val('(10 fs as as)').text, '10000 as');
  approx(val('(100 mW as dBm) + 3 dB').value.re, 23); // 100 mW = 20 dBm
  approx(val('max(10 as, 5 as)').value.re, 1e-17);
});

check('Bracket conversions print with brackets in LaTeX', () => {
  assert.equal(
    exprToLatex(parseExpression('(1 inch in mm) * 2')),
    '\\left(1\\,\\text{in} \\to \\text{m}\\text{m}\\right) \\cdot 2',
  );
});

// ---------------------------------------------------------------------------
// R8 Units
// ---------------------------------------------------------------------------
check('mph: 0.44704 m/s, among the velocity chips', () => {
  // 60 mph = 60 × 0.44704 = 26.8224 m/s; 100 km/h = 27.7778 m/s = 62.1371 mph
  approx(val('60 mph').value.re, 26.8224);
  assert.equal(val('100 km/h in mph').text, '62.1371 mph');
  assert.equal(val('60 mph in km/h').text, '96.5606 km/h'); // 26.8224 × 3.6
  assert.deepEqual(chipSymbols('10 m/s'), ['mm/s', 'm/s', 'km/h', 'mph']);
});

check('bps, kbps, Mbps, Gbps are bit/s', () => {
  approx(val('5 bps').value.re, 5);
  approx(val('10 kbps').value.re, 1e4);
  approx(val('100 Mbps').value.re, 1e8);
  approx(val('1 Gbps').value.re, 1e9);
  assert.equal(val('100 Mbps').text, '100 Mbit/s');
  assert.equal(val('100 Mbps').value.dataKind, 'data');
  assert.equal(parseUnitToken('Mbps').scale, 1e6);
  // 1 GB / 8 s = 8e9 bit / 8 s = 1e9 bit/s = 1000 Mbps
  assert.equal(val('1 GB / 8 s in Mbps').text, '1000 Mbps');
  // 100 Mbit/s × 1 s = 1e8 bit = 12.5 MB
  assert.equal(val('100 Mbps * 1 s').text, '12.5 MB');
  approx(val('100 Mbps in Mbit/s').value.re, 1e8);
});

check('dBc and dBi are relative levels', () => {
  assert.equal(val('20 dBm + 3 dBi').text, '23 dBm');
  assert.equal(val('-30 dBc + 10 dBm').text, '−20 dBm');
  assert.equal(val('3 dBi + 2 dBi').text, '5 dBi');
  assert.equal(val('3 dBi').text, '3 dBi');
  assert.equal(val('3 dBi').latex, '3\\,\\text{dBi}');
  assert.equal(val('3 dBi + 2 dB').text, '5 dBi');
  assert.equal(val('10 dBm - 3 dBi').text, '7 dBm');
  assert.equal(val('5 dBi - 2 dB').text, '3 dBi');
  assert.equal(val('5 dBi - 2 dBi').text, '3 dB'); // a difference of two gains is a plain ratio
  assert.equal(val('3 dBi + 2 dBc').text, '5 dB'); // two different references give a plain ratio
  assert.equal(val('2 * 3 dBi').text, '6 dBi');
  assert.equal(val('6 dBc / 2').text, '3 dBc');
  assert.equal(val('20 dBV + 6 dBc').text, '26 dBV');
  assert.equal(val('3 dBi in dBi').text, '3 dBi');
  approx(val('fromdb(6 dBi)').value.re, Math.pow(10, 6 / 20));
  assert.deepEqual(val('3 dBi').conversions, []);
});

check('dBc and dBi do not convert to absolute levels', () => {
  assert.throws(() => evaluateInput('3 dBi in dBm'), /Cannot convert dBi to dBm/);
  assert.throws(() => evaluateInput('10 dBm in dBi'), /Cannot convert dBm to dBi/);
  assert.throws(() => evaluateInput('3 dBc in W'), /Cannot convert dBc/);
  assert.throws(() => evaluateInput('3 dBi in dB'), /Cannot convert dBi to dB/);
  assert.throws(() => evaluateInput('3 dBi - 10 dBm'), /Cannot subtract dBm from dBi/);
  assert.throws(() => evaluateInput('3 dBi + 5'), /Cannot add/);
  // stored and read back
  assert.equal(serializeValueForStorage(val('3 dBi').value), '3 dBi');
  assert.equal(serializeValueForStorage(val('-30 dBc').value), '-30 dBc');
});

check('Thermal resistance is shown in K/W, with K/W and °C/W chips', () => {
  // 10 K / 2 W = 5 K/W
  assert.equal(val('10 K / 2 W').text, '5 K/W');
  assert.equal(val('25 degC/W').text, '25 K/W'); // a °C/W step is a K/W step
  assert.deepEqual(chipSymbols('25 degC/W'), ['K/W', '°C/W']);
  assert.equal(val('25 degC/W in °C/W').text, '25 °C/W');
  assert.equal(val('1.5 K/W').latex, '1.5\\,\\text{K/W}');
  // 2 W × 10 K/W = 20 K rise
  approx(val('2 W * 10 K/W').value.re, 20);
});

check('kWh is among the energy chips', () => {
  assert.deepEqual(chipSymbols('1 J'), ['eV', 'mJ', 'J', 'kJ', 'Wh', 'kWh']);
  // 3 kWh = 3 × 3.6e6 J = 1.08e7 J = 10.8 MJ
  approx(val('3 kWh').value.re, 1.08e7);
  assert.equal(val('3 kWh').text, '10.8 MJ');
  assert.equal(val('10.8 MJ in kWh').text, '3 kWh');
  assert.equal(parseUnitExpr('kWh').scale, 3.6e6);
});

console.log(`check-syntax: ${passed} checks passed.`);
