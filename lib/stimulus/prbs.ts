// Standard ITU-T O.150 / IEEE maximal-length PRBS (LFSR) generators.
// Supported orders: PRBS7, PRBS9, PRBS11, PRBS15, PRBS23, PRBS31.

import type { PrbsOrder } from './types';

export interface PrbsSpec {
  order: PrbsOrder;
  label: string;
  polynomial: string;
  /** 1-indexed LFSR feedback tap positions (Fibonacci form). */
  taps: readonly [number, number];
  /** Maximal sequence length (2^n - 1). */
  periodBits: number;
  standard: string;
}

export const PRBS_SPECS: Record<PrbsOrder, PrbsSpec> = {
  7: {
    order: 7,
    label: 'PRBS-7',
    polynomial: 'x⁷ + x⁶ + 1',
    taps: [7, 6],
    periodBits: 127,
    standard: 'IEEE 802.3 / SerDes',
  },
  9: {
    order: 9,
    label: 'PRBS-9',
    polynomial: 'x⁹ + x⁵ + 1',
    taps: [9, 5],
    periodBits: 511,
    standard: 'ITU-T O.150 / O.153',
  },
  11: {
    order: 11,
    label: 'PRBS-11',
    polynomial: 'x¹¹ + x⁹ + 1',
    taps: [11, 9],
    periodBits: 2047,
    standard: 'ITU-T O.150 / O.152',
  },
  15: {
    order: 15,
    label: 'PRBS-15',
    polynomial: 'x¹⁵ + x¹⁴ + 1',
    taps: [15, 14],
    periodBits: 32767,
    standard: 'ITU-T O.150 / O.151',
  },
  23: {
    order: 23,
    label: 'PRBS-23',
    polynomial: 'x²³ + x¹⁸ + 1',
    taps: [23, 18],
    periodBits: 8388607,
    standard: 'ITU-T O.150 / O.151',
  },
  31: {
    order: 31,
    label: 'PRBS-31',
    polynomial: 'x³¹ + x²⁸ + 1',
    taps: [31, 28],
    periodBits: 2147483647,
    standard: 'ITU-T O.150 / IEEE 802.3',
  },
};

export const PRBS_ORDERS: readonly PrbsOrder[] = [7, 9, 11, 15, 23, 31] as const;

/** Mask of `order` lowest bits (handles order = 31 safely in 32-bit unsigned arithmetic). */
export function prbsMask(order: PrbsOrder): number {
  return order === 31 ? 0x7fffffff : ((1 << order) - 1) >>> 0;
}

/** Sanitizes an LFSR seed into a valid non-zero `order`-bit state. */
export function normalizePrbsSeed(order: PrbsOrder, seed: number): number {
  const mask = prbsMask(order);
  const s = (Math.floor(Math.abs(seed)) >>> 0) & mask;
  return s === 0 ? mask : s;
}

/**
 * Generates `count` bits (0 or 1) from a maximal-length Fibonacci LFSR.
 * Shift register emits the MSB (bit `order - 1`), computes `newBit = bit(tapA - 1) ^ bit(tapB - 1)`,
 * and shifts left by 1 inserting `newBit` at bit 0.
 */
export function generatePrbsBits(
  order: PrbsOrder,
  count: number,
  seed: number,
  invert = false,
): Uint8Array {
  const bits = new Uint8Array(Math.max(0, count));
  if (count <= 0) return bits;

  const spec = PRBS_SPECS[order];
  const mask = prbsMask(order);
  const tapA = spec.taps[0] - 1;
  const tapB = spec.taps[1] - 1;
  const msbShift = order - 1;

  let reg = normalizePrbsSeed(order, seed);
  for (let i = 0; i < count; i++) {
    const outBit = (reg >>> msbShift) & 1;
    bits[i] = invert ? outBit ^ 1 : outBit;
    const fb = ((reg >>> tapA) ^ (reg >>> tapB)) & 1;
    reg = (((reg << 1) | fb) & mask) >>> 0;
  }
  return bits;
}
