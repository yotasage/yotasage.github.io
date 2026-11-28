import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeFloatBits,
  encodeDecimalToFloat,
  getSpecialFloatBits,
  parseFloatBinary,
  parseFloatHex,
  stepFloatBits,
  toggleFloatBit,
} from './ieee754';
import {
  decodeFixedPointRaw,
  encodeDecimalToFixedPoint,
  parseFixedPointHex,
  parseFixedPointRawInt,
  toggleFixedPointBit,
} from './fixedPoint';
import type { FixedPointSpec } from './types';

describe('IEEE-754 float inspector engine', () => {
  it('encodes and decodes classic FP32 bit vectors accurately', () => {
    const pi = encodeDecimalToFloat('fp32', '3.14159265');
    assert.equal(pi.error, null);
    assert.equal(pi.decoded.hex, '40490FDB');
    assert.equal(pi.decoded.sign, 0);
    assert.equal(pi.decoded.unbiasedExp, 1);
    assert.deepEqual(pi.decoded.bytesBE, ['40', '49', '0F', 'DB']);
    assert.deepEqual(pi.decoded.bytesLE, ['DB', '0F', '49', '40']);

    const tenth = encodeDecimalToFloat('fp32', '0.1');
    assert.equal(tenth.decoded.hex, '3DCCCCCD');
    assert.equal(tenth.decoded.exactDecimal, '0.100000001490116119384765625');
    assert.equal(tenth.quantizationError, '0.000000001490116119384765625');

    const negZero = encodeDecimalToFloat('fp32', '-0');
    assert.equal(negZero.decoded.hex, '80000000');
    assert.equal(negZero.decoded.category, 'zero');
    assert.equal(negZero.decoded.exactDecimal, '-0');
  });

  it('computes exact FP64 decimal expansion for 0.1 without JS float64 truncation', () => {
    const res = encodeDecimalToFloat('fp64', '0.1');
    assert.equal(res.decoded.hex, '3FB999999999999A');
    assert.equal(
      res.decoded.exactDecimal,
      '0.1000000000000000055511151231257827021181583404541015625',
    );
  });

  it('handles FP16, BF16, FP8 E4M3FN, and FP8 E5M2 boundaries and special values', () => {
    // FP16: 1.0 = 0x3C00, max finite = 65504 (0x7BFF), min subnormal = 2^-24 (0x0001)
    assert.equal(encodeDecimalToFloat('fp16', '1').decoded.hex, '3C00');
    assert.equal(encodeDecimalToFloat('fp16', '65504').decoded.hex, '7BFF');
    const fp16MinSub = decodeFloatBits('fp16', 0x0001n);
    assert.equal(fp16MinSub.category, 'subnormal');
    assert.equal(fp16MinSub.exactDecimal, '0.000000059604644775390625');

    // BF16: 1.0 = 0x3F80, -2.0 = 0xC000
    assert.equal(encodeDecimalToFloat('bf16', '1').decoded.hex, '3F80');
    assert.equal(encodeDecimalToFloat('bf16', '-2').decoded.hex, 'C000');

    // FP8 E4M3FN: no Infinity, max finite = 448 (0x7E), NaN = 0x7F
    const e4m3Max = encodeDecimalToFloat('fp8-e4m3', '448');
    assert.equal(e4m3Max.decoded.hex, '7E');
    assert.equal(e4m3Max.decoded.exactDecimal, '448');
    assert.equal(e4m3Max.overflowed, false);

    const e4m3Overflow = encodeDecimalToFloat('fp8-e4m3', '1000');
    assert.equal(e4m3Overflow.decoded.hex, '7E');
    assert.equal(e4m3Overflow.overflowed, true);

    const e4m3NaN = decodeFloatBits('fp8-e4m3', 0x7fn);
    assert.equal(e4m3NaN.category, 'nan');

    // FP8 E5M2: max finite = 57344 (0x7B), +Inf = 0x7C
    assert.equal(encodeDecimalToFloat('fp8-e5m2', '57344').decoded.hex, '7B');
    assert.equal(encodeDecimalToFloat('fp8-e5m2', '+Inf').decoded.hex, '7C');
  });

  it('supports bit flipping, hex/binary parsing, and nextUp/nextDown stepping', () => {
    const one = getSpecialFloatBits('fp32', 'one')!;
    const negOne = toggleFloatBit('fp32', one, 31);
    assert.equal(decodeFloatBits('fp32', negOne).exactDecimal, '-1');

    const up = stepFloatBits('fp32', one, 1)!;
    assert.equal(decodeFloatBits('fp32', up).hex, '3F800001');
    const down = stepFloatBits('fp32', 0n, -1)!;
    assert.equal(decodeFloatBits('fp32', down).hex, '80000001');

    const parsedHex = parseFloatHex('fp32', '0xC228_0000');
    assert.equal(parsedHex.error, null);
    assert.equal(parsedHex.decoded.exactDecimal, '-42');

    const parsedBin = parseFloatBinary('fp16', '0 01111 0000000000');
    assert.equal(parsedBin.error, null);
    assert.equal(parsedBin.decoded.exactDecimal, '1');
  });
});

