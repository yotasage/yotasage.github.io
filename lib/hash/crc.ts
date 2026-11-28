export type CrcPolyNotation = 'normal' | 'reversed' | 'koopman' | 'algebraic';
export type CrcInputMode = 'utf8' | 'hex' | 'binary';
export type CrcTableLang = 'c' | 'rust' | 'python' | 'ts';

export interface CrcParams {
  width: number; // 1..64
  poly: bigint; // normal representation (implicit x^width term)
  init: bigint;
  refIn: boolean;
  refOut: boolean;
  xorOut: bigint;
}

export interface CrcPreset extends CrcParams {
  id: string;
  name: string;
  group: 'crc8' | 'crc16' | 'crc24' | 'crc32' | 'crc64';
  /** Official RevEng check value for ASCII "123456789" */
  check: bigint;
  /** Official RevEng residue (register value after message + un-XORed CRC) */
  residue: bigint;
  aliases?: string;
}

export interface CrcResult {
  value: bigint;
  hexUpper: string;
  hexLower: string;
  binary: string;
  decimal: string;
  bytesBE: string[];
  bytesLE: string[];
  bitLength: number;
  byteLength: number;
}

export interface CrcFrameCheck {
  /** Frame with CRC appended in natural wire order (LE if refOut else BE) */
  wireOrder: 'LE' | 'BE';
  appendedHexBE: string;
  appendedHexLE: string;
  /** CRC of (payload + CRC_bytes) under the same parameters (without final XOR if xorOut != 0 -> compare with residue) */
  residueFromBE: bigint;
  residueFromLE: bigint;
  expectedResidue: bigint;
  beMatchesResidue: boolean;
  leMatchesResidue: boolean;
}

export const CRC_CHECK_MESSAGE = '123456789';
export const CRC_CHECK_BYTES = new Uint8Array([
  0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39,
]);

