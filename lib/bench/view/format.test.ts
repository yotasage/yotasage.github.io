import test from 'node:test';
import assert from 'node:assert/strict';

import { FixedFormat, fmtQuantity, fmtReading, magnitude, prefixFor, ReadingFormat, readingWidth, shiftPoint, unitOf } from './format';

// Every expectation below was written by hand from the rule (the base-unit text with the point moved), not
// computed by the code under test. S is the no-break space that holds the sign's place.
const S = ' ';

test('unitOf: the meter functions the driver can report', () => {
  const table: [string, string][] = [
    ['VOLT', 'V'], ['VOLT:AC', 'V'], ['CURR', 'A'], ['CURR:AC', 'A'], ['RES', 'Ω'], ['FRES', 'Ω'], ['CONT', 'Ω'],
    ['DIOD', 'V'], ['FREQ', 'Hz'], ['CAP', 'F'], ['SENS', '°C'], ['TEMP', '°C'], ['volt', 'V'], ['XYZ', ''],
  ];
  for (const [func, unit] of table) assert.equal(unitOf(func), unit, func);
});

test('shiftPoint moves the point and keeps every digit', () => {
  const table: [string, number, string][] = [
    ['0.47999700', -3, '479.99700'],
    ['0.00048010', -3, '0.48010'],
    ['0.0107', -3, '10.7'],
    ['0.330', -3, '330'],
    ['0.000', -3, '0'],
    ['12.5000000', -3, '12500.0000'],
    ['0.0000000047000000', -9, '4.7000000'],
    ['0.000012300', -6, '12.300'],
    ['1234.5000', 3, '1.2345000'],
    ['560.12', 3, '0.56012'],
    ['12345678', 6, '12.345678'],
    ['5', 3, '0.005'],
    ['1.25', 0, '1.25'],
  ];
  for (const [text, e, want] of table) assert.equal(shiftPoint(text, e), want, `${text} e${e}`);
});

test('magnitude is right at the powers of ten', () => {
  const table: [number, number][] = [[1000, 3], [999.9, 2], [1, 0], [0.4, -1], [0.001, -3], [5e-9, -9], [1e-9, -9], [4e7, 7], [0.02, -2]];
  for (const [x, m] of table) assert.equal(magnitude(x), m, String(x));
});

test('prefixFor: within the unit\'s span', () => {
  const table: [number, string, number][] = [
    [0.4, 'V', -3], [4, 'V', 0], [1000, 'V', 0], [1, 'V', 0], [0.999, 'V', -3], [2e-5, 'V', -6],
    [0.02, 'A', -3], [10, 'A', 0], [400, 'Ω', 0], [4000, 'Ω', 3], [4e7, 'Ω', 6], [2.5e8, 'Ω', 6], [1e9, 'Ω', 9],
    [5e-9, 'F', -9], [5e-4, 'F', -6], [1e-13, 'F', -12], [1234, 'Hz', 3], [1e5, '°C', 0], [0.01, '°C', 0], [0.01, '', 0],
  ];
  for (const [a, unit, e] of table) assert.equal(prefixFor(a, unit), e, `${a} ${unit}`);
});

test('ReadingFormat with prefixes: the prefix is the range\'s, the digits the base text\'s', () => {
  // [unit, range, value, text, unit shown, width in characters]
  const table: [string, number, number, string, string, number][] = [
    ['V', 0.4, 0.479997, `${S}479.99700`, 'mV', 10],
    ['V', 0.4, -0.0004801, '-0.48010', 'mV', 10],
    ['V', 0.4, 0, `${S}0.00000`, 'mV', 10],
    ['V', 4, 1.2, `${S}1.2000000`, 'V', 10],
    ['V', 4, -3.9999999, '-3.9999999', 'V', 10],
    ['V', 40, 2.400012, `${S}2.400012`, 'V', 10],
    ['V', 40, -2.4, '-2.400000', 'V', 10],
    ['V', 40, 0.00048, `${S}0.000480`, 'V', 10],
    ['V', 400, 230.5, `${S}230.50000`, 'V', 10],
    ['V', 1000, 999.5, `${S}999.5000`, 'V', 10],
    ['A', 0.02, 0.0107, `${S}10.700000`, 'mA', 10],
    ['A', 0.2, -0.15, '-150.00000', 'mA', 10],
    ['A', 2, 1.5, `${S}1.5000000`, 'A', 10],
    ['A', 10, 9.25, `${S}9.250000`, 'A', 10],
    ['Ω', 400, 560.12, `${S}560.12000`, 'Ω', 10],
    ['Ω', 4000, 1234.5, `${S}1.2345000`, 'kΩ', 10],
    ['Ω', 40000, 12345.6, `${S}12.345600`, 'kΩ', 10],
    ['Ω', 400000, 123456, `${S}123.45600`, 'kΩ', 10],
    ['Ω', 4e6, 1234567, `${S}1.2345670`, 'MΩ', 10],
    ['Ω', 4e7, 12345678, `${S}12.345678`, 'MΩ', 10],
    ['F', 5e-9, 4.7e-9, `${S}4.7000000`, 'nF', 10],
    ['F', 5e-6, 1e-6, `${S}1.0000000`, 'µF', 10],
    ['F', 5e-4, 1.5e-4, `${S}150.00000`, 'µF', 10],
  ];
  for (const [unit, range, v, text, shown, width] of table) {
    const f = new ReadingFormat(unit, range, 'si');
    assert.equal(f.format(v), text, `${v} ${unit} on ${range}`);
    assert.equal(f.unit, shown, `unit on ${range} ${unit}`);
    assert.equal(f.width, width, `width on ${range} ${unit}`);
    assert.ok(f.format(v).length <= f.width, `fits: ${v} on ${range}`);
  }
});

