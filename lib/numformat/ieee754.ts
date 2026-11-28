import type {
  DecodedFloat,
  FloatCategory,
  FloatFormatId,
  FloatFormatSpec,
  FloatParseResult,
} from './types';

export const FLOAT_FORMATS: Record<FloatFormatId, FloatFormatSpec> = {
  fp64: {
    id: 'fp64',
    shortLabel: 'FP64',
    name: 'Binary64 (double)',
    standard: 'IEEE 754-2008',
    totalBits: 64,
    expBits: 11,
    mantBits: 52,
    bias: 1023,
    hasInfinity: true,
    hexDigits: 16,
    byteCount: 8,
  },
  fp32: {
    id: 'fp32',
    shortLabel: 'FP32',
    name: 'Binary32 (float)',
    standard: 'IEEE 754-2008',
    totalBits: 32,
    expBits: 8,
    mantBits: 23,
    bias: 127,
    hasInfinity: true,
    hexDigits: 8,
    byteCount: 4,
  },
  fp16: {
    id: 'fp16',
    shortLabel: 'FP16',
    name: 'Binary16 (half)',
    standard: 'IEEE 754-2008',
    totalBits: 16,
    expBits: 5,
    mantBits: 10,
    bias: 15,
    hasInfinity: true,
    hexDigits: 4,
    byteCount: 2,
  },
  bf16: {
    id: 'bf16',
    shortLabel: 'BF16',
    name: 'bfloat16 (brain float)',
    standard: 'Google / IEEE P3109',
    totalBits: 16,
    expBits: 8,
    mantBits: 7,
    bias: 127,
    hasInfinity: true,
    hexDigits: 4,
    byteCount: 2,
  },
  'fp8-e4m3': {
    id: 'fp8-e4m3',
    shortLabel: 'FP8 E4M3',
    name: 'FP8 E4M3FN',
    standard: 'OCP FP8 v1.0 (no Inf)',
    totalBits: 8,
    expBits: 4,
    mantBits: 3,
    bias: 7,
    hasInfinity: false,
    hexDigits: 2,
    byteCount: 1,
  },
  'fp8-e5m2': {
    id: 'fp8-e5m2',
    shortLabel: 'FP8 E5M2',
    name: 'FP8 E5M2',
    standard: 'OCP FP8 v1.0',
    totalBits: 8,
    expBits: 5,
    mantBits: 2,
    bias: 15,
    hasInfinity: true,
    hexDigits: 2,
    byteCount: 1,
  },
};

export const FLOAT_FORMAT_ORDER: FloatFormatId[] = [
  'fp32',
  'fp64',
  'fp16',
  'bf16',
  'fp8-e4m3',
  'fp8-e5m2',
];

function maskBits(width: number): bigint {
  return (1n << BigInt(width)) - 1n;
}

function bitLength(n: bigint): number {
  if (n <= 0n) return 0;
  return n.toString(2).length;
}

/**
 * Exact base-10 string of (-1)^sign * mantissa * 2^exp2, where mantissa >= 0.
 */
export function exactDyadicToDecimal(
  sign: 0 | 1,
  mantissa: bigint,
  exp2: number,
): string {
  if (mantissa === 0n) {
    return sign === 1 ? '-0' : '0';
  }
  const prefix = sign === 1 ? '-' : '';
  let m = mantissa;
  let e = exp2;

  // Strip trailing factors of 2 from mantissa when exp2 < 0 to minimize power of 5
  while (e < 0 && (m & 1n) === 0n) {
    m >>= 1n;
    e += 1;
  }

  if (e >= 0) {
    return prefix + (m << BigInt(e)).toString(10);
  }

  const k = -e;
  const scaled = m * (5n ** BigInt(k));
  const digits = scaled.toString(10);
  if (digits.length <= k) {
    const frac = '0'.repeat(k - digits.length) + digits;
    const trimmed = frac.replace(/0+$/, '');
    return `${prefix}0.${trimmed || '0'}`;
  }
  const intPart = digits.slice(0, digits.length - k);
  const fracPart = digits.slice(digits.length - k).replace(/0+$/, '');
  return fracPart.length > 0 ? `${prefix}${intPart}.${fracPart}` : `${prefix}${intPart}`;
}

/**
 * Produce a concise decimal representation from an exact decimal string.
 */