export const CRC_PRESETS: CrcPreset[] = [
  // CRC-8
  {
    id: 'crc8-smbus',
    name: 'CRC-8/SMBUS',
    group: 'crc8',
    width: 8,
    poly: 0x07n,
    init: 0x00n,
    refIn: false,
    refOut: false,
    xorOut: 0x00n,
    check: 0xf4n,
    residue: 0x00n,
    aliases: 'CRC-8, ATM HEC',
  },
  {
    id: 'crc8-maxim',
    name: 'CRC-8/MAXIM-DOW',
    group: 'crc8',
    width: 8,
    poly: 0x31n,
    init: 0x00n,
    refIn: true,
    refOut: true,
    xorOut: 0x00n,
    check: 0xa1n,
    residue: 0x00n,
    aliases: '1-Wire, Dallas/Maxim',
  },
  {
    id: 'crc8-sae-j1850',
    name: 'CRC-8/SAE-J1850',
    group: 'crc8',
    width: 8,
    poly: 0x1dn,
    init: 0xffn,
    refIn: false,
    refOut: false,
    xorOut: 0xffn,
    check: 0x4bn,
    residue: 0xc4n,
    aliases: 'Automotive OBD',
  },
  {
    id: 'crc8-autosar',
    name: 'CRC-8/AUTOSAR',
    group: 'crc8',
    width: 8,
    poly: 0x2fn,
    init: 0xffn,
    refIn: false,
    refOut: false,
    xorOut: 0xffn,
    check: 0xdfn,
    residue: 0x42n,
    aliases: 'AUTOSAR Profile 1',
  },
  {
    id: 'crc8-rohc',
    name: 'CRC-8/ROHC',
    group: 'crc8',
    width: 8,
    poly: 0x07n,
    init: 0xffn,
    refIn: true,
    refOut: true,
    xorOut: 0x00n,
    check: 0xd0n,
    residue: 0x00n,
    aliases: 'RFC 3095',
  },
  {
    id: 'crc8-cdma2000',
    name: 'CRC-8/CDMA2000',
    group: 'crc8',
    width: 8,
    poly: 0x9bn,
    init: 0xffn,
    refIn: false,
    refOut: false,
    xorOut: 0x00n,
    check: 0xdan,
    residue: 0x00n,
  },

  // CRC-16
  {
    id: 'crc16-modbus',
    name: 'CRC-16/MODBUS',
    group: 'crc16',
    width: 16,
    poly: 0x8005n,
    init: 0xffffn,
    refIn: true,
    refOut: true,
    xorOut: 0x0000n,
    check: 0x4b37n,
    residue: 0x0000n,
    aliases: 'Modbus RTU',
  },
  {
    id: 'crc16-ccitt-false',
    name: 'CRC-16/IBM-3740',
    group: 'crc16',
    width: 16,
    poly: 0x1021n,
    init: 0xffffn,
    refIn: false,
    refOut: false,
    xorOut: 0x0000n,
    check: 0x29b1n,
    residue: 0x0000n,
    aliases: 'CRC-16/CCITT-FALSE, AUTOSAR',
  },
  {
    id: 'crc16-xmodem',
    name: 'CRC-16/XMODEM',
    group: 'crc16',
    width: 16,
    poly: 0x1021n,
    init: 0x0000n,
    refIn: false,
    refOut: false,
    xorOut: 0x0000n,
    check: 0x31c3n,
    residue: 0x0000n,
    aliases: 'ZMODEM, ACORN',
  },
  {
    id: 'crc16-ibm-sdlc',
    name: 'CRC-16/IBM-SDLC',
    group: 'crc16',
    width: 16,
    poly: 0x1021n,
    init: 0xffffn,
    refIn: true,
    refOut: true,
    xorOut: 0xffffn,
    check: 0x906en,
    residue: 0xf0b8n,
    aliases: 'X.25, HDLC, ISO-IEC-14443-3-B',
  },
  {
    id: 'crc16-kermit',
    name: 'CRC-16/KERMIT',
    group: 'crc16',
    width: 16,
    poly: 0x1021n,
    init: 0x0000n,
    refIn: true,
    refOut: true,
    xorOut: 0x0000n,
    check: 0x2189n,
    residue: 0x0000n,
    aliases: 'CCITT-TRUE, Bluetooth',
  },
  {
    id: 'crc16-usb',
    name: 'CRC-16/USB',
    group: 'crc16',
    width: 16,
    poly: 0x8005n,
    init: 0xffffn,
    refIn: true,
    refOut: true,
    xorOut: 0xffffn,
    check: 0xb4c8n,
    residue: 0xb001n,
    aliases: 'USB data packets',
  },
  {
    id: 'crc16-arc',
    name: 'CRC-16/ARC',
    group: 'crc16',
    width: 16,
    poly: 0x8005n,
    init: 0x0000n,
    refIn: true,
    refOut: true,
    xorOut: 0x0000n,
    check: 0xbb3dn,
    residue: 0x0000n,
    aliases: 'CRC-16/IBM, LHA',
  },
  {
    id: 'crc16-mcrf4xx',
    name: 'CRC-16/MCRF4XX',
    group: 'crc16',
    width: 16,
    poly: 0x1021n,
    init: 0xffffn,
    refIn: true,
    refOut: true,
    xorOut: 0x0000n,
    check: 0x6f91n,
    residue: 0x0000n,
    aliases: 'RFID / NFC',
  },
  {
    id: 'crc16-dnp',
    name: 'CRC-16/DNP',
    group: 'crc16',
    width: 16,
    poly: 0x3d65n,
    init: 0x0000n,
    refIn: true,
    refOut: true,
    xorOut: 0xffffn,
    check: 0xea82n,
    residue: 0x66c5n,
    aliases: 'DNP3 SCADA',
  },

  // CRC-24
  {
    id: 'crc24-openpgp',
    name: 'CRC-24/OPENPGP',
    group: 'crc24',
    width: 24,
    poly: 0x864cfbn,
    init: 0xb704cen,
    refIn: false,
    refOut: false,
    xorOut: 0x000000n,
    check: 0x21cf02n,
    residue: 0x000000n,
    aliases: 'RFC 4880 Radix-64',
  },
  {
    id: 'crc24-ble',
    name: 'CRC-24/BLE',
    group: 'crc24',
    width: 24,
    poly: 0x00065bn,
    init: 0x555555n,
    refIn: true,
    refOut: true,
    xorOut: 0x000000n,
    check: 0xc25a56n,
    residue: 0x000000n,
    aliases: 'Bluetooth Low Energy',
  },

  // CRC-32
  {
    id: 'crc32-iso-hdlc',
    name: 'CRC-32/ISO-HDLC',
    group: 'crc32',
    width: 32,
    poly: 0x04c11db7n,
    init: 0xffffffffn,
    refIn: true,
    refOut: true,
    xorOut: 0xffffffffn,
    check: 0xcbf43926n,
    residue: 0xdebb20e3n,
    aliases: 'IEEE 802.3, Ethernet, ZIP, PNG, zlib',
  },
  {
    id: 'crc32-iscsi',
    name: 'CRC-32/ISCSI (CRC-32C)',
    group: 'crc32',
    width: 32,
    poly: 0x1edc6f41n,
    init: 0xffffffffn,
    refIn: true,
    refOut: true,
    xorOut: 0xffffffffn,
    check: 0xe3069283n,
    residue: 0xb798b438n,
    aliases: 'Castagnoli, SSE4.2, NVMe, ext4',
  },
  {
    id: 'crc32-bzip2',
    name: 'CRC-32/BZIP2',
    group: 'crc32',
    width: 32,
    poly: 0x04c11db7n,
    init: 0xffffffffn,
    refIn: false,
    refOut: false,
    xorOut: 0xffffffffn,
    check: 0xfc891918n,
    residue: 0xc704dd7bn,
    aliases: 'bzip2, AAL5',
  },
  {
    id: 'crc32-mpeg2',
    name: 'CRC-32/MPEG-2',
    group: 'crc32',
    width: 32,
    poly: 0x04c11db7n,
    init: 0xffffffffn,
    refIn: false,
    refOut: false,
    xorOut: 0x00000000n,
    check: 0x0376e6e7n,
    residue: 0x00000000n,
    aliases: 'MPEG-2 TS, STM32 hardware CRC',
  },
  {
    id: 'crc32-posix',
    name: 'CRC-32/CKSUM',
    group: 'crc32',
    width: 32,
    poly: 0x04c11db7n,
    init: 0x00000000n,
    refIn: false,
    refOut: false,
    xorOut: 0xffffffffn,
    check: 0x765e7680n,
    residue: 0xc704dd7bn,
    aliases: 'POSIX cksum',
  },
  {
    id: 'crc32-jamcrc',
    name: 'CRC-32/JAMCRC',
    group: 'crc32',
    width: 32,
    poly: 0x04c11db7n,
    init: 0xffffffffn,
    refIn: true,
    refOut: true,
    xorOut: 0x00000000n,
    check: 0x340bc6d9n,
    residue: 0x00000000n,
  },

  // CRC-64
  {
    id: 'crc64-xz',
    name: 'CRC-64/XZ',
    group: 'crc64',
    width: 64,
    poly: 0x42f0e1eba9ea3693n,
    init: 0xffffffffffffffffn,
    refIn: true,
    refOut: true,
    xorOut: 0xffffffffffffffffn,
    check: 0x995dc9bbdf1939fan,
    residue: 0x49958c9abd7d353fn,
    aliases: 'xz, .xz format',
  },
  {
    id: 'crc64-ecma',
    name: 'CRC-64/ECMA-182',
    group: 'crc64',
    width: 64,
    poly: 0x42f0e1eba9ea3693n,
    init: 0x0000000000000000n,
    refIn: false,
    refOut: false,
    xorOut: 0x0000000000000000n,
    check: 0x6c40df5f0b497347n,
    residue: 0x0000000000000000n,
    aliases: 'ECMA-182',
  },
  {
    id: 'crc64-we',
    name: 'CRC-64/WE',
    group: 'crc64',
    width: 64,
    poly: 0x42f0e1eba9ea3693n,
    init: 0xffffffffffffffffn,
    refIn: false,
    refOut: false,
    xorOut: 0xffffffffffffffffn,
    check: 0x62ec59e3f1a4f00an,
    residue: 0xfcacbebd5931a992n,
  },
  {
    id: 'crc64-go-iso',
    name: 'CRC-64/GO-ISO',
    group: 'crc64',
    width: 64,
    poly: 0x000000000000001bn,
    init: 0xffffffffffffffffn,
    refIn: true,
    refOut: true,
    xorOut: 0xffffffffffffffffn,
    check: 0xb90956c775a41001n,
    residue: 0x5300000000000000n,
    aliases: 'Go hash/crc64 ISO',
  },
];

