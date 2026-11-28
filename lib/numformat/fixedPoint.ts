import {
  bitsToBytes,
  exactDyadicToDecimal,
  formatShortDecimal,
  parseDecimalRational,
  subtractDecimals,
} from './ieee754';
import type {
  DecodedFixedPoint,
  FixedPointEncodeResult,
  FixedPointPreset,
  FixedPointSpec,
} from './types';

export const FIXED_POINT_PRESETS: FixedPointPreset[] = [
  {
    id: 'q15',
    label: 'Q0.15 / Q1.15',
    altLabel: 'Q15 (16-bit signed)',
    signed: true,
    totalBits: 16,
    fracBits: 15,
    useCase: 'Audio DSP, ARM CMSIS-DSP',
  },
  {
    id: 'q31',
    label: 'Q0.31 / Q1.31',
    altLabel: 'Q31 (32-bit signed)',
    signed: true,
    totalBits: 32,
    fracBits: 31,
    useCase: 'High-precision audio & control',
  },
  {
    id: 'q15_16',
    label: 'Q15.16 / Q16.16',
    altLabel: '32-bit signed',
    signed: true,
    totalBits: 32,
    fracBits: 16,
    useCase: 'Graphics, physics, embedded PID',
  },
  {
    id: 'q7_8',
    label: 'Q7.8 / Q8.8',
    altLabel: '16-bit signed',
    signed: true,
    totalBits: 16,
    fracBits: 8,
    useCase: 'Temperature sensors, retro engines',
  },
  {
    id: 'q3_12',
    label: 'Q3.12 / Q4.12',
    altLabel: '16-bit signed',
    signed: true,
    totalBits: 16,
    fracBits: 12,
    useCase: 'Motor control, ADC scaling',
  },
  {
    id: 'q1_14',
    label: 'Q1.14 / Q2.14',
    altLabel: '16-bit signed',
    signed: true,
    totalBits: 16,
    fracBits: 14,
    useCase: 'IIR filter coefficients [-2, +2)',
  },
  {
    id: 'q0_7',
    label: 'Q0.7 / Q1.7',
    altLabel: 'Q7 (8-bit signed)',
    signed: true,
    totalBits: 8,
    fracBits: 7,
    useCase: 'INT8 quantized ML weights',
  },
  {
    id: 'uq0_16',
    label: 'UQ0.16',
    altLabel: '16-bit unsigned',
    signed: false,
    totalBits: 16,
    fracBits: 16,
    useCase: 'Normalized [0, 1) PWM & colors',
  },
  {
    id: 'uq8_8',
    label: 'UQ8.8',
    altLabel: '16-bit unsigned',
    signed: false,
    totalBits: 16,
    fracBits: 8,
    useCase: 'Positive gains & duty cycles',
  },
  {
    id: 'q31_32',
    label: 'Q31.32 / Q32.32',
    altLabel: '64-bit signed',
    signed: true,
    totalBits: 64,
    fracBits: 32,
    useCase: 'GPS / navigation & NTP timestamps',
  },
];

export function clampFixedSpec(spec: FixedPointSpec): FixedPointSpec {
  const totalBits = Math.max(2, Math.min(64, Math.round(spec.totalBits)));
  const maxFrac = totalBits - (spec.signed ? 1 : 0);
  const fracBits = Math.max(0, Math.min(maxFrac, Math.round(spec.fracBits)));
  return {
    ...spec,
    totalBits,
    fracBits,
  };
}

function getBounds(spec: FixedPointSpec): {
  minRaw: bigint;
  maxRaw: bigint;
  mask: bigint;
} {
  const mask = (1n << BigInt(spec.totalBits)) - 1n;
  if (spec.signed) {
    const half = 1n << BigInt(spec.totalBits - 1);
    return { minRaw: -half, maxRaw: half - 1n, mask };
  }
  return { minRaw: 0n, maxRaw: mask, mask };
}

export function rawSignedToUnsigned(rawSigned: bigint, totalBits: number): bigint {
  const mask = (1n << BigInt(totalBits)) - 1n;
  return rawSigned & mask;
}

export function rawUnsignedToSigned(
  rawUnsigned: bigint,
  totalBits: number,
  signed: boolean,
): bigint {
  const mask = (1n << BigInt(totalBits)) - 1n;
  const clean = rawUnsigned & mask;
  if (!signed) return clean;
  const signBit = 1n << BigInt(totalBits - 1);
  return (clean & signBit) !== 0n ? clean - (1n << BigInt(totalBits)) : clean;
}