export function formatShortDecimal(exact: string, sigDigits: number): string {
  if (
    exact === '0' ||
    exact === '-0' ||
    exact === '+Infinity' ||
    exact === '-Infinity' ||
    exact === 'NaN'
  ) {
    return exact;
  }
  const neg = exact.startsWith('-');
  const absStr = neg ? exact.slice(1) : exact;
  const num = Number(absStr);
  if (Number.isFinite(num) && num !== 0) {
    // If exact string is already concise and clean, keep it directly
    if (absStr.length <= sigDigits + 3 && !absStr.includes('e')) {
      return exact;
    }
    const precision = Math.min(Math.max(sigDigits, 3), 17);
    const formatted =
      num >= 1e-4 && num < 1e9
        ? Number(num.toPrecision(precision)).toString()
        : num.toExponential(Math.min(precision - 1, 10));
    return neg ? `-${formatted}` : formatted;
  }
  // Fallback for huge or tiny numbers outside JS double (none in FP64, safe guard)
  const dotIdx = absStr.indexOf('.');
  if (dotIdx === -1) {
    const exp = absStr.length - 1;
    const lead = `${absStr[0]}.${absStr.slice(1, Math.min(absStr.length, sigDigits))}`;
    return `${neg ? '-' : ''}${lead.replace(/\.?0+$/, '')}e+${exp}`;
  }
  const firstNonZero = absStr.slice(dotIdx + 1).search(/[1-9]/);
  if (firstNonZero >= 0) {
    const sig = absStr.slice(dotIdx + 1 + firstNonZero, dotIdx + 1 + firstNonZero + sigDigits);
    const lead = `${sig[0]}${sig.length > 1 ? '.' + sig.slice(1) : ''}`;
    return `${neg ? '-' : ''}${lead.replace(/\.?0+$/, '')}e-${firstNonZero + 1}`;
  }
  return exact;
}

export function bitsToBytes(bits: bigint, byteCount: number): {
  bytesBE: string[];
  bytesLE: string[];
} {
  const bytesBE: string[] = [];
  for (let i = byteCount - 1; i >= 0; i -= 1) {
    const b = Number((bits >> BigInt(i * 8)) & 0xffn);
    bytesBE.push(b.toString(16).toUpperCase().padStart(2, '0'));
  }
  const bytesLE = [...bytesBE].reverse();
  return { bytesBE, bytesLE };
}

export function getSpecialFloatBits(
  formatId: FloatFormatId,
  kind:
    | 'zero'
    | 'negZero'
    | 'one'
    | 'negOne'
    | 'minSubnormal'
    | 'minNormal'
    | 'maxFinite'
    | 'posInf'
    | 'negInf'
    | 'qNaN'
    | 'sNaN',
): bigint | null {
  const spec = FLOAT_FORMATS[formatId];
  const signShift = BigInt(spec.totalBits - 1);
  const mantShift = BigInt(spec.mantBits);
  const maxExp = maskBits(spec.expBits);
  const maxMant = maskBits(spec.mantBits);

  switch (kind) {
    case 'zero':
      return 0n;
    case 'negZero':
      return 1n << signShift;
    case 'one':
      return BigInt(spec.bias) << mantShift;
    case 'negOne':
      return (1n << signShift) | (BigInt(spec.bias) << mantShift);
    case 'minSubnormal':
      return 1n;
    case 'minNormal':
      return 1n << mantShift;
    case 'maxFinite':
      if (!spec.hasInfinity) {
        // OCP FP8 E4M3FN: exp = all 1s, mant = all 1s - 1
        return (maxExp << mantShift) | (maxMant - 1n);
      }
      return ((maxExp - 1n) << mantShift) | maxMant;
    case 'posInf':
      return spec.hasInfinity ? maxExp << mantShift : null;
    case 'negInf':
      return spec.hasInfinity ? (1n << signShift) | (maxExp << mantShift) : null;
    case 'qNaN':
      if (!spec.hasInfinity) {
        return (maxExp << mantShift) | maxMant;
      }
      return (maxExp << mantShift) | (1n << BigInt(spec.mantBits - 1));
    case 'sNaN':
      if (!spec.hasInfinity) {
        return (maxExp << mantShift) | maxMant;
      }
      return (maxExp << mantShift) | 1n;
  }
}