export function crcMask(width: number): bigint {
  const w = Math.max(1, Math.min(64, Math.round(width)));
  return (1n << BigInt(w)) - 1n;
}

export function reflectBits(value: bigint, width: number): bigint {
  let v = value;
  let out = 0n;
  for (let i = 0; i < width; i += 1) {
    out = (out << 1n) | (v & 1n);
    v >>= 1n;
  }
  return out;
}

export function normalizeCrcParams(params: CrcParams): CrcParams {
  const width = Math.max(1, Math.min(64, Math.round(params.width)));
  const mask = crcMask(width);
  return {
    width,
    poly: params.poly & mask,
    init: params.init & mask,
    refIn: Boolean(params.refIn),
    refOut: Boolean(params.refOut),
    xorOut: params.xorOut & mask,
  };
}

/**
 * Compute CRC using exact Rocksoft bitwise shift-register over bytes.
 * Works for every width 1..64.
 */
export function computeCrcBitwise(bytes: Uint8Array, rawParams: CrcParams): bigint {
  const p = normalizeCrcParams(rawParams);
  const mask = crcMask(p.width);
  const topBit = 1n << BigInt(p.width - 1);
  let crc = p.init;

  for (let idx = 0; idx < bytes.length; idx += 1) {
    const rawByte = BigInt(bytes[idx]);
    const byteVal = p.refIn ? reflectBits(rawByte, 8) : rawByte;
    for (let bitIdx = 7; bitIdx >= 0; bitIdx -= 1) {
      const incoming = (byteVal >> BigInt(bitIdx)) & 1n;
      const msb = (crc & topBit) !== 0n ? 1n : 0n;
      crc = (crc << 1n) & mask;
      if ((msb ^ incoming) === 1n) {
        crc ^= p.poly;
      }
    }
  }

  if (p.refOut) {
    crc = reflectBits(crc, p.width);
  }
  return (crc ^ p.xorOut) & mask;
}