test('ReadingFormat in base units is the reading as it was before the setting', () => {
  const table: [string, number | null, number, string][] = [
    ['V', 0.4, 0.479997, `${S}0.47999700`],
    ['V', 40, -2.4, '-2.400000'],
    ['V', 40, 0, `${S}0.000000`],
    ['Ω', 4000, 1234.5, `${S}1234.5000`],
    ['A', 0.02, 0.0107, `${S}0.010700000`],
    ['V', null, 0.6234567, `${S}0.6234567`],
    ['°C', null, 23.456, `${S}23.45600`],
  ];
  for (const [unit, range, v, text] of table) {
    const f = new ReadingFormat(unit, range, 'base');
    assert.equal(f.format(v), text, `${v} ${unit} on ${range}`);
    assert.equal(f.unit, unit);
    assert.equal(f.format(v), fmtReading(v, range));
    assert.equal(f.width, readingWidth(range));
  }
});

test('ReadingFormat without a range: the prefix follows the value and does not flip at a boundary', () => {
  const f = new ReadingFormat('Hz', null, 'si');
  const steps: [number, string, string][] = [
    [1234.5678, `${S}1.234568`, 'kHz'],
    [990, `${S}0.9900000`, 'kHz'],
    [940, `${S}940.0000`, 'Hz'],
    [1020, `${S}1020.000`, 'Hz'],
    [1100, `${S}1.100000`, 'kHz'],
    [0, `${S}0.000000`, 'kHz'],
    [50, `${S}50.00000`, 'Hz'],
    [2500000, `${S}2.500000`, 'MHz'],
  ];
  for (const [v, text, unit] of steps) {
    assert.equal(f.format(v), text, String(v));
    assert.equal(f.unit, unit, String(v));
  }
  const d = new ReadingFormat('V', null, 'si');
  assert.equal(d.format(-0.6234567), '-623.4567');
  assert.equal(d.unit, 'mV');
  // A temperature and a number without a unit take no prefix.
  const c = new ReadingFormat('°C', null, 'si');
  assert.equal(c.format(-0.25), '-0.2500000');
  assert.equal(c.unit, '°C');
  assert.equal(c.format(1234.5), `${S}1234.500`);
  assert.equal(c.unit, '°C');
});

test('ReadingFormat far over the range falls back to seven significant digits in the same unit', () => {
  const f = new ReadingFormat('V', 0.4, 'si');
  assert.equal(f.format(45), `${S}45000.00`);
  assert.equal(f.unit, 'mV');
});

test('FixedFormat: a supply\'s values as sent', () => {
  const v = new FixedFormat('V', 3, 'si');
  const a = new FixedFormat('A', 4, 'si');
  const vb = new FixedFormat('V', 3, 'base');
  const ab = new FixedFormat('A', 4, 'base');
  const volts: [string, string, string][] = [
    ['6.000E+00', '6.000 V', '6.000 V'],
    ['3.200E+01', '32.000 V', '32.000 V'],
    ['0.000E+00', '0.000 V', '0.000 V'],
    ['3.300E-01', '330 mV', '0.330 V'],
    ['-1.000E-03', '-1 mV', '-0.001 V'],
    ['', '', ''],
    ['OVER', 'OVER', 'OVER'],
  ];
  for (const [sent, si, base] of volts) {
    assert.equal(v.format(sent), si, sent);
    assert.equal(vb.format(sent), base, sent);
  }
  const amps: [string, string, string][] = [
    ['0.000E+00', '0.0000 A', '0.0000 A'],
    ['1.070E-02', '10.7 mA', '0.0107 A'],
    ['9.800E-01', '980.0 mA', '0.9800 A'],
    ['1.020E+00', '1020.0 mA', '1.0200 A'],
    ['1.100E+00', '1.1000 A', '1.1000 A'],
    ['9.700E-01', '0.9700 A', '0.9700 A'],
    ['9.000E-01', '900.0 mA', '0.9000 A'],
    ['0.000E+00', '0.0 mA', '0.0000 A'],
    ['1.000E-04', '0.1 mA', '0.0001 A'],
    ['5.0000E+00', '5.0000 A', '5.0000 A'],
  ];
  for (const [sent, si, base] of amps) {
    assert.equal(a.format(sent), si, sent);
    assert.equal(ab.format(sent), base, sent);
  }
});

test('fmtQuantity: settings said short', () => {
  const table: [number, string, string, string][] = [
    [0.4, 'V', '400 mV', '0.4 V'],
    [40, 'V', '40 V', '40 V'],
    [1000, 'V', '1000 V', '1000 V'],
    [0.02, 'A', '20 mA', '0.02 A'],
    [0.5, 'A', '500 mA', '0.5 A'],
    [4000, 'Ω', '4 kΩ', '4000 Ω'],
    [4e7, 'Ω', '40 MΩ', '40000000 Ω'],
    [5e-9, 'F', '5 nF', '5e-9 F'],
    [-0.00012, 'V', '-120 µV', '-0.00012 V'],
    [0, 'V', '0 V', '0 V'],
    [6, 'V', '6 V', '6 V'],
    [25, '°C', '25 °C', '25 °C'],
  ];
  for (const [v, unit, si, base] of table) {
    assert.equal(fmtQuantity(v, unit, 'si'), si, `${v} ${unit}`);
    assert.equal(fmtQuantity(v, unit, 'base'), base, `${v} ${unit}`);
  }
});
