/** K24b (BL296): a code log recognised as it is opened, and what stays an ADC test's or the visitor's to say. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codeKind, logCodes, partCodes } from './codeKind';
import { linkedFixtureParts, plainPart } from './synth';
import { rng } from './synthBase';

const T0 = Date.UTC(2026, 11, 1, 8);
const every = (n: number, ms: number) => Float64Array.from({ length: n }, (_, i) => T0 + i * ms);
const span = (n: number, ms: number) => ({ startMs: T0, endMs: T0 + (n - 1) * ms, n });

test('codeKind: one entry per code set beside a long log is its code log, before anything is analysed', () => {
  const p = plainPart('C', every(64, 30_000), Float64Array.from({ length: 64 }, (_, i) => i % 32), 'Code', '');
  const codes = logCodes([p])!;
  assert.deepEqual(codes, { entries: 64, changes: 63, distinct: 32 });
  assert.equal(codeKind({ codes, startMs: p.startMs, endMs: p.endMs }, span(1920, 1000)), 'code-log');
  assert.equal(codeKind({ codes, startMs: T0 + 1e9, endMs: T0 + 1.1e9 }, span(1920, 1000)), 'either', 'another day');
});

test("codeKind: an ADC's readings, a volts log, a file without a clock and one with an input column", () => {
  const r = rng(5);
  const adc = plainPart('A', every(5000, 1000), Float64Array.from({ length: 5000 }, () => Math.floor(256 * r())), 'Code', '');
  const codes = logCodes([adc])!;
  assert.equal(codeKind({ codes, startMs: adc.startMs, endMs: adc.endMs }, span(5000, 1000), 250), 'either', 'whole numbers that change with every reading');
  assert.equal(partCodes(plainPart('V', every(9, 1000), Float64Array.of(1, 2, 3, 4.5, 5, 6, 7, 8, 9), 'DCV', 'V')), null);
  assert.equal(partCodes(plainPart('K', every(9, 1000), new Float64Array(9).fill(3), 'Code', '')), null, 'one code');
  assert.equal(partCodes({ ...adc, startMs: null }), null);
  assert.equal(partCodes({ ...adc, columns: [{ name: 'Vin', unit: 'V', values: adc.values, kind: 'input' }] }), null, "K21's file is an ADC test's");
});

test("codeKind: a code with every reading is a code log when it changes as often as the other log steps", () => {
  const [d, , c] = linkedFixtureParts();
  const codes = logCodes([c])!;
  const other = { startMs: d.startMs, endMs: d.endMs, n: d.values.length };
  assert.equal(codeKind({ codes, startMs: c.startMs, endMs: c.endMs }, other), 'either', 'not known before the steps are');
  assert.equal(codeKind({ codes, startMs: c.startMs, endMs: c.endMs }, other, codes.changes + 2), 'code-log');
  assert.equal(codeKind({ codes, startMs: c.startMs, endMs: c.endMs }, other, 3 * codes.changes), 'either');
});