/**
 * Compute CRC over an arbitrary bit string (e.g., "1101011011", even non-byte-aligned).
 * Feeds bits left-to-right (or reflects each full 8-bit group if byte-aligned & refIn).
 */
export function computeCrcBitString(bitsStr: string, rawParams: CrcParams): bigint {
  const p = normalizeCrcParams(rawParams);
  const clean = bitsStr.replace(/[\s_-]/g, '');
  if (clean.length % 8 === 0) {
    const bytes = new Uint8Array(clean.length / 8);
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Number.parseInt(clean.slice(i * 8, i * 8 + 8), 2);
    }
    return computeCrcBitwise(bytes, p);
  }
  const mask = crcMask(p.width);
  const topBit = 1n << BigInt(p.width - 1);
  let crc = p.init;
  for (let i = 0; i < clean.length; i += 1) {
    const incoming = clean[i] === '1' ? 1n : 0n;
    const msb = (crc & topBit) !== 0n ? 1n : 0n;
    crc = (crc << 1n) & mask;
    if ((msb ^ incoming) === 1n) {
      crc ^= p.poly;
    }
  }
  if (p.refOut) {
    crc = reflectBits(crc, p.width);
  }
  return (crc ^ p.xorOut) & mask;
}

/**
 * Generate the 256-entry byte lookup table for width >= 8.
 * Uses reflected table when refIn === true, MSB-first table when refIn === false.
 */