export function decodeFixedPointRaw(
  rawSpec: FixedPointSpec,
  rawUnsignedInput: bigint,
): DecodedFixedPoint {
  const spec = clampFixedSpec(rawSpec);
  const { minRaw, maxRaw, mask } = getBounds(spec);
  const rawUnsigned = rawUnsignedInput & mask;
  const rawSigned = rawUnsignedToSigned(rawUnsigned, spec.totalBits, spec.signed);
  const intBits = spec.totalBits - spec.fracBits - (spec.signed ? 1 : 0);

  const sign: 0 | 1 = rawSigned < 0n ? 1 : 0;
  const absRaw = rawSigned < 0n ? -rawSigned : rawSigned;
  const exactDecimal = exactDyadicToDecimal(sign, absRaw, -spec.fracBits);
  const shortDecimal = formatShortDecimal(exactDecimal, Math.min(12, Math.max(6, Math.ceil(spec.totalBits * 0.31))));

  const hexDigits = Math.ceil(spec.totalBits / 4);
  const byteCount = Math.ceil(spec.totalBits / 8);
  const hex = rawUnsigned.toString(16).toUpperCase().padStart(hexDigits, '0');
  const binary = rawUnsigned.toString(2).padStart(spec.totalBits, '0');
  const { bytesBE, bytesLE } = bitsToBytes(rawUnsigned, byteCount);

  const signStr = spec.signed ? binary.slice(0, 1) : '';
  const intStart = spec.signed ? 1 : 0;
  const integerStr = binary.slice(intStart, intStart + intBits);
  const fracStr = binary.slice(intStart + intBits);

  const minVal = exactDyadicToDecimal(minRaw < 0n ? 1 : 0, minRaw < 0n ? -minRaw : minRaw, -spec.fracBits);
  const maxVal = exactDyadicToDecimal(0, maxRaw, -spec.fracBits);
  const resolutionExact = exactDyadicToDecimal(0, 1n, -spec.fracBits);
  const resolutionShort = formatShortDecimal(resolutionExact, 6);

  const tiNotation = spec.signed ? `Q${intBits}.${spec.fracBits}` : `UQ${intBits}.${spec.fracBits}`;
  const armNotation = spec.signed
    ? `Q${intBits + 1}.${spec.fracBits}`
    : `UQ${intBits}.${spec.fracBits}`;

  // Theoretical full-scale sinusoid SQNR = 6.0206 * W + 1.7609 dB
  const sqnrDb = Number((6.0205999 * spec.totalBits + 1.7609126).toFixed(2));

  return {
    spec,
    intBits,
    rawUnsigned,
    rawSigned,
    exactDecimal,
    shortDecimal,
    hex,
    binary,
    binaryGrouped: {
      sign: signStr,
      integer: integerStr,
      fractional: fracStr,
    },
    bytesBE,
    bytesLE,
    minValue: minVal,
    maxValue: maxVal,
    resolutionExact,
    resolutionShort,
    sqnrDb,
    tiNotation,
    armNotation,
  };
}

/**
 * Divide signed numerator `signedNum` by positive denominator `den` with exact rounding mode.
 */
function divideWithRounding(
  signedNum: bigint,
  den: bigint,
  mode: FixedPointSpec['rounding'],
): bigint {
  // JS BigInt `/` truncates towards zero and `%` keeps dividend's sign
  const qTrunc = signedNum / den;
  const rem = signedNum % den;
  if (rem === 0n) return qTrunc;

  const isNeg = signedNum < 0n;
  const absRem = rem < 0n ? -rem : rem;
  const twiceRem = absRem << 1n;

  switch (mode) {
    case 'trunc':
      return qTrunc;
    case 'floor':
      return isNeg ? qTrunc - 1n : qTrunc;
    case 'ceil':
      return isNeg ? qTrunc : qTrunc + 1n;
    case 'nearest-half-up': {
      // Half away from zero (standard DSP/C round())
      if (twiceRem >= den) {
        return isNeg ? qTrunc - 1n : qTrunc + 1n;
      }
      return qTrunc;
    }
    case 'nearest-even': {
      if (twiceRem > den) {
        return isNeg ? qTrunc - 1n : qTrunc + 1n;
      }
      if (twiceRem === den) {
        // Round to even integer
        return (qTrunc & 1n) !== 0n ? (isNeg ? qTrunc - 1n : qTrunc + 1n) : qTrunc;
      }
      return qTrunc;
    }
  }
}

