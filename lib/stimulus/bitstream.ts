// Pure integer-to-bit-stream decomposition helpers for parallel DAC stimulus export.
// Splits an integer-stepped waveform into W binary data streams (b0..b_{W-1}) using
// unsigned binary, two's complement, or offset binary coding, and builds compact
// strictly-monotonic SPICE PWL corner trajectories for each digital bit pin.

import type { BitEncoding, BitOrder, BitStreamOptions } from './types';

export const MIN_BIT_WIDTH = 1;
export const MAX_BIT_WIDTH = 24;

export interface BitStreamChannel {
  /** Bit significance index (0 = LSB, bitWidth - 1 = MSB). */
  bitIndex: number;
  /** Pin / column label (e.g. 'b0', 'D5'). */
  name: string;
  /** Binary 0/1 stream of length N. */
  bits: Uint8Array;
  /** Number of 0->1 or 1->0 transitions across the capture. */
  transitions: number;
}

export interface ExtractedBitStreams {
  bitWidth: number;
  encoding: BitEncoding;
  bitOrder: BitOrder;
  /** Rounded integer codes (before saturation) of length N. */
  codes: Int32Array;
  /** Ordered bit channels according to bitOrder (LSB->MSB or MSB->LSB). */
  channels: BitStreamChannel[];
  /** Number of samples saturated because they fell outside the representable range of [encoding, bitWidth]. */
  overflowCount: number;
  /** Representable minimum integer code for [encoding, bitWidth]. */
  minRepresentable: number;
  /** Representable maximum integer code for [encoding, bitWidth]. */
  maxRepresentable: number;
}

/**
 * Returns the exact representable signed/unsigned integer bounds for a given encoding and bit width.
 */
export function bitRangeForEncoding(
  bitWidth: number,
  encoding: BitEncoding,
): { min: number; max: number } {
  const w = Math.max(MIN_BIT_WIDTH, Math.min(MAX_BIT_WIDTH, Math.round(bitWidth)));
  const span = Math.pow(2, w);
  if (encoding === 'unsigned') {
    return { min: 0, max: span - 1 };
  }
  const half = span / 2;
  return { min: -half, max: half - 1 };
}

/**
 * Computes the minimum bit width W in [1, 24] required to represent every integer in [minInt, maxInt]
 * under the chosen binary encoding.
 */
export function computeRequiredBitWidth(
  minVal: number,
  maxVal: number,
  encoding: BitEncoding,
): number {
  const lo = Math.round(Math.min(minVal, maxVal));
  const hi = Math.round(Math.max(minVal, maxVal));

  if (encoding === 'unsigned') {
    const peak = Math.max(0, hi);
    if (peak <= 1) return 1;
    const w = Math.ceil(Math.log2(peak + 1));
    return Math.max(MIN_BIT_WIDTH, Math.min(MAX_BIT_WIDTH, w));
  }

  // Two's complement and offset-binary both represent [-2^(W-1), 2^(W-1) - 1]
  for (let w = MIN_BIT_WIDTH; w <= MAX_BIT_WIDTH; w++) {
    const half = Math.pow(2, w - 1);
    if (lo >= -half && hi <= half - 1) {
      return w;
    }
  }
  return MAX_BIT_WIDTH;
}

/**
 * Resolves the effective bit width (using 'auto' or an explicit numeric setting).
 */
