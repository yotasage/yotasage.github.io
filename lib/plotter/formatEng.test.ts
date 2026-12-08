// formatEng (lib/plotter/types.ts): SI prefixes on ordinary units, none on the dB family (FFT step U2a-3b).
import assert from 'node:assert/strict';
import test from 'node:test';
import { formatEng } from './types';

test('formatEng: no SI prefix on any dB-family unit', () => {
  assert.equal(formatEng(-0.5, 'dBFS'), '-0.5 dBFS');
  assert.equal(formatEng(-0.5, 'dB'), '-0.5 dB');
  for (const unit of ['dBc', 'dBm', 'dBV', 'dBµV', 'dB/Hz', 'dBFS/Hz', 'dBc/Hz', 'dBm/Hz', 'dBV/√Hz']) {
    assert.equal(formatEng(-73.25, unit), `-73.25 ${unit}`, unit);
    assert.equal(formatEng(0.004, unit), `0.004 ${unit}`, unit);
    assert.equal(formatEng(-1500, unit), `-1500 ${unit}`, unit);
  }
  assert.equal(formatEng(0, 'dBFS'), '0 dBFS');
});

test('formatEng: other units keep their prefixes and forms', () => {
  assert.equal(formatEng(1.234e6, 'Hz'), '1.234 MHz');
  assert.equal(formatEng(-0.5, 'V'), '-500 mV');
  assert.equal(formatEng(2.5e-9, 's'), '2.5 ns');
  assert.equal(formatEng(12.5, '%'), '12.5 %');
  assert.equal(formatEng(3, 'bit'), '3 bit');
  assert.equal(formatEng(0.5, ''), '0.5');
  assert.equal(formatEng(Number.NaN, 'dBFS'), '—');
  // A unit that only contains "dB" later is an ordinary unit.
  assert.equal(formatEng(0.002, 'xdB'), '2 mxdB');
});