function isNaNBits(spec: FloatFormatSpec, bits: bigint): boolean {
  const maxExp = maskBits(spec.expBits);
  const maxMant = maskBits(spec.mantBits);
  const exp = (bits >> BigInt(spec.mantBits)) & maxExp;
  const mant = bits & maxMant;
  if (!spec.hasInfinity) {
    return exp === maxExp && mant === maxMant;
  }
  return exp === maxExp && mant !== 0n;
}

function isInfBits(spec: FloatFormatSpec, bits: bigint): boolean {
  if (!spec.hasInfinity) return false;
  const maxExp = maskBits(spec.expBits);
  const maxMant = maskBits(spec.mantBits);
  const exp = (bits >> BigInt(spec.mantBits)) & maxExp;
  const mant = bits & maxMant;
  return exp === maxExp && mant === 0n;
}

export function stepFloatBits(
  formatId: FloatFormatId,
  bits: bigint,
  direction: 1 | -1,
): bigint | null {
  const spec = FLOAT_FORMATS[formatId];
  const totalMask = maskBits(spec.totalBits);
  const clean = bits & totalMask;
  if (isNaNBits(spec, clean)) return null;

  const signMask = 1n << BigInt(spec.totalBits - 1);
  const magMask = signMask - 1n;
  const sign = (clean & signMask) !== 0n ? 1 : 0;
  const mag = clean & magMask;
  const maxFinite = getSpecialFloatBits(formatId, 'maxFinite')!;

  if (mag === 0n) {
    // Stepping from +0 or -0 goes to +minSubnormal or -minSubnormal
    return direction === 1 ? 1n : signMask | 1n;
  }

  if (isInfBits(spec, clean)) {
    if (sign === 0 && direction === 1) return clean; // stay +Inf
    if (sign === 1 && direction === -1) return clean; // stay -Inf
    return sign === 0 ? maxFinite : signMask | maxFinite;
  }

  const movingAwayFromZero = (sign === 0 && direction === 1) || (sign === 1 && direction === -1);
  if (movingAwayFromZero) {
    if (mag === maxFinite) {
      if (spec.hasInfinity) {
        return getSpecialFloatBits(formatId, sign === 0 ? 'posInf' : 'negInf');
      }
      return null; // E4M3FN has no Infinity above maxFinite
    }
    return (sign === 1 ? signMask : 0n) | (mag + 1n);
  }
  // Moving towards zero
  const nextMag = mag - 1n;
  if (nextMag === 0n) {
    return sign === 1 ? signMask : 0n;
  }
  return (sign === 1 ? signMask : 0n) | nextMag;
}