export function encodeDecimalToFixedPoint(
  rawSpec: FixedPointSpec,
  input: string,
): FixedPointEncodeResult {
  const spec = clampFixedSpec(rawSpec);
  const rat = parseDecimalRational(input);
  if (!rat) {
    return {
      decoded: decodeFixedPointRaw(spec, 0n),
      overflowed: false,
      saturated: false,
      wrapped: false,
      quantizationError: null,
      errorLsb: null,
      error: 'Invalid decimal number',
    };
  }

  const scaledNum = (rat.sign === 1 ? -rat.num : rat.num) << BigInt(spec.fracBits);
  const idealRaw = divideWithRounding(scaledNum, rat.den, spec.rounding);

  const { minRaw, maxRaw, mask } = getBounds(spec);
  let overflowed = false;
  let saturated = false;
  let wrapped = false;
  let finalRawSigned = idealRaw;

  if (idealRaw < minRaw || idealRaw > maxRaw) {
    overflowed = true;
    if (spec.overflow === 'saturate') {
      saturated = true;
      finalRawSigned = idealRaw < minRaw ? minRaw : maxRaw;
    } else {
      wrapped = true;
      finalRawSigned = rawUnsignedToSigned(idealRaw & mask, spec.totalBits, spec.signed);
    }
  }

  const rawUnsigned = rawSignedToUnsigned(finalRawSigned, spec.totalBits);
  const decoded = decodeFixedPointRaw(spec, rawUnsigned);
  const quantizationError = subtractDecimals(decoded.exactDecimal, input.trim());

  let errorLsb: number | null = null;
  if (quantizationError !== null) {
    const errNum = Number(quantizationError);
    const lsbNum = Number(decoded.resolutionExact);
    if (Number.isFinite(errNum) && Number.isFinite(lsbNum) && lsbNum > 0) {
      errorLsb = errNum / lsbNum;
    }
  }

  return {
    decoded,
    overflowed,
    saturated,
    wrapped,
    quantizationError,
    errorLsb,
    error: null,
  };
}

export function toggleFixedPointBit(
  spec: FixedPointSpec,
  rawUnsigned: bigint,
  bitIndexFromLsb: number,
): bigint {
  const clamped = clampFixedSpec(spec);
  if (bitIndexFromLsb < 0 || bitIndexFromLsb >= clamped.totalBits) return rawUnsigned;
  const mask = (1n << BigInt(clamped.totalBits)) - 1n;
  return (rawUnsigned ^ (1n << BigInt(bitIndexFromLsb))) & mask;
}

export function parseFixedPointRawInt(
  rawSpec: FixedPointSpec,
  input: string,
): { decoded: DecodedFixedPoint; error: string | null } {
  const spec = clampFixedSpec(rawSpec);
  const cleaned = input.trim().replace(/_/g, '');
  if (!/^[+-]?\d+$/.test(cleaned)) {
    return { decoded: decodeFixedPointRaw(spec, 0n), error: 'Invalid integer value' };
  }
  const val = BigInt(cleaned);
  const { minRaw, maxRaw } = getBounds(spec);
  if (val < minRaw || val > maxRaw) {
    return {
      decoded: decodeFixedPointRaw(spec, rawSignedToUnsigned(val, spec.totalBits)),
      error: `Integer out of range [${minRaw.toString(10)}, ${maxRaw.toString(10)}]`,
    };
  }
  return {
    decoded: decodeFixedPointRaw(spec, rawSignedToUnsigned(val, spec.totalBits)),
    error: null,
  };
}

export function parseFixedPointHex(
  rawSpec: FixedPointSpec,
  hexInput: string,
): { decoded: DecodedFixedPoint; error: string | null } {
  const spec = clampFixedSpec(rawSpec);
  const cleaned = hexInput.trim().replace(/^0[xX]/, '').replace(/[\s_:-]/g, '');
  const hexDigits = Math.ceil(spec.totalBits / 4);
  if (!/^[0-9a-fA-F]+$/.test(cleaned)) {
    return { decoded: decodeFixedPointRaw(spec, 0n), error: 'Invalid hexadecimal characters' };
  }
  if (cleaned.length > hexDigits) {
    return {
      decoded: decodeFixedPointRaw(spec, 0n),
      error: `Expected at most ${hexDigits} hex digits for ${spec.totalBits}-bit format`,
    };
  }
  const val = BigInt(`0x${cleaned}`);
  const mask = (1n << BigInt(spec.totalBits)) - 1n;
  if (val > mask) {
    return {
      decoded: decodeFixedPointRaw(spec, val & mask),
      error: `Value exceeds ${spec.totalBits}-bit width`,
    };
  }
  return { decoded: decodeFixedPointRaw(spec, val), error: null };
}

export function generateFixedPointSnippets(decoded: DecodedFixedPoint): {
  c: string;
  verilog: string;
  python: string;
} {
  const { spec, rawSigned, hex, binary, tiNotation, shortDecimal } = decoded;
  const cWidth =
    spec.totalBits <= 8 ? 8 : spec.totalBits <= 16 ? 16 : spec.totalBits <= 32 ? 32 : 64;
  const cType = `${spec.signed ? '' : 'u'}int${cWidth}_t`;
  const rawSuffix = cWidth === 64 ? (spec.signed ? 'LL' : 'ULL') : '';

  return {
    c: `${cType} raw = ${rawSigned.toString(10)}${rawSuffix}; // 0x${hex} (${tiNotation} ≈ ${shortDecimal})\ndouble value = (double)raw / (double)(1ULL << ${spec.fracBits});`,
    verilog: `localparam ${spec.signed ? 'signed ' : ''}[${spec.totalBits - 1}:0] VAL = ${spec.totalBits}'h${hex}; // ${spec.totalBits}'b${binary}`,
    python: `raw = ${rawSigned.toString(10)}  # 0x${hex} (${tiNotation})\nvalue = raw / (1 << ${spec.fracBits})  # ${shortDecimal}`,
  };
}