describe('Fixed-point Q-format engine', () => {
  const q15: FixedPointSpec = {
    signed: true,
    totalBits: 16,
    fracBits: 15,
    rounding: 'nearest-even',
    overflow: 'saturate',
  };

  it('encodes and decodes Q0.15 / Q1.15 accurately with saturation and wrap', () => {
    const half = encodeDecimalToFixedPoint(q15, '0.5');
    assert.equal(half.error, null);
    assert.equal(half.decoded.rawSigned, 16384n);
    assert.equal(half.decoded.hex, '4000');
    assert.equal(half.decoded.exactDecimal, '0.5');
    assert.equal(half.decoded.tiNotation, 'Q0.15');
    assert.equal(half.decoded.armNotation, 'Q1.15');

    const negOne = encodeDecimalToFixedPoint(q15, '-1');
    assert.equal(negOne.decoded.rawSigned, -32768n);
    assert.equal(negOne.decoded.hex, '8000');
    assert.equal(negOne.overflowed, false);

    // +1.0 overflows Q0.15 -> saturates to 0x7FFF = 32767/32768
    const sat = encodeDecimalToFixedPoint(q15, '1.0');
    assert.equal(sat.overflowed, true);
    assert.equal(sat.saturated, true);
    assert.equal(sat.decoded.hex, '7FFF');
    assert.equal(sat.decoded.rawSigned, 32767n);

    // Wrap mode wraps +1.0 (raw 32768) to -1.0 (0x8000)
    const wrapped = encodeDecimalToFixedPoint({ ...q15, overflow: 'wrap' }, '1.0');
    assert.equal(wrapped.overflowed, true);
    assert.equal(wrapped.wrapped, true);
    assert.equal(wrapped.decoded.hex, '8000');
    assert.equal(wrapped.decoded.exactDecimal, '-1');
  });

  it('honors all five rounding modes at exact halfway points', () => {
    // Q3.0 (integer, fracBits = 0) at 2.5 and -2.5
    const base: FixedPointSpec = {
      signed: true,
      totalBits: 8,
      fracBits: 0,
      rounding: 'nearest-even',
      overflow: 'saturate',
    };
    assert.equal(encodeDecimalToFixedPoint({ ...base, rounding: 'nearest-even' }, '2.5').decoded.rawSigned, 2n);
    assert.equal(encodeDecimalToFixedPoint({ ...base, rounding: 'nearest-even' }, '3.5').decoded.rawSigned, 4n);
    assert.equal(encodeDecimalToFixedPoint({ ...base, rounding: 'nearest-half-up' }, '2.5').decoded.rawSigned, 3n);
    assert.equal(encodeDecimalToFixedPoint({ ...base, rounding: 'nearest-half-up' }, '-2.5').decoded.rawSigned, -3n);
    assert.equal(encodeDecimalToFixedPoint({ ...base, rounding: 'floor' }, '-2.1').decoded.rawSigned, -3n);
    assert.equal(encodeDecimalToFixedPoint({ ...base, rounding: 'trunc' }, '-2.9').decoded.rawSigned, -2n);
    assert.equal(encodeDecimalToFixedPoint({ ...base, rounding: 'ceil' }, '2.1').decoded.rawSigned, 3n);
  });

  it('supports 64-bit Q31.32 without float64 precision loss, plus bit toggles and hex/raw parsing', () => {
    const q31_32: FixedPointSpec = {
      signed: true,
      totalBits: 64,
      fracBits: 32,
      rounding: 'nearest-even',
      overflow: 'saturate',
    };
    const decoded = decodeFixedPointRaw(q31_32, (1n << 32n) | 1n); // 1 + 2^-32
    assert.equal(decoded.exactDecimal, '1.00000000023283064365386962890625');

    const flipped = toggleFixedPointBit(q15, 0x0000n, 15);
    assert.equal(decodeFixedPointRaw(q15, flipped).exactDecimal, '-1');

    const fromRaw = parseFixedPointRawInt(q15, '-16384');
    assert.equal(fromRaw.error, null);
    assert.equal(fromRaw.decoded.exactDecimal, '-0.5');

    const fromHex = parseFixedPointHex(q15, '0xC000');
    assert.equal(fromHex.error, null);
    assert.equal(fromHex.decoded.exactDecimal, '-0.5');
  });
});