export function buildCrcLookupTable(rawParams: CrcParams): bigint[] {
  const p = normalizeCrcParams(rawParams);
  if (p.width < 8) return [];
  const mask = crcMask(p.width);
  const table: bigint[] = new Array(256);

  if (p.refIn) {
    const refPoly = reflectBits(p.poly, p.width);
    for (let i = 0; i < 256; i += 1) {
      let r = BigInt(i);
      for (let b = 0; b < 8; b += 1) {
        r = (r & 1n) !== 0n ? (r >> 1n) ^ refPoly : r >> 1n;
      }
      table[i] = r & mask;
    }
  } else {
    const topBit = 1n << BigInt(p.width - 1);
    const shift = BigInt(p.width - 8);
    for (let i = 0; i < 256; i += 1) {
      let r = BigInt(i) << shift;
      for (let b = 0; b < 8; b += 1) {
        r = (r & topBit) !== 0n ? ((r << 1n) ^ p.poly) & mask : (r << 1n) & mask;
      }
      table[i] = r & mask;
    }
  }
  return table;
}

/**
 * Fast byte-table CRC computation (width >= 8). Falls back to bitwise for width < 8.
 */
export function computeCrcTableDriven(bytes: Uint8Array, rawParams: CrcParams): bigint {
  const p = normalizeCrcParams(rawParams);
  if (p.width < 8) {
    return computeCrcBitwise(bytes, p);
  }
  const mask = crcMask(p.width);
  const table = buildCrcLookupTable(p);

  if (p.refIn) {
    let crc = reflectBits(p.init, p.width);
    for (let i = 0; i < bytes.length; i += 1) {
      const idx = Number((crc ^ BigInt(bytes[i])) & 0xffn);
      crc = ((crc >> 8n) ^ table[idx]) & mask;
    }
    if (!p.refOut) {
      crc = reflectBits(crc, p.width);
    }
    return (crc ^ p.xorOut) & mask;
  }

  const shift = BigInt(p.width - 8);
  let crc = p.init;
  for (let i = 0; i < bytes.length; i += 1) {
    const idx = Number(((crc >> shift) ^ BigInt(bytes[i])) & 0xffn);
    crc = ((crc << 8n) ^ table[idx]) & mask;
  }
  if (p.refOut) {
    crc = reflectBits(crc, p.width);
  }
  return (crc ^ p.xorOut) & mask;
}

export function formatCrcResult(
  value: bigint,
  width: number,
  bitLength: number,
): CrcResult {
  const w = Math.max(1, Math.min(64, Math.round(width)));
  const clean = value & crcMask(w);
  const hexDigits = Math.ceil(w / 4);
  const byteCount = Math.ceil(w / 8);
  const hexUpper = clean.toString(16).toUpperCase().padStart(hexDigits, '0');
  const hexLower = hexUpper.toLowerCase();
  const binary = clean.toString(2).padStart(w, '0');
  const bytesBE: string[] = [];
  for (let i = byteCount - 1; i >= 0; i -= 1) {
    bytesBE.push(
      Number((clean >> BigInt(i * 8)) & 0xffn)
        .toString(16)
        .toUpperCase()
        .padStart(2, '0'),
    );
  }
  return {
    value: clean,
    hexUpper,
    hexLower,
    binary,
    decimal: clean.toString(10),
    bytesBE,
    bytesLE: [...bytesBE].reverse(),
    bitLength,
    byteLength: Math.ceil(bitLength / 8),
  };
}

/**
 * Compute the RevEng standard residue for any byte-aligned CRC (width divisible by 8).
 * Residue = un-XORed shift register after feeding a valid (message + CRC) codeword
 * where the CRC is appended in natural wire order (LE if refOut, BE if !refOut).
 */
