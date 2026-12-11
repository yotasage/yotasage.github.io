// FFT U4a: the one number formatter's rules (lib/fft/format.ts; findings P19 and P7, docs/fft/notes-U4a.md §2).

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DB_DECIMALS,
  NONE,
  fmtBins,
  fmtBytes,
  fmtCount,
  fmtCycles,
  fmtDb,
  fmtField,
  fmtFixed,
  fmtFreqAt,
  fmtInt,
  fmtNumber,
  fmtParams,
  fmtPct,
  fmtSi,
  fmtSig,
  takesPrefix,
  windowShortName,
} from './format';

describe('fmtSi: SI prefixes and significant figures', () => {
  it('writes P19’s examples without padded zeros', () => {
    assert.equal(fmtSi(0.94, 'Vpk'), '940 mVpk');
    assert.equal(fmtSi(-5.96e-7, 'V'), '-596 nV');
    assert.equal(fmtSi(1e6, 'S/s'), '1 MS/s');
    assert.equal(fmtSi(1.25e9, 'S/s'), '1.25 GS/s');
  });
  it('rounds to the asked figures and keeps the ones that carry', () => {
    assert.equal(fmtSi(1000.977, 'Hz', 5), '1.001 kHz');
    assert.equal(fmtSi(1000.977, 'Hz', 6), '1.00098 kHz');
    assert.equal(fmtSi(123456, 'Hz', 4), '123.5 kHz');
    assert.equal(fmtSi(4.2e-12, 's'), '4.2 ps');
    assert.equal(fmtSi(3.6e-3, 's'), '3.6 ms');
  });
  it('moves up a prefix when the rounding reaches 1000', () => {
    assert.equal(fmtSi(0.99996, 'V', 4), '1 V');
    assert.equal(fmtSi(-0.99996, 'V', 4), '-1 V');
    assert.equal(fmtSi(999_999.9, 'S/s', 4), '1 MS/s');
    assert.equal(fmtSi(0.019999, 's', 4), '20 ms');
    assert.equal(fmtSi(999.4, 'Hz', 3), '999 Hz');
  });
  it('writes zero, negative zero and what is not a number', () => {
    assert.equal(fmtSi(0, 'V'), '0 V');
    assert.equal(fmtSi(-0, 'V'), '0 V');
    assert.equal(fmtSi(NaN, 'V'), NONE);
    assert.equal(fmtSi(Infinity, 'Hz'), NONE);
    assert.equal(fmtSi(-Infinity, 'Hz'), NONE);
    assert.equal(fmtSi(-1e-20, 'V'), '-1e-20 V');
  });
  it('gives densities a prefix but not squared units', () => {
    assert.equal(fmtSi(1.234e-8, 'V/√Hz'), '12.34 nV/√Hz');
    assert.equal(fmtSi(2.5e-15, 'V²/Hz'), '2.5e-15 V²/Hz');
    assert.equal(takesPrefix('V²/Hz'), false);
  });
  it('gives the dB family no prefix and fixed decimals', () => {
    assert.equal(fmtSi(-0.5, 'dBFS'), '-0.50 dBFS');
    assert.equal(fmtSi(-120.27, 'dBFS/Hz'), '-120.27 dBFS/Hz');
    assert.equal(fmtSi(-0.0004, 'dBc'), '0.00 dBc');
    for (const u of ['dB', 'dBc', 'dBFS', 'dBV', 'dBm', 'dB re 1 V²', '%', 'bits', 'bins', '']) assert.equal(takesPrefix(u), false, u);
    for (const u of ['V', 'Hz', 's', 'W', 'S/s', 'Vpk', 'V rms', 'J/step', 'B']) assert.equal(takesPrefix(u), true, u);
  });
  it('is locale-free', () => {
    const was = Number.prototype.toLocaleString;
    try {
      // A page in Norwegian must not give "940,5 mV": nothing here reads the locale.
      Number.prototype.toLocaleString = function () {
        throw new Error('toLocaleString called');
      };
      assert.equal(fmtSi(0.9405, 'V'), '940.5 mV');
      assert.equal(fmtInt(1048576), '1 048 576');
      assert.equal(fmtPct(12.345), '12.3 %');
    } finally {
      Number.prototype.toLocaleString = was;
    }
  });
});