export function decodeFloatBits(formatId: FloatFormatId, rawBits: bigint): DecodedFloat {
  const spec = FLOAT_FORMATS[formatId];
  const bits = rawBits & maskBits(spec.totalBits);
  const sign: 0 | 1 = ((bits >> BigInt(spec.totalBits - 1)) & 1n) === 1n ? 1 : 0;
  const maxExp = maskBits(spec.expBits);
  const maxMant = maskBits(spec.mantBits);
  const expBitsRaw = (bits >> BigInt(spec.mantBits)) & maxExp;
  const mantBitsRaw = bits & maxMant;

  let category: FloatCategory;
  let unbiasedExp: number | null = null;
  let isQuietNaN = false;
  let nanPayload: bigint | null = null;
  let exactDecimal: string;
  let ulpExact: string | null = null;
  let ulpShort: string | null = null;
  let implicitBit: 0 | 1 | null = null;
  let significandFraction: string | null = null;

  const shortSigDigits =
    spec.id === 'fp64' ? 16 : spec.id === 'fp32' ? 8 : spec.id === 'fp16' ? 5 : 4;

  if (expBitsRaw === 0n && mantBitsRaw === 0n) {
    category = 'zero';
    exactDecimal = sign === 1 ? '-0' : '0';
    implicitBit = 0;
    const minSubExp = 1 - spec.bias - spec.mantBits;
    ulpExact = exactDyadicToDecimal(0, 1n, minSubExp);
    ulpShort = formatShortDecimal(ulpExact, 6);
  } else if (expBitsRaw === 0n) {
    category = 'subnormal';
    unbiasedExp = 1 - spec.bias;
    implicitBit = 0;
    const exp2 = unbiasedExp - spec.mantBits;
    exactDecimal = exactDyadicToDecimal(sign, mantBitsRaw, exp2);
    ulpExact = exactDyadicToDecimal(0, 1n, exp2);
    ulpShort = formatShortDecimal(ulpExact, 6);
    significandFraction = `${mantBitsRaw.toString(10)} / ${(1n << BigInt(spec.mantBits)).toString(10)}`;
  } else if (isNaNBits(spec, bits)) {
    category = 'nan';
    exactDecimal = 'NaN';
    const quietMask = 1n << BigInt(spec.mantBits - 1);
    isQuietNaN = !spec.hasInfinity || (mantBitsRaw & quietMask) !== 0n;
    nanPayload = mantBitsRaw;
  } else if (isInfBits(spec, bits)) {
    category = 'infinity';
    exactDecimal = sign === 1 ? '-Infinity' : '+Infinity';
  } else {
    category = 'normal';
    unbiasedExp = Number(expBitsRaw) - spec.bias;
    implicitBit = 1;
    const fullMant = (1n << BigInt(spec.mantBits)) | mantBitsRaw;
    const exp2 = unbiasedExp - spec.mantBits;
    exactDecimal = exactDyadicToDecimal(sign, fullMant, exp2);
    ulpExact = exactDyadicToDecimal(0, 1n, exp2);
    ulpShort = formatShortDecimal(ulpExact, 6);
    significandFraction = `1 + ${mantBitsRaw.toString(10)} / ${(1n << BigInt(spec.mantBits)).toString(10)}`;
  }

  const binary = bits.toString(2).padStart(spec.totalBits, '0');
  const hex = bits.toString(16).toUpperCase().padStart(spec.hexDigits, '0');
  const { bytesBE, bytesLE } = bitsToBytes(bits, spec.byteCount);

  return {
    format: spec,
    bits,
    sign,
    expBitsRaw,
    mantBitsRaw,
    unbiasedExp,
    category,
    isQuietNaN,
    nanPayload,
    exactDecimal,
    shortDecimal: formatShortDecimal(exactDecimal, shortSigDigits),
    hex,
    binary,
    binaryGrouped: {
      sign: binary.slice(0, 1),
      exponent: binary.slice(1, 1 + spec.expBits),
      mantissa: binary.slice(1 + spec.expBits),
    },
    bytesBE,
    bytesLE,
    ulpExact,
    ulpShort,
    nextUpBits: stepFloatBits(formatId, bits, 1),
    nextDownBits: stepFloatBits(formatId, bits, -1),
    implicitBit,
    significandFraction,
  };
}

export function toggleFloatBit(
  formatId: FloatFormatId,
  bits: bigint,
  bitIndexFromLsb: number,
): bigint {
  const spec = FLOAT_FORMATS[formatId];
  if (bitIndexFromLsb < 0 || bitIndexFromLsb >= spec.totalBits) return bits;
  return (bits ^ (1n << BigInt(bitIndexFromLsb))) & maskBits(spec.totalBits);
}

/**
 * Parse a decimal string into exact signed rational (-1)^sign * num / den (num >= 0, den > 0).
 */