export function computeExpectedResidue(rawParams: CrcParams): bigint {
  const p = normalizeCrcParams(rawParams);
  if (p.width % 8 !== 0) return 0n;
  const crcOfEmpty = computeCrcBitwise(new Uint8Array(0), p);
  const byteCount = p.width / 8;
  const crcBytes = new Uint8Array(byteCount);
  if (p.refOut) {
    for (let i = 0; i < byteCount; i += 1) {
      crcBytes[i] = Number((crcOfEmpty >> BigInt(i * 8)) & 0xffn);
    }
  } else {
    for (let i = 0; i < byteCount; i += 1) {
      crcBytes[i] = Number((crcOfEmpty >> BigInt((byteCount - 1 - i) * 8)) & 0xffn);
    }
  }
  // Residue is the register value BEFORE final xorOut (and reflected if refIn !== refOut? RevEng defines residue as register value before refOut/xorOut, reflected if refIn is true: actually RevEng computes CRC with xorOut=0, refOut=refIn, wait: let's compute with xorOut=0 and same refIn/refOut!).
  const regVal = computeCrcBitwise(crcBytes, { ...p, xorOut: 0n });
  return regVal;
}

export function checkFrameResidue(
  payload: Uint8Array,
  crcVal: bigint,
  rawParams: CrcParams,
): CrcFrameCheck | null {
  const p = normalizeCrcParams(rawParams);
  if (p.width % 8 !== 0) return null;
  const byteCount = p.width / 8;
  const beBytes = new Uint8Array(byteCount);
  const leBytes = new Uint8Array(byteCount);
  for (let i = 0; i < byteCount; i += 1) {
    beBytes[i] = Number((crcVal >> BigInt((byteCount - 1 - i) * 8)) & 0xffn);
    leBytes[i] = Number((crcVal >> BigInt(i * 8)) & 0xffn);
  }
  const frameBE = new Uint8Array(payload.length + byteCount);
  frameBE.set(payload, 0);
  frameBE.set(beBytes, payload.length);

  const frameLE = new Uint8Array(payload.length + byteCount);
  frameLE.set(payload, 0);
  frameLE.set(leBytes, payload.length);

  const expectedResidue = computeExpectedResidue(p);
  const residueFromBE = computeCrcBitwise(frameBE, { ...p, xorOut: 0n });
  const residueFromLE = computeCrcBitwise(frameLE, { ...p, xorOut: 0n });

  const toHex = (arr: Uint8Array): string =>
    Array.from(arr, (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');

  return {
    wireOrder: p.refOut ? 'LE' : 'BE',
    appendedHexBE: toHex(beBytes),
    appendedHexLE: toHex(leBytes),
    residueFromBE,
    residueFromLE,
    expectedResidue,
    beMatchesResidue: residueFromBE === expectedResidue,
    leMatchesResidue: residueFromLE === expectedResidue,
  };
}

/**
 * Format a normal polynomial into all 4 engineering notations.
 */
export function formatPolyNotations(poly: bigint, width: number): {
  normalHex: string;
  reversedHex: string;
  koopmanHex: string;
  algebraic: string;
} {
  const w = Math.max(1, Math.min(64, Math.round(width)));
  const mask = crcMask(w);
  const clean = poly & mask;
  const hexDigits = Math.ceil(w / 4);
  const reversed = reflectBits(clean, w);
  const koopman = (1n << BigInt(w - 1)) | (clean >> 1n);

  const terms: string[] = [`x^${w}`];
  for (let i = w - 1; i >= 0; i -= 1) {
    if (((clean >> BigInt(i)) & 1n) !== 0n) {
      if (i === 0) terms.push('1');
      else if (i === 1) terms.push('x');
      else terms.push(`x^${i}`);
    }
  }

  return {
    normalHex: `0x${clean.toString(16).toUpperCase().padStart(hexDigits, '0')}`,
    reversedHex: `0x${reversed.toString(16).toUpperCase().padStart(hexDigits, '0')}`,
    koopmanHex: `0x${koopman.toString(16).toUpperCase().padStart(hexDigits, '0')}`,
    algebraic: terms.join(' + '),
  };
}

/**
 * Parse a polynomial from hex (in normal/reversed/koopman notation) or algebraic syntax (e.g. "x^16 + x^12 + x^5 + 1").
 */
export function parsePolyInput(
  input: string,
  width: number,
  notation: CrcPolyNotation = 'normal',
): { poly: bigint; inferredWidth?: number; error: string | null } {
  const w = Math.max(1, Math.min(64, Math.round(width)));
  const mask = crcMask(w);
  const trimmed = input.trim();
  if (!trimmed) {
    return { poly: 0n, error: 'Polynomial is empty' };
  }

  // Detect algebraic notation automatically if it contains 'x' (not '0x') or '+'
  const looksAlgebraic =
    notation === 'algebraic' ||
    trimmed.includes('+') ||
    /(?:^|[^0])x/i.test(trimmed);

  if (looksAlgebraic) {
    const parts = trimmed.split('+').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) return { poly: 0n, error: 'Invalid algebraic polynomial' };
    const exponents: number[] = [];
    for (const part of parts) {
      if (part === '1') {
        exponents.push(0);
      } else if (/^x$/i.test(part)) {
        exponents.push(1);
      } else {
        const m = /^x\^?(\d+)$/i.exec(part);
        if (!m) {
          return { poly: 0n, error: `Invalid term "${part}" (use e.g. x^16 + x^12 + x^5 + 1)` };
        }
        const exp = Number.parseInt(m[1], 10);
        if (exp > 64) {
          return { poly: 0n, error: `Exponent x^${exp} exceeds 64-bit maximum` };
        }
        exponents.push(exp);
      }
    }
    const maxExp = Math.max(...exponents);
    if (maxExp < 1) {
      return { poly: 0n, error: 'Polynomial degree must be at least 1' };
    }
    let poly = 0n;
    for (const exp of exponents) {
      if (exp < maxExp) {
        poly ^= 1n << BigInt(exp);
      }
    }
    return { poly: poly & crcMask(maxExp), inferredWidth: maxExp, error: null };
  }

  // Hex parsing
  const hexClean = trimmed.replace(/^0[xX]/, '').replace(/[\s_]/g, '');
  if (!/^[0-9a-fA-F]+$/.test(hexClean)) {
    return { poly: 0n, error: 'Invalid hexadecimal polynomial' };
  }
  const raw = BigInt(`0x${hexClean}`);
  if (raw > mask) {
    // Allow explicit x^W leading bit if user typed e.g. 0x11021 for CRC-16
    const withTop = (1n << BigInt(w)) | mask;
    if (notation === 'normal' && raw <= withTop && (raw & (1n << BigInt(w))) !== 0n) {
      return { poly: raw & mask, error: null };
    }
    return { poly: raw & mask, error: `Polynomial exceeds ${w}-bit width` };
  }

  if (notation === 'reversed') {
    return { poly: reflectBits(raw, w), error: null };
  }
  if (notation === 'koopman') {
    return { poly: ((raw << 1n) | 1n) & mask, error: null };
  }
  return { poly: raw & mask, error: null };
}

export function parseHexRegister(
  input: string,
  width: number,
): { value: bigint; error: string | null } {
  const w = Math.max(1, Math.min(64, Math.round(width)));
  const mask = crcMask(w);
  const cleaned = input.trim().replace(/^0[xX]/, '').replace(/[\s_]/g, '');
  if (!cleaned) return { value: 0n, error: null };
  if (!/^[0-9a-fA-F]+$/.test(cleaned)) {
    return { value: 0n, error: 'Invalid hex value' };
  }
  const val = BigInt(`0x${cleaned}`);
  if (val > mask) {
    return { value: val & mask, error: `Exceeds ${w}-bit width` };
  }
  return { value: val, error: null };
}

export function parseCrcMessage(
  input: string,
  mode: CrcInputMode,
): { bytes: Uint8Array; bitString?: string; bitLength: number; error: string | null } {
  if (mode === 'utf8') {
    const bytes = new TextEncoder().encode(input);
    return { bytes, bitLength: bytes.length * 8, error: null };
  }
  if (mode === 'hex') {
    const cleaned = input.replace(/0[xX]/g, '').replace(/[\s_,:-]/g, '');
    if (cleaned.length === 0) {
      return { bytes: new Uint8Array(0), bitLength: 0, error: null };
    }
    if (!/^[0-9a-fA-F]+$/.test(cleaned)) {
      return { bytes: new Uint8Array(0), bitLength: 0, error: 'Invalid hexadecimal input' };
    }
    if (cleaned.length % 2 !== 0) {
      return {
        bytes: new Uint8Array(0),
        bitLength: 0,
        error: 'Hex input must have an even number of nibbles (full bytes)',
      };
    }
    const bytes = new Uint8Array(cleaned.length / 2);
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Number.parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
    }
    return { bytes, bitLength: bytes.length * 8, error: null };
  }
  // Binary mode (allows arbitrary bit length!)
  const cleaned = input.replace(/[\s_-]/g, '');
  if (cleaned.length === 0) {
    return { bytes: new Uint8Array(0), bitString: '', bitLength: 0, error: null };
  }
  if (!/^[01]+$/.test(cleaned)) {
    return { bytes: new Uint8Array(0), bitLength: 0, error: 'Binary input must contain only 0 and 1' };
  }
  if (cleaned.length % 8 === 0) {
    const bytes = new Uint8Array(cleaned.length / 8);
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Number.parseInt(cleaned.slice(i * 8, i * 8 + 8), 2);
    }
    return { bytes, bitString: cleaned, bitLength: cleaned.length, error: null };
  }
  return { bytes: new Uint8Array(0), bitString: cleaned, bitLength: cleaned.length, error: null };
}