describe('fmtSig, fmtPct, fmtBins: significant figures for ratios and percentages', () => {
  it('drops padded zeros', () => {
    assert.equal(fmtSig(1752.6612, 6), '1752.66');
    assert.equal(fmtSig(1.5, 4), '1.5');
    assert.equal(fmtSig(2.00440, 4), '2.004');
    assert.equal(fmtSig(-3, 4), '-3');
    assert.equal(fmtSig(-0.00001, 2), '-1e-5');
    assert.equal(fmtSig(2.345e12, 3), '2.35e12');
    assert.equal(fmtSig(0, 3), '0');
    assert.equal(fmtSig(-0, 3), '0');
    assert.equal(fmtSig(NaN), NONE);
  });
  it('writes percentages to three figures', () => {
    assert.equal(fmtPct(0.012244), '0.0122 %');
    assert.equal(fmtPct(0), '0 %');
    assert.equal(fmtPct(100), '100 %');
    assert.equal(fmtPct(-0.5), '-0.5 %');
    assert.equal(fmtPct(Infinity), NONE);
  });
  it('writes widths in bins to four figures', () => {
    assert.equal(fmtBins(1.5), '1.5');
    assert.equal(fmtBins(2.00440), '2.004');
    assert.equal(fmtBins(1), '1');
  });
});

describe('fmtDb: fixed decimals by kind', () => {
  it('keeps the kind’s decimals, with and without a unit', () => {
    assert.equal(fmtDb(-0.5, DB_DECIMALS.level, 'dBFS'), '-0.50 dBFS');
    assert.equal(fmtDb(96.0, DB_DECIMALS.level), '96.00 dB');
    assert.equal(fmtDb(-120.27, DB_DECIMALS.note, ''), '-120.3');
    assert.equal(fmtDb(-0.04, DB_DECIMALS.note, 'dBc'), '0.0 dBc');
    assert.equal(fmtDb(NaN), NONE);
    assert.equal(fmtDb(-Infinity, 2, 'dBc'), NONE);
  });
});

describe('fmtInt, fmtCount, fmtCycles, fmtNumber: counts as integers', () => {
  it('groups by three from five digits on', () => {
    assert.equal(fmtInt(1024), '1024');
    assert.equal(fmtInt(65536), '65 536');
    assert.equal(fmtInt(1048576), '1 048 576');
    assert.equal(fmtInt(-12345), '-12 345');
    assert.equal(fmtInt(0), '0');
    assert.equal(fmtInt(1752.6), '1753');
    assert.equal(fmtInt(NaN), NONE);
  });
  it('writes the cycles whole when coherent, else to six figures (P19: no "1753.0000 coherent")', () => {
    assert.equal(fmtCycles(1753, true), '1753');
    assert.equal(fmtCycles(1752.9999999, true), '1753');
    assert.equal(fmtCycles(1752.6612, false), '1752.66');
    assert.equal(fmtCycles(12.34, false), '12.34');
  });
  it('writes counts in words and numbers in sentences', () => {
    assert.equal(fmtCount(4800), '4800');
    assert.equal(fmtCount(12800), '12 800');
    assert.equal(fmtCount(2.1e6), '2.1 M');
    assert.equal(fmtNumber(65536), '65 536');
    assert.equal(fmtNumber(0.123456789), '0.123457');
    assert.deepEqual(fmtParams({ count: 12345, pct: 0.25, name: 'A0' }), { count: '12 345', pct: '0.25', name: 'A0' });
    assert.equal(fmtParams(undefined), undefined);
  });
  it('writes bytes with three figures', () => {
    assert.equal(fmtBytes(1e8), '100 MB');
    assert.equal(fmtBytes(40_000_000), '40 MB');
    assert.equal(fmtBytes(512), '512 B');
  });
});

describe('fields, fixed decimals and frequencies at a bin', () => {
  it('writes a field’s number so that it reads back', () => {
    assert.equal(fmtField(38), '38');
    assert.equal(fmtField(0.1 + 0.2), '0.3');
    assert.equal(fmtField(null), '');
    assert.equal(fmtField(NaN), '');
    assert.equal(fmtFixed(19.137, 1), '19.1');
    assert.equal(fmtFixed(-0.01, 1), '0.0');
  });
  it('gives a frequency enough figures to tell neighbouring bins apart', () => {
    assert.equal(fmtFreqAt(1000, 1), '1 kHz');
    assert.equal(fmtFreqAt(62_500_015.26, 15.26), '62.500015 MHz');
    assert.equal(fmtFreqAt(62_500_030.52, 15.26), '62.500031 MHz');
  });
});

describe('windowShortName: one name per window (P7)', () => {
  it('drops the bracketed alias and adds Kaiser’s β', () => {
    assert.equal(windowShortName('rectangular', null), 'Rectangular');
    assert.equal(windowShortName('blackman-harris', null), '4-term Blackman–Harris');
    assert.equal(windowShortName('kaiser', 19.137), 'Kaiser β 19.1');
    assert.equal(windowShortName('kaiser', 18.95), 'Kaiser β 18.9');
    assert.equal(windowShortName('kaiser', 38), 'Kaiser β 38');
    assert.equal(windowShortName('unknown-kind', null), 'unknown-kind');
  });
});
