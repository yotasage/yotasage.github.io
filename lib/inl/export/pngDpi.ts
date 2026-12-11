/**
 * P6c-2 (D54): a PNG's resolution as a pHYs chunk (pixels per metre), so the figure has its printed size when it is
 * placed in a paper. Browsers' canvas encoders write none; the chunk goes right after IHDR, as the PNG standard allows
 * (before IDAT). An existing pHYs is left alone (the file is returned as it is).
 */

let table: Uint32Array | null = null;

/** CRC-32 (ISO 3309, as PNG and ZIP use it). */
export function crc32(bytes: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Signature (8) and IHDR (length 4, type 4, data 13, CRC 4). */
const AFTER_IHDR = 33;

const typeAt = (b: Uint8Array, at: number): string => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);

/** Whether the PNG already holds a pHYs chunk (before its image data). */
function hasPhys(png: Uint8Array): boolean {
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  for (let at = 8; at + 8 <= png.length; ) {
    const type = typeAt(png, at + 4);
    if (type === 'pHYs') return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    at += 12 + v.getUint32(at);
  }
  return false;
}

/** `png` with a pHYs chunk of `dpi` dots per inch; not a PNG, or one with a pHYs already: as it is. */
export function withDpi(png: Uint8Array, dpi: number): Uint8Array {
  if (png.length < AFTER_IHDR || SIGNATURE.some((b, i) => png[i] !== b) || typeAt(png, 12) !== 'IHDR' || hasPhys(png)) return png;
  if (!(Number.isFinite(dpi) && dpi > 0)) return png;
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const v = new DataView(chunk.buffer);
  v.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // pHYs
  v.setUint32(8, ppm);
  v.setUint32(12, ppm);
  chunk[16] = 1; // unit: the metre
  v.setUint32(17, crc32(chunk.subarray(4, 17)));
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, AFTER_IHDR), 0);
  out.set(chunk, AFTER_IHDR);
  out.set(png.subarray(AFTER_IHDR), AFTER_IHDR + chunk.length);
  return out;
}

/** The DPI a PNG's pHYs states (null without one, or in no unit). */
export function pngDpi(png: Uint8Array): number | null {
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  for (let at = 8; at + 8 <= png.length; ) {
    const len = v.getUint32(at);
    const type = typeAt(png, at + 4);
    if (type === 'pHYs' && len === 9) return png[at + 16] === 1 ? v.getUint32(at + 8) * 0.0254 : null;
    if (type === 'IDAT' || type === 'IEND') return null;
    at += 12 + len;
  }
  return null;
}