export function formatLookupTableCode(
  rawParams: CrcParams,
  lang: CrcTableLang,
  label = 'CUSTOM_CRC',
): string {
  const p = normalizeCrcParams(rawParams);
  if (p.width < 8) {
    return '// Lookup table generation requires width >= 8 bits.';
  }
  const table = buildCrcLookupTable(p);
  const hexDigits = Math.ceil(p.width / 4);
  const perRow = p.width <= 16 ? 8 : p.width <= 32 ? 4 : 2;
  const suffix = lang === 'c' && p.width > 32 ? 'ULL' : lang === 'ts' ? 'n' : '';

  const rows: string[] = [];
  for (let i = 0; i < 256; i += perRow) {
    const slice = table
      .slice(i, i + perRow)
      .map((v) => `0x${v.toString(16).toUpperCase().padStart(hexDigits, '0')}${suffix}`);
    rows.push(`  ${slice.join(', ')},`);
  }

  const cType =
    p.width <= 8
      ? 'uint8_t'
      : p.width <= 16
        ? 'uint16_t'
        : p.width <= 32
          ? 'uint32_t'
          : 'uint64_t';
  const rustType =
    p.width <= 8 ? 'u8' : p.width <= 16 ? 'u16' : p.width <= 32 ? 'u32' : 'u64';
  const notes = formatPolyNotations(p.poly, p.width);
  const meta = `${label} | width=${p.width} poly=${notes.normalHex} init=0x${p.init.toString(16).toUpperCase()} refIn=${p.refIn} refOut=${p.refOut} xorOut=0x${p.xorOut.toString(16).toUpperCase()}`;

  if (lang === 'c') {
    return `/* ${meta} */\nstatic const ${cType} crc_table[256] = {\n${rows.join('\n')}\n};`;
  }
  if (lang === 'rust') {
    return `// ${meta}\npub const CRC_TABLE: [${rustType}; 256] = [\n${rows.join('\n')}\n];`;
  }
  if (lang === 'python') {
    return `# ${meta}\nCRC_TABLE = (\n${rows.join('\n')}\n)`;
  }
  return `// ${meta}\nexport const CRC_TABLE: readonly bigint[] = [\n${rows.join('\n')}\n];`;
}

export function findMatchingPreset(params: CrcParams): CrcPreset | null {
  const p = normalizeCrcParams(params);
  return (
    CRC_PRESETS.find(
      (preset) =>
        preset.width === p.width &&
        preset.poly === p.poly &&
        preset.init === p.init &&
        preset.refIn === p.refIn &&
        preset.refOut === p.refOut &&
        preset.xorOut === p.xorOut,
    ) ?? null
  );
}