export function parseDecimalRational(raw: string): {
  sign: 0 | 1;
  num: bigint;
  den: bigint;
} | null {
  const s = raw.trim().replace(/_/g, '');
  const m = /^([+-])?(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/.exec(s);
  if (!m) return null;
  const sign: 0 | 1 = m[1] === '-' ? 1 : 0;
  const intPart = m[2] ?? '';
  const fracPart = m[3] ?? m[4] ?? '';
  const exp10 = m[5] ? Number.parseInt(m[5], 10) : 0;
  if (!Number.isFinite(exp10) || Math.abs(exp10) > 2000) return null;

  const digits = (intPart + fracPart).replace(/^0+/, '');
  if (digits.length === 0) {
    return { sign, num: 0n, den: 1n };
  }
  const totalExp10 = exp10 - fracPart.length;
  if (totalExp10 >= 0) {
    return { sign, num: BigInt(digits) * (10n ** BigInt(totalExp10)), den: 1n };
  }
  return { sign, num: BigInt(digits), den: 10n ** BigInt(-totalExp10) };
}

/**
 * Compute exact decimal difference (a - b) between two finite decimal strings.
 */
export function subtractDecimals(aStr: string, bStr: string): string | null {
  const a = parseDecimalRational(aStr);
  const b = parseDecimalRational(bStr);
  if (!a || !b) return null;

  // Both denominators are powers of 10, so max(a.den, b.den) is the common denominator
  const commonDen = a.den >= b.den ? a.den : b.den;
  const aScaled = (a.sign === 1 ? -a.num : a.num) * (commonDen / a.den);
  const bScaled = (b.sign === 1 ? -b.num : b.num) * (commonDen / b.den);
  const diff = aScaled - bScaled;
  if (diff === 0n) return '0';

  const neg = diff < 0n;
  const absDiff = neg ? -diff : diff;
  const scaleDigits = commonDen.toString(10).length - 1;
  if (scaleDigits === 0) {
    return (neg ? '-' : '') + absDiff.toString(10);
  }
  const s = absDiff.toString(10);
  if (s.length <= scaleDigits) {
    const frac = ('0'.repeat(scaleDigits - s.length) + s).replace(/0+$/, '');
    return `${neg ? '-' : ''}0.${frac || '0'}`;
  }
  const intPart = s.slice(0, s.length - scaleDigits);
  const fracPart = s.slice(s.length - scaleDigits).replace(/0+$/, '');
  return fracPart ? `${neg ? '-' : ''}${intPart}.${fracPart}` : `${neg ? '-' : ''}${intPart}`;
}

/**
 * Encode a decimal string (or Inf/NaN/pi/e) into exact IEEE-754 / OCP FP8 bits using BigInt rounding.
 */
export function encodeDecimalToFloat(
  formatId: FloatFormatId,
  input: string,
): FloatParseResult {
  const spec = FLOAT_FORMATS[formatId];
  const trimmed = input.trim();
  const lower = trimmed.toLowerCase().replace(/_/g, '');

  if (lower === 'nan' || lower === '+nan' || lower === 'qnan') {
    const bits = getSpecialFloatBits(formatId, 'qNaN')!;
    return {
      bits,
      decoded: decodeFloatBits(formatId, bits),
      quantizationError: null,
      relativeErrorPct: null,
      overflowed: false,
      underflowed: false,
      error: null,
    };
  }
  if (lower === '-nan') {
    const bits =
      getSpecialFloatBits(formatId, 'qNaN')! | (1n << BigInt(spec.totalBits - 1));
    return {
      bits,
      decoded: decodeFloatBits(formatId, bits),
      quantizationError: null,
      relativeErrorPct: null,
      overflowed: false,
      underflowed: false,
      error: null,
    };
  }
  if (lower === 'snan') {
    const bits = getSpecialFloatBits(formatId, 'sNaN')!;
    return {
      bits,
      decoded: decodeFloatBits(formatId, bits),
      quantizationError: null,
      relativeErrorPct: null,
      overflowed: false,
      underflowed: false,
      error: null,
    };
  }
  if (lower === 'inf' || lower === '+inf' || lower === 'infinity' || lower === '+infinity') {
    const infBits = getSpecialFloatBits(formatId, 'posInf');
    if (infBits === null) {
      const maxBits = getSpecialFloatBits(formatId, 'maxFinite')!;
      return {
        bits: maxBits,
        decoded: decodeFloatBits(formatId, maxBits),
        quantizationError: null,
        relativeErrorPct: null,
        overflowed: true,
        underflowed: false,
        error: null,
      };
    }
    return {
      bits: infBits,
      decoded: decodeFloatBits(formatId, infBits),
      quantizationError: null,
      relativeErrorPct: null,
      overflowed: false,
      underflowed: false,
      error: null,
    };
  }
  if (lower === '-inf' || lower === '-infinity') {
    const infBits = getSpecialFloatBits(formatId, 'negInf');
    if (infBits === null) {
      const maxBits =
        getSpecialFloatBits(formatId, 'maxFinite')! | (1n << BigInt(spec.totalBits - 1));
      return {
        bits: maxBits,
        decoded: decodeFloatBits(formatId, maxBits),
        quantizationError: null,
        relativeErrorPct: null,
        overflowed: true,
        underflowed: false,
        error: null,
      };
    }
    return {
      bits: infBits,
      decoded: decodeFloatBits(formatId, infBits),
      quantizationError: null,
      relativeErrorPct: null,
      overflowed: false,
      underflowed: false,
      error: null,
    };
  }

  let normalizedInput = trimmed;
  if (lower === 'pi' || lower === 'π') {
    normalizedInput = '3.1415926535897932384626433832795';
  } else if (lower === '-pi' || lower === '-π') {
    normalizedInput = '-3.1415926535897932384626433832795';
  } else if (lower === 'e') {
    normalizedInput = '2.7182818284590452353602874713527';
  }

  const rat = parseDecimalRational(normalizedInput);
  if (!rat) {
    const fallback = decodeFloatBits(formatId, 0n);
    return {
      bits: 0n,
      decoded: fallback,
      quantizationError: null,
      relativeErrorPct: null,
      overflowed: false,
      underflowed: false,
      error: 'Invalid decimal value',
    };
  }

  const signShift = BigInt(spec.totalBits - 1);
  const signBit = rat.sign === 1 ? 1n << signShift : 0n;

  if (rat.num === 0n) {
    return {
      bits: signBit,
      decoded: decodeFloatBits(formatId, signBit),
      quantizationError: '0',
      relativeErrorPct: null,
      overflowed: false,
      underflowed: false,
      error: null,
    };
  }

  const minNormalExp = 1 - spec.bias;
  const maxExpField = (1 << spec.expBits) - 1;
  const maxNormalExp = (spec.hasInfinity ? maxExpField - 1 : maxExpField) - spec.bias;

  // Find floor(log2(num / den))
  let e = bitLength(rat.num) - bitLength(rat.den);
  const cmpPow2 = (expVal: number): number => {
    const lhs = expVal < 0 ? rat.num << BigInt(-expVal) : rat.num;
    const rhs = expVal > 0 ? rat.den << BigInt(expVal) : rat.den;
    return lhs < rhs ? -1 : lhs > rhs ? 1 : 0;
  };
  while (cmpPow2(e) < 0) e -= 1;
  while (cmpPow2(e + 1) >= 0) e += 1;

  let overflowed = false;
  let underflowed = false;
  let bits: bigint;

  // Fast underflow check: below half of min subnormal
  const minSubExp = minNormalExp - spec.mantBits;
  if (e < minSubExp - 1) {
    underflowed = true;
    bits = signBit;
  } else if (e > maxNormalExp + 1) {
    overflowed = true;
    bits = spec.hasInfinity
      ? signBit | (BigInt(maxExpField) << BigInt(spec.mantBits))
      : signBit | getSpecialFloatBits(formatId, 'maxFinite')!;
  } else {
    const isSub = e < minNormalExp;
    const qExp = isSub ? minSubExp : e - spec.mantBits;
    const N = qExp < 0 ? rat.num << BigInt(-qExp) : rat.num;
    const D = qExp > 0 ? rat.den << BigInt(qExp) : rat.den;
    let quot = N / D;
    const rem = N % D;
    const twiceRem = rem << 1n;
    if (twiceRem > D || (twiceRem === D && (quot & 1n) === 1n)) {
      quot += 1n;
    }

    const mantBase = 1n << BigInt(spec.mantBits);
    const mantMask = mantBase - 1n;

    if (isSub) {
      if (quot === 0n) {
        underflowed = true;
        bits = signBit;
      } else if (quot >= mantBase) {
        // Rounded up to smallest normal
        bits = signBit | (1n << BigInt(spec.mantBits));
      } else {
        bits = signBit | quot;
      }
    } else {
      let finalExp = e;
      if (quot >= mantBase << 1n) {
        quot >>= 1n;
        finalExp += 1;
      }
      const mantField = quot & mantMask;
      if (
        finalExp > maxNormalExp ||
        (!spec.hasInfinity && finalExp === maxNormalExp && mantField === mantMask)
      ) {
        overflowed = true;
        bits = spec.hasInfinity
          ? signBit | (BigInt(maxExpField) << BigInt(spec.mantBits))
          : signBit | getSpecialFloatBits(formatId, 'maxFinite')!;
      } else {
        const expField = BigInt(finalExp + spec.bias);
        bits = signBit | (expField << BigInt(spec.mantBits)) | mantField;
      }
    }
  }

  const decoded = decodeFloatBits(formatId, bits);
  let quantizationError: string | null = null;
  let relativeErrorPct: string | null = null;

  if (decoded.category !== 'infinity' && decoded.category !== 'nan') {
    quantizationError = subtractDecimals(decoded.exactDecimal, normalizedInput);
    const inputNum = Number(normalizedInput);
    const errNum = quantizationError ? Math.abs(Number(quantizationError)) : NaN;
    if (Number.isFinite(inputNum) && inputNum !== 0 && Number.isFinite(errNum)) {
      const pct = (errNum / Math.abs(inputNum)) * 100;
      relativeErrorPct = pct === 0 ? '0%' : pct < 1e-6 ? `${pct.toExponential(2)}%` : `${pct.toPrecision(4)}%`;
    }
  }

  return {
    bits,
    decoded,
    quantizationError,
    relativeErrorPct,
    overflowed,
    underflowed,
    error: null,
  };
}

export function parseFloatHex(
  formatId: FloatFormatId,
  hexInput: string,
): { bits: bigint; decoded: DecodedFloat; error: string | null } {
  const spec = FLOAT_FORMATS[formatId];
  const cleaned = hexInput.trim().replace(/^0[xX]/, '').replace(/[\s_:-]/g, '');
  if (!/^[0-9a-fA-F]+$/.test(cleaned)) {
    return {
      bits: 0n,
      decoded: decodeFloatBits(formatId, 0n),
      error: 'Invalid hexadecimal characters',
    };
  }
  if (cleaned.length > spec.hexDigits) {
    return {
      bits: 0n,
      decoded: decodeFloatBits(formatId, 0n),
      error: `Expected at most ${spec.hexDigits} hex digits for ${spec.shortLabel}`,
    };
  }
  const bits = BigInt(`0x${cleaned}`) & maskBits(spec.totalBits);
  return { bits, decoded: decodeFloatBits(formatId, bits), error: null };
}

export function parseFloatBinary(
  formatId: FloatFormatId,
  binInput: string,
): { bits: bigint; decoded: DecodedFloat; error: string | null } {
  const spec = FLOAT_FORMATS[formatId];
  const cleaned = binInput.trim().replace(/^0[bB]/, '').replace(/[\s_|-]/g, '');
  if (!/^[01]+$/.test(cleaned)) {
    return {
      bits: 0n,
      decoded: decodeFloatBits(formatId, 0n),
      error: 'Invalid binary digits',
    };
  }
  if (cleaned.length > spec.totalBits) {
    return {
      bits: 0n,
      decoded: decodeFloatBits(formatId, 0n),
      error: `Expected at most ${spec.totalBits} bits for ${spec.shortLabel}`,
    };
  }
  const bits = BigInt(`0b${cleaned}`) & maskBits(spec.totalBits);
  return { bits, decoded: decodeFloatBits(formatId, bits), error: null };
}

export function generateFloatSnippets(decoded: DecodedFloat): {
  c: string;
  rust: string;
  python: string;
} {
  const { format, hex, bytesBE, bytesLE } = decoded;
  const hexLit = `0x${hex}`;
  const beList = bytesBE.map((b) => `0x${b}`).join(', ');
  const leList = bytesLE.map((b) => `0x${b}`).join(', ');

  if (format.id === 'fp64') {
    return {
      c: `uint64_t bits = ${hexLit}ULL;\ndouble val;\nmemcpy(&val, &bits, sizeof(val));`,
      rust: `let val = f64::from_bits(${hexLit}_u64);`,
      python: `import struct\nval = struct.unpack('>d', bytes([${beList}]))[0]`,
    };
  }
  if (format.id === 'fp32') {
    return {
      c: `uint32_t bits = ${hexLit}U;\nfloat val;\nmemcpy(&val, &bits, sizeof(val));`,
      rust: `let val = f32::from_bits(${hexLit}_u32);`,
      python: `import struct\nval = struct.unpack('>f', bytes([${beList}]))[0]`,
    };
  }
  if (format.id === 'fp16') {
    return {
      c: `uint16_t bits = ${hexLit}U; // IEEE 754 binary16 (_Float16)`,
      rust: `let bits: u16 = ${hexLit}; // half::f16::from_bits(${hexLit})`,
      python: `import struct\nval = struct.unpack('>e', bytes([${beList}]))[0]`,
    };
  }
  if (format.id === 'bf16') {
    return {
      c: `uint16_t bf16 = ${hexLit}U;\nuint32_t f32_bits = ((uint32_t)bf16) << 16;`,
      rust: `let f32_val = f32::from_bits((${hexLit}_u32) << 16);`,
      python: `import struct\nval = struct.unpack('>f', bytes([${beList}, 0x00, 0x00]))[0]`,
    };
  }
  return {
    c: `uint8_t fp8_bits = ${hexLit}U; // ${format.name} (LE: ${leList})`,
    rust: `let fp8_bits: u8 = ${hexLit}; // ${format.name}`,
    python: `fp8_bits = ${hexLit}  # ${format.name} (${decoded.shortDecimal})`,
  };
}
