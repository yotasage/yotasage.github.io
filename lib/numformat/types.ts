export type FloatFormatId =
  | 'fp64'
  | 'fp32'
  | 'fp16'
  | 'bf16'
  | 'fp8-e4m3'
  | 'fp8-e5m2';

export interface FloatFormatSpec {
  id: FloatFormatId;
  shortLabel: string;
  name: string;
  standard: string;
  totalBits: number;
  expBits: number;
  mantBits: number;
  bias: number;
  hasInfinity: boolean;
  hexDigits: number;
  byteCount: number;
}

export type FloatCategory =
  | 'zero'
  | 'subnormal'
  | 'normal'
  | 'infinity'
  | 'nan';

export interface DecodedFloat {
  format: FloatFormatSpec;
  bits: bigint;
  sign: 0 | 1;
  expBitsRaw: bigint;
  mantBitsRaw: bigint;
  /** Unbiased binary exponent for normal/subnormal, null for zero/Inf/NaN */
  unbiasedExp: number | null;
  category: FloatCategory;
  isQuietNaN: boolean;
  nanPayload: bigint | null;
  /** Exact decimal expansion (all digits, or truncated note if huge) */
  exactDecimal: string;
  /** Concise human-friendly decimal string */
  shortDecimal: string;
  /** Hex representation without 0x prefix, uppercase, zero-padded */
  hex: string;
  /** Raw binary string of length totalBits */
  binary: string;
  /** Binary grouped by sign | exponent | mantissa */
  binaryGrouped: {
    sign: string;
    exponent: string;
    mantissa: string;
  };
  /** Big-endian byte strings (e.g. ["40", "49", "0F", "DB"]) */
  bytesBE: string[];
  /** Little-endian byte strings */
  bytesLE: string[];
  /** ULP at this value (exact decimal string), or null for Inf/NaN */
  ulpExact: string | null;
  ulpShort: string | null;
  /** Next representable float towards +Infinity */
  nextUpBits: bigint | null;
  /** Next representable float towards -Infinity */
  nextDownBits: bigint | null;
  /** Formula summary parts for display */
  implicitBit: 0 | 1 | null;
  significandFraction: string | null;
}

export interface FloatParseResult {
  bits: bigint;
  decoded: DecodedFloat;
  /** Exact decimal error (decoded - input), null if input wasn't a finite decimal */
  quantizationError: string | null;
  /** Relative error in percent, null if input is zero or non-finite */
  relativeErrorPct: string | null;
  overflowed: boolean;
  underflowed: boolean;
  error: string | null;
}

export type FixedRoundingMode =
  | 'nearest-even'
  | 'nearest-half-up'
  | 'floor'
  | 'trunc'
  | 'ceil';

export type FixedOverflowMode = 'saturate' | 'wrap';

export interface FixedPointSpec {
  signed: boolean;
  totalBits: number;
  fracBits: number;
  rounding: FixedRoundingMode;
  overflow: FixedOverflowMode;
}

export interface FixedPointPreset {
  id: string;
  label: string;
  altLabel: string;
  signed: boolean;
  totalBits: number;
  fracBits: number;
  useCase: string;
}

export interface DecodedFixedPoint {
  spec: FixedPointSpec;
  intBits: number;
  /** Unsigned raw bit pattern in [0, 2^W - 1] */
  rawUnsigned: bigint;
  /** Signed integer value in two's complement (same as rawUnsigned if unsigned) */
  rawSigned: bigint;
  /** Exact decimal value = rawSigned * 2^(-fracBits) */
  exactDecimal: string;
  /** Concise decimal string */
  shortDecimal: string;
  hex: string;
  binary: string;
  binaryGrouped: {
    sign: string;
    integer: string;
    fractional: string;
  };
  bytesBE: string[];
  bytesLE: string[];
  minValue: string;
  maxValue: string;
  resolutionExact: string;
  resolutionShort: string;
  sqnrDb: number;
  tiNotation: string;
  armNotation: string;
}

export interface FixedPointEncodeResult {
  decoded: DecodedFixedPoint;
  overflowed: boolean;
  saturated: boolean;
  wrapped: boolean;
  quantizationError: string | null;
  errorLsb: number | null;
  error: string | null;
}