export function resolveBitWidth(
  values: Float64Array,
  bitWidth: 'auto' | number,
  encoding: BitEncoding,
): number {
  if (typeof bitWidth === 'number' && Number.isFinite(bitWidth)) {
    return Math.max(MIN_BIT_WIDTH, Math.min(MAX_BIT_WIDTH, Math.round(bitWidth)));
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const v = Math.round(values[i]);
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return 1;
  return computeRequiredBitWidth(lo, hi, encoding);
}

/**
 * Splits a waveform into parallel 1-bit streams (b0..b_{W-1}) for driving multi-bit DAC pins.
 * Each sample is rounded to its nearest integer code, saturated into the encoding's valid range,
 * and decomposed into W binary bit planes.
 */
export function extractBitStreams(
  values: Float64Array,
  options: Pick<BitStreamOptions, 'bitWidth' | 'encoding' | 'bitOrder' | 'bitPrefix'>,
): ExtractedBitStreams {
  const n = values.length;
  const encoding = options.encoding;
  const bitWidth = resolveBitWidth(values, options.bitWidth, encoding);
  const { min: minRepresentable, max: maxRepresentable } = bitRangeForEncoding(bitWidth, encoding);
  const prefix = (options.bitPrefix.trim() || 'b').replace(/\s+/g, '_');

  const codes = new Int32Array(n);
  const rawBits: Uint8Array[] = Array.from({ length: bitWidth }, () => new Uint8Array(n));
  const transitions = new Uint32Array(bitWidth);
  const offset = encoding === 'offset-binary' ? Math.pow(2, bitWidth - 1) : 0;
  const mod = Math.pow(2, bitWidth);

  let overflowCount = 0;

  for (let i = 0; i < n; i++) {
    let c = Math.round(values[i]);
    if (c === 0) c = 0;
    if (c < minRepresentable) {
      c = minRepresentable;
      overflowCount++;
    } else if (c > maxRepresentable) {
      c = maxRepresentable;
      overflowCount++;
    }
    codes[i] = c;

    // Convert to unsigned W-bit word in [0, 2^W - 1]
    let word: number;
    if (encoding === 'unsigned') {
      word = c;
    } else if (encoding === 'offset-binary') {
      word = c + offset;
    } else {
      // Two's complement: negative numbers wrap modulo 2^W
      word = c < 0 ? c + mod : c;
    }

    const uWord = word >>> 0;
    for (let k = 0; k < bitWidth; k++) {
      const bit = (uWord >>> k) & 1;
      rawBits[k][i] = bit;
      if (i > 0 && bit !== rawBits[k][i - 1]) {
        transitions[k]++;
      }
    }
  }

  const orderedIndices: number[] = [];
  if (options.bitOrder === 'msb-first') {
    for (let k = bitWidth - 1; k >= 0; k--) orderedIndices.push(k);
  } else {
    for (let k = 0; k < bitWidth; k++) orderedIndices.push(k);
  }

  const channels: BitStreamChannel[] = orderedIndices.map((bitIndex) => ({
    bitIndex,
    name: `${prefix}${bitIndex}`,
    bits: rawBits[bitIndex],
    transitions: transitions[bitIndex],
  }));

  return {
    bitWidth,
    encoding,
    bitOrder: options.bitOrder,
    codes,
    channels,
    overflowCount,
    minRepresentable,
    maxRepresentable,
  };
}

/**
 * Reconstructs integer codes from extracted bit streams (useful for verification & diagnostics).
 */
export function reconstructCodesFromBits(extracted: ExtractedBitStreams): Int32Array {
  const { bitWidth, encoding, channels } = extracted;
  const n = channels[0]?.bits.length ?? 0;
  const out = new Int32Array(n);
  const byBit = new Map<number, Uint8Array>();
  for (const ch of channels) byBit.set(ch.bitIndex, ch.bits);

  const half = Math.pow(2, bitWidth - 1);
  const mod = Math.pow(2, bitWidth);

  for (let i = 0; i < n; i++) {
    let word = 0;
    for (let k = 0; k < bitWidth; k++) {
      const plane = byBit.get(k);
      if (plane && plane[i]) {
        word |= 1 << k;
      }
    }
    const uWord = word >>> 0;
    if (encoding === 'unsigned') {
      out[i] = uWord;
    } else if (encoding === 'offset-binary') {
      out[i] = uWord - half;
    } else {
      out[i] = uWord >= half ? uWord - mod : uWord;
    }
  }
  return out;
}

/**
 * Builds compact, strictly-monotonic SPICE PWL (time, voltage) corners for a single digital bit stream.
 * Transitions start cleanly on the sample clock edge `time[i]` and finish after `edgeTimeSec`
 * (clamped below the local sample interval so consecutive toggles never invert timestamps).
 */
export function buildBitPwlCorners(
  time: Float64Array,
  bits: Uint8Array,
  vLow: number,
  vHigh: number,
  edgeTimeSec: number,
): { time: Float64Array; values: Float64Array } {
  const n = Math.min(time.length, bits.length);
  if (n === 0) {
    return { time: new Float64Array(0), values: new Float64Array(0) };
  }

  const level = (b: number) => (b === 1 ? vHigh : vLow);
  const ts: number[] = [];
  const vs: number[] = [];

  const pushPt = (t: number, v: number) => {
    if (ts.length > 0 && t <= ts[ts.length - 1]) {
      const base = Math.max(Math.abs(ts[ts.length - 1]), 1e-12);
      ts.push(ts[ts.length - 1] + base * 1e-9);
      vs.push(v);
      return;
    }
    ts.push(t);
    vs.push(v);
  };

  pushPt(time[0], level(bits[0]));

  const reqEdge = Number.isFinite(edgeTimeSec) && edgeTimeSec > 0 ? edgeTimeSec : 0;

  for (let i = 1; i < n; i++) {
    if (bits[i] === bits[i - 1]) continue;

    const dtPrev = Math.max(1e-15, time[i] - time[i - 1]);
    const dtNext = i + 1 < n ? Math.max(1e-15, time[i + 1] - time[i]) : dtPrev;
    const minDt = Math.min(dtPrev, dtNext);
    const effEdge =
      reqEdge > 0 ? Math.min(reqEdge, minDt * 0.45) : Math.max(1e-15, minDt * 1e-3);

    const tAnchor = time[i];
    const vPrev = level(bits[i - 1]);
    const vNext = level(bits[i]);

    // Hold previous level right up to the clock edge, then ramp cleanly to new level
    if (tAnchor > ts[ts.length - 1]) {
      pushPt(tAnchor, vPrev);
    }
    pushPt(tAnchor + effEdge, vNext);
  }

  const lastTime = time[n - 1];
  if (ts[ts.length - 1] < lastTime) {
    pushPt(lastTime, level(bits[n - 1]));
  }

  return {
    time: Float64Array.from(ts),
    values: Float64Array.from(vs),
  };
}
